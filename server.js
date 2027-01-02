const express = require('express');
const path = require('path');
const fs = require('fs');
const os = require('os');
const dns = require('dns').promises;
const net = require('net');
const zlib = require('zlib');
const crypto = require('crypto');
const multer = require('multer');
const bcrypt = require('bcryptjs');
const QRCode = require('qrcode');
const sharp = require('sharp');
const AdmZip = require('adm-zip');
const { marked } = require('marked');
const sanitizeHtml = require('sanitize-html');
const {
  db,
  DB_PATH,
  getAllSettings,
  updateSettings,
  computeReadingTime,
  slugify,
  enrichPosts,
  syncPostFts,
  deletePostFts,
  rebuildAllFts
} = require('./src/db');
const {
  importGhostJson,
  importGhostImagesZip,
  exportGhostJson
} = require('./src/ghost-importer');

const app = express();
app.disable('x-powered-by');

// Reverse-proxy trust (default: 1 hop, e.g. Nginx/Caddy/Traefik; prevents X-Forwarded-For spoofing)
const trustProxyRaw = process.env.TRUST_PROXY;
app.set('trust proxy', trustProxyRaw === undefined ? 1 : (trustProxyRaw === 'true' ? true : (trustProxyRaw === 'false' ? false : Number(trustProxyRaw) || 1)));

const PORT = Number(process.env.PORT || 3099);
const ADMIN_PATH = '/' + String(process.env.ADMIN_PATH || '/admin').trim().replace(/^\/+|\/+$/g, '') || '/admin';
const UPLOADS_DIR = process.env.UPLOADS_DIR || path.join(__dirname, 'uploads');
fs.mkdirSync(path.join(UPLOADS_DIR, 'content', 'images'), { recursive: true });

// Canonical SITE_URL & optional strict Host/Origin locking
let SITE_URL = '';
let SITE_ORIGIN = '';
let SITE_HOST = '';
let SITE_IS_HTTPS = false;
if (process.env.SITE_URL && String(process.env.SITE_URL).trim()) {
  try {
    const parsed = new URL(String(process.env.SITE_URL).trim());
    if (['http:', 'https:'].includes(parsed.protocol)) {
      SITE_URL = parsed.origin + parsed.pathname.replace(/\/+$/, '');
      SITE_ORIGIN = parsed.origin;
      SITE_HOST = parsed.host.toLowerCase();
      SITE_IS_HTTPS = parsed.protocol === 'https:';
    }
  } catch {
    console.warn('[Config] SITE_URL invalide ignoré :', process.env.SITE_URL);
  }
}
const ENFORCE_SITE_URL = String(process.env.ENFORCE_SITE_URL || '').toLowerCase() === 'true';

function isSecureRequest(req) {
  return SITE_IS_HTTPS || req.secure || req.headers['x-forwarded-proto'] === 'https';
}

// Security headers + optional Host locking + Origin CSRF check on mutating API calls
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  if (SITE_IS_HTTPS) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }

  // Strict Host lock (allows localhost/127.0.0.1 for local Docker healthchecks)
  if (ENFORCE_SITE_URL && SITE_HOST) {
    const reqHost = String(req.headers.host || '').toLowerCase();
    const isLocalHealth = req.path === '/robots.txt' && /^(?:localhost|127\.0\.0\.1)(?::\d+)?$/.test(reqHost);
    if (reqHost !== SITE_HOST && !isLocalHealth) {
      return res.status(421).send('Misdirected Request');
    }
  }

  // Origin check on mutating API calls when SITE_URL is configured
  if (SITE_ORIGIN && req.path.startsWith('/api/') && !['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    const origin = req.headers.origin;
    if (origin && origin !== SITE_ORIGIN) {
      return res.status(403).json({ error: 'Origine non autorisée.' });
    }
  }

  next();
});

// Lightweight Gzip compression for text/JSON/HTML/CSS/JS/XML responses
const COMPRESSIBLE_RE = /^(text\/|application\/(?:json|javascript|xml|rss\+xml)|image\/svg\+xml)/i;
app.use((req, res, next) => {
  const ae = String(req.headers['accept-encoding'] || '');
  if (!/\bgzip\b/i.test(ae) || req.path.startsWith('/api/admin/backup/')) return next();
  const origSend = res.send.bind(res);
  res.send = function compressedSend(body) {
    if (res.headersSent || res.getHeader('Content-Encoding')) return origSend(body);
    const ct = String(res.getHeader('Content-Type') || (typeof body === 'string' ? 'text/html' : ''));
    if (!COMPRESSIBLE_RE.test(ct)) return origSend(body);
    const buf = Buffer.isBuffer(body) ? body : Buffer.from(String(body ?? ''), 'utf8');
    if (buf.length < 1024) return origSend(body);
    res.setHeader('Content-Encoding', 'gzip');
    res.setHeader('Vary', 'Accept-Encoding');
    res.removeHeader('Content-Length');
    return origSend(zlib.gzipSync(buf, { level: 6 }));
  };
  next();
});

// Scheduled posts auto-publisher & periodic maintenance
function publishDueScheduledPosts() {
  try {
    const now = new Date().toISOString();
    const info = db.prepare(`
      UPDATE posts
      SET status = 'published', updated_at = ?
      WHERE status = 'scheduled' AND published_at IS NOT NULL AND published_at <= ?
    `).run(now, now);
    if (info.changes > 0) {
      console.log(`[Scheduler] ${info.changes} article(s) programmé(s) publié(s).`);
    }
  } catch (err) {
    console.error('[Scheduler] Erreur:', err.message);
  }
}

publishDueScheduledPosts();
setInterval(() => {
  publishDueScheduledPosts();
  try {
    db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(new Date().toISOString());
  } catch {}
}, 30 * 1000).unref();

app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// Smart WebP & Ghost /size/wXXX/ fallback for /content/images/*
app.get('/content/images/*', (req, res, next) => {
  const imagesRoot = path.resolve(UPLOADS_DIR, 'content', 'images');
  let rel = '';
  try {
    rel = decodeURIComponent(req.params[0] || '');
  } catch {
    rel = req.params[0] || '';
  }
  if (!rel || rel.includes('..')) return next();

  const direct = path.resolve(imagesRoot, rel);
  if (direct.startsWith(imagesRoot) && fs.existsSync(direct) && fs.statSync(direct).isFile()) {
    return next();
  }

  // Strip Ghost /size/wXXX/(format/xxx/)? prefix if requested
  const stripped = rel.replace(/^size\/w\d+\/(?:format\/[a-z]+\/)?/i, '');
  const candidates = [stripped];
  const ext = path.extname(stripped).toLowerCase();
  if (['.png', '.jpg', '.jpeg'].includes(ext)) {
    candidates.unshift(stripped.slice(0, -ext.length) + '.webp');
  }

  for (const cand of candidates) {
    const full = path.resolve(imagesRoot, cand);
    if (full.startsWith(imagesRoot) && fs.existsSync(full) && fs.statSync(full).isFile()) {
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      return res.sendFile(full);
    }
  }
  next();
});

// Force download on uploaded attachments (/content/files/*) to prevent inline script execution
app.use('/content/files', (req, res, next) => {
  res.setHeader('Content-Disposition', 'attachment');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  next();
});

// Static assets with long-term caching on uploaded content
app.use('/content', express.static(path.join(UPLOADS_DIR, 'content'), { maxAge: '365d', immutable: true }));
app.use('/uploads', express.static(UPLOADS_DIR, { maxAge: '30d' }));
app.use(express.static(path.join(__dirname, 'public'), { index: false }));

// Multer for Ghost JSON / ZIP imports (in memory, up to 200 MB)
const importUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 200 * 1024 * 1024 }
});

const ALLOWED_IMAGE_EXTS = new Set(['.jpg', '.jpeg', '.png', '.gif', '.webp', '.avif', '.ico']);
const ALLOWED_AV_EXTS = new Set(['.mp4', '.webm', '.mov', '.m4v', '.mp3', '.ogg', '.wav']);
const ALLOWED_FILE_EXTS = new Set([
  '.pdf', '.zip', '.tar', '.gz', '.tgz', '.7z', '.xz', '.bz2',
  '.txt', '.yml', '.yaml', '.json', '.sh', '.conf', '.ini', '.toml', '.xml', '.md', '.csv',
  '.docx', '.xlsx', '.odt', '.ods', '.epub'
]);
const BLOCKED_MIMES_RE = /^(?:text\/html|application\/xhtml|image\/svg|application\/javascript|text\/javascript|application\/x-javascript)/i;

// Multer for media & attachment uploads
const mediaStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    const now = new Date();
    const ext = path.extname(file.originalname || '').toLowerCase();
    const bucket = ALLOWED_IMAGE_EXTS.has(ext) ? 'images' : (ALLOWED_AV_EXTS.has(ext) ? 'media' : 'files');
    const dir = path.join(
      UPLOADS_DIR,
      'content',
      bucket,
      String(now.getFullYear()),
      String(now.getMonth() + 1).padStart(2, '0')
    );
    fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase() || '.bin';
    const base = slugify(path.basename(file.originalname || 'file', ext)).slice(0, 60);
    cb(null, `${base}-${Date.now()}${ext}`);
  }
});

const mediaUpload = multer({
  storage: mediaStorage,
  limits: { fileSize: 250 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const mime = String(file.mimetype || '').toLowerCase();
    const allowed = ALLOWED_IMAGE_EXTS.has(ext) || ALLOWED_AV_EXTS.has(ext) || ALLOWED_FILE_EXTS.has(ext);
    if (!allowed || BLOCKED_MIMES_RE.test(mime)) {
      const err = new Error('Type de fichier non autorisé (images, vidéos MP4/WebM, audio ou pièces jointes PDF/ZIP/YAML/TXT/SH uniquement).');
      err.status = 400;
      return cb(err);
    }
    cb(null, true);
  }
});

// Cookie parser helper
function parseCookies(req) {
  const header = req.headers.cookie || '';
  const map = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) map[k] = decodeURIComponent(v);
  }
  return map;
}

// ==================== TOTP 2FA HELPERS (RFC 6238) ====================
const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const pending2faChallenges = new Map();
const pending2faSetup = new Map();

