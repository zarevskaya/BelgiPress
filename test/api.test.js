const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const PORT = 3398;
const BASE = `http://127.0.0.1:${PORT}`;
const TMP_ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'belgipress-test-'));
const DATA_DIR = path.join(TMP_ROOT, 'data');
const UPLOADS_DIR = path.join(TMP_ROOT, 'uploads');

let serverProc = null;

async function waitForServer(timeoutMs = 8000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const r = await fetch(`${BASE}/robots.txt`);
      if (r.ok) return;
    } catch {}
    await new Promise(r => setTimeout(r, 150));
  }
  throw new Error('Server did not start in time');
}

function getCookie(res) {
  const raw = res.headers.get('set-cookie') || '';
  return raw.split(';')[0] || '';
}

test.before(async () => {
  serverProc = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], {
    env: {
      ...process.env,
      PORT: String(PORT),
      DATA_DIR,
      UPLOADS_DIR,
      ADMIN_PATH: '/admin-test',
      ADMIN_EMAIL: 'admin@test.local',
      ADMIN_PASSWORD: 'TestPassword123!'
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  await waitForServer();
});

test.after(() => {
  if (serverProc && !serverProc.killed) serverProc.kill('SIGTERM');
  try { fs.rmSync(TMP_ROOT, { recursive: true, force: true }); } catch {}
});

test('Public routes, SEO and security headers', async () => {
  const robots = await fetch(`${BASE}/robots.txt`);
  assert.equal(robots.status, 200);
  assert.equal(robots.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(robots.headers.get('x-frame-options'), 'SAMEORIGIN');

  const rss = await fetch(`${BASE}/rss.xml`);
  assert.equal(rss.status, 200);
  assert.match(rss.headers.get('content-type') || '', /xml/);

  const adminPage = await fetch(`${BASE}/admin-test`);
  assert.equal(adminPage.status, 200);
  assert.match(adminPage.headers.get('content-security-policy') || '', /script-src 'self'/);
  assert.equal(adminPage.headers.get('cache-control'), 'no-store');
});

test('Admin API rejects unauthenticated requests', async () => {
  for (const ep of ['/api/admin/posts', '/api/admin/settings', '/api/admin/authors', '/api/admin/media']) {
    const r = await fetch(`${BASE}${ep}`);
    assert.equal(r.status, 401, `Expected 401 on ${ep}`);
  }
});

test('Auth login, post CRUD, series, related posts, and member disable/delete protections', async () => {
  // Login as admin
  const loginRes = await fetch(`${BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@test.local', password: 'TestPassword123!' })
  });
  assert.equal(loginRes.status, 200);
  const cookie = getCookie(loginRes);
  assert.match(cookie, /^gp_session=/);
  const loginData = await loginRes.json();
  const adminId = loginData.user.id;

  // Create two posts in a series
  const p1Res = await fetch(`${BASE}/api/admin/posts`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify({
      title: 'Guide Test 1',
      status: 'published',
      series_title: 'Série Test',
      series_order: 1,
      html: '<p>Contenu partie 1</p><script>alert(1)</script>'
    })
  });
  assert.equal(p1Res.status, 201);
  const { post: p1 } = await p1Res.json();
  assert.equal(p1.html.includes('<script>'), false, 'Script tags must be sanitized');

  const p2Res = await fetch(`${BASE}/api/admin/posts`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify({
      title: 'Guide Test 2',
      status: 'published',
      series_title: 'Série Test',
      series_order: 2,
      html: '<p>Contenu partie 2</p>'
    })
  });
  assert.equal(p2Res.status, 201);

  // Verify public post returns series & related posts
  const pubRes = await fetch(`${BASE}/api/public/posts/${p1.slug}`);
  assert.equal(pubRes.status, 200);
  const pubData = await pubRes.json();
  assert.equal(pubData.series.total, 2);
  assert.equal(pubData.series.currentIndex, 1);
  assert.equal(pubData.series.next.title, 'Guide Test 2');
  assert.ok(pubData.related.length >= 1);

  // Verify series page API
  const serRes = await fetch(`${BASE}/api/public/series/${pubData.series.slug}`);
  assert.equal(serRes.status, 200);
  const serData = await serRes.json();
  assert.equal(serData.posts.length, 2);

  // Self-disable and self-delete must be blocked
  const selfDis = await fetch(`${BASE}/api/admin/authors/${adminId}/status`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify({ disabled: true })
  });
  assert.equal(selfDis.status, 400);

  const selfDel = await fetch(`${BASE}/api/admin/authors/${adminId}`, {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify({})
  });
  assert.equal(selfDel.status, 400);

  // Insert a second member directly in DB to test disable, login block, re-enable & deletion
  const Database = require('better-sqlite3');
  const bcrypt = require('bcryptjs');
  const db = new Database(path.join(DATA_DIR, 'belgipress.db'));
  const memberId = 'member-test-2';
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO users (id, name, slug, email, password_hash, role, disabled, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, 'author', 0, ?, ?)
  `).run(memberId, 'Membre Test', 'membre-test', 'member@test.local', bcrypt.hashSync('MemberPass123!', 10), now, now);
  db.close();

  // Member can log in while active
  const mLogin1 = await fetch(`${BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'member@test.local', password: 'MemberPass123!' })
  });
  assert.equal(mLogin1.status, 200);
  const memberCookie = getCookie(mLogin1);

  // Admin disables member -> member session is revoked & login returns 403
  const disRes = await fetch(`${BASE}/api/admin/authors/${memberId}/status`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify({ disabled: true })
  });
  assert.equal(disRes.status, 200);

  const mMe = await fetch(`${BASE}/api/auth/me`, { headers: { Cookie: memberCookie } });
  const mMeData = await mMe.json();
  assert.equal(mMeData.authenticated, false, 'Disabled member session must be revoked');

  const mLogin2 = await fetch(`${BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'member@test.local', password: 'MemberPass123!' })
  });
  assert.equal(mLogin2.status, 403, 'Disabled member login must return 403');

  // Admin re-enables member -> login works again
  const enRes = await fetch(`${BASE}/api/admin/authors/${memberId}/status`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify({ disabled: false })
  });
  assert.equal(enRes.status, 200);

  const mLogin3 = await fetch(`${BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'member@test.local', password: 'MemberPass123!' })
  });
  assert.equal(mLogin3.status, 200);

  // Admin deletes member cleanly
  const delMember = await fetch(`${BASE}/api/admin/authors/${memberId}`, {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify({ reassignTo: adminId })
  });
  assert.equal(delMember.status, 200);
});

test('Upload security rejects dangerous extensions (.html, .js, .svg)', async () => {
  const loginRes = await fetch(`${BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@test.local', password: 'TestPassword123!' })
  });
  const cookie = getCookie(loginRes);

  for (const [name, mime] of [['evil.html', 'text/html'], ['evil.js', 'application/javascript'], ['evil.svg', 'image/svg+xml']]) {
    const fd = new FormData();
    fd.append('file', new Blob(['<script>alert(1)</script>'], { type: mime }), name);
    const up = await fetch(`${BASE}/api/admin/media/upload`, {
      method: 'POST',
      headers: { Cookie: cookie },
      body: fd
    });
    assert.equal(up.status, 400, `Upload of ${name} must be rejected`);
  }
});
