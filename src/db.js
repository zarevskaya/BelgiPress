const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });

const DB_PATH = path.join(DATA_DIR, 'belgipress.db');
const db = new Database(DB_PATH);

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

function initDb() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      slug TEXT UNIQUE NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT,
      profile_image TEXT,
      bio TEXT,
      website TEXT,
      role TEXT DEFAULT 'author',
      created_at TEXT,
      updated_at TEXT
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS posts (
      id TEXT PRIMARY KEY,
      uuid TEXT,
      title TEXT NOT NULL,
      slug TEXT UNIQUE NOT NULL,
      html TEXT DEFAULT '',
      markdown TEXT DEFAULT '',
      feature_image TEXT,
      feature_image_alt TEXT,
      feature_image_caption TEXT,
      featured INTEGER DEFAULT 0,
      type TEXT DEFAULT 'post',
      status TEXT DEFAULT 'draft',
      custom_excerpt TEXT,
      meta_title TEXT,
      meta_description TEXT,
      codeinjection_head TEXT,
      codeinjection_foot TEXT,
      reading_time INTEGER DEFAULT 1,
      created_at TEXT,
      updated_at TEXT,
      published_at TEXT
    );

    CREATE TABLE IF NOT EXISTS tags (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      slug TEXT UNIQUE NOT NULL,
      description TEXT,
      feature_image TEXT,
      accent_color TEXT,
      visibility TEXT DEFAULT 'public',
      created_at TEXT,
      updated_at TEXT
    );

    CREATE TABLE IF NOT EXISTS posts_tags (
      post_id TEXT NOT NULL,
      tag_id TEXT NOT NULL,
      sort_order INTEGER DEFAULT 0,
      PRIMARY KEY (post_id, tag_id),
      FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE,
      FOREIGN KEY (tag_id) REFERENCES tags(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS posts_authors (
      post_id TEXT NOT NULL,
      author_id TEXT NOT NULL,
      sort_order INTEGER DEFAULT 0,
      PRIMARY KEY (post_id, author_id),
      FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE,
      FOREIGN KEY (author_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS media (
      id TEXT PRIMARY KEY,
      filename TEXT NOT NULL,
      original_name TEXT,
      path TEXT NOT NULL,
      mime_type TEXT,
      size INTEGER DEFAULT 0,
      created_at TEXT
    );

    CREATE TABLE IF NOT EXISTS redirects (
      id TEXT PRIMARY KEY,
      from_path TEXT UNIQUE NOT NULL,
      to_url TEXT NOT NULL,
      status_code INTEGER NOT NULL DEFAULT 301,
      hits INTEGER NOT NULL DEFAULT 0,
      created_at TEXT
    );

    CREATE TABLE IF NOT EXISTS post_revisions (
      id TEXT PRIMARY KEY,
      post_id TEXT NOT NULL,
      title TEXT NOT NULL,
      html TEXT DEFAULT '',
      custom_excerpt TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS post_views_daily (
      post_id TEXT NOT NULL,
      day TEXT NOT NULL,
      views INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (post_id, day),
      FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE
    );

    CREATE VIRTUAL TABLE IF NOT EXISTS posts_fts USING fts5(
      post_id UNINDEXED,
      title,
      excerpt,
      body,
      tokenize = 'unicode61 remove_diacritics 2'
    );

    CREATE INDEX IF NOT EXISTS idx_posts_status_type ON posts(status, type, published_at DESC);
    CREATE INDEX IF NOT EXISTS idx_posts_slug ON posts(slug);
    CREATE INDEX IF NOT EXISTS idx_tags_slug ON tags(slug);
    CREATE INDEX IF NOT EXISTS idx_redirects_from ON redirects(from_path);
    CREATE INDEX IF NOT EXISTS idx_revisions_post ON post_revisions(post_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_views_daily_day ON post_views_daily(day);
  `);

  // Safe migration: add accent_color to existing tags table if missing
  const tagCols = db.prepare('PRAGMA table_info(tags)').all().map(c => c.name);
  if (!tagCols.includes('accent_color')) {
    db.exec('ALTER TABLE tags ADD COLUMN accent_color TEXT');
  }

  // Safe migration: add views counter & series columns to existing posts table if missing
  const postCols = db.prepare('PRAGMA table_info(posts)').all().map(c => c.name);
  if (!postCols.includes('views')) {
    db.exec('ALTER TABLE posts ADD COLUMN views INTEGER NOT NULL DEFAULT 0');
  }
  if (!postCols.includes('series_slug')) {
    db.exec("ALTER TABLE posts ADD COLUMN series_slug TEXT DEFAULT ''");
  }
  if (!postCols.includes('series_title')) {
    db.exec("ALTER TABLE posts ADD COLUMN series_title TEXT DEFAULT ''");
  }
  if (!postCols.includes('series_order')) {
    db.exec('ALTER TABLE posts ADD COLUMN series_order INTEGER NOT NULL DEFAULT 0');
  }
  db.exec('CREATE INDEX IF NOT EXISTS idx_posts_series ON posts(series_slug, series_order)');

  // Safe migration: add 2FA TOTP columns to existing users table if missing
  const userCols = db.prepare('PRAGMA table_info(users)').all().map(c => c.name);
  if (!userCols.includes('totp_secret')) {
    db.exec('ALTER TABLE users ADD COLUMN totp_secret TEXT');
  }
  if (!userCols.includes('totp_enabled')) {
    db.exec('ALTER TABLE users ADD COLUMN totp_enabled INTEGER NOT NULL DEFAULT 0');
  }
  if (!userCols.includes('totp_recovery_codes')) {
    db.exec('ALTER TABLE users ADD COLUMN totp_recovery_codes TEXT');
  }
  if (!userCols.includes('disabled')) {
    db.exec('ALTER TABLE users ADD COLUMN disabled INTEGER NOT NULL DEFAULT 0');
  }

  // Default settings
  const defaults = {
    title: 'BelgiPress',
    description: 'Publication indépendante compatible Ghost CMS',
    logo: '',
    cover_image: '',
    lang: 'fr',
    posts_per_page: '12',
    accent_color: 'violet',
    site_theme: 'editorial',
    home_layout: 'grid',
    card_border: 'thin',
    carousel_enabled: 'true',
    carousel_count: '5',
    carousel_autoplay: 'true',
    carousel_interval: '5',
    carousel_transition: 'slide',
    carousel_arrows: 'true',
    carousel_dots: 'true',
    carousel_pause_hover: 'true',
    cyber_bg: 'grid',
    cyber_prompt_enabled: 'true',
    cyber_user: 'admin',
    cyber_host: '',
    cyber_path: '~',
    cyber_symbol: '$',
    cyber_cmd: 'docker compose up -d',
    theme_presets: '{}',
    navigation: JSON.stringify([
      { label: 'Accueil', url: '/' }
    ]),
    footer_links: JSON.stringify([
      { label: 'Accueil', url: '/' },
      { label: 'Tous les tags', url: '/tag/' },
      { label: 'Flux RSS', url: '/rss.xml' }
    ]),
    footer_text: '',
    comments_provider: 'none',
    comments_config: '{}',
    codeinjection_head: '',
    codeinjection_foot: ''
  };

  const insertSetting = db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)');
  for (const [k, v] of Object.entries(defaults)) {
    insertSetting.run(k, v);
  }

  // Ensure default admin account exists if no admin user exists
  const adminCount = db.prepare("SELECT COUNT(*) as c FROM users WHERE role = 'admin'").get().c;
  if (adminCount === 0) {
    const defaultEmail = process.env.ADMIN_EMAIL || 'admin@belgipress.local';
    const defaultPassword = process.env.ADMIN_PASSWORD || 'admin1234';
    const now = new Date().toISOString();
    const hash = bcrypt.hashSync(defaultPassword, 10);
    db.prepare(`
      INSERT OR IGNORE INTO users (id, name, slug, email, password_hash, role, bio, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, 'admin', ?, ?, ?)
    `).run(
      crypto.randomUUID(),
      'Administrateur',
      'admin',
      defaultEmail,
      hash,
      'Administrateur du site',
      now,
      now
    );
  }
}

function getAllSettings() {
  const rows = db.prepare('SELECT key, value FROM settings').all();
  const obj = {};
  for (const r of rows) {
    obj[r.key] = r.value;
  }
  try {
    obj.navigation = JSON.parse(obj.navigation || '[]');
  } catch {
    obj.navigation = [];
  }
  try {
    obj.footer_links = JSON.parse(obj.footer_links || '[]');
  } catch {
    obj.footer_links = [];
  }
  try {
    obj.comments_config = JSON.parse(obj.comments_config || '{}');
  } catch {
    obj.comments_config = {};
  }
  return obj;
}

function stripHtmlPlain(html) {
  if (!html) return '';
  return String(html)
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function syncPostFts(post) {
  if (!post || !post.id) return;
  try {
    db.prepare('DELETE FROM posts_fts WHERE post_id = ?').run(post.id);
    db.prepare('INSERT INTO posts_fts (post_id, title, excerpt, body) VALUES (?, ?, ?, ?)')
      .run(post.id, String(post.title || ''), String(post.custom_excerpt || ''), stripHtmlPlain(post.html || ''));
  } catch {}
}

function deletePostFts(postId) {
  try { db.prepare('DELETE FROM posts_fts WHERE post_id = ?').run(postId); } catch {}
}

function rebuildAllFts() {
  try {
    const rows = db.prepare('SELECT id, title, custom_excerpt, html FROM posts').all();
    const tx = db.transaction((list) => {
      db.prepare('DELETE FROM posts_fts').run();
      const ins = db.prepare('INSERT INTO posts_fts (post_id, title, excerpt, body) VALUES (?, ?, ?, ?)');
      for (const p of list) {
        ins.run(p.id, String(p.title || ''), String(p.custom_excerpt || ''), stripHtmlPlain(p.html || ''));
      }
    });
    tx(rows);
  } catch {}
}

function updateSettings(updates) {
  const stmt = db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)');
  const tx = db.transaction((entries) => {
    for (const [k, v] of entries) {
      const val = typeof v === 'object' && v !== null ? JSON.stringify(v) : String(v ?? '');
      stmt.run(k, val);
    }
  });
  tx(Object.entries(updates));
}

function computeReadingTime(html) {
  if (!html) return 1;
  const text = html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  const words = text ? text.split(' ').length : 0;
  return Math.max(1, Math.ceil(words / 220));
}

function slugify(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120) || 'item-' + Date.now();
}

function enrichPosts(posts) {
  if (!posts.length) return [];
  const postIds = posts.map(p => p.id);
  const placeholders = postIds.map(() => '?').join(',');

  const tagRows = db.prepare(`
    SELECT pt.post_id, t.id, t.name, t.slug, t.visibility, t.accent_color
    FROM posts_tags pt
    JOIN tags t ON t.id = pt.tag_id
    WHERE pt.post_id IN (${placeholders})
    ORDER BY pt.sort_order ASC
  `).all(...postIds);

  const authorRows = db.prepare(`
    SELECT pa.post_id, u.id, u.name, u.slug, u.profile_image, u.bio
    FROM posts_authors pa
    JOIN users u ON u.id = pa.author_id
    WHERE pa.post_id IN (${placeholders})
    ORDER BY pa.sort_order ASC
  `).all(...postIds);

  const tagsByPost = {};
  for (const r of tagRows) {
    if (!tagsByPost[r.post_id]) tagsByPost[r.post_id] = [];
    tagsByPost[r.post_id].push({ id: r.id, name: r.name, slug: r.slug, visibility: r.visibility, accent_color: r.accent_color || null });
  }

  const authorsByPost = {};
  for (const r of authorRows) {
    if (!authorsByPost[r.post_id]) authorsByPost[r.post_id] = [];
    authorsByPost[r.post_id].push({ id: r.id, name: r.name, slug: r.slug, profile_image: r.profile_image, bio: r.bio });
  }

  return posts.map(p => ({
    ...p,
    featured: Boolean(p.featured),
    tags: tagsByPost[p.id] || [],
    authors: authorsByPost[p.id] || [],
    excerpt: p.custom_excerpt || stripHtmlExcerpt(p.html)
  }));
}

function stripHtmlExcerpt(html, maxLen = 220) {
  if (!html) return '';
  const text = html
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
  if (text.length <= maxLen) return text;
  return text.slice(0, maxLen).replace(/\s+\S*$/, '') + '…';
}

initDb();

// Ensure FTS5 index is synchronized on startup
try {
  const pc = db.prepare('SELECT COUNT(*) as c FROM posts').get().c;
  const fc = db.prepare('SELECT COUNT(*) as c FROM posts_fts').get().c;
  if (pc !== fc) rebuildAllFts();
} catch {}

module.exports = {
  db,
  DB_PATH,
  DATA_DIR,
  getAllSettings,
  updateSettings,
  computeReadingTime,
  slugify,
  enrichPosts,
  stripHtmlExcerpt,
  syncPostFts,
  deletePostFts,
  rebuildAllFts
};