function base32Encode(buf) {
  let bits = 0;
  let value = 0;
  let output = '';
  for (let i = 0; i < buf.length; i++) {
    value = (value << 8) | buf[i];
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  return output;
}

function base32Decode(str) {
  const clean = String(str || '').toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const bytes = [];
  for (let i = 0; i < clean.length; i++) {
    const idx = BASE32_ALPHABET.indexOf(clean[i]);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

function generateTotpCode(secret, stepOffset = 0) {
  const counter = Math.floor(Date.now() / 1000 / 30) + stepOffset;
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(BigInt(counter));
  const hmac = crypto.createHmac('sha1', base32Decode(secret)).update(buf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(code % 1000000).padStart(6, '0');
}

function verifyTotpCode(secret, inputCode) {
  const clean = String(inputCode || '').replace(/[\s-]/g, '');
  if (!/^\d{6}$/.test(clean) || !secret) return false;
  const inputBuf = Buffer.from(clean);
  for (const offset of [-1, 0, 1]) {
    const expectedBuf = Buffer.from(generateTotpCode(secret, offset));
    if (crypto.timingSafeEqual(inputBuf, expectedBuf)) return true;
  }
  return false;
}

function generateRecoveryCodes(count = 8) {
  const codes = [];
  for (let i = 0; i < count; i++) {
    const raw = crypto.randomBytes(4).toString('hex').toUpperCase();
    codes.push(`${raw.slice(0, 4)}-${raw.slice(4, 8)}`);
  }
  return codes;
}

function verifyAndConsumeRecoveryCode(user, inputCode) {
  const normalized = String(inputCode || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (normalized.length !== 8 || !user.totp_recovery_codes) return false;
  const formatted = `${normalized.slice(0, 4)}-${normalized.slice(4, 8)}`;
  let hashes = [];
  try { hashes = JSON.parse(user.totp_recovery_codes); } catch { hashes = []; }
  const idx = hashes.findIndex(h => bcrypt.compareSync(formatted, h));
  if (idx === -1) return false;
  hashes.splice(idx, 1);
  db.prepare('UPDATE users SET totp_recovery_codes = ?, updated_at = ? WHERE id = ?')
    .run(JSON.stringify(hashes), new Date().toISOString(), user.id);
  return true;
}

function issueSession(req, res, user) {
  const token = crypto.randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString();
  db.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)').run(token, user.id, expiresAt);
  const isHttps = isSecureRequest(req);
  res.setHeader('Set-Cookie', `gp_session=${token}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${7 * 24 * 3600}${isHttps ? '; Secure' : ''}`);
  let rcLeft = 0;
  try { rcLeft = JSON.parse(user.totp_recovery_codes || '[]').length; } catch {}
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    totp_enabled: Boolean(user.totp_enabled),
    recovery_codes_left: rcLeft
  };
}

function getSessionUser(req) {
  const cookies = parseCookies(req);
  const token = cookies.gp_session;
  if (!token) return null;
  const row = db.prepare(`
    SELECT u.id, u.name, u.slug, u.email, u.role, u.profile_image, u.bio,
           u.totp_enabled, u.totp_recovery_codes, u.disabled, s.expires_at
    FROM sessions s
    JOIN users u ON u.id = s.user_id
    WHERE s.token = ?
  `).get(token);
  if (!row) return null;
  if (row.disabled || new Date(row.expires_at) < new Date()) {
    db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
    return null;
  }
  let rcLeft = 0;
  try { rcLeft = JSON.parse(row.totp_recovery_codes || '[]').length; } catch {}
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    email: row.email,
    role: row.role,
    profile_image: row.profile_image,
    bio: row.bio,
    totp_enabled: Boolean(row.totp_enabled),
    recovery_codes_left: rcLeft
  };
}

function requireAuth(req, res, next) {
  const user = getSessionUser(req);
  if (!user) return res.status(401).json({ error: 'Authentification requise' });
  req.user = user;
  next();
}

function cleanHtml(html) {
  if (!html) return '';
  return sanitizeHtml(html, {
    allowedTags: sanitizeHtml.defaults.allowedTags.concat([
      'img', 'figure', 'figcaption', 'iframe', 'video', 'audio', 'source',
      'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'details', 'summary', 'mark', 'del', 'ins', 'hr', 'br', 'div', 'span'
    ]),
    allowedAttributes: {
      '*': ['class', 'id', 'style'],
      a: ['href', 'name', 'target', 'rel', 'title', 'download'],
      img: ['src', 'srcset', 'alt', 'title', 'width', 'height', 'loading'],
      iframe: ['src', 'width', 'height', 'frameborder', 'allow', 'allowfullscreen', 'title'],
      video: ['src', 'controls', 'poster', 'width', 'height', 'autoplay', 'muted', 'loop', 'preload', 'playsinline'],
      audio: ['src', 'controls', 'preload'],
      source: ['src', 'type']
    },
    allowedSchemes: ['http', 'https', 'mailto', 'data']
  });
}

// ==================== AUTH ROUTES ====================

// Sliding-window rate limiter on login (max 10 failed attempts / 15 min per IP)
const loginAttempts = new Map();
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_ATTEMPTS = 10;

function checkLoginRateLimit(ip) {
  const now = Date.now();
  const list = (loginAttempts.get(ip) || []).filter(ts => now - ts < LOGIN_WINDOW_MS);
  if (list.length >= LOGIN_MAX_ATTEMPTS) {
    const retryAfterSec = Math.ceil((LOGIN_WINDOW_MS - (now - list[0])) / 1000);
    return { blocked: true, retryAfterSec };
  }
  loginAttempts.set(ip, list);
  return { blocked: false };
}

function recordFailedLogin(ip) {
  const now = Date.now();
  const list = (loginAttempts.get(ip) || []).filter(ts => now - ts < LOGIN_WINDOW_MS);
  list.push(now);
  loginAttempts.set(ip, list);
  if (loginAttempts.size > 2000) {
    for (const [k, v] of loginAttempts) {
      if (!v.length || now - v[v.length - 1] >= LOGIN_WINDOW_MS) loginAttempts.delete(k);
    }
  }
}

app.post('/api/auth/login', (req, res) => {
  const ip = req.ip || req.socket?.remoteAddress || 'unknown';
  const rl = checkLoginRateLimit(ip);
  if (rl.blocked) {
    res.setHeader('Retry-After', String(rl.retryAfterSec));
    return res.status(429).json({
      error: `Trop de tentatives de connexion. Réessayez dans ${Math.max(1, Math.ceil(rl.retryAfterSec / 60))} minute(s).`
    });
  }
  const { email, password } = req.body || {};
  if (!email || !password) {
    return res.status(400).json({ error: 'Email et mot de passe requis.' });
  }
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(String(email).trim().toLowerCase());
  if (!user || !user.password_hash || !bcrypt.compareSync(String(password), user.password_hash)) {
    recordFailedLogin(ip);
    return res.status(401).json({ error: 'Identifiants invalides.' });
  }
  if (user.disabled) {
    return res.status(403).json({ error: 'Ce compte est désactivé. Contactez un administrateur.' });
  }
  loginAttempts.delete(ip);
  if (user.totp_enabled && user.totp_secret) {
    const challengeToken = crypto.randomBytes(32).toString('hex');
    pending2faChallenges.set(challengeToken, {
      userId: user.id,
      expiresAt: Date.now() + 5 * 60 * 1000,
      attempts: 0
    });
    return res.json({ requires2FA: true, challengeToken });
  }
  const safeUser = issueSession(req, res, user);
  res.json({ user: safeUser });
});

app.post('/api/auth/login/2fa', (req, res) => {
  const { challengeToken, code } = req.body || {};
  const ch = pending2faChallenges.get(String(challengeToken || ''));
  if (!ch || Date.now() > ch.expiresAt) {
    pending2faChallenges.delete(String(challengeToken || ''));
    return res.status(401).json({ error: 'Session de vérification expirée. Veuillez vous reconnecter.' });
  }
  ch.attempts += 1;
  if (ch.attempts > 5) {
    pending2faChallenges.delete(String(challengeToken || ''));
    return res.status(429).json({ error: 'Trop de tentatives. Veuillez vous reconnecter.' });
  }
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(ch.userId);
  if (!user || !user.totp_enabled || !user.totp_secret) {
    pending2faChallenges.delete(String(challengeToken || ''));
    return res.status(401).json({ error: 'Compte invalide.' });
  }
  if (user.disabled) {
    pending2faChallenges.delete(String(challengeToken || ''));
    return res.status(403).json({ error: 'Ce compte est désactivé. Contactez un administrateur.' });
  }
  const okTotp = verifyTotpCode(user.totp_secret, code);
  const okRecovery = !okTotp && verifyAndConsumeRecoveryCode(user, code);
  if (!okTotp && !okRecovery) {
    return res.status(401).json({ error: 'Code 2FA invalide.' });
  }
  pending2faChallenges.delete(String(challengeToken || ''));
  const freshUser = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id);
  const safeUser = issueSession(req, res, freshUser);
  res.json({ user: safeUser, usedRecoveryCode: okRecovery });
});

app.post('/api/auth/2fa/setup', requireAuth, async (req, res) => {
  try {
    const secret = base32Encode(crypto.randomBytes(20));
    pending2faSetup.set(req.user.id, { secret, expiresAt: Date.now() + 15 * 60 * 1000 });
    const issuer = 'BelgiPress';
    const label = encodeURIComponent(`${issuer}:${req.user.email}`);
    const otpauthUrl = `otpauth://totp/${label}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
    const qrDataUrl = await QRCode.toDataURL(otpauthUrl, { width: 220, margin: 2 });
    res.json({ secret, qrDataUrl, otpauthUrl });
  } catch (err) {
    res.status(500).json({ error: 'Impossible de générer le QR code 2FA.' });
  }
});

app.post('/api/auth/2fa/enable', requireAuth, (req, res) => {
  const { currentPassword, code } = req.body || {};
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  if (!user || !bcrypt.compareSync(String(currentPassword || ''), user.password_hash || '')) {
    return res.status(400).json({ error: 'Mot de passe actuel incorrect.' });
  }
  const pending = pending2faSetup.get(user.id);
  if (!pending || Date.now() > pending.expiresAt) {
    pending2faSetup.delete(user.id);
    return res.status(400).json({ error: 'Configuration 2FA expirée. Cliquez de nouveau sur « Activer la 2FA ».' });
  }
  if (!verifyTotpCode(pending.secret, code)) {
    return res.status(400).json({ error: 'Code à 6 chiffres invalide. Vérifiez l\'heure de votre téléphone.' });
  }
  const recoveryCodes = generateRecoveryCodes(8);
  const hashedCodes = recoveryCodes.map(c => bcrypt.hashSync(c, 8));
  db.prepare('UPDATE users SET totp_secret = ?, totp_enabled = 1, totp_recovery_codes = ?, updated_at = ? WHERE id = ?')
    .run(pending.secret, JSON.stringify(hashedCodes), new Date().toISOString(), user.id);
  pending2faSetup.delete(user.id);

  // Invalidate other sessions
  const cookies = parseCookies(req);
  if (cookies.gp_session) {
    db.prepare('DELETE FROM sessions WHERE user_id = ? AND token != ?').run(user.id, cookies.gp_session);
  }
  res.json({ ok: true, recoveryCodes });
});

app.post('/api/auth/2fa/disable', requireAuth, (req, res) => {
  const { currentPassword, code } = req.body || {};
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  if (!user || !bcrypt.compareSync(String(currentPassword || ''), user.password_hash || '')) {
    return res.status(400).json({ error: 'Mot de passe actuel incorrect.' });
  }
  if (!user.totp_enabled || !user.totp_secret) {
    return res.status(400).json({ error: 'La 2FA n\'est pas activée.' });
  }
  const okTotp = verifyTotpCode(user.totp_secret, code);
  const okRecovery = !okTotp && verifyAndConsumeRecoveryCode(user, code);
  if (!okTotp && !okRecovery) {
    return res.status(400).json({ error: 'Code 2FA ou code de récupération invalide.' });
  }
  db.prepare('UPDATE users SET totp_secret = NULL, totp_enabled = 0, totp_recovery_codes = NULL, updated_at = ? WHERE id = ?')
    .run(new Date().toISOString(), user.id);
  res.json({ ok: true });
});

app.post('/api/auth/logout', (req, res) => {
  const cookies = parseCookies(req);
  if (cookies.gp_session) {
    db.prepare('DELETE FROM sessions WHERE token = ?').run(cookies.gp_session);
  }
  const isHttps = isSecureRequest(req);
  res.setHeader('Set-Cookie', `gp_session=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0${isHttps ? '; Secure' : ''}`);
  res.json({ ok: true });
});

app.get('/api/auth/me', (req, res) => {
  const user = getSessionUser(req);
  if (!user) return res.json({ authenticated: false, user: null });
  res.json({ authenticated: true, user });
});

app.post('/api/auth/password', requireAuth, (req, res) => {
  const { currentPassword, newPassword } = req.body || {};
  if (!newPassword || String(newPassword).length < 8) {
    return res.status(400).json({ error: 'Le nouveau mot de passe doit contenir au moins 8 caractères.' });
  }
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  if (!bcrypt.compareSync(String(currentPassword || ''), user.password_hash || '')) {
    return res.status(400).json({ error: 'Mot de passe actuel incorrect.' });
  }
  const hash = bcrypt.hashSync(String(newPassword), 10);
  db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?').run(hash, new Date().toISOString(), user.id);
  res.json({ ok: true });
});

app.put('/api/auth/account', requireAuth, (req, res) => {
  const { currentPassword, email, name, newPassword } = req.body || {};
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  if (!user || !bcrypt.compareSync(String(currentPassword || ''), user.password_hash || '')) {
    return res.status(400).json({ error: 'Mot de passe actuel incorrect.' });
  }
  const nextEmail = email ? String(email).trim().toLowerCase() : user.email;
  if (!nextEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nextEmail)) {
    return res.status(400).json({ error: 'Adresse email invalide.' });
  }
  const nextName = name ? String(name).trim() : user.name;
  let nextHash = user.password_hash;
  if (newPassword && String(newPassword).length > 0) {
    if (String(newPassword).length < 8) {
      return res.status(400).json({ error: 'Le nouveau mot de passe doit contenir au moins 8 caractères.' });
    }
    nextHash = bcrypt.hashSync(String(newPassword), 10);
  }

  const now = new Date().toISOString();
  const cookies = parseCookies(req);
  const conflict = db.prepare('SELECT * FROM users WHERE email = ? AND id != ?').get(nextEmail, user.id);

  if (conflict) {
    if (conflict.password_hash) {
      return res.status(409).json({ error: 'Cette adresse email est déjà utilisée par un autre compte actif.' });
    }
    // Seamlessly claim imported passwordless Ghost author account & merge admin role/session
    const mergeTx = db.transaction(() => {
      db.prepare(`
        UPDATE users
        SET name = ?, password_hash = ?, role = 'admin',
            totp_secret = ?, totp_enabled = ?, totp_recovery_codes = ?, updated_at = ?
        WHERE id = ?
      `).run(
        nextName || conflict.name,
        nextHash,
        user.totp_secret || null,
        user.totp_enabled || 0,
        user.totp_recovery_codes || null,
        now,
        conflict.id
      );

      const authored = db.prepare('SELECT post_id, sort_order FROM posts_authors WHERE author_id = ?').all(user.id);
      const insAuthor = db.prepare('INSERT OR IGNORE INTO posts_authors (post_id, author_id, sort_order) VALUES (?, ?, ?)');
      for (const row of authored) {
        insAuthor.run(row.post_id, conflict.id, row.sort_order);
      }
      db.prepare('DELETE FROM posts_authors WHERE author_id = ?').run(user.id);

      if (cookies.gp_session) {
        db.prepare('UPDATE sessions SET user_id = ? WHERE token = ?').run(conflict.id, cookies.gp_session);
        db.prepare('DELETE FROM sessions WHERE user_id = ? AND token != ?').run(conflict.id, cookies.gp_session);
      }
      db.prepare('DELETE FROM users WHERE id = ?').run(user.id);
    });
    mergeTx();

    return res.json({
      ok: true,
      merged: true,
      user: {
        id: conflict.id,
        name: nextName || conflict.name,
        email: nextEmail,
        role: 'admin',
        totp_enabled: Boolean(user.totp_enabled)
      }
    });
  }

  db.prepare('UPDATE users SET email = ?, name = ?, password_hash = ?, updated_at = ? WHERE id = ?')
    .run(nextEmail, nextName || user.name, nextHash, now, user.id);

  // Invalidate other sessions if password or email changed
  if (cookies.gp_session) {
    db.prepare('DELETE FROM sessions WHERE user_id = ? AND token != ?').run(user.id, cookies.gp_session);
  }
  res.json({
    ok: true,
    user: {
      id: user.id,
      name: nextName || user.name,
      email: nextEmail,
      role: user.role,
      totp_enabled: Boolean(user.totp_enabled)
    }
  });
});

// ==================== PUBLIC API ====================

app.get('/api/public/site', (req, res) => {
  const settings = getAllSettings();
  const tags = db.prepare(`
    SELECT t.id, t.name, t.slug, t.description, t.accent_color, COUNT(p.id) as post_count
    FROM tags t
    LEFT JOIN posts_tags pt ON pt.tag_id = t.id
    LEFT JOIN posts p ON p.id = pt.post_id AND p.status = 'published' AND p.type = 'post'
    WHERE t.visibility = 'public'
    GROUP BY t.id
    HAVING post_count > 0
    ORDER BY post_count DESC, t.name ASC
  `).all();
  const pages = db.prepare(`
    SELECT id, title, slug
    FROM posts
    WHERE type = 'page' AND status = 'published'
    ORDER BY title ASC
  `).all();
  res.json({ settings, tags, pages });
});

app.get('/api/public/posts', (req, res) => {
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 12));
  const offset = (page - 1) * limit;
  const tagSlug = (req.query.tag || '').trim();
  const q = (req.query.q || '').trim();
  const featuredOnly = req.query.featured === '1';

  const where = ["p.status = 'published'", "p.type = 'post'"];
  const params = [];
  let joins = '';

  if (tagSlug) {
    joins += ' JOIN posts_tags pt ON pt.post_id = p.id JOIN tags t ON t.id = pt.tag_id ';
    where.push('t.slug = ?');
    params.push(tagSlug);
  }
  if (featuredOnly) {
    where.push('p.featured = 1');
  }
  let orderBy = 'ORDER BY p.featured DESC, COALESCE(p.published_at, p.created_at) DESC';
  if (q) {
    const ftsTokens = q.replace(/["'*^():\-]/g, ' ').split(/\s+/).filter(Boolean).slice(0, 8);
    if (ftsTokens.length) {
      const ftsQuery = ftsTokens.map(t => `"${t}"*`).join(' ');
      joins += ' JOIN posts_fts fts ON fts.post_id = p.id ';
      where.push('posts_fts MATCH ?');
      params.push(ftsQuery);
      orderBy = 'ORDER BY bm25(posts_fts, 4.0, 2.0, 1.0), COALESCE(p.published_at, p.created_at) DESC';
    } else {
      where.push('(p.title LIKE ? OR p.custom_excerpt LIKE ? OR p.html LIKE ?)');
      const like = `%${q}%`;
      params.push(like, like, like);
    }
  }

  const whereSql = 'WHERE ' + where.join(' AND ');
  const total = db.prepare(`SELECT COUNT(DISTINCT p.id) as c FROM posts p ${joins} ${whereSql}`).get(...params).c;
  const rows = db.prepare(`
    SELECT DISTINCT p.*
    FROM posts p
    ${joins}
    ${whereSql}
    ${orderBy}
    LIMIT ? OFFSET ?
  `).all(...params, limit, offset);

  const posts = enrichPosts(rows).map(({ html, markdown, ...rest }) => rest);
  res.json({
    posts,
    pagination: {
      page,
      limit,
      total,
      pages: Math.max(1, Math.ceil(total / limit))
    }
  });
});

// Privacy-friendly view counter (in-memory 30 min dedup per IP + post)
const recentViews = new Map();
const VIEW_DEDUP_MS = 30 * 60 * 1000;
const BOT_UA_RE = /bot|crawler|spider|slurp|bingpreview|facebookexternalhit|twitterbot|whatsapp|telegrambot|discordbot|curl|wget|python-requests/i;

function trackPostView(req, postId) {
  const ua = String(req.headers['user-agent'] || '');
  if (!ua || BOT_UA_RE.test(ua)) return;
  const ip = req.ip || req.socket?.remoteAddress || 'unknown';
  const key = `${ip}:${postId}`;
  const now = Date.now();
  const prev = recentViews.get(key);
  if (prev && now - prev < VIEW_DEDUP_MS) return;
  recentViews.set(key, now);
  if (recentViews.size > 5000) {
    for (const [k, ts] of recentViews) {
      if (now - ts >= VIEW_DEDUP_MS) recentViews.delete(k);
    }
  }
  try {
    db.prepare('UPDATE posts SET views = COALESCE(views, 0) + 1 WHERE id = ?').run(postId);
    const today = new Date().toISOString().slice(0, 10);
    db.prepare(`
      INSERT INTO post_views_daily (post_id, day, views) VALUES (?, ?, 1)
      ON CONFLICT(post_id, day) DO UPDATE SET views = views + 1
    `).run(postId, today);
  } catch {}
}

app.get('/api/public/posts/:slug', (req, res) => {
  const row = db.prepare("SELECT * FROM posts WHERE slug = ? AND status = 'published'").get(req.params.slug);
  if (!row) return res.status(404).json({ error: 'Article introuvable' });
  trackPostView(req, row.id);
  const [post] = enrichPosts([row]);

  let prev = null;
  let next = null;
  let related = [];
  if (post.type === 'post') {
    const pubDate = post.published_at || post.created_at;
    prev = db.prepare(`
      SELECT title, slug FROM posts
      WHERE type = 'post' AND status = 'published' AND COALESCE(published_at, created_at) < ?
      ORDER BY COALESCE(published_at, created_at) DESC LIMIT 1
    `).get(pubDate) || null;
    next = db.prepare(`
      SELECT title, slug FROM posts
      WHERE type = 'post' AND status = 'published' AND COALESCE(published_at, created_at) > ?
      ORDER BY COALESCE(published_at, created_at) ASC LIMIT 1
    `).get(pubDate) || null;

    const tagIds = (post.tags || []).filter(t => t.visibility !== 'internal').map(t => t.id);
    if (tagIds.length) {
      const ph = tagIds.map(() => '?').join(',');
      const relRows = db.prepare(`
        SELECT p.*, COUNT(pt.tag_id) as shared_tags
        FROM posts p
        JOIN posts_tags pt ON pt.post_id = p.id
        WHERE pt.tag_id IN (${ph}) AND p.id != ? AND p.type = 'post' AND p.status = 'published'
        GROUP BY p.id
        ORDER BY shared_tags DESC, COALESCE(p.published_at, p.created_at) DESC
        LIMIT 3
      `).all(...tagIds, post.id);
      related = enrichPosts(relRows).map(({ html, markdown, ...rest }) => rest);
    }
    if (related.length < 3) {
      const excludeIds = [post.id, ...related.map(r => r.id)];
      const phEx = excludeIds.map(() => '?').join(',');
      const fillRows = db.prepare(`
        SELECT * FROM posts
        WHERE id NOT IN (${phEx}) AND type = 'post' AND status = 'published'
        ORDER BY COALESCE(published_at, created_at) DESC
        LIMIT ?
      `).all(...excludeIds, 3 - related.length);
      related = related.concat(enrichPosts(fillRows).map(({ html, markdown, ...rest }) => rest));
    }
  }

  let series = null;
  if (post.series_slug) {
    const sRows = db.prepare(`
      SELECT id, slug, title, series_order, published_at, created_at, reading_time
      FROM posts
      WHERE series_slug = ? AND status = 'published'
      ORDER BY CASE WHEN series_order > 0 THEN series_order ELSE 9999 END ASC, COALESCE(published_at, created_at) ASC
    `).all(post.series_slug);
    if (sRows.length > 0) {
      const idx = sRows.findIndex(r => r.id === post.id);
      series = {
        slug: post.series_slug,
        title: post.series_title || post.series_slug,
        currentIndex: idx >= 0 ? idx + 1 : 1,
        total: sRows.length,
        items: sRows,
        prev: idx > 0 ? sRows[idx - 1] : null,
        next: idx >= 0 && idx < sRows.length - 1 ? sRows[idx + 1] : null
      };
    }
  }

  res.json({ post, prev, next, related, series });
});

app.get('/api/public/series/:slug', (req, res) => {
  const sSlug = String(req.params.slug || '').trim();
  const rows = db.prepare(`
    SELECT * FROM posts
    WHERE series_slug = ? AND status = 'published'
    ORDER BY CASE WHEN series_order > 0 THEN series_order ELSE 9999 END ASC, COALESCE(published_at, created_at) ASC
  `).all(sSlug);
  if (!rows.length) return res.status(404).json({ error: 'Série introuvable' });
  const posts = enrichPosts(rows).map(({ html, markdown, ...rest }) => rest);
  const title = rows.find(r => r.series_title)?.series_title || sSlug;
  res.json({ series: { slug: sSlug, title, total: posts.length }, posts });
});

app.get('/api/admin/series', requireAuth, (req, res) => {
  const rows = db.prepare(`
    SELECT series_slug, MAX(series_title) as series_title, COUNT(*) as count
    FROM posts
    WHERE series_slug IS NOT NULL AND series_slug != ''
    GROUP BY series_slug
    ORDER BY series_title ASC
  `).all();
  res.json({ series: rows });
});

app.get('/api/public/tags/:slug', (req, res) => {
  const tag = db.prepare("SELECT * FROM tags WHERE slug = ? AND visibility = 'public'").get(req.params.slug);
  if (!tag) return res.status(404).json({ error: 'Tag introuvable' });
  const rows = db.prepare(`
    SELECT p.* FROM posts p
    JOIN posts_tags pt ON pt.post_id = p.id
    WHERE pt.tag_id = ? AND p.status = 'published' AND p.type = 'post'
    ORDER BY COALESCE(p.published_at, p.created_at) DESC
  `).all(tag.id);
  const posts = enrichPosts(rows).map(({ html, markdown, ...rest }) => rest);
  res.json({ tag, posts });
});

app.get('/api/public/authors/:slug', (req, res) => {
  const author = db.prepare('SELECT id, name, slug, profile_image, bio, website FROM users WHERE slug = ?').get(req.params.slug);
  if (!author) return res.status(404).json({ error: 'Auteur introuvable' });
  const rows = db.prepare(`
    SELECT p.* FROM posts p
    JOIN posts_authors pa ON pa.post_id = p.id
    WHERE pa.author_id = ? AND p.status = 'published' AND p.type = 'post'
    ORDER BY COALESCE(p.published_at, p.created_at) DESC
  `).all(author.id);
  const posts = enrichPosts(rows).map(({ html, markdown, ...rest }) => rest);
  res.json({ author, posts });
});

// SEO: robots.txt & Ghost-compatible Sitemaps (sitemapindex + sub-sitemaps)
function getBaseUrl(req) {
  if (SITE_URL) return SITE_URL;
  return `${req.protocol}://${req.get('host')}`;
}
function xmlEsc(s) {
  return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
function xmlDate(d) {
  try { return new Date(d).toISOString(); } catch { return new Date().toISOString(); }
}

app.get('/robots.txt', (req, res) => {
  const baseUrl = getBaseUrl(req);
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.send(`User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /preview\n\nSitemap: ${baseUrl}/sitemap.xml\n`);
});

app.get('/sitemap.xml', (req, res) => {
  const baseUrl = getBaseUrl(req);
  const lastPost = db.prepare("SELECT MAX(COALESCE(updated_at, published_at)) as d FROM posts WHERE status = 'published' AND type = 'post'").get()?.d;
  const lastPage = db.prepare("SELECT MAX(COALESCE(updated_at, published_at)) as d FROM posts WHERE status = 'published' AND type = 'page'").get()?.d;
  const lastTag = db.prepare("SELECT MAX(updated_at) as d FROM tags WHERE visibility = 'public'").get()?.d;

  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  res.send(`<?xml version="1.0" encoding="UTF-8"?>
<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <sitemap>
    <loc>${xmlEsc(baseUrl)}/sitemap-pages.xml</loc>
    ${lastPage ? `<lastmod>${xmlDate(lastPage)}</lastmod>` : ''}
  </sitemap>
  <sitemap>
    <loc>${xmlEsc(baseUrl)}/sitemap-posts.xml</loc>
    ${lastPost ? `<lastmod>${xmlDate(lastPost)}</lastmod>` : ''}
  </sitemap>
  <sitemap>
    <loc>${xmlEsc(baseUrl)}/sitemap-tags.xml</loc>
    ${lastTag ? `<lastmod>${xmlDate(lastTag)}</lastmod>` : ''}
  </sitemap>
</sitemapindex>`);
});

app.get('/sitemap-pages.xml', (req, res) => {
  const baseUrl = getBaseUrl(req);
  const pages = db.prepare("SELECT slug, updated_at, published_at FROM posts WHERE status = 'published' AND type = 'page' ORDER BY updated_at DESC").all();
  const urls = [
    `  <url><loc>${xmlEsc(baseUrl)}/</loc><changefreq>daily</changefreq><priority>1.0</priority></url>`,
    ...pages.map(p => `  <url><loc>${xmlEsc(baseUrl)}/${xmlEsc(p.slug)}/</loc><lastmod>${xmlDate(p.updated_at || p.published_at)}</lastmod></url>`)
  ].join('\n');
  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  res.send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>`);
});

app.get('/sitemap-posts.xml', (req, res) => {
  const baseUrl = getBaseUrl(req);
  const posts = db.prepare("SELECT slug, updated_at, published_at FROM posts WHERE status = 'published' AND type = 'post' ORDER BY COALESCE(published_at, created_at) DESC").all();
  const urls = posts.map(p => `  <url><loc>${xmlEsc(baseUrl)}/${xmlEsc(p.slug)}/</loc><lastmod>${xmlDate(p.updated_at || p.published_at)}</lastmod></url>`).join('\n');
  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  res.send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>`);
});

app.get('/sitemap-tags.xml', (req, res) => {
  const baseUrl = getBaseUrl(req);
  const tags = db.prepare(`
    SELECT t.slug, t.updated_at
    FROM tags t
    JOIN posts_tags pt ON pt.tag_id = t.id
    JOIN posts p ON p.id = pt.post_id AND p.status = 'published' AND p.type = 'post'
    WHERE t.visibility = 'public'
    GROUP BY t.id
    ORDER BY t.name ASC
  `).all();
  const urls = tags.map(t => `  <url><loc>${xmlEsc(baseUrl)}/tag/${xmlEsc(t.slug)}/</loc>${t.updated_at ? `<lastmod>${xmlDate(t.updated_at)}</lastmod>` : ''}</url>`).join('\n');
  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  res.send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>`);
});

app.get('/sitemap-authors.xml', (req, res) => {
  const baseUrl = getBaseUrl(req);
  const authors = db.prepare(`
    SELECT u.slug, u.updated_at
    FROM users u
    JOIN posts_authors pa ON pa.author_id = u.id
    JOIN posts p ON p.id = pa.post_id AND p.status = 'published' AND p.type = 'post'
    GROUP BY u.id
    ORDER BY u.name ASC
  `).all();
  const urls = authors.map(a => `  <url><loc>${xmlEsc(baseUrl)}/author/${xmlEsc(a.slug)}/</loc>${a.updated_at ? `<lastmod>${xmlDate(a.updated_at)}</lastmod>` : ''}</url>`).join('\n');
  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  res.send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>`);
});

function buildRssXml(req, { title, description, selfPath, posts }) {
  const settings = getAllSettings();
  const baseUrl = getBaseUrl(req);
  const esc = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const cdata = (s) => String(s || '').replace(/]]>/g, ']]]]><![CDATA[>');
  const items = posts.map(p => {
    const link = `${baseUrl}/${encodeURIComponent(p.slug)}/`;
    const pubTags = (p.tags || []).filter(t => t.visibility !== 'internal');
    const categoriesXml = pubTags.map(t => `      <category>${esc(t.name)}</category>`).join('\n');
    const imgUrl = p.feature_image ? toAbsoluteUrl(baseUrl, p.feature_image) : '';
    const imgExt = imgUrl ? path.extname(imgUrl.split('?')[0]).toLowerCase() : '';
    const imgMime = imgExt === '.webp' ? 'image/webp' : imgExt === '.png' ? 'image/png' : imgExt === '.gif' ? 'image/gif' : 'image/jpeg';
    const enclosureXml = imgUrl ? `      <enclosure url="${esc(imgUrl)}" length="0" type="${imgMime}" />` : '';
    return `
    <item>
      <title>${esc(p.title)}</title>
      <link>${esc(link)}</link>
      <guid isPermaLink="true">${esc(link)}</guid>
      <pubDate>${new Date(p.published_at || p.created_at).toUTCString()}</pubDate>
      <description>${esc(p.excerpt)}</description>
      <content:encoded><![CDATA[${cdata(p.html || '')}]]></content:encoded>
${categoriesXml ? categoriesXml + '\n' : ''}${enclosureXml ? enclosureXml + '\n' : ''}    </item>`;
  }).join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${esc(title)}</title>
    <link>${esc(baseUrl)}/</link>
    <atom:link href="${esc(baseUrl)}${esc(selfPath)}" rel="self" type="application/rss+xml" />
    <description>${esc(description)}</description>
    <language>${esc(settings.lang || 'fr')}</language>
    ${items}
  </channel>
</rss>`;
}

// RSS Feed (canonical URLs + full HTML content:encoded + tags + enclosure)
app.get('/rss.xml', (req, res) => {
  const settings = getAllSettings();
  const rows = db.prepare(`
    SELECT * FROM posts
    WHERE type = 'post' AND status = 'published'
    ORDER BY COALESCE(published_at, created_at) DESC
    LIMIT 25
  `).all();
  res.setHeader('Content-Type', 'application/rss+xml; charset=utf-8');
  res.send(buildRssXml(req, {
    title: settings.title,
    description: settings.description,
    selfPath: '/rss.xml',
    posts: enrichPosts(rows)
  }));
});

// Per-tag RSS Feed (/tag/:slug/rss.xml)
app.get('/tag/:slug/rss.xml', (req, res) => {
  const tag = db.prepare("SELECT * FROM tags WHERE slug = ? AND visibility = 'public'").get(req.params.slug);
  if (!tag) return res.status(404).type('text/plain').send('Tag introuvable');
  const settings = getAllSettings();
  const rows = db.prepare(`
    SELECT p.* FROM posts p
    JOIN posts_tags pt ON pt.post_id = p.id
    WHERE pt.tag_id = ? AND p.type = 'post' AND p.status = 'published'
    ORDER BY COALESCE(p.published_at, p.created_at) DESC
    LIMIT 25
  `).all(tag.id);
  res.setHeader('Content-Type', 'application/rss+xml; charset=utf-8');
  res.send(buildRssXml(req, {
    title: `${tag.name} — ${settings.title}`,
    description: tag.description || `Articles classés dans ${tag.name} sur ${settings.title}`,
    selfPath: `/tag/${encodeURIComponent(tag.slug)}/rss.xml`,
    posts: enrichPosts(rows)
  }));
});

// ==================== ADMIN API ====================

app.get('/api/admin/stats', requireAuth, (req, res) => {
  const publishedPosts = db.prepare("SELECT COUNT(*) as c FROM posts WHERE type='post' AND status='published'").get().c;
  const draftPosts = db.prepare("SELECT COUNT(*) as c FROM posts WHERE type='post' AND status='draft'").get().c;
  const scheduledPosts = db.prepare("SELECT COUNT(*) as c FROM posts WHERE type='post' AND status='scheduled'").get().c;
  const pages = db.prepare("SELECT COUNT(*) as c FROM posts WHERE type='page'").get().c;
  const tags = db.prepare('SELECT COUNT(*) as c FROM tags').get().c;
  const authors = db.prepare('SELECT COUNT(*) as c FROM users').get().c;
  const media = db.prepare('SELECT COUNT(*) as c FROM media').get().c;
  const totalViews = db.prepare("SELECT COALESCE(SUM(views), 0) as v FROM posts WHERE type='post'").get().v;
  const recentPosts = enrichPosts(
    db.prepare('SELECT * FROM posts ORDER BY updated_at DESC LIMIT 6').all()
  ).map(({ html, markdown, ...rest }) => rest);
  const topPosts = db.prepare(`
    SELECT id, title, slug, views, published_at
    FROM posts
    WHERE type = 'post' AND status = 'published' AND COALESCE(views, 0) > 0
    ORDER BY views DESC
    LIMIT 5
  `).all();

  res.json({
    counts: { publishedPosts, draftPosts, scheduledPosts, pages, tags, authors, media, totalViews },
    recentPosts,
    topPosts
  });
});

// Reading statistics (privacy-first, cookie-free)
app.get('/api/admin/stats', requireAuth, (req, res) => {
  const rawDays = String(req.query.days || '30').toLowerCase();
  const isAll = rawDays === 'all';
  const days = isAll ? 90 : Math.max(7, Math.min(365, parseInt(rawDays, 10) || 30));

  const today = new Date();
  const fmtDay = (d) => d.toISOString().slice(0, 10);
  const todayStr = fmtDay(today);
  const startDate = new Date(today);
  startDate.setUTCDate(startDate.getUTCDate() - (days - 1));
  const startStr = fmtDay(startDate);

  const totalViews = db.prepare("SELECT COALESCE(SUM(views), 0) as v FROM posts WHERE type = 'post'").get().v;
  const publishedPosts = db.prepare("SELECT COUNT(*) as c FROM posts WHERE type = 'post' AND status = 'published'").get().c;
  const postsWithViews = db.prepare("SELECT COUNT(*) as c FROM posts WHERE type = 'post' AND status = 'published' AND COALESCE(views, 0) > 0").get().c;
  const todayViews = db.prepare('SELECT COALESCE(SUM(views), 0) as v FROM post_views_daily WHERE day = ?').get(todayStr).v;

  // Build continuous daily series for chart
  const dailyRows = db.prepare(`
    SELECT day, SUM(views) as views
    FROM post_views_daily
    WHERE day >= ?
    GROUP BY day
    ORDER BY day ASC
  `).all(startStr);
  const dailyMap = new Map(dailyRows.map(r => [r.day, Number(r.views || 0)]));
  const daily = [];
  let periodViews = 0;
  for (let i = 0; i < days; i++) {
    const d = new Date(startDate);
    d.setUTCDate(startDate.getUTCDate() + i);
    const key = fmtDay(d);
    const v = dailyMap.get(key) || 0;
    periodViews += v;
    daily.push({ day: key, views: v });
  }

  // Per-post stats (total + period)
  const posts = db.prepare(`
    SELECT p.id, p.title, p.slug, COALESCE(p.views, 0) as views, p.published_at, p.reading_time,
           COALESCE(d.pviews, 0) as period_views
    FROM posts p
    LEFT JOIN (
      SELECT post_id, SUM(views) as pviews
      FROM post_views_daily
      WHERE day >= ?
      GROUP BY post_id
    ) d ON d.post_id = p.id
    WHERE p.type = 'post' AND p.status = 'published'
    ORDER BY ${isAll ? 'COALESCE(p.views, 0) DESC, p.published_at DESC' : 'COALESCE(d.pviews, 0) DESC, COALESCE(p.views, 0) DESC'}
  `).all(startStr);

  // Top tags by cumulative views
  const topTags = db.prepare(`
    SELECT t.name, t.slug, t.accent_color,
           COUNT(DISTINCT p.id) as posts,
           COALESCE(SUM(p.views), 0) as views
    FROM tags t
    JOIN post_tags pt ON pt.tag_id = t.id
    JOIN posts p ON p.id = pt.post_id AND p.type = 'post' AND p.status = 'published'
    GROUP BY t.id
    HAVING views > 0
    ORDER BY views DESC
    LIMIT 10
  `).all();

  // Top series by cumulative views
  const topSeries = db.prepare(`
    SELECT series_slug as slug,
           COALESCE(NULLIF(MAX(series_title), ''), series_slug) as title,
           COUNT(*) as posts,
           COALESCE(SUM(views), 0) as views
    FROM posts
    WHERE type = 'post' AND status = 'published' AND series_slug IS NOT NULL AND series_slug != ''
    GROUP BY series_slug
    ORDER BY views DESC
    LIMIT 10
  `).all();

  res.json({
    days: isAll ? 'all' : days,
    summary: {
      totalViews,
      periodViews: isAll ? totalViews : periodViews,
      todayViews,
      publishedPosts,
      postsWithViews,
      avgViews: publishedPosts ? Math.round((totalViews / publishedPosts) * 10) / 10 : 0
    },
    daily,
    posts,
    topTags,
    topSeries
  });
});

app.get('/api/admin/posts', requireAuth, (req, res) => {
  const type = req.query.type || '';
  const status = req.query.status || '';
  const q = (req.query.q || '').trim();
  const where = [];
  const params = [];

  if (type === 'post' || type === 'page') {
    where.push('type = ?');
    params.push(type);
  }
  if (['published', 'draft', 'scheduled'].includes(status)) {
    where.push('status = ?');
    params.push(status);
  }
  if (q) {
    where.push('(title LIKE ? OR slug LIKE ?)');
    params.push(`%${q}%`, `%${q}%`);
  }

  const whereSql = where.length ? 'WHERE ' + where.join(' AND ') : '';
  const rows = db.prepare(`SELECT * FROM posts ${whereSql} ORDER BY updated_at DESC`).all(...params);
  const posts = enrichPosts(rows).map(({ html, markdown, ...rest }) => rest);
  res.json({ posts });
});

app.get('/api/admin/posts/:id', requireAuth, (req, res) => {
  const row = db.prepare('SELECT * FROM posts WHERE id = ?').get(req.params.id);
  if (!row) return res.status(404).json({ error: 'Article introuvable' });
  const [post] = enrichPosts([row]);
  res.json({ post });
});

function savePostTagsAndAuthors(postId, tagIds, authorIds, fallbackAuthorId) {
  db.prepare('DELETE FROM posts_tags WHERE post_id = ?').run(postId);
  if (Array.isArray(tagIds)) {
    const ins = db.prepare('INSERT OR IGNORE INTO posts_tags (post_id, tag_id, sort_order) VALUES (?, ?, ?)');
    tagIds.forEach((tid, idx) => {
      if (tid) ins.run(postId, tid, idx);
    });
  }
  db.prepare('DELETE FROM posts_authors WHERE post_id = ?').run(postId);
  const finalAuthors = Array.isArray(authorIds) && authorIds.length ? authorIds : [fallbackAuthorId];
  const insA = db.prepare('INSERT OR IGNORE INTO posts_authors (post_id, author_id, sort_order) VALUES (?, ?, ?)');
  finalAuthors.forEach((aid, idx) => {
    if (aid) insA.run(postId, aid, idx);
  });
}

app.post('/api/admin/posts', requireAuth, (req, res) => {
  const b = req.body || {};
  const title = String(b.title || '').trim();
  if (!title) return res.status(400).json({ error: 'Le titre est obligatoire.' });

  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  let slug = slugify(b.slug || title);
  if (db.prepare('SELECT id FROM posts WHERE slug = ?').get(slug)) {
    slug = `${slug}-${Date.now().toString(36)}`;
  }

  const markdown = String(b.markdown || '');
  const rawHtml = b.contentMode === 'markdown' && markdown
    ? marked.parse(markdown)
    : String(b.html || (markdown ? marked.parse(markdown) : ''));
  const html = cleanHtml(rawHtml);
  const type = b.type === 'page' ? 'page' : 'post';
  const status = ['published', 'draft', 'scheduled'].includes(b.status) ? b.status : 'draft';
  const publishedAt = b.published_at || (status === 'published' ? now : null);

  const seriesTitle = String(b.series_title || '').trim();
  const seriesSlug = seriesTitle ? slugify(b.series_slug || seriesTitle) : '';
  const seriesOrder = seriesSlug ? Math.max(0, parseInt(b.series_order, 10) || 0) : 0;

  db.prepare(`
    INSERT INTO posts (
      id, uuid, title, slug, html, markdown, feature_image, feature_image_alt,
      feature_image_caption, featured, type, status, custom_excerpt,
      meta_title, meta_description, codeinjection_head, codeinjection_foot,
      series_slug, series_title, series_order,
      reading_time, created_at, updated_at, published_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id, crypto.randomUUID(), title, slug, html, markdown,
    b.feature_image || null, b.feature_image_alt || null, b.feature_image_caption || null,
    b.featured ? 1 : 0, type, status, b.custom_excerpt || null,
    b.meta_title || null, b.meta_description || null,
    b.codeinjection_head || null, b.codeinjection_foot || null,
    seriesSlug, seriesTitle, seriesOrder,
    computeReadingTime(html), now, now, publishedAt
  );

  savePostTagsAndAuthors(id, b.tagIds, b.authorIds, req.user.id);
  const createdRow = db.prepare('SELECT * FROM posts WHERE id = ?').get(id);
  syncPostFts(createdRow);
  const [post] = enrichPosts([createdRow]);
  res.status(201).json({ post });
});

