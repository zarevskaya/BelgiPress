const crypto = require('crypto');
const path = require('path');
const fs = require('fs');
const AdmZip = require('adm-zip');
const { marked } = require('marked');
const { db, computeReadingTime, slugify, getAllSettings, updateSettings } = require('./db');

function rewriteGhostUrls(str) {
  if (!str || typeof str !== 'string') return str || '';
  return str
    .replace(/__GHOST_URL__\/content\/images\//g, '/content/images/')
    .replace(/__GHOST_URL__\/content\/media\//g, '/content/media/')
    .replace(/__GHOST_URL__\/content\/files\//g, '/content/files/')
    .replace(/__GHOST_URL__\//g, '/');
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// Fallback renderer for Ghost 5.x Lexical JSON when html is absent
function lexicalToHtml(lexicalStr) {
  try {
    const doc = typeof lexicalStr === 'string' ? JSON.parse(lexicalStr) : lexicalStr;
    if (!doc || !doc.root || !Array.isArray(doc.root.children)) return '';
    return doc.root.children.map(renderLexicalNode).join('\n');
  } catch {
    return '';
  }
}

function renderLexicalNode(node) {
  if (!node) return '';
  const children = Array.isArray(node.children) ? node.children.map(renderLexicalNode).join('') : '';
  switch (node.type) {
    case 'text': {
      let text = escapeHtml(node.text || '');
      const fmt = node.format || 0;
      if (fmt & 16) text = `<code>${text}</code>`;
      if (fmt & 1) text = `<strong>${text}</strong>`;
      if (fmt & 2) text = `<em>${text}</em>`;
      if (fmt & 4) text = `<s>${text}</s>`;
      if (fmt & 8) text = `<u>${text}</u>`;
      return text;
    }
    case 'linebreak':
      return '<br>';
    case 'link':
    case 'autolink':
      return `<a href="${escapeHtml(rewriteGhostUrls(node.url || '#'))}">${children}</a>`;
    case 'paragraph':
      return children ? `<p>${children}</p>` : '';
    case 'heading': {
      const tag = /^h[1-6]$/.test(node.tag) ? node.tag : 'h2';
      return `<${tag}>${children}</${tag}>`;
    }
    case 'quote':
      return `<blockquote>${children}</blockquote>`;
    case 'list': {
      const tag = node.listType === 'number' ? 'ol' : 'ul';
      return `<${tag}>${children}</${tag}>`;
    }
    case 'listitem':
      return `<li>${children}</li>`;
    case 'codeblock':
      return `<pre><code class="language-${escapeHtml(node.language || '')}">${escapeHtml(node.code || '')}</code></pre>`;
    case 'horizontalrule':
      return '<hr>';
    case 'image':
      return `<figure><img src="${escapeHtml(rewriteGhostUrls(node.src || ''))}" alt="${escapeHtml(node.alt || '')}">${node.caption ? `<figcaption>${node.caption}</figcaption>` : ''}</figure>`;
    case 'html':
      return rewriteGhostUrls(node.html || '');
    case 'markdown':
      return marked.parse(rewriteGhostUrls(node.markdown || ''));
    case 'callout':
      return `<div class="kg-callout-card">${node.calloutEmoji ? `<span>${escapeHtml(node.calloutEmoji)}</span> ` : ''}${node.calloutText || ''}</div>`;
    default:
      return children;
  }
}

// Fallback renderer for Ghost 2.x-4.x Mobiledoc JSON when html is absent
function mobiledocToHtml(mobiledocStr) {
  try {
    const doc = typeof mobiledocStr === 'string' ? JSON.parse(mobiledocStr) : mobiledocStr;
    if (!doc) return '';
    const cards = doc.cards || [];
    const sections = doc.sections || [];
    const out = [];
    for (const sec of sections) {
      const type = sec[0];
      if (type === 1) {
        const tag = sec[1] || 'p';
        const markers = sec[2] || [];
        const text = markers.map(m => escapeHtml(m[3] || '')).join('');
        out.push(`<${tag}>${text}</${tag}>`);
      } else if (type === 3) {
        const listTag = sec[1] || 'ul';
        const items = (sec[2] || []).map(item => `<li>${item.map(m => escapeHtml(m[3] || '')).join('')}</li>`).join('');
        out.push(`<${listTag}>${items}</${listTag}>`);
      } else if (type === 10) {
        const card = cards[sec[1]];
        if (!card) continue;
        const [cardName, payload = {}] = card;
        if (cardName === 'markdown' && payload.markdown) {
          out.push(marked.parse(rewriteGhostUrls(payload.markdown)));
        } else if (cardName === 'html' && payload.html) {
          out.push(rewriteGhostUrls(payload.html));
        } else if (cardName === 'image' && payload.src) {
          out.push(`<figure><img src="${escapeHtml(rewriteGhostUrls(payload.src))}" alt="${escapeHtml(payload.alt || '')}">${payload.caption ? `<figcaption>${payload.caption}</figcaption>` : ''}</figure>`);
        } else if (cardName === 'code' && payload.code) {
          out.push(`<pre><code class="language-${escapeHtml(payload.language || '')}">${escapeHtml(payload.code)}</code></pre>`);
        } else if (cardName === 'hr') {
          out.push('<hr>');
        }
      }
    }
    return out.join('\n');
  } catch {
    return '';
  }
}

function extractGhostData(json) {
  if (!json || typeof json !== 'object') {
    throw new Error('Fichier JSON invalide.');
  }
  if (Array.isArray(json.db) && json.db[0] && json.db[0].data) {
    return {
      meta: json.db[0].meta || {},
      data: json.db[0].data
    };
  }
  if (json.data && typeof json.data === 'object') {
    return {
      meta: json.meta || {},
      data: json.data
    };
  }
  throw new Error('Structure Ghost non reconnue (attendu: db[0].data ou data).');
}

function importGhostJson(json, options = {}) {
  const {
    mode = 'merge', // 'merge' or 'replace'
    importSettings = true,
    importUsers = true
  } = options;

  const { meta, data } = extractGhostData(json);

  const posts = Array.isArray(data.posts) ? data.posts : [];
  const tags = Array.isArray(data.tags) ? data.tags : [];
  const users = Array.isArray(data.users) ? data.users : [];
  const postsTags = Array.isArray(data.posts_tags) ? data.posts_tags : [];
  const postsAuthors = Array.isArray(data.posts_authors) ? data.posts_authors : [];
  const postsMeta = Array.isArray(data.posts_meta) ? data.posts_meta : [];
  const settings = Array.isArray(data.settings) ? data.settings : [];

  const metaByPostId = {};
  for (const pm of postsMeta) {
    if (pm && pm.post_id) metaByPostId[pm.post_id] = pm;
  }

  const stats = {
    ghostVersion: meta.version || 'inconnue',
    postsImported: 0,
    pagesImported: 0,
    tagsImported: 0,
    usersImported: 0,
    settingsImported: 0,
    skipped: 0
  };

  const now = new Date().toISOString();

  const tx = db.transaction(() => {
    if (mode === 'replace') {
      db.prepare('DELETE FROM posts_tags').run();
      db.prepare('DELETE FROM posts_authors').run();
      db.prepare('DELETE FROM posts').run();
      db.prepare('DELETE FROM tags').run();
    }

    // 1. Import Tags
    const tagIdMap = new Map(); // ghost tag id -> local tag id
    const findTagBySlug = db.prepare('SELECT id FROM tags WHERE slug = ?');
    const upsertTag = db.prepare(`
      INSERT INTO tags (id, name, slug, description, feature_image, accent_color, visibility, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(slug) DO UPDATE SET
        name = excluded.name,
        description = COALESCE(excluded.description, tags.description),
        feature_image = COALESCE(excluded.feature_image, tags.feature_image),
        accent_color = COALESCE(excluded.accent_color, tags.accent_color),
        visibility = excluded.visibility,
        updated_at = excluded.updated_at
    `);

    for (const t of tags) {
      if (!t || !t.name) continue;
      const slug = t.slug || slugify(t.name);
      const existing = findTagBySlug.get(slug);
      const id = existing ? existing.id : (t.id ? String(t.id) : crypto.randomUUID());
      upsertTag.run(
        id,
        t.name,
        slug,
        t.description || null,
        rewriteGhostUrls(t.feature_image) || null,
        t.accent_color || null,
        t.visibility || 'public',
        t.created_at || now,
        t.updated_at || now
      );
      if (t.id !== undefined) tagIdMap.set(String(t.id), id);
      stats.tagsImported++;
    }

    // 2. Import Users (as non-admin authors so existing admin login is preserved)
    const userIdMap = new Map();
    if (importUsers) {
      const findUserByEmail = db.prepare('SELECT id FROM users WHERE email = ?');
      const findUserBySlug = db.prepare('SELECT id FROM users WHERE slug = ?');
      const insertUser = db.prepare(`
        INSERT OR IGNORE INTO users (id, name, slug, email, profile_image, bio, website, role, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, 'author', ?, ?)
      `);

      for (const u of users) {
        if (!u || !u.name) continue;
        const email = u.email || `${slugify(u.name)}@imported.local`;
        const slug = u.slug || slugify(u.name);
        const existing = findUserByEmail.get(email) || findUserBySlug.get(slug);
        if (existing) {
          if (u.id !== undefined) userIdMap.set(String(u.id), existing.id);
          continue;
        }
        const id = u.id ? String(u.id) : crypto.randomUUID();
        insertUser.run(
          id,
          u.name,
          slug,
          email,
          rewriteGhostUrls(u.profile_image) || null,
          u.bio || null,
          u.website || null,
          u.created_at || now,
          u.updated_at || now
        );
        if (u.id !== undefined) userIdMap.set(String(u.id), id);
        stats.usersImported++;
      }
    }

    // 3. Import Posts & Pages
    const postIdMap = new Map();
    const findPostBySlug = db.prepare('SELECT id FROM posts WHERE slug = ?');
    const upsertPost = db.prepare(`
      INSERT INTO posts (
        id, uuid, title, slug, html, markdown, feature_image, feature_image_alt,
        feature_image_caption, featured, type, status, custom_excerpt,
        meta_title, meta_description, codeinjection_head, codeinjection_foot,
        reading_time, created_at, updated_at, published_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(slug) DO UPDATE SET
        title = excluded.title,
        html = excluded.html,
        markdown = CASE WHEN excluded.markdown != '' THEN excluded.markdown ELSE posts.markdown END,
        feature_image = excluded.feature_image,
        feature_image_alt = excluded.feature_image_alt,
        feature_image_caption = excluded.feature_image_caption,
        featured = excluded.featured,
        type = excluded.type,
        status = excluded.status,
        custom_excerpt = excluded.custom_excerpt,
        meta_title = excluded.meta_title,
        meta_description = excluded.meta_description,
        codeinjection_head = excluded.codeinjection_head,
        codeinjection_foot = excluded.codeinjection_foot,
        reading_time = excluded.reading_time,
        updated_at = excluded.updated_at,
        published_at = excluded.published_at
    `);

    for (const p of posts) {
      if (!p || !p.title) {
        stats.skipped++;
        continue;
      }
      const pm = p.id !== undefined ? (metaByPostId[p.id] || metaByPostId[String(p.id)] || {}) : {};
      const slug = p.slug || slugify(p.title);
      const existing = findPostBySlug.get(slug);
      const id = existing ? existing.id : (p.id ? String(p.id) : crypto.randomUUID());

      let html = rewriteGhostUrls(p.html || '');
      let markdown = rewriteGhostUrls(p.markdown || '');

      if (!html && p.lexical) {
        html = lexicalToHtml(p.lexical);
      } else if (!html && p.mobiledoc) {
        html = mobiledocToHtml(p.mobiledoc);
      } else if (!html && markdown) {
        html = marked.parse(markdown);
      }

      const type = p.type === 'page' || p.page === 1 || p.page === true ? 'page' : 'post';
      const status = ['published', 'draft', 'scheduled'].includes(p.status) ? p.status : 'draft';
      const featureImage = rewriteGhostUrls(p.feature_image || p.image || '') || null;
      const readingTime = computeReadingTime(html);

      upsertPost.run(
        id,
        p.uuid || crypto.randomUUID(),
        p.title,
        slug,
        html,
        markdown,
        featureImage,
        pm.feature_image_alt || p.feature_image_alt || null,
        pm.feature_image_caption || p.feature_image_caption || null,
        p.featured ? 1 : 0,
        type,
        status,
        p.custom_excerpt || null,
        pm.meta_title || p.meta_title || null,
        pm.meta_description || p.meta_description || null,
        rewriteGhostUrls(p.codeinjection_head) || null,
        rewriteGhostUrls(p.codeinjection_foot) || null,
        readingTime,
        p.created_at || now,
        p.updated_at || now,
        p.published_at || (status === 'published' ? (p.created_at || now) : null)
      );

      if (p.id !== undefined) postIdMap.set(String(p.id), id);
      if (type === 'page') stats.pagesImported++;
      else stats.postsImported++;
    }

    // 4. Link Posts <-> Tags
    const insertPostTag = db.prepare('INSERT OR IGNORE INTO posts_tags (post_id, tag_id, sort_order) VALUES (?, ?, ?)');
    for (const pt of postsTags) {
      const pid = postIdMap.get(String(pt.post_id));
      const tid = tagIdMap.get(String(pt.tag_id));
      if (pid && tid) {
        insertPostTag.run(pid, tid, pt.sort_order || 0);
      }
    }

    // 5. Link Posts <-> Authors
    const insertPostAuthor = db.prepare('INSERT OR IGNORE INTO posts_authors (post_id, author_id, sort_order) VALUES (?, ?, ?)');
    for (const pa of postsAuthors) {
      const pid = postIdMap.get(String(pa.post_id));
      const aid = userIdMap.get(String(pa.author_id));
      if (pid && aid) {
        insertPostAuthor.run(pid, aid, pa.sort_order || 0);
      }
    }

    // Fallback for Ghost v2 author_id directly on post
    for (const p of posts) {
      if (p.author_id !== undefined && p.id !== undefined) {
        const pid = postIdMap.get(String(p.id));
        const aid = userIdMap.get(String(p.author_id));
        if (pid && aid) {
          insertPostAuthor.run(pid, aid, 0);
        }
      }
    }

    // 6. Import Settings (optional)
    if (importSettings && settings.length > 0) {
      const allowedKeys = new Set([
        'title', 'description', 'logo', 'cover_image', 'lang',
        'navigation', 'codeinjection_head', 'codeinjection_foot'
      ]);
      const toUpdate = {};
      for (const s of settings) {
        if (!s || !allowedKeys.has(s.key) || s.value == null) continue;
        if (s.key === 'logo' || s.key === 'cover_image' || s.key === 'codeinjection_head' || s.key === 'codeinjection_foot') {
          toUpdate[s.key] = rewriteGhostUrls(String(s.value));
        } else if (s.key === 'navigation') {
          try {
            const nav = typeof s.value === 'string' ? JSON.parse(s.value) : s.value;
            if (Array.isArray(nav)) toUpdate.navigation = nav;
          } catch { /* ignore */ }
        } else {
          toUpdate[s.key] = String(s.value);
        }
        stats.settingsImported++;
      }
      if (Object.keys(toUpdate).length > 0) {
        updateSettings(toUpdate);
      }
    }
  });

  tx();
  return stats;
}

function importGhostImagesZip(zipBuffer, uploadsDir) {
  const zip = new AdmZip(zipBuffer);
  const entries = zip.getEntries();
  const imagesBase = path.join(uploadsDir, 'content', 'images');
  fs.mkdirSync(imagesBase, { recursive: true });

  const allowedExt = new Set(['.jpg', '.jpeg', '.png', '.gif', '.webp', '.svg', '.avif', '.ico']);
  let imagesExtracted = 0;
  let jsonFound = null;

  for (const entry of entries) {
    if (entry.isDirectory) continue;
    const entryName = entry.entryName.replace(/\\/g, '/');
    if (entryName.includes('..') || entryName.startsWith('/')) continue;

    // Also detect if a Ghost JSON export is inside the zip!
    if (entryName.toLowerCase().endsWith('.json') && !entryName.includes('__MACOSX')) {
      try {
        const parsed = JSON.parse(entry.getData().toString('utf8'));
        if ((Array.isArray(parsed.db) && parsed.db[0]?.data) || parsed.data?.posts) {
          jsonFound = parsed;
        }
      } catch { /* not a ghost json */ }
      continue;
    }

    const ext = path.extname(entryName).toLowerCase();
    if (!allowedExt.has(ext) || entryName.includes('__MACOSX')) continue;

    // Normalize path relative to content/images/
    let relPath = entryName;
    const marker = 'content/images/';
    const idx = relPath.indexOf(marker);
    if (idx !== -1) {
      relPath = relPath.slice(idx + marker.length);
    } else if (relPath.startsWith('images/')) {
      relPath = relPath.slice('images/'.length);
    }

    const destPath = path.resolve(imagesBase, relPath);
    if (!destPath.startsWith(path.resolve(imagesBase))) continue;

    fs.mkdirSync(path.dirname(destPath), { recursive: true });
    fs.writeFileSync(destPath, entry.getData());
    imagesExtracted++;
  }

  return { imagesExtracted, jsonFound };
}

function exportGhostJson() {
  const posts = db.prepare('SELECT * FROM posts ORDER BY created_at ASC').all();
  const tags = db.prepare('SELECT * FROM tags ORDER BY name ASC').all();
  const users = db.prepare('SELECT id, name, slug, email, profile_image, bio, website, created_at, updated_at FROM users').all();
  const postsTags = db.prepare('SELECT * FROM posts_tags').all();
  const postsAuthors = db.prepare('SELECT * FROM posts_authors').all();
  const settingsObj = getAllSettings();

  const settings = Object.entries(settingsObj).map(([key, value]) => ({
    key,
    value: typeof value === 'object' ? JSON.stringify(value) : String(value ?? '')
  }));

  return {
    db: [
      {
        meta: {
          exported_on: Date.now(),
          version: '5.100.0'
        },
        data: {
          posts: posts.map(p => ({
            id: p.id,
            uuid: p.uuid,
            title: p.title,
            slug: p.slug,
            html: p.html,
            feature_image: p.feature_image,
            featured: p.featured ? 1 : 0,
            type: p.type,
            status: p.status,
            custom_excerpt: p.custom_excerpt,
            meta_title: p.meta_title,
            meta_description: p.meta_description,
            codeinjection_head: p.codeinjection_head,
            codeinjection_foot: p.codeinjection_foot,
            created_at: p.created_at,
            updated_at: p.updated_at,
            published_at: p.published_at
          })),
          tags,
          users,
          posts_tags: postsTags,
          posts_authors: postsAuthors,
          settings
        }
      }
    ]
  };
}

module.exports = {
  importGhostJson,
  importGhostImagesZip,
  exportGhostJson,
  rewriteGhostUrls
};
