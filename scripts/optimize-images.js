const fs = require('fs');
const path = require('path');
const sharp = require('sharp');
const Database = require('better-sqlite3');

const SRC_DIR = path.resolve(process.argv[2] || path.join(__dirname, '..', '..', 'ScreenshotClaude', 'redaction acticle', 'images'));
const DEST_DIR = path.resolve(process.argv[3] || path.join(__dirname, '..', 'uploads', 'content', 'images'));
const DB_PATH = path.resolve(process.argv[4] || path.join(__dirname, '..', 'data', 'belgipress.db'));

const CONVERT_EXTS = new Set(['.png', '.jpg', '.jpeg']);
const MAX_WIDTH = 1600;
const WEBP_QUALITY = 84;
const CONCURRENCY = 6;

function fmtBytes(b) {
  if (b >= 1024 * 1024 * 1024) return (b / 1024 / 1024 / 1024).toFixed(2) + ' Go';
  if (b >= 1024 * 1024) return (b / 1024 / 1024).toFixed(1) + ' Mo';
  return (b / 1024).toFixed(1) + ' Ko';
}

function collectFiles(baseDir) {
  const list = [];
  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      const rel = path.relative(baseDir, full).replace(/\\/g, '/');
      if (entry.isDirectory()) {
        if (rel === 'size') continue; // skip Ghost generated miniatures
        walk(full);
      } else if (entry.isFile()) {
        if (/_o\.[^.]+$/.test(entry.name)) continue; // skip Ghost _o originals
        list.push({ full, rel, ext: path.extname(entry.name).toLowerCase() });
      }
    }
  }
  walk(baseDir);
  return list;
}

async function processOne(item, stats, convertedMap) {
  const srcSize = fs.statSync(item.full).size;
  stats.srcBytes += srcSize;

  if (CONVERT_EXTS.has(item.ext)) {
    const newRel = item.rel.slice(0, -item.ext.length) + '.webp';
    const destPath = path.join(DEST_DIR, newRel);
    fs.mkdirSync(path.dirname(destPath), { recursive: true });
    try {
      const buf = await sharp(item.full, { failOn: 'none' })
        .rotate()
        .resize({ width: MAX_WIDTH, withoutEnlargement: true })
        .webp({ quality: WEBP_QUALITY, effort: 4 })
        .toBuffer();

      fs.writeFileSync(destPath, buf);
      stats.destBytes += buf.length;
      stats.converted++;
      convertedMap.set(item.rel, newRel);
      return;
    } catch {
      // Fallback: copy original file untouched if sharp cannot decode it
      const fallbackPath = path.join(DEST_DIR, item.rel);
      fs.mkdirSync(path.dirname(fallbackPath), { recursive: true });
      fs.copyFileSync(item.full, fallbackPath);
      stats.destBytes += srcSize;
      stats.fallbacks++;
      return;
    }
  }

  const destPath = path.join(DEST_DIR, item.rel);
  fs.mkdirSync(path.dirname(destPath), { recursive: true });

  if (item.ext === '.webp' && srcSize > 250 * 1024) {
    try {
      const buf = await sharp(item.full, { failOn: 'none' })
        .rotate()
        .resize({ width: MAX_WIDTH, withoutEnlargement: true })
        .webp({ quality: WEBP_QUALITY, effort: 4 })
        .toBuffer();
      if (buf.length < srcSize * 0.92) {
        fs.writeFileSync(destPath, buf);
        stats.destBytes += buf.length;
        stats.reoptimizedWebp++;
        return;
      }
    } catch { /* fall through to copy */ }
  }

  fs.copyFileSync(item.full, destPath);
  stats.destBytes += srcSize;
  stats.copied++;
}

async function runPool(items, concurrency, worker) {
  let idx = 0;
  async function next() {
    while (idx < items.length) {
      const cur = items[idx++];
      await worker(cur);
      if (idx % 1000 === 0 || idx === items.length) {
        process.stdout.write(`  Progression: ${idx}/${items.length}\n`);
      }
    }
  }
  await Promise.all(Array.from({ length: concurrency }, next));
}