function saveRevisionSnapshot(existing) {
  if (!existing || !existing.id) return;
  try {
    db.prepare(`
      INSERT INTO post_revisions (id, post_id, title, html, custom_excerpt, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(crypto.randomUUID(), existing.id, existing.title || '', existing.html || '', existing.custom_excerpt || null, new Date().toISOString());
    db.prepare(`
      DELETE FROM post_revisions
      WHERE post_id = ? AND id NOT IN (
        SELECT id FROM post_revisions WHERE post_id = ? ORDER BY created_at DESC LIMIT 10
      )
    `).run(existing.id, existing.id);
  } catch {}
}

app.put('/api/admin/posts/:id', requireAuth, (req, res) => {
  const existing = db.prepare('SELECT * FROM posts WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Article introuvable' });

  const b = req.body || {};
  const title = String(b.title ?? existing.title).trim();
  if (!title) return res.status(400).json({ error: 'Le titre est obligatoire.' });

  const now = new Date().toISOString();
  let slug = slugify(b.slug || existing.slug || title);
  const conflict = db.prepare('SELECT id FROM posts WHERE slug = ? AND id != ?').get(slug, existing.id);
  if (conflict) slug = `${slug}-${Date.now().toString(36)}`;

  const markdown = b.markdown !== undefined ? String(b.markdown) : (existing.markdown || '');
  let rawHtml;
  if (b.contentMode === 'markdown') {
    rawHtml = marked.parse(markdown);
  } else if (b.html !== undefined) {
    rawHtml = String(b.html);
  } else {
    rawHtml = existing.html || '';
  }
  const html = cleanHtml(rawHtml);
  const type = b.type === 'page' ? 'page' : (b.type === 'post' ? 'post' : existing.type);
  const status = ['published', 'draft', 'scheduled'].includes(b.status) ? b.status : existing.status;
  const publishedAt = b.published_at !== undefined
    ? b.published_at
    : (status === 'published' && !existing.published_at ? now : existing.published_at);

  if (title !== (existing.title || '') || html !== (existing.html || '')) {
    saveRevisionSnapshot(existing);
  }

  const nextSeriesTitle = b.series_title !== undefined ? String(b.series_title || '').trim() : (existing.series_title || '');
  const nextSeriesSlug = nextSeriesTitle ? slugify((b.series_slug !== undefined ? b.series_slug : '') || nextSeriesTitle) : '';
  const nextSeriesOrder = nextSeriesSlug
    ? Math.max(0, parseInt(b.series_order !== undefined ? b.series_order : existing.series_order, 10) || 0)
    : 0;

  db.prepare(`
    UPDATE posts SET
      title = ?, slug = ?, html = ?, markdown = ?,
      feature_image = ?, feature_image_alt = ?, feature_image_caption = ?,
      featured = ?, type = ?, status = ?, custom_excerpt = ?,
      meta_title = ?, meta_description = ?, codeinjection_head = ?, codeinjection_foot = ?,
      series_slug = ?, series_title = ?, series_order = ?,
      reading_time = ?, updated_at = ?, published_at = ?
    WHERE id = ?
  `).run(
    title, slug, html, markdown,
    b.feature_image !== undefined ? (b.feature_image || null) : existing.feature_image,
    b.feature_image_alt !== undefined ? (b.feature_image_alt || null) : existing.feature_image_alt,
    b.feature_image_caption !== undefined ? (b.feature_image_caption || null) : existing.feature_image_caption,
    b.featured !== undefined ? (b.featured ? 1 : 0) : existing.featured,
    type, status,
    b.custom_excerpt !== undefined ? (b.custom_excerpt || null) : existing.custom_excerpt,
    b.meta_title !== undefined ? (b.meta_title || null) : existing.meta_title,
    b.meta_description !== undefined ? (b.meta_description || null) : existing.meta_description,
    b.codeinjection_head !== undefined ? (b.codeinjection_head || null) : existing.codeinjection_head,
    b.codeinjection_foot !== undefined ? (b.codeinjection_foot || null) : existing.codeinjection_foot,
    nextSeriesSlug, nextSeriesTitle, nextSeriesOrder,
    computeReadingTime(html), now, publishedAt, existing.id
  );

  if (b.tagIds !== undefined || b.authorIds !== undefined) {
    savePostTagsAndAuthors(existing.id, b.tagIds, b.authorIds, req.user.id);
  }
  const updatedRow = db.prepare('SELECT * FROM posts WHERE id = ?').get(existing.id);
  syncPostFts(updatedRow);
  const [post] = enrichPosts([updatedRow]);
  res.json({ post });
});

app.get('/api/admin/posts/:id/revisions', requireAuth, (req, res) => {
  const revisions = db.prepare(`
    SELECT id, post_id, title, custom_excerpt, length(html) as html_len, created_at
    FROM post_revisions
    WHERE post_id = ?
    ORDER BY created_at DESC
    LIMIT 10
  `).all(req.params.id);
  res.json({ revisions });
});

app.post('/api/admin/posts/:id/revisions/:revId/restore', requireAuth, (req, res) => {
  const existing = db.prepare('SELECT * FROM posts WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Article introuvable' });
  const rev = db.prepare('SELECT * FROM post_revisions WHERE id = ? AND post_id = ?').get(req.params.revId, existing.id);
  if (!rev) return res.status(404).json({ error: 'Révision introuvable' });

  saveRevisionSnapshot(existing);
  const now = new Date().toISOString();
  db.prepare(`
    UPDATE posts SET title = ?, html = ?, custom_excerpt = ?, reading_time = ?, updated_at = ?
    WHERE id = ?
  `).run(rev.title, rev.html || '', rev.custom_excerpt || null, computeReadingTime(rev.html), now, existing.id);

  const restoredRow = db.prepare('SELECT * FROM posts WHERE id = ?').get(existing.id);
  syncPostFts(restoredRow);
  const [post] = enrichPosts([restoredRow]);
  res.json({ post });
});

app.post('/api/admin/posts/bulk', requireAuth, (req, res) => {
  const { action, ids, tagId } = req.body || {};
  if (!Array.isArray(ids) || !ids.length) {
    return res.status(400).json({ error: 'Aucun élément sélectionné.' });
  }
  const cleanIds = ids.map(String).filter(Boolean).slice(0, 200);
  const now = new Date().toISOString();
  let affected = 0;

  const tx = db.transaction(() => {
    if (action === 'publish') {
      const stmt = db.prepare("UPDATE posts SET status = 'published', published_at = COALESCE(published_at, ?), updated_at = ? WHERE id = ?");
      for (const id of cleanIds) affected += stmt.run(now, now, id).changes;
    } else if (action === 'draft') {
      const stmt = db.prepare("UPDATE posts SET status = 'draft', updated_at = ? WHERE id = ?");
      for (const id of cleanIds) affected += stmt.run(now, id).changes;
    } else if (action === 'delete') {
      const stmt = db.prepare('DELETE FROM posts WHERE id = ?');
      for (const id of cleanIds) {
        const c = stmt.run(id).changes;
        if (c) { deletePostFts(id); affected += c; }
      }
    } else if (action === 'add_tag' && tagId) {
      const stmt = db.prepare('INSERT OR IGNORE INTO posts_tags (post_id, tag_id, sort_order) VALUES (?, ?, 99)');
      for (const id of cleanIds) affected += stmt.run(id, String(tagId)).changes;
    } else {
      throw new Error('Action en lot invalide.');
    }
  });
  try {
    tx();
    res.json({ ok: true, affected });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.delete('/api/admin/posts/:id', requireAuth, (req, res) => {
  const info = db.prepare('DELETE FROM posts WHERE id = ?').run(req.params.id);
  if (info.changes === 0) return res.status(404).json({ error: 'Article introuvable' });
  deletePostFts(req.params.id);
  res.json({ ok: true });
});

app.post('/api/admin/posts/:id/duplicate', requireAuth, (req, res) => {
  const src = db.prepare('SELECT * FROM posts WHERE id = ?').get(req.params.id);
  if (!src) return res.status(404).json({ error: 'Article introuvable' });
  const [enriched] = enrichPosts([src]);

  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const title = `${src.title} (copie)`;
  let slug = `${src.slug}-copie`;
  if (db.prepare('SELECT id FROM posts WHERE slug = ?').get(slug)) {
    slug = `${slug}-${Date.now().toString(36)}`;
  }

  db.prepare(`
    INSERT INTO posts (
      id, uuid, title, slug, html, markdown, feature_image, feature_image_alt,
      feature_image_caption, featured, type, status, custom_excerpt,
      meta_title, meta_description, codeinjection_head, codeinjection_foot,
      reading_time, created_at, updated_at, published_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, 'draft', ?, ?, ?, ?, ?, ?, ?, ?, NULL)
  `).run(
    id, crypto.randomUUID(), title, slug, src.html || '', src.markdown || '',
    src.feature_image || null, src.feature_image_alt || null, src.feature_image_caption || null,
    src.type || 'post', src.custom_excerpt || null,
    src.meta_title || null, src.meta_description || null,
    src.codeinjection_head || null, src.codeinjection_foot || null,
    src.reading_time || 1, now, now
  );

  savePostTagsAndAuthors(
    id,
    (enriched.tags || []).map(t => t.id),
    (enriched.authors || []).map(a => a.id),
    req.user.id
  );
  const dupRow = db.prepare('SELECT * FROM posts WHERE id = ?').get(id);
  syncPostFts(dupRow);
  const [post] = enrichPosts([dupRow]);
  res.status(201).json({ post });
});

// Tags CRUD
app.get('/api/admin/tags', requireAuth, (req, res) => {
  const tags = db.prepare(`
    SELECT t.*, COUNT(pt.post_id) as post_count
    FROM tags t
    LEFT JOIN posts_tags pt ON pt.tag_id = t.id
    GROUP BY t.id
    ORDER BY t.name ASC
  `).all();
  res.json({ tags });
});

app.post('/api/admin/tags', requireAuth, (req, res) => {
  const { name, slug, description, visibility, accent_color } = req.body || {};
  if (!name || !String(name).trim()) return res.status(400).json({ error: 'Nom du tag requis.' });
  const id = crypto.randomUUID();
  const finalSlug = slugify(slug || name);
  const now = new Date().toISOString();
  const color = accent_color && /^#[0-9a-fA-F]{3,8}$/.test(String(accent_color).trim()) ? String(accent_color).trim() : null;
  try {
    db.prepare(`
      INSERT INTO tags (id, name, slug, description, accent_color, visibility, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, String(name).trim(), finalSlug, description || null, color, visibility === 'internal' ? 'internal' : 'public', now, now);
    res.status(201).json({ tag: db.prepare('SELECT * FROM tags WHERE id = ?').get(id) });
  } catch (err) {
    res.status(409).json({ error: 'Un tag avec ce slug existe déjà.' });
  }
});

app.put('/api/admin/tags/:id', requireAuth, (req, res) => {
  const existing = db.prepare('SELECT * FROM tags WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Tag introuvable' });
  const { name, slug, description, visibility, accent_color } = req.body || {};
  const color = accent_color !== undefined
    ? (accent_color && /^#[0-9a-fA-F]{3,8}$/.test(String(accent_color).trim()) ? String(accent_color).trim() : null)
    : existing.accent_color;
  db.prepare(`
    UPDATE tags SET name = ?, slug = ?, description = ?, accent_color = ?, visibility = ?, updated_at = ?
    WHERE id = ?
  `).run(
    String(name || existing.name).trim(),
    slugify(slug || existing.slug),
    description !== undefined ? description : existing.description,
    color,
    visibility === 'internal' ? 'internal' : 'public',
    new Date().toISOString(),
    existing.id
  );
  res.json({ tag: db.prepare('SELECT * FROM tags WHERE id = ?').get(existing.id) });
});

app.delete('/api/admin/tags/:id', requireAuth, (req, res) => {
  db.prepare('DELETE FROM tags WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

// Authors list & profile update
app.get('/api/admin/authors', requireAuth, (req, res) => {
  const authors = db.prepare(`
    SELECT u.id, u.name, u.slug, u.email, u.profile_image, u.bio, u.website, u.role, u.disabled,
           COUNT(pa.post_id) as post_count
    FROM users u
    LEFT JOIN posts_authors pa ON pa.author_id = u.id
    GROUP BY u.id
    ORDER BY u.name ASC
  `).all();
  res.json({ authors });
});

app.put('/api/admin/authors/:id', requireAuth, (req, res) => {
  const existing = db.prepare('SELECT * FROM users WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Auteur introuvable' });
  const { name, slug, bio, website, profile_image, role } = req.body || {};
  const nextName = String(name || existing.name).trim();
  const nextSlug = slugify(slug || existing.slug || nextName);
  const conflict = db.prepare('SELECT id FROM users WHERE slug = ? AND id != ?').get(nextSlug, existing.id);
  if (conflict) return res.status(409).json({ error: 'Ce slug d\'auteur est déjà utilisé.' });
  const nextRole = ['admin', 'editor', 'author'].includes(role) ? role : existing.role;

  db.prepare(`
    UPDATE users SET name = ?, slug = ?, bio = ?, website = ?, profile_image = ?, role = ?, updated_at = ?
    WHERE id = ?
  `).run(
    nextName,
    nextSlug,
    bio !== undefined ? (String(bio).trim() || null) : existing.bio,
    website !== undefined ? (String(website).trim() || null) : existing.website,
    profile_image !== undefined ? (String(profile_image).trim() || null) : existing.profile_image,
    nextRole,
    new Date().toISOString(),
    existing.id
  );
  const author = db.prepare('SELECT id, name, slug, email, profile_image, bio, website, role FROM users WHERE id = ?').get(existing.id);
  res.json({ author });
});

app.delete('/api/admin/authors/:id', requireAuth, (req, res) => {
  if (req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Seul un administrateur peut supprimer un compte.' });
  }
  const target = db.prepare('SELECT id, name, email, role FROM users WHERE id = ?').get(req.params.id);
  if (!target) return res.status(404).json({ error: 'Compte introuvable.' });
  if (target.id === req.user.id) {
    return res.status(400).json({ error: 'Vous ne pouvez pas supprimer votre propre compte connecté.' });
  }
  if (target.role === 'admin') {
    const adminCount = db.prepare("SELECT COUNT(*) as c FROM users WHERE role = 'admin'").get().c;
    if (adminCount <= 1) {
      return res.status(400).json({ error: 'Impossible de supprimer le dernier administrateur du site.' });
    }
  }

  let reassignId = String(req.body?.reassignTo || req.query?.reassignTo || req.user.id).trim();
  if (!reassignId || reassignId === target.id) reassignId = req.user.id;
  const fallbackUser = db.prepare('SELECT id FROM users WHERE id = ?').get(reassignId);
  if (!fallbackUser) {
    return res.status(400).json({ error: 'Compte de réattribution introuvable.' });
  }

  const removeAuthorTx = db.transaction(() => {
    const linked = db.prepare('SELECT post_id, sort_order FROM posts_authors WHERE author_id = ?').all(target.id);
    const ins = db.prepare('INSERT OR IGNORE INTO posts_authors (post_id, author_id, sort_order) VALUES (?, ?, ?)');
    for (const row of linked) {
      ins.run(row.post_id, fallbackUser.id, row.sort_order);
    }
    db.prepare('DELETE FROM posts_authors WHERE author_id = ?').run(target.id);
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(target.id);
    db.prepare('DELETE FROM users WHERE id = ?').run(target.id);
    return linked.length;
  });

  const reassignedPosts = removeAuthorTx();
  res.json({ ok: true, reassignedPosts });
});

app.post('/api/admin/authors/:id/status', requireAuth, (req, res) => {
  if (req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Seul un administrateur peut modifier l\'accès d\'un compte.' });
  }
  const target = db.prepare('SELECT id, role, disabled FROM users WHERE id = ?').get(req.params.id);
  if (!target) return res.status(404).json({ error: 'Compte introuvable.' });
  const nextDisabled = req.body?.disabled ? 1 : 0;

  if (nextDisabled && target.id === req.user.id) {
    return res.status(400).json({ error: 'Vous ne pouvez pas désactiver votre propre compte connecté.' });
  }
  if (nextDisabled && target.role === 'admin') {
    const activeAdmins = db.prepare("SELECT COUNT(*) as c FROM users WHERE role = 'admin' AND COALESCE(disabled, 0) = 0").get().c;
    if (activeAdmins <= 1) {
      return res.status(400).json({ error: 'Impossible de désactiver le dernier administrateur actif.' });
    }
  }

  db.prepare('UPDATE users SET disabled = ?, updated_at = ? WHERE id = ?')
    .run(nextDisabled, new Date().toISOString(), target.id);
  if (nextDisabled) {
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(target.id);
  }
  res.json({ ok: true, disabled: Boolean(nextDisabled) });
});