function updateDatabase(convertedMap) {
  const backupPath = DB_PATH + '.bak';
  fs.copyFileSync(DB_PATH, backupPath);

  const db = new Database(DB_PATH);
  db.pragma('journal_mode = WAL');

  const rewritePath = (val) => {
    if (!val || typeof val !== 'string') return val;
    if (val.startsWith('/content/images/')) {
      const rel = val.slice('/content/images/'.length);
      const mapped = convertedMap.get(rel) || convertedMap.get(decodeURIComponent(rel));
      if (mapped) return '/content/images/' + mapped;
    }
    return val;
  };

  const rewriteHtml = (html) => {
    if (!html || typeof html !== 'string') return html;
    // 1. Remove obsolete Ghost srcset pointing to /content/images/size/...
    let out = html.replace(/\s+srcset="[^"]*\/content\/images\/size\/[^"]*"/gi, '');
    // 2. Rewrite /content/images/... references to converted .webp paths
    out = out.replace(/\/content\/images\/([^\s"'<>)]+)/g, (full, rel) => {
      let cleanRel = rel;
      // Strip Ghost /size/wXXX/ prefix if present in a direct src
      cleanRel = cleanRel.replace(/^size\/w\d+\/(?:format\/[a-z]+\/)?/i, '');
      const mapped = convertedMap.get(cleanRel);
      if (mapped) return '/content/images/' + mapped;
      // Even if not in convertedMap, strip size/wXXX/ if primary file exists
      if (cleanRel !== rel && fs.existsSync(path.join(DEST_DIR, cleanRel))) {
        return '/content/images/' + cleanRel;
      }
      return full;
    });
    return out;
  };

  let postsUpdated = 0;
  let tagsUpdated = 0;
  let usersUpdated = 0;
  let settingsUpdated = 0;

  const tx = db.transaction(() => {
    const posts = db.prepare('SELECT id, html, feature_image FROM posts').all();
    const updPost = db.prepare('UPDATE posts SET html = ?, feature_image = ? WHERE id = ?');
    for (const p of posts) {
      const newHtml = rewriteHtml(p.html);
      const newFeat = rewritePath(p.feature_image);
      if (newHtml !== p.html || newFeat !== p.feature_image) {
        updPost.run(newHtml, newFeat, p.id);
        postsUpdated++;
      }
    }

    const tags = db.prepare('SELECT id, feature_image FROM tags WHERE feature_image IS NOT NULL').all();
    const updTag = db.prepare('UPDATE tags SET feature_image = ? WHERE id = ?');
    for (const t of tags) {
      const nf = rewritePath(t.feature_image);
      if (nf !== t.feature_image) {
        updTag.run(nf, t.id);
        tagsUpdated++;
      }
    }

    const users = db.prepare('SELECT id, profile_image FROM users WHERE profile_image IS NOT NULL').all();
    const updUser = db.prepare('UPDATE users SET profile_image = ? WHERE id = ?');
    for (const u of users) {
      const np = rewritePath(u.profile_image);
      if (np !== u.profile_image) {
        updUser.run(np, u.id);
        usersUpdated++;
      }
    }

    const settings = db.prepare('SELECT key, value FROM settings').all();
    const updSet = db.prepare('UPDATE settings SET value = ? WHERE key = ?');
    for (const s of settings) {
      if (s.key === 'cover_image' || s.key === 'logo') {
        const nv = rewritePath(s.value);
        if (nv !== s.value) {
          updSet.run(nv, s.key);
          settingsUpdated++;
        }
      }
    }
  });

  tx();
  db.close();
  return { backupPath, postsUpdated, tagsUpdated, usersUpdated, settingsUpdated };
}

(async () => {
  const t0 = Date.now();
  console.log('Source     :', SRC_DIR);
  console.log('Destination:', DEST_DIR);
  fs.mkdirSync(DEST_DIR, { recursive: true });

  const items = collectFiles(SRC_DIR);
  console.log(`Fichiers principaux à traiter : ${items.length}`);

  const stats = { srcBytes: 0, destBytes: 0, converted: 0, reoptimizedWebp: 0, copied: 0, fallbacks: 0 };
  const convertedMap = new Map();

  await runPool(items, CONCURRENCY, (item) => processOne(item, stats, convertedMap));

  console.log('\nMise à jour de la base SQLite...');
  const dbRes = updateDatabase(convertedMap);

  const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
  const savedPct = stats.srcBytes ? (100 - (stats.destBytes / stats.srcBytes) * 100).toFixed(1) : '0';

  console.log('\n=== RÉSUMÉ OPTIMISATION ===');
  console.log(`Durée                  : ${elapsed}s`);
  console.log(`Convertis en WebP      : ${stats.converted}`);
  console.log(`WebP ré-optimisés      : ${stats.reoptimizedWebp}`);
  console.log(`Copiés tels quels      : ${stats.copied}`);
  console.log(`Fallbacks (non décodés): ${stats.fallbacks}`);
  console.log(`Taille images source   : ${fmtBytes(stats.srcBytes)}`);
  console.log(`Taille après WebP      : ${fmtBytes(stats.destBytes)} (-${savedPct}% sur les images principales)`);
  console.log(`Articles mis à jour DB : ${dbRes.postsUpdated} (tags: ${dbRes.tagsUpdated}, auteurs: ${dbRes.usersUpdated}, settings: ${dbRes.settingsUpdated})`);
  console.log(`Backup DB créé         : ${dbRes.backupPath}`);
})().catch(err => {
  console.error('ERREUR:', err);
  process.exit(1);
});