// Settings
app.get('/api/admin/settings', requireAuth, (req, res) => {
  res.json({ settings: getAllSettings() });
});

app.put('/api/admin/settings', requireAuth, (req, res) => {
  const allowed = [
    'title', 'description', 'logo', 'cover_image', 'lang',
    'posts_per_page', 'accent_color', 'site_theme', 'home_layout', 'card_border',
    'carousel_enabled', 'carousel_count', 'carousel_autoplay', 'carousel_interval',
    'carousel_transition', 'carousel_arrows', 'carousel_dots', 'carousel_pause_hover',
    'cyber_bg', 'cyber_prompt_enabled', 'cyber_user', 'cyber_host', 'cyber_path', 'cyber_symbol', 'cyber_cmd',
    'theme_presets', 'navigation', 'footer_links', 'footer_text',
    'comments_provider', 'comments_config',
    'codeinjection_head', 'codeinjection_foot'
  ];
  const updates = {};
  for (const key of allowed) {
    if (req.body && req.body[key] !== undefined) {
      updates[key] = req.body[key];
    }
  }
  updateSettings(updates);
  res.json({ settings: getAllSettings() });
});

// Media upload & list (with search & pagination)
app.get('/api/admin/media', requireAuth, (req, res) => {
  const q = String(req.query.q || '').trim();
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(200, Math.max(1, parseInt(req.query.limit, 10) || 60));
  const offset = (page - 1) * limit;

  const where = q ? 'WHERE original_name LIKE ? OR filename LIKE ? OR path LIKE ?' : '';
  const params = q ? [`%${q}%`, `%${q}%`, `%${q}%`] : [];
  const total = db.prepare(`SELECT COUNT(*) as c FROM media ${where}`).get(...params).c;
  const media = db.prepare(`SELECT * FROM media ${where} ORDER BY created_at DESC LIMIT ? OFFSET ?`).all(...params, limit, offset);
  res.json({
    media,
    pagination: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) }
  });
});

app.post('/api/admin/media/upload', requireAuth, (req, res, next) => {
  mediaUpload.single('file')(req, res, (err) => {
    if (err) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(413).json({ error: 'Fichier trop volumineux (limite : 250 Mo).' });
      }
      return res.status(err.status || 400).json({ error: err.message || 'Erreur lors du téléversement.' });
    }
    next();
  });
}, async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Aucun fichier envoyé.' });
  let finalPath = req.file.path;
  let finalFilename = req.file.filename;
  let finalMime = req.file.mimetype;
  let finalSize = req.file.size;

  // Auto-optimize PNG/JPEG uploads into lightweight WebP (max 1600px)
  const ext = path.extname(req.file.filename).toLowerCase();
  if (['.png', '.jpg', '.jpeg'].includes(ext)) {
    try {
      const webpFilename = req.file.filename.slice(0, -ext.length) + '.webp';
      const webpPath = path.join(path.dirname(req.file.path), webpFilename);
      const buf = await sharp(req.file.path, { failOn: 'none' })
        .rotate()
        .resize({ width: 1600, withoutEnlargement: true })
        .webp({ quality: 84, effort: 4 })
        .toBuffer();
      fs.writeFileSync(webpPath, buf);
      fs.unlinkSync(req.file.path);
      finalPath = webpPath;
      finalFilename = webpFilename;
      finalMime = 'image/webp';
      finalSize = buf.length;
    } catch { /* keep original file if sharp cannot decode */ }
  }

  const relPath = '/' + path.relative(UPLOADS_DIR, finalPath).replace(/\\/g, '/');
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO media (id, filename, original_name, path, mime_type, size, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(id, finalFilename, req.file.originalname, relPath, finalMime, finalSize, now);
  res.status(201).json({
    media: db.prepare('SELECT * FROM media WHERE id = ?').get(id),
    url: relPath
  });
});

app.delete('/api/admin/media/:id', requireAuth, (req, res) => {
  const row = db.prepare('SELECT * FROM media WHERE id = ?').get(req.params.id);
  if (!row) return res.status(404).json({ error: 'Média introuvable' });
  const fullPath = path.resolve(UPLOADS_DIR, row.path.replace(/^\/+/, ''));
  if (fullPath.startsWith(path.resolve(UPLOADS_DIR)) && fs.existsSync(fullPath)) {
    fs.unlinkSync(fullPath);
  }
  db.prepare('DELETE FROM media WHERE id = ?').run(row.id);
  res.json({ ok: true });
});

// Orphan Media Scanner & Cleanup
function walkFiles(dir, rootDir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkFiles(full, rootDir, out);
    } else if (entry.isFile()) {
      const stat = fs.statSync(full);
      const rel = '/' + path.relative(rootDir, full).replace(/\\/g, '/');
      out.push({ path: rel, name: entry.name, size: stat.size, mtime: stat.mtime.toISOString() });
    }
  }
  return out;
}

app.get('/api/admin/media/orphans', requireAuth, (req, res) => {
  const contentDir = path.join(UPLOADS_DIR, 'content');
  const allFiles = walkFiles(contentDir, UPLOADS_DIR);

  const corpusParts = [];
  for (const p of db.prepare('SELECT html, markdown, feature_image FROM posts').all()) {
    if (p.html) corpusParts.push(p.html);
    if (p.markdown) corpusParts.push(p.markdown);
    if (p.feature_image) corpusParts.push(p.feature_image);
  }
  for (const u of db.prepare('SELECT profile_image FROM users').all()) {
    if (u.profile_image) corpusParts.push(u.profile_image);
  }
  for (const t of db.prepare('SELECT feature_image FROM tags').all()) {
    if (t.feature_image) corpusParts.push(t.feature_image);
  }
  for (const s of db.prepare("SELECT value FROM settings WHERE key IN ('logo', 'cover_image')").all()) {
    if (s.value) corpusParts.push(s.value);
  }
  const corpus = corpusParts.join('\n').toLowerCase();

  const orphans = [];
  let totalBytes = 0;
  for (const f of allFiles) {
    const lowPath = f.path.toLowerCase();
    const lowName = f.name.toLowerCase();
    const stem = lowName.replace(/\.[^.]+$/, '');
    const isUsed = corpus.includes(lowPath) || corpus.includes(lowName) || (stem.length >= 6 && corpus.includes(stem));
    if (!isUsed) {
      orphans.push(f);
      totalBytes += f.size;
    }
  }
  orphans.sort((a, b) => b.size - a.size);
  res.json({
    totalScanned: allFiles.length,
    orphanCount: orphans.length,
    totalBytes,
    orphans: orphans.slice(0, 300)
  });
});

app.post('/api/admin/media/orphans/cleanup', requireAuth, (req, res) => {
  const paths = Array.isArray(req.body?.paths) ? req.body.paths : [];
  const uploadsRoot = path.resolve(UPLOADS_DIR);
  let deletedCount = 0;
  let freedBytes = 0;
  const delMedia = db.prepare('DELETE FROM media WHERE path = ?');

  for (const rel of paths.slice(0, 500)) {
    const cleanRel = String(rel || '').replace(/^\/+/, '');
    if (!cleanRel || cleanRel.includes('..') || !cleanRel.startsWith('content/')) continue;
    const full = path.resolve(uploadsRoot, cleanRel);
    if (!full.startsWith(uploadsRoot + path.sep)) continue;
    if (fs.existsSync(full) && fs.statSync(full).isFile()) {
      freedBytes += fs.statSync(full).size;
      fs.unlinkSync(full);
      delMedia.run('/' + cleanRel);
      deletedCount++;
    }
  }
  res.json({ ok: true, deletedCount, freedBytes });
});

function isPrivateOrInternalIp(ip) {
  const clean = String(ip || '').toLowerCase().replace(/^::ffff:/, '');
  if (!clean) return true;
  if (net.isIPv4(clean)) {
    const parts = clean.split('.').map(Number);
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  }
  if (net.isIPv6(clean)) {
    if (clean === '::1' || clean === '::') return true;
    if (clean.startsWith('fc') || clean.startsWith('fd') || clean.startsWith('fe80')) return true;
    return false;
  }
  return true;
}

// Bookmark metadata fetcher for /bookmark card in editor
app.post('/api/admin/bookmark-meta', requireAuth, async (req, res) => {
  const rawUrl = String(req.body?.url || '').trim();
  let parsed;
  try {
    parsed = new URL(rawUrl);
    if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('Invalid protocol');
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host.endsWith('.localhost') ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      (net.isIP(host) && isPrivateOrInternalIp(host))
    ) {
      throw new Error('Local host not allowed');
    }
    if (!net.isIP(host)) {
      const addrs = await dns.lookup(host, { all: true });
      if (!addrs.length || addrs.some(a => isPrivateOrInternalIp(a.address))) {
        throw new Error('Resolved private IP not allowed');
      }
    }
  } catch {
    return res.status(400).json({ error: 'URL invalide ou non autorisée.' });
  }

  const fallback = {
    url: parsed.href,
    title: parsed.hostname.replace(/^www\./, '') + (parsed.pathname !== '/' ? parsed.pathname : ''),
    description: '',
    site: parsed.hostname.replace(/^www\./, ''),
    image: ''
  };

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    const resp = await fetch(parsed.href, {
      signal: controller.signal,
      redirect: 'manual',
      headers: { 'User-Agent': 'BelgiPress-Bookmark/1.0 (+https://belgipress.local)' }
    });
    clearTimeout(timer);
    if (!resp.ok) return res.json(fallback);
    const text = (await resp.text()).slice(0, 120000);

    const getMeta = (prop) => {
      const m1 = text.match(new RegExp(`<meta[^>]+(?:property|name)=["']${prop}["'][^>]+content=["']([^"']+)["']`, 'i'));
      if (m1) return m1[1];
      const m2 = text.match(new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${prop}["']`, 'i'));
      return m2 ? m2[1] : '';
    };
    const titleTag = (text.match(/<title[^>]*>([^<]+)<\/title>/i) || [])[1] || '';
    const decodeEnt = (s) => String(s || '')
      .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&#x27;/g, "'").trim();

    res.json({
      url: parsed.href,
      title: decodeEnt(getMeta('og:title') || titleTag) || fallback.title,
      description: decodeEnt(getMeta('og:description') || getMeta('description')),
      site: decodeEnt(getMeta('og:site_name')) || fallback.site,
      image: decodeEnt(getMeta('og:image'))
    });
  } catch {
    res.json(fallback);
  }
});

// Fetch official app icon from dashboard-icons or a GitHub repo (SSRF-safe allowlist)
app.post('/api/admin/fetch-app-icon', requireAuth, async (req, res) => {
  const query = String(req.body?.query || '').trim();
  const githubUrl = String(req.body?.githubUrl || '').trim();
  if (!query && !githubUrl) {
    return res.status(400).json({ error: 'Indiquez un nom d\'application ou une URL GitHub.' });
  }

  const slugifyIcon = (s) => String(s || '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

  const ALLOWED_HOSTS = new Set(['cdn.jsdelivr.net', 'api.github.com', 'raw.githubusercontent.com']);
  async function safeFetch(urlStr, isJson = false) {
    const u = new URL(urlStr);
    if (u.protocol !== 'https:' || !ALLOWED_HOSTS.has(u.hostname)) throw new Error('Domaine non autorisé');
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 8000);
    try {
      const r = await fetch(u.href, {
        signal: ctrl.signal,
        headers: { 'User-Agent': 'BelgiPress/1.2' }
      });
      if (!r.ok) return null;
      if (isJson) return await r.json();
      const buf = Buffer.from(await r.arrayBuffer());
      if (buf.length < 100 || buf.length > 5 * 1024 * 1024) return null;
      return buf;
    } catch {
      return null;
    } finally {
      clearTimeout(t);
    }
  }

  try {
    let iconBuf = null;
    let isSvg = false;
    let source = '';
    const baseName = slugifyIcon(query || githubUrl.split('/').pop() || 'app') || 'app';

    // 1. Try dashboard-icons by app name
    if (query) {
      const candidates = [...new Set([baseName, baseName.replace(/-/g, '')])];
      for (const name of candidates) {
        for (const ext of ['svg', 'png']) {
          const buf = await safeFetch(`https://cdn.jsdelivr.net/gh/homarr-labs/dashboard-icons/${ext}/${name}.${ext}`);
          if (buf) {
            iconBuf = buf;
            isSvg = ext === 'svg';
            source = 'dashboard-icons';
            break;
          }
        }
        if (iconBuf) break;
      }
    }

    // 2. Fallback or explicit GitHub repo lookup
    if (!iconBuf && githubUrl) {
      const m = githubUrl.match(/^https?:\/\/github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)/i);
      if (m) {
        const owner = m[1];
        const repo = m[2].replace(/\.git$/i, '');
        for (const branch of ['main', 'master']) {
          const tree = await safeFetch(`https://api.github.com/repos/${owner}/${repo}/git/trees/${branch}?recursive=1`, true);
          if (!tree || !Array.isArray(tree.tree)) continue;
          const imgPaths = tree.tree
            .map(n => n.path)
            .filter(p => /(?:^|\/)(?:.*(?:logo|icon|favicon|mark|brand).*\.(?:svg|png|webp))$/i.test(p))
            .sort((a, b) => {
              const score = (p) => (p.endsWith('.svg') ? 0 : 1) + (/favicon|logo|icon/i.test(path.basename(p)) ? 0 : 2) + p.length * 0.01;
              return score(a) - score(b);
            });
          for (const rel of imgPaths.slice(0, 6)) {
            const rawUrl = `https://raw.githubusercontent.com/${owner}/${repo}/${branch}/${rel.split('/').map(encodeURIComponent).join('/')}`;
            const buf = await safeFetch(rawUrl);
            if (buf) {
              iconBuf = buf;
              isSvg = rel.toLowerCase().endsWith('.svg');
              source = `github:${owner}/${repo}`;
              break;
            }
          }
          if (iconBuf) break;
        }
      }
    }

    if (!iconBuf) {
      return res.status(404).json({ error: 'Aucune icône trouvée automatiquement. Essayez avec le lien GitHub du projet ou téléversez votre icône.' });
    }

    const now = new Date();
    const ym = `${now.getFullYear()}/${String(now.getMonth() + 1).padStart(2, '0')}`;
    const destDir = path.join(UPLOADS_DIR, 'content', 'images', ym);
    fs.mkdirSync(destDir, { recursive: true });
    const fileName = `app-icon-${baseName}-${Date.now().toString(36)}.webp`;
    const destPath = path.join(destDir, fileName);

    await sharp(iconBuf, isSvg ? { density: 200, limitInputPixels: false } : undefined)
      .resize(128, 128, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .webp({ quality: 88 })
      .toFile(destPath);

    res.json({ ok: true, url: `/content/images/${ym}/${fileName}`, source });
  } catch (err) {
    res.status(500).json({ error: 'Erreur lors de la récupération de l\'icône : ' + (err.message || 'erreur interne') });
  }
});

// Ghost Import & Export
app.post(
  '/api/admin/import/ghost',
  requireAuth,
  importUpload.fields([
    { name: 'jsonFile', maxCount: 1 },
    { name: 'imagesZip', maxCount: 1 }
  ]),
  (req, res) => {
    try {
      const mode = req.body.mode === 'replace' ? 'replace' : 'merge';
      const importSettings = req.body.importSettings !== 'false';
      const importUsers = req.body.importUsers !== 'false';

      const jsonFile = req.files?.jsonFile?.[0];
      const zipFile = req.files?.imagesZip?.[0];

      if (!jsonFile && !zipFile) {
        return res.status(400).json({ error: 'Veuillez fournir un fichier JSON Ghost et/ou une archive ZIP d\'images.' });
      }

      let imagesExtracted = 0;
      let parsedJson = null;

      if (zipFile) {
        const zipRes = importGhostImagesZip(zipFile.buffer, UPLOADS_DIR);
        imagesExtracted = zipRes.imagesExtracted;
        if (!jsonFile && zipRes.jsonFound) {
          parsedJson = zipRes.jsonFound;
        }
      }

      if (jsonFile) {
        if (jsonFile.originalname && jsonFile.originalname.toLowerCase().endsWith('.zip')) {
          const zipRes = importGhostImagesZip(jsonFile.buffer, UPLOADS_DIR);
          imagesExtracted += zipRes.imagesExtracted;
          if (zipRes.jsonFound) parsedJson = zipRes.jsonFound;
        } else {
          try {
            parsedJson = JSON.parse(jsonFile.buffer.toString('utf8'));
          } catch {
            return res.status(400).json({ error: 'Le fichier JSON est malformé.' });
          }
        }
      }

      let stats = null;
      if (parsedJson) {
        stats = importGhostJson(parsedJson, { mode, importSettings, importUsers });
        rebuildAllFts();
      }

      res.json({
        ok: true,
        imagesExtracted,
        stats
      });
    } catch (err) {
      res.status(400).json({ error: err.message || 'Erreur lors de l\'import Ghost.' });
    }
  }
);

app.get('/api/admin/export/ghost', requireAuth, (req, res) => {
  const payload = exportGhostJson();
  const dateStr = new Date().toISOString().slice(0, 10);
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="belgipress-export-${dateStr}.json"`);
  res.send(JSON.stringify(payload, null, 2));
});

// Batch Cover Pack Import (.zip with covers.json + image files)
app.post('/api/admin/import/covers', requireAuth, importUpload.single('coversZip'), (req, res) => {
  const file = req.file;
  if (!file || (!file.buffer && !file.path)) {
    return res.status(400).json({ error: 'Veuillez sélectionner une archive .zip de couvertures.' });
  }
  try {
    const zip = new AdmZip(file.buffer || file.path);
    const entries = zip.getEntries();
    const manifestEntry = entries.find(e => !e.isDirectory && path.basename(e.entryName).toLowerCase() === 'covers.json');
    if (!manifestEntry) {
      return res.status(400).json({ error: 'Archive invalide : fichier covers.json introuvable dans le .zip.' });
    }
    let parsed;
    try {
      parsed = JSON.parse(manifestEntry.getData().toString('utf8'));
    } catch {
      return res.status(400).json({ error: 'Fichier covers.json mal formé.' });
    }
    const mapping = (parsed && typeof parsed.covers === 'object' && !Array.isArray(parsed.covers)) ? parsed.covers : parsed;
    if (!mapping || typeof mapping !== 'object' || Array.isArray(mapping)) {
      return res.status(400).json({ error: 'Format covers.json invalide (attendu : { "slug": "image.webp" }).' });
    }

    const ALLOWED_IMG_EXT = new Set(['.webp', '.png', '.jpg', '.jpeg', '.gif', '.avif']);
    const now = new Date();
    const ym = `${now.getFullYear()}/${String(now.getMonth() + 1).padStart(2, '0')}`;
    const destDir = path.join(UPLOADS_DIR, 'content', 'images', ym);
    fs.mkdirSync(destDir, { recursive: true });

    const entryByBase = new Map();
    for (const e of entries) {
      if (!e.isDirectory) entryByBase.set(path.basename(e.entryName), e);
    }

    const updateStmt = db.prepare("UPDATE posts SET feature_image = ?, updated_at = datetime('now') WHERE slug = ?");
    const seriesStmt = db.prepare("UPDATE posts SET series_slug = ?, series_title = ?, series_order = ?, updated_at = datetime('now') WHERE slug = ? AND type = 'post'");
    const existsStmt = db.prepare('SELECT id FROM posts WHERE slug = ?');

    let updated = 0;
    let seriesUpdated = 0;
    let uploadedFiles = 0;
    const missingSlugs = [];
    const skippedFiles = [];
    const savedMap = new Map();

    const tx = db.transaction(() => {
      for (const [rawSlug, rawFile] of Object.entries(mapping)) {
        const slug = String(rawSlug || '').trim();
        const base = path.basename(String(rawFile || '').trim());
        const ext = path.extname(base).toLowerCase();
        if (!slug || !base || !ALLOWED_IMG_EXT.has(ext)) {
          skippedFiles.push(rawFile || rawSlug);
          continue;
        }
        const entry = entryByBase.get(base);
        if (!entry) {
          skippedFiles.push(base);
          continue;
        }
        const safeName = base.replace(/[^a-zA-Z0-9._-]+/g, '-');
        if (!savedMap.has(safeName)) {
          fs.writeFileSync(path.join(destDir, safeName), entry.getData());
          savedMap.set(safeName, `/content/images/${ym}/${safeName}`);
          uploadedFiles++;
        }
        const postRow = existsStmt.get(slug);
        if (!postRow) {
          missingSlugs.push(slug);
          continue;
        }
        updateStmt.run(savedMap.get(safeName), slug);
        updated++;
      }

      if (Array.isArray(parsed?.series)) {
        for (const item of parsed.series) {
          const slug = String(item?.slug || '').trim();
          const sSlug = String(item?.series_slug || '').trim();
          const sTitle = String(item?.series_title || '').trim();
          const sOrder = Math.max(0, parseInt(item?.series_order, 10) || 0);
          if (!slug || !sSlug) continue;
          const r = seriesStmt.run(sSlug, sTitle || sSlug, sOrder, slug);
          seriesUpdated += r.changes;
        }
      }
    });
    tx();

    res.json({ ok: true, updated, seriesUpdated, uploadedFiles, missingSlugs, skippedFiles });
  } catch (err) {
    res.status(500).json({ error: 'Erreur lors de l\'import des couvertures : ' + (err.message || 'erreur interne') });
  } finally {
    try { if (file?.path && fs.existsSync(file.path)) fs.unlinkSync(file.path); } catch {}
  }
});

// Full Backup (SQLite DB + uploads/ as ZIP)
app.get('/api/admin/backup/full', requireAuth, async (req, res) => {
  const dateStr = new Date().toISOString().slice(0, 10);
  const tmpDbPath = path.join(os.tmpdir(), `belgipress-backup-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.db`);
  try {
    await db.backup(tmpDbPath);
    const zip = new AdmZip();
    zip.addLocalFile(tmpDbPath, 'data', 'belgipress.db');
    if (fs.existsSync(UPLOADS_DIR)) {
      zip.addLocalFolder(UPLOADS_DIR, 'uploads');
    }
    const buf = zip.toBuffer();
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="belgipress-backup-${dateStr}.zip"`);
    res.send(buf);
  } catch (err) {
    res.status(500).json({ error: 'Impossible de créer la sauvegarde complète : ' + (err.message || 'erreur interne') });
  } finally {
    try { if (fs.existsSync(tmpDbPath)) fs.unlinkSync(tmpDbPath); } catch {}
  }
});

// Redirects CRUD (301 / 302)
function normalizeRedirectPath(p) {
  let clean = String(p || '').trim();
  if (!clean) return '';
  if (!clean.startsWith('/')) clean = '/' + clean;
  clean = clean.replace(/\/+$/, '') || '/';
  return clean;
}

app.get('/api/admin/redirects', requireAuth, (req, res) => {
  const redirects = db.prepare('SELECT * FROM redirects ORDER BY created_at DESC').all();
  res.json({ redirects });
});

app.post('/api/admin/redirects', requireAuth, (req, res) => {
  const fromPath = normalizeRedirectPath(req.body?.from_path);
  const toUrl = String(req.body?.to_url || '').trim();
  const statusCode = Number(req.body?.status_code) === 302 ? 302 : 301;
  if (!fromPath || fromPath === '/' || fromPath === ADMIN_PATH || fromPath.startsWith(ADMIN_PATH + '/') || fromPath.startsWith('/api')) {
    return res.status(400).json({ error: 'Chemin source invalide (ex: /ancien-slug).' });
  }
  if (!toUrl || (!toUrl.startsWith('/') && !/^https?:\/\//i.test(toUrl))) {
    return res.status(400).json({ error: 'URL de destination invalide (commencez par / ou https://).' });
  }
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  try {
    db.prepare(`
      INSERT INTO redirects (id, from_path, to_url, status_code, hits, created_at)
      VALUES (?, ?, ?, ?, 0, ?)
    `).run(id, fromPath, toUrl, statusCode, now);
    res.status(201).json({ redirect: db.prepare('SELECT * FROM redirects WHERE id = ?').get(id) });
  } catch {
    res.status(409).json({ error: 'Une redirection existe déjà pour ce chemin source.' });
  }
});

app.delete('/api/admin/redirects/:id', requireAuth, (req, res) => {
  db.prepare('DELETE FROM redirects WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

// ==================== FRONTEND SPA ROUTES ====================

app.get([ADMIN_PATH, `${ADMIN_PATH}/*`], (req, res) => {
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; media-src 'self' blob: data:; font-src 'self' data:; connect-src 'self'; frame-src https:; frame-ancestors 'self'; object-src 'none'; base-uri 'self'"
  );
  res.sendFile(path.join(__dirname, 'public', 'admin.html'));
});

const PUBLIC_INDEX_PATH = path.join(__dirname, 'public', 'index.html');
const PUBLIC_INDEX_TEMPLATE = fs.readFileSync(PUBLIC_INDEX_PATH, 'utf8');

function escHtmlAttr(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function stripHtmlText(html, maxLen = 165) {
  const clean = String(html || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return clean.length > maxLen ? clean.slice(0, maxLen - 1).trim() + '…' : clean;
}

function toAbsoluteUrl(baseUrl, url) {
  if (!url) return '';
  const u = String(url).trim();
  if (/^https?:\/\//i.test(u)) return u;
  return baseUrl + (u.startsWith('/') ? u : '/' + u);
}

function buildSeoMeta(req, s) {
  const baseUrl = getBaseUrl(req);
  const siteTitle = s.title || 'BelgiPress';
  const siteDesc = s.description || '';
  const defaultImg = toAbsoluteUrl(baseUrl, s.cover_image || s.logo || '/logo.png');
  const cleanPath = (req.path || '/').replace(/\/+$/, '') || '/';

  let status = 200;
  let title = siteTitle;
  let description = siteDesc;
  let canonical = `${baseUrl}/`;
  let ogType = 'website';
  let ogImage = defaultImg;
  let extraMeta = '';
  let jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: siteTitle,
    description: siteDesc,
    url: `${baseUrl}/`
  };

  let matchedPost = null;
  if (cleanPath === '/tag') {
    title = `Tags — ${siteTitle}`;
    description = `Parcourir tous les tags et thématiques sur ${siteTitle}.`;
    canonical = `${baseUrl}/tag/`;
  } else if (cleanPath.startsWith('/author/')) {
    const slug = decodeURIComponent(cleanPath.slice(8).split('/')[0] || '');
    const author = db.prepare('SELECT id, name, slug, bio, profile_image, website FROM users WHERE slug = ?').get(slug);
    if (!author) {
      status = 404;
      title = `Page introuvable — ${siteTitle}`;
      extraMeta = '  <meta name="robots" content="noindex">\n';
    } else {
      title = `${author.name} — ${siteTitle}`;
      description = author.bio || `Articles rédigés par ${author.name} sur ${siteTitle}.`;
      canonical = `${baseUrl}/author/${encodeURIComponent(author.slug)}/`;
      if (author.profile_image) ogImage = toAbsoluteUrl(baseUrl, author.profile_image);
      jsonLd = {
        '@context': 'https://schema.org',
        '@type': 'Person',
        name: author.name,
        description: author.bio || undefined,
        url: canonical
      };
    }
  } else if (cleanPath.startsWith('/tag/')) {
    const slug = decodeURIComponent(cleanPath.slice(5).split('/')[0] || '');
    const tag = db.prepare("SELECT * FROM tags WHERE slug = ? AND visibility = 'public'").get(slug);
    if (!tag) {
      status = 404;
      title = `Page introuvable — ${siteTitle}`;
      extraMeta = '  <meta name="robots" content="noindex">\n';
    } else {
      title = `${tag.name} — ${siteTitle}`;
      description = tag.description || `Articles classés dans ${tag.name} sur ${siteTitle}.`;
      canonical = `${baseUrl}/tag/${encodeURIComponent(tag.slug)}/`;
    }
  } else if (cleanPath !== '/') {
    const slug = decodeURIComponent(cleanPath.slice(1).split('/')[0] || '');
    const post = db.prepare("SELECT * FROM posts WHERE slug = ? AND status = 'published'").get(slug);
    if (!post) {
      status = 404;
      title = `Page introuvable — ${siteTitle}`;
      extraMeta = '  <meta name="robots" content="noindex">\n';
    } else {
      matchedPost = post;
      const enriched = enrichPosts([post])[0];
      const metaTitle = post.meta_title || post.title;
      title = `${metaTitle} — ${siteTitle}`;
      description = post.meta_description || post.custom_excerpt || stripHtmlText(post.html, 165) || siteDesc;
      canonical = `${baseUrl}/${encodeURIComponent(post.slug)}/`;
      ogType = post.type === 'page' ? 'website' : 'article';
      ogImage = toAbsoluteUrl(baseUrl, post.feature_image) || defaultImg;

      const tags = (enriched.tags || []).filter(t => t.visibility !== 'internal');
      const author = enriched.primary_author || (enriched.authors && enriched.authors[0]);

      if (post.type !== 'page') {
        if (post.published_at) extraMeta += `  <meta property="article:published_time" content="${escHtmlAttr(post.published_at)}">\n`;
        if (post.updated_at) extraMeta += `  <meta property="article:modified_time" content="${escHtmlAttr(post.updated_at)}">\n`;
        for (const t of tags.slice(0, 6)) {
          extraMeta += `  <meta property="article:tag" content="${escHtmlAttr(t.name)}">\n`;
        }
        jsonLd = {
          '@context': 'https://schema.org',
          '@type': 'Article',
          headline: post.title,
          description,
          url: canonical,
          image: ogImage ? [ogImage] : undefined,
          datePublished: post.published_at || post.created_at,
          dateModified: post.updated_at || post.published_at || post.created_at,
          author: author ? { '@type': 'Person', name: author.name } : undefined,
          publisher: {
            '@type': 'Organization',
            name: siteTitle,
            logo: { '@type': 'ImageObject', url: toAbsoluteUrl(baseUrl, s.logo || '/logo.png') }
          }
        };
      }
    }
  }

  const headBlock = [
    `<title>${escHtmlAttr(title)}</title>`,
    description ? `  <meta name="description" content="${escHtmlAttr(description)}">` : '',
    status === 200 ? `  <link rel="canonical" href="${escHtmlAttr(canonical)}">` : '',
    `  <meta property="og:site_name" content="${escHtmlAttr(siteTitle)}">`,
    `  <meta property="og:type" content="${ogType}">`,
    `  <meta property="og:title" content="${escHtmlAttr(title)}">`,
    description ? `  <meta property="og:description" content="${escHtmlAttr(description)}">` : '',
    status === 200 ? `  <meta property="og:url" content="${escHtmlAttr(canonical)}">` : '',
    ogImage ? `  <meta property="og:image" content="${escHtmlAttr(ogImage)}">` : '',
    `  <meta name="twitter:card" content="${ogImage ? 'summary_large_image' : 'summary'}">`,
    `  <meta name="twitter:title" content="${escHtmlAttr(title)}">`,
    description ? `  <meta name="twitter:description" content="${escHtmlAttr(description)}">` : '',
    ogImage ? `  <meta name="twitter:image" content="${escHtmlAttr(ogImage)}">` : '',
    extraMeta.trimEnd(),
    status === 200 ? `  <script type="application/ld+json">${JSON.stringify(jsonLd).replace(/</g, '\\u003c')}</script>` : ''
  ].filter(Boolean).join('\n');

  return { status, headBlock, post: matchedPost };
}

app.get('*', (req, res) => {
  if (req.path.startsWith('/api/')) {
    return res.status(404).json({ error: 'Endpoint introuvable' });
  }

  // Legacy /post/:slug or /page/:slug -> canonical /:slug/ (301)
  const cleanPath = (req.path || '/').replace(/\/+$/, '') || '/';
  if (cleanPath.startsWith('/post/') || cleanPath.startsWith('/page/')) {
    const slug = cleanPath.replace(/^\/(?:post|page)\//, '').split('/')[0];
    if (slug) return res.redirect(301, `/${encodeURIComponent(slug)}/`);
  }

  // Custom redirects lookup
  const redir = db.prepare('SELECT id, to_url, status_code FROM redirects WHERE from_path = ?').get(cleanPath);
  if (redir) {
    try { db.prepare('UPDATE redirects SET hits = hits + 1 WHERE id = ?').run(redir.id); } catch {}
    return res.redirect(redir.status_code || 301, redir.to_url);
  }

  const s = getAllSettings();
  const seo = buildSeoMeta(req, s);
  let html = PUBLIC_INDEX_TEMPLATE.replace('<title>BelgiPress</title>', seo.headBlock);

  // Lightweight SSR pre-render for crawlers & no-JS clients (replaced seamlessly by SPA)
  if (seo.post) {
    const ssrArticle = `<main id="app"><article class="article-wrap"><div class="container"><h1>${escHtmlAttr(seo.post.title)}</h1><div class="article-content">${seo.post.html || ''}</div></div></article></main>`;
    html = html.replace('<main id="app"></main>', ssrArticle);
  }

  const headInject = [s.codeinjection_head, seo.post?.codeinjection_head].filter(x => x && x.trim()).join('\n  ');
  const footInject = [s.codeinjection_foot, seo.post?.codeinjection_foot].filter(x => x && x.trim()).join('\n  ');
  if (headInject) {
    html = html.replace('</head>', `  ${headInject}\n</head>`);
  }
  if (footInject) {
    html = html.replace('</body>', `  ${footInject}\n</body>`);
  }
  res.status(seo.status);
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.send(html);
});

// Clean JSON error handler (e.g. multer fileFilter / size limit errors)
app.use((err, req, res, next) => {
  if (!err) return next();
  const status = err.status || (err.code === 'LIMIT_FILE_SIZE' ? 413 : 400);
  const message = err.code === 'LIMIT_FILE_SIZE' ? 'Fichier trop volumineux.' : (err.message || 'Erreur interne.');
  if (req.path.startsWith('/api/')) {
    return res.status(status).json({ error: message });
  }
  res.status(status).send(message);
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`BelgiPress démarré sur http://localhost:${PORT}`);
});
