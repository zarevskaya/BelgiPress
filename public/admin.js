const root = document.getElementById('adminRoot');
const toastContainer = document.getElementById('toastContainer');

let currentUser = null;
let currentView = 'dashboard';
let editingPostId = null;
let activeEditor = null;
let activeSaveKeyHandler = null;
let activeBeforeUnloadHandler = null;
let editorIsDirty = false;
let allTags = [];
let allAuthors = [];

function esc(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatDate(iso) {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
  } catch {
    return '—';
  }
}

function statusBadgeHtml(status) {
  if (status === 'published') return '<span class="badge badge-success">Publié</span>';
  if (status === 'scheduled') return '<span class="badge badge-accent">Programmé</span>';
  return '<span class="badge badge-warning">Brouillon</span>';
}

function toDatetimeLocal(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function getMediaKind(m) {
  const mime = String(m.mime_type || '').toLowerCase();
  const ref = String(m.path || m.filename || '').toLowerCase();
  if (mime.startsWith('video/') || /\.(mp4|webm|mov|m4v|ogv)(?:$|\?)/i.test(ref)) return 'video';
  if (mime.startsWith('image/') || /\.(png|jpe?g|gif|webp|avif|svg|ico)(?:$|\?)/i.test(ref)) return 'image';
  return 'file';
}

function renderMediaThumb(m, interactive = false) {
  const kind = getMediaKind(m);
  const label = esc(m.original_name || m.filename || '');
  if (kind === 'video') {
    return `
      <div class="media-thumb-wrap is-video"${interactive ? ` data-preview-video="${esc(m.path)}" data-preview-title="${label}" title="Cliquer pour prévisualiser la vidéo"` : ''}>
        <video src="${esc(m.path)}#t=0.5" muted playsinline preload="metadata"></video>
        <span class="media-badge">VIDÉO</span>
        <span class="media-play-pill" aria-hidden="true">▶</span>
      </div>
    `;
  }
  if (kind === 'file') {
    const ext = (String(m.filename || m.path || '').split('.').pop() || 'FICHIER').toUpperCase().slice(0, 7);
    return `
      <div class="media-thumb-wrap is-file">
        <span class="media-file-icon" aria-hidden="true">📄</span>
        <span class="media-badge">${esc(ext)}</span>
      </div>
    `;
  }
  return `<img src="${esc(m.path)}" alt="${label}" loading="lazy">`;
}

function uploadMediaWithProgress(file, onProgress, onAbortRef) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const fd = new FormData();
    fd.append('file', file);
    xhr.open('POST', '/api/admin/media/upload', true);
    xhr.withCredentials = true;
    if (typeof onAbortRef === 'function') {
      onAbortRef(() => xhr.abort());
    }
    xhr.upload.addEventListener('progress', (e) => {
      if (typeof onProgress === 'function' && e.lengthComputable) {
        onProgress({
          loaded: e.loaded,
          total: e.total,
          percent: Math.min(100, Math.round((e.loaded / e.total) * 100))
        });
      }
    });
    xhr.addEventListener('load', () => {
      let data = {};
      try { data = JSON.parse(xhr.responseText || '{}'); } catch {}
      if (xhr.status >= 200 && xhr.status < 300 && data.url) {
        resolve(data.url);
      } else {
        reject(new Error(data.error || `Erreur serveur (${xhr.status})`));
      }
    });
    xhr.addEventListener('error', () => reject(new Error('Erreur réseau lors du téléversement.')));
    xhr.addEventListener('abort', () => reject(new Error('Téléversement annulé.')));
    xhr.send(fd);
  });
}

function openVideoPreviewModal(url, title) {
  document.querySelectorAll('.gp-video-preview-modal').forEach(el => {
    const v = el.querySelector('video');
    if (v) { v.pause(); v.removeAttribute('src'); v.load(); }
    el.remove();
  });
  const backdrop = document.createElement('div');
  backdrop.className = 'gp-modal-backdrop gp-video-preview-modal';
  backdrop.style.cssText = 'position:fixed;inset:0;z-index:2100;background:rgba(0,0,0,0.78);backdrop-filter:blur(6px);display:flex;align-items:center;justify-content:center;padding:20px;';
  backdrop.innerHTML = `
    <div class="card" style="width:min(880px,94vw);max-height:90vh;display:flex;flex-direction:column;gap:12px;padding:18px;margin:0;box-shadow:0 24px 64px rgba(0,0,0,0.6);">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;">
        <h3 style="margin:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:15px;">${esc(title || 'Aperçu vidéo')}</h3>
        <button type="button" class="btn btn-sm" id="vpClose">✕</button>
      </div>
      <video src="${esc(url)}" controls autoplay playsinline style="width:100%;max-height:72vh;border-radius:8px;background:#000;display:block;"></video>
    </div>
  `;
  document.body.appendChild(backdrop);
  const close = () => {
    const v = backdrop.querySelector('video');
    if (v) { v.pause(); v.removeAttribute('src'); v.load(); }
    document.removeEventListener('keydown', onKey);
    backdrop.remove();
  };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  backdrop.addEventListener('click', (e) => { if (e.target === backdrop) close(); });
  backdrop.querySelector('#vpClose').onclick = close;
}

function openMediaPicker(onSelect) {
  const backdrop = document.createElement('div');
  backdrop.className = 'gp-modal-backdrop';
  backdrop.style.cssText = 'position:fixed;inset:0;z-index:2000;background:rgba(0,0,0,0.68);backdrop-filter:blur(4px);display:flex;align-items:center;justify-content:center;padding:20px;';
  backdrop.innerHTML = `
    <div class="card" style="width:min(820px,100%);max-height:85vh;display:flex;flex-direction:column;gap:14px;overflow:hidden;padding:20px;">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;">
        <strong style="font-size:16px;">Choisir dans la médiathèque</strong>
        <button type="button" class="btn btn-ghost btn-sm" id="mpClose">×</button>
      </div>
      <div style="display:flex;gap:8px;">
        <input type="search" id="mpSearch" class="input" placeholder="Rechercher un fichier..." style="flex:1;">
      </div>
      <div id="mpGrid" style="overflow-y:auto;flex:1;min-height:220px;"><p class="muted">Chargement...</p></div>
      <div id="mpPager" style="display:flex;justify-content:space-between;align-items:center;font-size:13px;"></div>
    </div>
  `;
  document.body.appendChild(backdrop);

  const close = () => backdrop.remove();
  backdrop.addEventListener('click', (e) => { if (e.target === backdrop) close(); });
  backdrop.querySelector('#mpClose').onclick = close;

  let page = 1;
  let timer = null;
  async function load() {
    const q = backdrop.querySelector('#mpSearch').value.trim();
    const grid = backdrop.querySelector('#mpGrid');
    const pager = backdrop.querySelector('#mpPager');
    try {
      const res = await api(`/api/admin/media?limit=36&page=${page}&q=${encodeURIComponent(q)}`);
      const items = res.media || [];
      const pag = res.pagination || { page: 1, pages: 1, total: items.length };
      if (!items.length) {
        grid.innerHTML = '<p class="muted" style="text-align:center;padding:32px;">Aucun média trouvé.</p>';
      } else {
        grid.innerHTML = `<div class="media-grid">${items.map(m => `
          <button type="button" class="media-item" data-pick-url="${esc(m.path)}" style="cursor:pointer;text-align:left;padding:0;background:var(--surface);border:1px solid var(--border);">
            ${renderMediaThumb(m, false)}
            <div class="media-item-meta">
              <strong style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px;">${esc(m.original_name || m.filename)}</strong>
            </div>
          </button>
        `).join('')}</div>`;
        grid.querySelectorAll('[data-pick-url]').forEach(btn => {
          btn.onclick = () => {
            onSelect(btn.dataset.pickUrl);
            close();
          };
        });
      }
      pager.innerHTML = `
        <span class="muted">${pag.total} fichier(s) · Page ${pag.page}/${pag.pages}</span>
        <div style="display:flex;gap:6px;">
          <button type="button" class="btn btn-sm" id="mpPrev" ${pag.page <= 1 ? 'disabled' : ''}>← Préc.</button>
          <button type="button" class="btn btn-sm" id="mpNext" ${pag.page >= pag.pages ? 'disabled' : ''}>Suiv. →</button>
        </div>
      `;
      pager.querySelector('#mpPrev').onclick = () => { if (page > 1) { page--; load(); } };
      pager.querySelector('#mpNext').onclick = () => { if (page < pag.pages) { page++; load(); } };
    } catch (err) {
      grid.innerHTML = `<p style="color:var(--danger);">${esc(err.message)}</p>`;
    }
  }
  backdrop.querySelector('#mpSearch').addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(() => { page = 1; load(); }, 220);
  });
  load();
}

async function copyTextToClipboard(text) {
  if (navigator.clipboard && window.isSecureContext) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.cssText = 'position:fixed;top:-9999px;left:-9999px;opacity:0;';
  document.body.appendChild(ta);
  ta.focus();
  ta.select();
  ta.setSelectionRange(0, text.length);
  const ok = document.execCommand('copy');
  ta.remove();
  if (!ok) throw new Error('Copy failed');
}

function showToast(message, type = 'success') {
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = message;
  toastContainer.innerHTML = '';
  toastContainer.appendChild(el);
  setTimeout(() => el.remove(), 4200);
}

async function api(url, opts = {}) {
  const isFormData = opts.body instanceof FormData;
  const headers = isFormData ? {} : { 'Content-Type': 'application/json' };
  const res = await fetch(url, {
    credentials: 'same-origin',
    ...opts,
    headers: { ...headers, ...(opts.headers || {}) }
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Erreur HTTP ${res.status}`);
  return data;
}

// ==================== LOGIN ====================

function renderLogin(twoFaChallenge = null) {
  root.innerHTML = `
    <div class="login-wrap">
      <div class="card login-card">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:18px;">
          <div>
            <h1 style="margin:0;font-size:22px;">BelgiPress</h1>
            <p class="muted" style="margin:4px 0 0;font-size:13.5px;">${twoFaChallenge ? 'Vérification à deux facteurs (2FA)' : 'Connexion à l\'administration'}</p>
          </div>
          <button type="button" class="btn btn-ghost btn-icon" data-theme-toggle onclick="window.GPTheme.toggle()"></button>
        </div>
        ${twoFaChallenge ? `
          <form id="twoFaForm" class="form-grid">
            <p class="muted" style="margin:0;font-size:13.5px;">Entrez le code à 6 chiffres de votre application d'authentification (ou un code de récupération).</p>
            <div class="form-group">
              <label for="twoFaCode">Code 2FA</label>
              <input type="text" id="twoFaCode" class="input" required autocomplete="one-time-code" placeholder="123456 ou XXXX-XXXX" style="font-family:var(--mono);font-size:18px;letter-spacing:0.14em;text-align:center;">
            </div>
            <button type="submit" class="btn btn-primary" style="width:100%;">Vérifier et se connecter</button>
            <button type="button" class="btn btn-ghost" id="backToLoginBtn" style="width:100%;">← Retour</button>
          </form>
        ` : `
          <form id="loginForm" class="form-grid">
            <div class="form-group">
              <label for="loginEmail">Adresse email</label>
              <input type="email" id="loginEmail" class="input" required placeholder="admin@belgipress.local" value="admin@belgipress.local">
            </div>
            <div class="form-group">
              <label for="loginPassword">Mot de passe</label>
              <input type="password" id="loginPassword" class="input" required placeholder="••••••••">
            </div>
            <button type="submit" class="btn btn-primary" style="width:100%;">Se connecter</button>
            <a href="/" class="btn btn-ghost" style="width:100%;">← Retour au site public</a>
          </form>
        `}
      </div>
    </div>
  `;
  window.GPTheme.apply();

  if (twoFaChallenge) {
    const codeInput = document.getElementById('twoFaCode');
    setTimeout(() => codeInput?.focus(), 30);
    document.getElementById('backToLoginBtn').onclick = () => renderLogin(null);
    document.getElementById('twoFaForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const data = await api('/api/auth/login/2fa', {
          method: 'POST',
          body: JSON.stringify({ challengeToken: twoFaChallenge, code: codeInput.value })
        });
        currentUser = data.user;
        if (data.usedRecoveryCode) {
          showToast('Connecté avec un code de récupération (usage unique consommé).');
        }
        renderShell();
        navigate('dashboard');
      } catch (err) {
        showToast(err.message, 'error');
        codeInput.select();
      }
    });
    return;
  }

  document.getElementById('loginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const email = document.getElementById('loginEmail').value;
      const password = document.getElementById('loginPassword').value;
      const data = await api('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password })
      });
      if (data.requires2FA && data.challengeToken) {
        renderLogin(data.challengeToken);
        return;
      }
      currentUser = data.user;
      renderShell();
      navigate('dashboard');
    } catch (err) {
      showToast(err.message, 'error');
    }
  });
}

// ==================== ADMIN SHELL ====================

function renderShell() {
  root.innerHTML = `
    <div class="admin-shell">
      <aside class="admin-sidebar">
        <div class="admin-brand">
          <strong>BelgiPress</strong>
          <button type="button" class="btn btn-ghost btn-icon" data-theme-toggle onclick="window.GPTheme.toggle()"></button>
        </div>
        <button class="admin-nav-btn" data-nav="dashboard">Tableau de bord</button>
        <button class="admin-nav-btn" data-nav="stats">Statistiques</button>
        <button class="admin-nav-btn" data-nav="posts">Articles</button>
        <button class="admin-nav-btn" data-nav="pages">Pages</button>
        <button class="admin-nav-btn" data-nav="tags">Tags</button>
        <button class="admin-nav-btn" data-nav="authors">Auteurs</button>
        <button class="admin-nav-btn" data-nav="media">Médias</button>
        <button class="admin-nav-btn" data-nav="redirects">Redirections</button>
        <button class="admin-nav-btn" data-nav="import">Import / Export & Backup</button>
        <button class="admin-nav-btn" data-nav="settings">Paramètres</button>

        <div class="admin-sidebar-footer">
          <a href="/" class="btn btn-sm" target="_blank" rel="noopener">Voir le site ↗</a>
          <button class="btn btn-ghost btn-sm" id="logoutBtn" style="justify-content:flex-start;">Déconnexion (${esc(currentUser?.name || 'Admin')})</button>
          <a href="https://github.com/zarevskaya/BelgiPress" target="_blank" rel="noopener noreferrer" style="padding:4px 8px;color:inherit;text-decoration:none;">BelgiPress v1.3.0</a>
        </div>
      </aside>
      <main class="admin-main" id="adminMain"></main>
    </div>
  `;
  window.GPTheme.apply();

  document.querySelectorAll('[data-nav]').forEach(btn => {
    btn.addEventListener('click', () => navigate(btn.dataset.nav));
  });
  document.getElementById('logoutBtn').addEventListener('click', async () => {
    await api('/api/auth/logout', { method: 'POST' });
    currentUser = null;
    renderLogin();
  });
}

function setActiveNav(view) {
  document.querySelectorAll('[data-nav]').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.nav === view);
  });
}

if ('scrollRestoration' in history) {
  history.scrollRestoration = 'manual';
}

let adminScrollReady = false;
let isRestoringAdminScroll = false;
let adminScrollRestoreCancel = null;

function adminScrollKey(view = currentView) {
  return `belgipress.admin.scroll.${view || 'dashboard'}`;
}

function saveAdminScroll() {
  if (!adminScrollReady || isRestoringAdminScroll || !currentView) return;
  try {
    const y = Math.round(window.scrollY || document.documentElement.scrollTop || 0);
    sessionStorage.setItem(adminScrollKey(currentView), String(y));
    sessionStorage.setItem('belgipress.admin.scroll', String(y));
  } catch {}
}

function cancelAdminScrollRestore() {
  if (adminScrollRestoreCancel) {
    adminScrollRestoreCancel();
    adminScrollRestoreCancel = null;
  }
  isRestoringAdminScroll = false;
}

function restoreAdminScroll(view) {
  cancelAdminScrollRestore();
  let savedY = 0;
  try {
    savedY = parseInt(
      sessionStorage.getItem(adminScrollKey(view)) ||
      sessionStorage.getItem('belgipress.admin.scroll') ||
      '0',
      10
    ) || 0;
  } catch { savedY = 0; }
  if (savedY <= 0) {
    adminScrollReady = true;
    return;
  }

  isRestoringAdminScroll = true;
  const startedAt = Date.now();
  const stopOnUserInput = () => {
    cancelAdminScrollRestore();
    adminScrollReady = true;
  };
  const stopOnScrollKey = (e) => {
    if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '].includes(e.key)) {
      stopOnUserInput();
    }
  };
  window.addEventListener('wheel', stopOnUserInput, { passive: true, once: true });
  window.addEventListener('touchstart', stopOnUserInput, { passive: true, once: true });
  window.addEventListener('pointerdown', stopOnUserInput, { passive: true, once: true });
  window.addEventListener('keydown', stopOnScrollKey);

  const apply = () => {
    if (!isRestoringAdminScroll) return;
    window.scrollTo({ top: savedY, behavior: 'instant' });
    if (Date.now() - startedAt >= 1500) {
      cancelAdminScrollRestore();
      adminScrollReady = true;
    }
  };

  let ro = null;
  if (typeof ResizeObserver !== 'undefined') {
    ro = new ResizeObserver(() => apply());
    ro.observe(document.body);
  }
  const onMediaLoad = () => apply();
  document.addEventListener('load', onMediaLoad, true);
  const timers = [0, 50, 140, 320, 650, 1100, 1500].map(ms => setTimeout(apply, ms));

  adminScrollRestoreCancel = () => {
    timers.forEach(clearTimeout);
    if (ro) ro.disconnect();
    document.removeEventListener('load', onMediaLoad, true);
    window.removeEventListener('wheel', stopOnUserInput);
    window.removeEventListener('touchstart', stopOnUserInput);
    window.removeEventListener('pointerdown', stopOnUserInput);
    window.removeEventListener('keydown', stopOnScrollKey);
  };
  requestAnimationFrame(apply);
}

async function navigate(view, param = null, { restoreScroll = false } = {}) {
  if (currentView === 'editor' && editorIsDirty) {
    if (!confirm('Vous avez des modifications non enregistrées. Quitter l\'éditeur ?')) {
      return;
    }
  }
  if (!restoreScroll) saveAdminScroll();
  cancelAdminScrollRestore();
  adminScrollReady = false;
  editorIsDirty = false;
  if (activeBeforeUnloadHandler) {
    window.removeEventListener('beforeunload', activeBeforeUnloadHandler);
    activeBeforeUnloadHandler = null;
  }
  if (activeEditor) {
    activeEditor.destroy();
    activeEditor = null;
  }
  if (activeSaveKeyHandler) {
    document.removeEventListener('keydown', activeSaveKeyHandler);
    activeSaveKeyHandler = null;
  }
  currentView = view;
  try {
    sessionStorage.setItem('belgipress.admin.view', JSON.stringify({ view, param }));
  } catch {}
  setActiveNav(view === 'editor' ? 'posts' : view);
  const main = document.getElementById('adminMain');
  main.innerHTML = '<p class="muted">Chargement...</p>';

  try {
    if (view === 'dashboard') await renderDashboard(main);
    else if (view === 'stats') await renderStats(main);
    else if (view === 'posts') await renderPostsList(main, 'post');
    else if (view === 'pages') await renderPostsList(main, 'page');
    else if (view === 'editor') await renderEditor(main, param || {});
    else if (view === 'tags') await renderTags(main);
    else if (view === 'authors') await renderAuthors(main);
    else if (view === 'media') await renderMedia(main);
    else if (view === 'redirects') await renderRedirects(main);
    else if (view === 'import') await renderImportGhost(main);
    else if (view === 'settings') await renderSettings(main);
  } catch (err) {
    main.innerHTML = `<div class="card"><p style="color:var(--danger);">${esc(err.message)}</p></div>`;
  }

  if (restoreScroll) {
    restoreAdminScroll(view);
  } else {
    window.scrollTo({ top: 0, behavior: 'instant' });
    adminScrollReady = true;
  }
}

// ==================== STATISTIQUES ====================

async function renderStats(main) {
  let activeDays = '30';
  let searchQ = '';
  let sortBy = 'total'; // 'period' | 'total' | 'date'
  let data = null;

  main.innerHTML = `
    <div class="admin-topbar">
      <div>
        <h1>Statistiques de lecture</h1>
        <p class="muted" style="margin:2px 0 0;font-size:13px;">Compteur interne respectueux de la vie privée (sans cookies ni stockage d'IP).</p>
      </div>
      <div class="gp-mode-switch" id="statsPeriodSwitch">
        <button type="button" class="btn btn-sm btn-ghost" data-days="7">7 jours</button>
        <button type="button" class="btn btn-sm btn-primary" data-days="30">30 jours</button>
        <button type="button" class="btn btn-sm btn-ghost" data-days="90">90 jours</button>
        <button type="button" class="btn btn-sm btn-ghost" data-days="all">Tout</button>
      </div>
    </div>
    <div id="statsBody"><p class="muted">Chargement des statistiques...</p></div>
  `;

  function buildChartSvg(daily) {
    if (!daily?.length) return '<p class="muted">Aucune donnée quotidienne pour le moment.</p>';
    const w = 780, h = 190, padL = 36, padR = 14, padT = 16, padB = 28;
    const innerW = w - padL - padR;
    const innerH = h - padT - padB;
    const maxV = Math.max(1, ...daily.map(d => d.views));
    const step = innerW / daily.length;
    const barW = Math.max(3, Math.min(26, step * 0.68));
    const labelEvery = Math.max(1, Math.ceil(daily.length / 8));

    const yTicks = [0, Math.ceil(maxV / 2), maxV];
    const gridLines = yTicks.map(v => {
      const y = padT + innerH - (v / maxV) * innerH;
      return `
        <line x1="${padL}" y1="${y.toFixed(1)}" x2="${w - padR}" y2="${y.toFixed(1)}" stroke="currentColor" stroke-opacity="0.09" stroke-dasharray="3 3"/>
        <text x="${padL - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" fill="currentColor" fill-opacity="0.45" font-size="10">${v}</text>
      `;
    }).join('');

    const bars = daily.map((d, i) => {
      const bh = d.views > 0 ? Math.max(3, (d.views / maxV) * innerH) : 1.5;
      const x = padL + i * step + (step - barW) / 2;
      const y = padT + innerH - bh;
      const shortDate = d.day.slice(5).split('-').reverse().join('/');
      const showLbl = i === 0 || i === daily.length - 1 || i % labelEvery === 0;
      return `
        <g class="stats-bar-group">
          <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${bh.toFixed(1)}" rx="${Math.min(4, barW / 2).toFixed(1)}" fill="var(--accent)" fill-opacity="${d.views > 0 ? '0.82' : '0.16'}">
            <title>${shortDate} (${d.day}) : ${d.views} lecture${d.views > 1 ? 's' : ''}</title>
          </rect>
          ${showLbl ? `<text x="${(x + barW / 2).toFixed(1)}" y="${h - 8}" text-anchor="middle" fill="currentColor" fill-opacity="0.5" font-size="10">${shortDate}</text>` : ''}
        </g>
      `;
    }).join('');

    return `
      <div class="stats-chart-wrap">
        <svg viewBox="0 0 ${w} ${h}" class="stats-chart-svg" role="img" aria-label="Lectures quotidiennes">
          ${gridLines}
          ${bars}
        </svg>
      </div>
    `;
  }

  function renderPostsTable() {
    const host = document.getElementById('statsPostsTable');
    if (!host || !data) return;
    const q = searchQ.trim().toLowerCase();
    let list = (data.posts || []).filter(p => !q || p.title.toLowerCase().includes(q) || p.slug.toLowerCase().includes(q));
    list = [...list].sort((a, b) => {
      if (sortBy === 'period') return (b.period_views - a.period_views) || (b.views - a.views);
      if (sortBy === 'date') return String(b.published_at || '').localeCompare(String(a.published_at || ''));
      return (b.views - a.views) || (b.period_views - a.period_views);
    });
    const maxVal = Math.max(1, ...list.map(p => sortBy === 'period' ? p.period_views : p.views));
    const shown = list.slice(0, 100);
    const periodLabel = activeDays === 'all' ? '90j' : `${activeDays}j`;

    if (!shown.length) {
      host.innerHTML = '<p class="muted" style="padding:12px 0;">Aucun article trouvé.</p>';
      return;
    }

    host.innerHTML = `
      <div class="table-wrap">
        <table class="table">
          <thead>
            <tr>
              <th style="width:40px;">#</th>
              <th>Article</th>
              <th style="width:110px;">Sur ${periodLabel}</th>
              <th style="width:170px;">Total lectures</th>
              <th style="width:120px;">Publié le</th>
              <th style="width:130px;"></th>
            </tr>
          </thead>
          <tbody>
            ${shown.map((p, i) => {
              const val = sortBy === 'period' ? p.period_views : p.views;
              const pct = Math.round((val / maxVal) * 100);
              return `
                <tr>
                  <td class="muted" style="font-family:var(--mono);font-size:12px;">${i + 1}</td>
                  <td>
                    <strong>${esc(p.title)}</strong>
                    <div class="muted" style="font-size:12px;">/${esc(p.slug)}/</div>
                  </td>
                  <td style="font-family:var(--mono);font-weight:600;color:${p.period_views > 0 ? 'var(--accent)' : 'var(--text-faint)'};">${p.period_views}</td>
                  <td>
                    <div class="stats-bar-cell">
                      <span style="font-family:var(--mono);font-weight:700;min-width:34px;">${p.views}</span>
                      <div class="stats-mini-track"><div class="stats-mini-fill" style="width:${pct}%;"></div></div>
                    </div>
                  </td>
                  <td class="muted" style="font-size:12.5px;">${formatDate(p.published_at)}</td>
                  <td style="text-align:right;white-space:nowrap;">
                    <a href="/${esc(p.slug)}/" target="_blank" rel="noopener" class="btn btn-ghost btn-sm">Voir ↗</a>
                    <button type="button" class="btn btn-sm" data-stats-edit="${esc(p.id)}">Éditer</button>
                  </td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
      ${list.length > 100 ? `<p class="muted" style="margin:10px 0 0;font-size:12.5px;">Affichage des 100 premiers sur ${list.length} articles (utilisez la recherche pour filtrer).</p>` : ''}
    `;
    host.querySelectorAll('[data-stats-edit]').forEach(btn => {
      btn.addEventListener('click', () => navigate('editor', { id: btn.dataset.statsEdit }));
    });
  }

  async function loadAndRender() {
    const body = document.getElementById('statsBody');
    if (!body) return;
    data = await api(`/api/admin/stats?days=${encodeURIComponent(activeDays)}`);
    const s = data.summary || {};
    const periodLabel = activeDays === 'all' ? '90 derniers jours' : `${activeDays} derniers jours`;

    body.innerHTML = `
      <div class="stats-grid" style="margin-bottom:20px;">
        <div class="stat-card">
          <div class="stat-label">Lectures totales</div>
          <div class="stat-value">${s.totalViews || 0}</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">Sur ${periodLabel}</div>
          <div class="stat-value" style="color:var(--accent);">${s.periodViews || 0}</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">Aujourd'hui</div>
          <div class="stat-value">${s.todayViews || 0}</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">Moyenne / article</div>
          <div class="stat-value">${s.avgViews || 0}</div>
          <div class="muted" style="font-size:12px;margin-top:4px;">${s.postsWithViews || 0} / ${s.publishedPosts || 0} articles lus</div>
        </div>
      </div>

      <div class="card" style="margin-bottom:20px;">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:10px;flex-wrap:wrap;">
          <h2 style="margin:0;font-size:17px;">Lectures par jour (${periodLabel})</h2>
          <span class="muted" style="font-size:12.5px;">Survolez une barre pour le détail du jour</span>
        </div>
        ${buildChartSvg(data.daily)}
      </div>

      <div class="card" style="margin-bottom:20px;">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:14px;flex-wrap:wrap;">
          <h2 style="margin:0;font-size:17px;">Classement des articles</h2>
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
            <input type="search" id="statsSearchInput" class="input" style="width:230px;height:34px;" placeholder="Filtrer un article..." value="${esc(searchQ)}">
            <select id="statsSortSelect" class="select" style="height:34px;width:auto;">
              <option value="total" ${sortBy === 'total' ? 'selected' : ''}>Tri : Total des lectures</option>
              <option value="period" ${sortBy === 'period' ? 'selected' : ''}>Tri : Lectures période</option>
              <option value="date" ${sortBy === 'date' ? 'selected' : ''}>Tri : Plus récents</option>
            </select>
          </div>
        </div>
        <div id="statsPostsTable"></div>
      </div>

      <div class="form-row-2">
        <div class="card">
          <h2 style="margin:0 0 12px;font-size:16px;">Top Tags les plus lus</h2>
          ${(data.topTags || []).length ? `
            <div style="display:flex;flex-direction:column;gap:10px;">
              ${data.topTags.map(t => `
                <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;">
                  <span><strong>${esc(t.name)}</strong> <span class="muted" style="font-size:12px;">(${t.posts} art.)</span></span>
                  <span style="font-family:var(--mono);font-weight:700;">${t.views}</span>
                </div>
              `).join('')}
            </div>
          ` : '<p class="muted" style="margin:0;font-size:13.5px;">Aucune lecture enregistrée par tag pour le moment.</p>'}
        </div>

        <div class="card">
          <h2 style="margin:0 0 12px;font-size:16px;">Top Séries / Guides</h2>
          ${(data.topSeries || []).length ? `
            <div style="display:flex;flex-direction:column;gap:10px;">
              ${data.topSeries.map(ser => `
                <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;">
                  <a href="/series/${esc(ser.slug)}/" target="_blank" rel="noopener" style="text-decoration:none;color:var(--text);">
                    <strong>${esc(ser.title)}</strong> <span class="muted" style="font-size:12px;">(${ser.posts} parties)</span>
                  </a>
                  <span style="font-family:var(--mono);font-weight:700;">${ser.views}</span>
                </div>
              `).join('')}
            </div>
          ` : '<p class="muted" style="margin:0;font-size:13.5px;">Aucune série configurée.</p>'}
        </div>
      </div>
    `;

    document.getElementById('statsSearchInput')?.addEventListener('input', (e) => {
      searchQ = e.target.value;
      renderPostsTable();
    });
    document.getElementById('statsSortSelect')?.addEventListener('change', (e) => {
      sortBy = e.target.value;
      renderPostsTable();
    });
    renderPostsTable();
  }

  document.getElementById('statsPeriodSwitch').querySelectorAll('[data-days]').forEach(btn => {
    btn.addEventListener('click', () => {
      activeDays = btn.dataset.days;
      document.getElementById('statsPeriodSwitch').querySelectorAll('[data-days]').forEach(b => {
        b.classList.toggle('btn-primary', b === btn);
        b.classList.toggle('btn-ghost', b !== btn);
      });
      loadAndRender();
    });
  });

  await loadAndRender();
}

// ==================== DASHBOARD ====================

async function renderDashboard(main) {
  const { counts, recentPosts, topPosts = [] } = await api('/api/admin/stats');
  main.innerHTML = `
    <div class="admin-topbar">
      <h1>Tableau de bord</h1>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button class="btn" id="dashImportBtn">Importer Ghost (.json)</button>
        <button class="btn btn-primary" id="dashNewPostBtn">+ Nouvel article</button>
      </div>
    </div>

    <div class="stats-grid">
      <div class="stat-card"><div class="label">Articles publiés</div><div class="value">${counts.publishedPosts}</div></div>
      <div class="stat-card"><div class="label">Brouillons</div><div class="value">${counts.draftPosts}</div></div>
      ${counts.scheduledPosts ? `<div class="stat-card"><div class="label">Programmés</div><div class="value">${counts.scheduledPosts}</div></div>` : ''}
      <div class="stat-card"><div class="label">Vues totales</div><div class="value">${Number(counts.totalViews || 0).toLocaleString('fr-FR')}</div></div>
      <div class="stat-card"><div class="label">Pages</div><div class="value">${counts.pages}</div></div>
      <div class="stat-card"><div class="label">Tags</div><div class="value">${counts.tags}</div></div>
      <div class="stat-card"><div class="label">Médias</div><div class="value">${counts.media}</div></div>
    </div>

    ${topPosts.length ? `
      <div class="card" style="margin-bottom:18px;">
        <h2 style="margin:0 0 14px;font-size:17px;">Articles les plus lus</h2>
        <div class="table-wrap">
          <table class="table">
            <thead><tr><th>Titre</th><th>Vues</th><th>Publié le</th><th></th></tr></thead>
            <tbody>
              ${topPosts.map(p => `
                <tr>
                  <td><a href="/${esc(p.slug)}/" target="_blank" rel="noopener"><strong>${esc(p.title)}</strong></a></td>
                  <td><strong>${Number(p.views || 0).toLocaleString('fr-FR')}</strong></td>
                  <td class="muted">${formatDate(p.published_at)}</td>
                  <td style="text-align:right;"><button class="btn btn-sm" data-edit="${esc(p.id)}">Éditer</button></td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    ` : ''}

    <div class="card">
      <h2 style="margin:0 0 14px;font-size:17px;">Contenus récents</h2>
      ${recentPosts.length ? `
        <div class="table-wrap">
          <table class="table">
            <thead><tr><th>Titre</th><th>Type</th><th>Statut</th><th>Modifié le</th><th></th></tr></thead>
            <tbody>
              ${recentPosts.map(p => `
                <tr>
                  <td><strong>${esc(p.title)}</strong></td>
                  <td><span class="badge badge-neutral">${p.type === 'page' ? 'Page' : 'Article'}</span></td>
                  <td>${statusBadgeHtml(p.status)}</td>
                  <td class="muted">${formatDate(p.updated_at)}</td>
                  <td style="text-align:right;"><button class="btn btn-sm" data-edit="${esc(p.id)}">Éditer</button></td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      ` : '<p class="muted">Aucun contenu pour le moment. Cliquez sur « Importer Ghost (.json) » pour migrer votre blog.</p>'}
    </div>
  `;

  document.getElementById('dashImportBtn').onclick = () => navigate('import');
  document.getElementById('dashNewPostBtn').onclick = () => navigate('editor', { type: 'post' });
  main.querySelectorAll('[data-edit]').forEach(btn => {
    btn.onclick = () => navigate('editor', { id: btn.dataset.edit });
  });
}

// ==================== POSTS / PAGES LIST ====================

async function renderPostsList(main, type) {
  const label = type === 'page' ? 'Pages' : 'Articles';
  const singular = type === 'page' ? 'Nouvelle page' : 'Nouvel article';
  const [{ posts }, tagsRes] = await Promise.all([
    api(`/api/admin/posts?type=${type}`),
    api('/api/admin/tags')
  ]);
  const listTags = tagsRes.tags || [];

  main.innerHTML = `
    <div class="admin-topbar">
      <h1>${label} (${posts.length})</h1>
      <button class="btn btn-primary" id="newItemBtn">+ ${singular}</button>
    </div>

    <div class="card">
      <div style="display:flex;gap:10px;margin-bottom:16px;flex-wrap:wrap;">
        <input type="search" id="filterQ" class="input" style="max-width:260px;" placeholder="Filtrer par titre ou slug...">
        <select id="filterStatus" class="select" style="max-width:175px;">
          <option value="">Tous les statuts</option>
          <option value="published">Publiés</option>
          <option value="draft">Brouillons</option>
          <option value="scheduled">Programmés</option>
          ${type === 'post' ? '<option value="featured">★ À la une (Carrousel)</option>' : ''}
        </select>
        ${type === 'post' && listTags.length ? `
          <select id="filterTag" class="select" style="max-width:185px;">
            <option value="">Tous les tags</option>
            ${listTags.map(t => `<option value="${esc(t.id)}">${esc(t.name)} (${t.post_count || 0})</option>`).join('')}
          </select>
        ` : ''}
        <select id="sortPosts" class="select" style="max-width:210px;">
          <option value="updated_desc">Tri : Modifiés récemment</option>
          <option value="published_desc">Tri : Publiés récemment</option>
          <option value="published_asc">Tri : Plus anciens</option>
          <option value="title_asc">Tri : Titre (A → Z)</option>
          <option value="title_desc">Tri : Titre (Z → A)</option>
          ${type === 'post' ? '<option value="views_desc">Tri : Plus vus</option>' : ''}
        </select>
      </div>
      <div id="bulkBar" class="hidden" style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:10px 12px;margin-bottom:14px;border-radius:var(--radius-sm);background:var(--bg-elevated);border:1px solid var(--border-strong);">
        <strong id="bulkCount" style="font-size:13px;margin-right:4px;">0 sélectionné(s)</strong>
        <button type="button" class="btn btn-sm" data-bulk="publish">Publier</button>
        <button type="button" class="btn btn-sm" data-bulk="draft">Passer en brouillon</button>
        ${type === 'post' && listTags.length ? `
          <select id="bulkTagSelect" class="select" style="max-width:165px;padding:4px 8px;font-size:12.5px;">
            <option value="">+ Tag...</option>
            ${listTags.map(t => `<option value="${esc(t.id)}">${esc(t.name)}</option>`).join('')}
          </select>
          <button type="button" class="btn btn-sm" data-bulk="add_tag">Appliquer tag</button>
        ` : ''}
        <button type="button" class="btn btn-danger btn-sm" data-bulk="delete">Supprimer</button>
      </div>
      <div class="table-wrap">
        <table class="table">
          <thead><tr><th style="width:34px;"><input type="checkbox" id="bulkSelectAll" title="Tout sélectionner"></th>${type === 'post' ? '<th style="width:42px;text-align:center;" title="Mettre en avant (Carrousel)">★</th>' : ''}<th>Titre</th><th>Statut</th><th>Tags</th><th>Date</th><th style="text-align:right;">Actions</th></tr></thead>
          <tbody id="postsTbody"></tbody>
        </table>
      </div>
    </div>
  `;

  document.getElementById('newItemBtn').onclick = () => navigate('editor', { type });
  const selectedIds = new Set();
  const bulkBar = document.getElementById('bulkBar');
  const bulkCountEl = document.getElementById('bulkCount');
  const updateBulkBar = () => {
    const n = selectedIds.size;
    bulkBar.classList.toggle('hidden', n === 0);
    bulkCountEl.textContent = `${n} sélectionné${n > 1 ? 's' : ''}`;
  };

  bulkBar.querySelectorAll('[data-bulk]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const action = btn.dataset.bulk;
      const ids = Array.from(selectedIds);
      if (!ids.length) return;
      const tagId = document.getElementById('bulkTagSelect')?.value || '';
      if (action === 'add_tag' && !tagId) return showToast('Choisissez un tag à appliquer.', 'error');
      if (action === 'delete' && !confirm(`Supprimer définitivement ${ids.length} élément(s) ?`)) return;
      try {
        const res = await api('/api/admin/posts/bulk', {
          method: 'POST',
          body: JSON.stringify({ action, ids, tagId })
        });
        showToast(`Action appliquée (${res.affected} élément(s)).`);
        renderPostsList(main, type);
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });

  document.getElementById('bulkSelectAll').addEventListener('change', (e) => {
    const checked = e.target.checked;
    document.querySelectorAll('.bulk-row-check').forEach(cb => {
      cb.checked = checked;
      if (checked) selectedIds.add(cb.value);
      else selectedIds.delete(cb.value);
    });
    updateBulkBar();
  });

  function renderRows() {
    const q = document.getElementById('filterQ').value.toLowerCase().trim();
    const st = document.getElementById('filterStatus').value;
    const tagId = document.getElementById('filterTag')?.value || '';
    const sortBy = document.getElementById('sortPosts').value;

    const filtered = posts.filter(p => {
      if (st === 'featured') {
        if (!p.featured) return false;
      } else if (st && p.status !== st) {
        return false;
      }
      if (tagId && !(p.tags || []).some(t => t.id === tagId)) return false;
      if (q && !p.title.toLowerCase().includes(q) && !p.slug.toLowerCase().includes(q)) return false;
      return true;
    });

    const dateVal = (d) => (d ? new Date(d).getTime() || 0 : 0);
    filtered.sort((a, b) => {
      if (sortBy === 'published_desc') return dateVal(b.published_at || b.created_at) - dateVal(a.published_at || a.created_at);
      if (sortBy === 'published_asc') return dateVal(a.published_at || a.created_at) - dateVal(b.published_at || b.created_at);
      if (sortBy === 'title_asc') return String(a.title || '').localeCompare(String(b.title || ''), 'fr', { sensitivity: 'base' });
      if (sortBy === 'title_desc') return String(b.title || '').localeCompare(String(a.title || ''), 'fr', { sensitivity: 'base' });
      if (sortBy === 'views_desc') return Number(b.views || 0) - Number(a.views || 0);
      return dateVal(b.updated_at || b.created_at) - dateVal(a.updated_at || a.created_at);
    });

    const tbody = document.getElementById('postsTbody');
    if (!filtered.length) {
      tbody.innerHTML = `<tr><td colspan="${type === 'post' ? 7 : 6}" class="muted" style="text-align:center;padding:28px;">Aucun élément trouvé.</td></tr>`;
      return;
    }
    tbody.innerHTML = filtered.map(p => `
      <tr>
        <td><input type="checkbox" class="bulk-row-check" value="${esc(p.id)}" ${selectedIds.has(p.id) ? 'checked' : ''}></td>
        ${type === 'post' ? `
          <td style="text-align:center;">
            <button type="button" class="star-btn ${p.featured ? 'is-featured' : ''}" data-toggle-feat="${esc(p.id)}" title="${p.featured ? 'Retirer de la une (Carrousel)' : 'Mettre à la une (Carrousel)'}">
              ${p.featured ? '★' : '☆'}
            </button>
          </td>
        ` : ''}
        <td>
          <strong>${esc(p.title)}</strong>
          <div class="muted" style="font-size:12px;">/${esc(p.slug)}/${type === 'post' && p.views ? ` · ${Number(p.views).toLocaleString('fr-FR')} vue${p.views > 1 ? 's' : ''}` : ''}</div>
        </td>
        <td>${statusBadgeHtml(p.status)}</td>
        <td>${(p.tags || []).map(t => `<span class="badge badge-neutral" style="margin-right:4px;">${esc(t.name)}</span>`).join('')}</td>
        <td class="muted">${formatDate(p.published_at || p.updated_at)}</td>
        <td style="text-align:right;white-space:nowrap;">
          ${p.status === 'published' ? `<a href="/${esc(p.slug)}/" target="_blank" class="btn btn-ghost btn-sm">Voir ↗</a>` : ''}
          <button class="btn btn-sm" data-edit="${esc(p.id)}">Éditer</button>
          <button class="btn btn-ghost btn-sm" data-dup="${esc(p.id)}" title="Dupliquer en brouillon">Dupl.</button>
          <button class="btn btn-danger btn-sm" data-del="${esc(p.id)}">Suppr.</button>
        </td>
      </tr>
    `).join('');

    tbody.querySelectorAll('.bulk-row-check').forEach(cb => {
      cb.addEventListener('change', () => {
        if (cb.checked) selectedIds.add(cb.value);
        else selectedIds.delete(cb.value);
        updateBulkBar();
      });
    });

    tbody.querySelectorAll('[data-toggle-feat]').forEach(btn => {
      btn.onclick = async () => {
        const p = posts.find(x => x.id === btn.dataset.toggleFeat);
        if (!p) return;
        const nextVal = !p.featured;
        btn.disabled = true;
        try {
          await api(`/api/admin/posts/${p.id}`, {
            method: 'PUT',
            body: JSON.stringify({ featured: nextVal })
          });
          p.featured = nextVal;
          renderRows();
          showToast(nextVal ? 'Ajouté au carrousel (À la une) ★' : 'Retiré du carrousel.');
        } catch (err) {
          showToast(err.message, 'error');
        } finally {
          btn.disabled = false;
        }
      };
    });

    tbody.querySelectorAll('[data-edit]').forEach(btn => {
      btn.onclick = () => navigate('editor', { id: btn.dataset.edit });
    });
    tbody.querySelectorAll('[data-dup]').forEach(btn => {
      btn.onclick = async () => {
        btn.disabled = true;
        try {
          const res = await api(`/api/admin/posts/${btn.dataset.dup}/duplicate`, { method: 'POST' });
          showToast('Copie créée en brouillon.');
          navigate('editor', { id: res.post.id });
        } catch (err) {
          showToast(err.message, 'error');
          btn.disabled = false;
        }
      };
    });
    tbody.querySelectorAll('[data-del]').forEach(btn => {
      btn.onclick = async () => {
        if (!confirm('Supprimer définitivement cet élément ?')) return;
        try {
          await api(`/api/admin/posts/${btn.dataset.del}`, { method: 'DELETE' });
          showToast('Supprimé.');
          renderPostsList(main, type);
        } catch (err) {
          showToast(err.message, 'error');
        }
      };
    });
  }

  document.getElementById('filterQ').addEventListener('input', renderRows);
  document.getElementById('filterStatus').addEventListener('change', renderRows);
  document.getElementById('filterTag')?.addEventListener('change', renderRows);
  document.getElementById('sortPosts').addEventListener('change', renderRows);
  renderRows();
}

// ==================== POST EDITOR ====================

async function renderEditor(main, opts = {}) {
  const [tagsRes, authorsRes] = await Promise.all([
    api('/api/admin/tags'),
    api('/api/admin/authors')
  ]);
  allTags = tagsRes.tags || [];
  allAuthors = authorsRes.authors || [];

  let post = {
    id: null,
    title: '',
    slug: '',
    html: '',
    markdown: '',
    feature_image: '',
    custom_excerpt: '',
    type: opts.type || 'post',
    status: 'draft',
    featured: false,
    tags: [],
    authors: []
  };

  const [seriesRes, postRes] = await Promise.all([
    api('/api/admin/series').catch(() => ({ series: [] })),
    opts.id ? api(`/api/admin/posts/${opts.id}`) : Promise.resolve(null)
  ]);
  const existingSeries = seriesRes?.series || [];
  if (postRes?.post) post = postRes.post;

  let viewMode = 'visual';
  let drawerOpen = false;
  const selectedTagIds = new Set((post.tags || []).map(t => t.id));
  const draftStorageKey = `belgipress.draft.${post.id || 'new'}`;

  main.innerHTML = `
    <div class="gp-editor-topbar">
      <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;">
        <button class="btn btn-ghost btn-sm" id="backListBtn">← ${post.type === 'page' ? 'Pages' : 'Articles'}</button>
        <span class="badge ${post.status === 'published' ? 'badge-success' : (post.status === 'scheduled' ? 'badge-accent' : 'badge-warning')}" id="edStatusBadge">
          ${post.status === 'published' ? 'Publié' : (post.status === 'scheduled' ? 'Programmé' : 'Brouillon')}
        </span>
        <span class="muted" id="edWordCount" style="font-size:12.5px;"></span>
        <span class="muted" id="edDirtyHint" style="font-size:12px;"></span>
      </div>
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
        <div class="gp-mode-switch">
          <button type="button" class="btn btn-sm btn-primary" data-ed-mode="visual">Visuel</button>
          <button type="button" class="btn btn-sm btn-ghost" data-ed-mode="html">HTML</button>
        </div>
        <button type="button" class="btn btn-sm hidden" id="addAppTileBtn" title="Ajouter une application au catalogue">+ Application</button>
        <button type="button" class="btn btn-sm" id="previewPostBtn" title="Voir l'article tel qu'il sera publié">Prévisualiser ↗</button>
        <button type="button" class="btn btn-sm" id="toggleDrawerBtn" title="Paramètres de l'article">Paramètres</button>
        <button type="button" class="btn btn-sm" id="saveDraftBtn">Enregistrer</button>
        <button type="button" class="btn btn-primary btn-sm" id="publishBtn">${post.status === 'published' ? 'Mettre à jour' : 'Publier'}</button>
      </div>
    </div>

    <div id="draftRecoveryBanner" class="hidden" style="margin:0 auto 14px;max-width:780px;padding:12px 16px;border-radius:10px;background:var(--accent-soft);border:1px solid var(--border-strong);display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;">
      <span style="font-size:13.5px;">Un brouillon local non enregistré a été retrouvé pour cet article.</span>
      <div style="display:flex;gap:8px;">
        <button type="button" class="btn btn-primary btn-sm" id="restoreDraftBtn">Restaurer</button>
        <button type="button" class="btn btn-ghost btn-sm" id="discardDraftBtn">Ignorer</button>
      </div>
    </div>

    <div class="gp-workspace" id="gpWorkspace">
      <div class="gp-writing-sheet">
        <div class="gp-cover-zone ${post.feature_image ? 'has-image' : ''}" id="edCoverZone">
          ${post.feature_image
            ? `<img src="${esc(post.feature_image)}" alt="Couverture" id="edCoverPreview"><button type="button" class="btn btn-sm gp-cover-remove" id="edCoverRemove">Retirer l'image</button>`
            : `<label class="gp-cover-add" style="cursor:pointer;">+ Ajouter une image de couverture<input type="file" id="coverImgQuick" accept="image/*" class="hidden"></label>`
          }
        </div>

        <input type="text" id="edTitle" class="gp-title-input" placeholder="Titre de l'article..." value="${esc(post.title)}">

        <div id="visualEditorHost"></div>
        <textarea id="edHtml" class="textarea textarea-mono hidden" style="min-height:480px;" placeholder="<p>Contenu HTML...</p>">${esc(post.html)}</textarea>
      </div>

      <aside class="gp-settings-drawer hidden" id="edSettingsDrawer">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;">
          <strong style="font-size:15px;">Paramètres de l'article</strong>
          <button type="button" class="btn btn-ghost btn-sm" id="closeDrawerBtn">×</button>
        </div>
        <div class="form-grid">
          <div class="form-group">
            <label for="edSlug">Slug (URL)</label>
            <input type="text" id="edSlug" class="input" placeholder="genere-automatiquement" value="${esc(post.slug)}">
          </div>
          <div class="form-row-2">
            <div class="form-group">
              <label for="edType">Type</label>
              <select id="edType" class="select">
                <option value="post" ${post.type === 'post' ? 'selected' : ''}>Article</option>
                <option value="page" ${post.type === 'page' ? 'selected' : ''}>Page</option>
              </select>
            </div>
            <div class="form-group">
              <label for="edStatus">Statut</label>
              <select id="edStatus" class="select">
                <option value="draft" ${post.status === 'draft' ? 'selected' : ''}>Brouillon</option>
                <option value="published" ${post.status === 'published' ? 'selected' : ''}>Publié</option>
                <option value="scheduled" ${post.status === 'scheduled' ? 'selected' : ''}>Programmé</option>
              </select>
            </div>
          </div>

          <div class="form-group">
            <label for="edPublishedAt">Date de publication <span class="muted" style="font-weight:400;">(requise si Programmé)</span></label>
            <input type="datetime-local" id="edPublishedAt" class="input" value="${esc(toDatetimeLocal(post.published_at))}">
          </div>

          <label style="display:flex;align-items:center;gap:8px;font-size:14px;cursor:pointer;">
            <input type="checkbox" id="edFeatured" ${post.featured ? 'checked' : ''}>
            Mettre en avant (À la une)
          </label>

          <div style="border-top:1px solid var(--border);padding-top:12px;">
            <div style="font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;color:var(--text-faint);margin-bottom:8px;">Série d'articles</div>
            <div class="form-group">
              <label for="edSeriesTitle">Nom de la série <span class="muted" style="font-weight:400;">(ex. Guide QNAP)</span></label>
              <input type="text" id="edSeriesTitle" list="edSeriesList" class="input" value="${esc(post.series_title || '')}" placeholder="Laisser vide si hors série">
              <datalist id="edSeriesList">
                ${existingSeries.map(s => `<option value="${esc(s.series_title || s.series_slug)}"></option>`).join('')}
              </datalist>
            </div>
            <div class="form-group">
              <label for="edSeriesOrder">Numéro / Partie</label>
              <input type="number" id="edSeriesOrder" class="input" min="1" max="99" value="${post.series_order ? esc(String(post.series_order)) : ''}" placeholder="1, 2, 3…">
            </div>
          </div>

          <div class="form-group">
            <label for="edFeatureImg">Image de couverture (URL)</label>
            <input type="text" id="edFeatureImg" class="input" placeholder="/content/images/..." value="${esc(post.feature_image)}">
            <div style="display:flex;gap:6px;margin-top:8px;">
              <label class="btn btn-sm" style="flex:1;cursor:pointer;justify-content:center;">
                Téléverser
                <input type="file" id="coverImgUpload" accept="image/*" class="hidden">
              </label>
              <button type="button" class="btn btn-sm" id="openCoverMediaBtn" style="flex:1;">Médiathèque</button>
            </div>
          </div>

          <div class="form-row-2">
            <div class="form-group">
              <label for="edFeatureAlt">Texte alternatif (Alt)</label>
              <input type="text" id="edFeatureAlt" class="input" placeholder="Description de l'image" value="${esc(post.feature_image_alt)}">
            </div>
            <div class="form-group">
              <label for="edFeatureCaption">Légende de couverture</label>
              <input type="text" id="edFeatureCaption" class="input" placeholder="Crédit / légende" value="${esc(post.feature_image_caption)}">
            </div>
          </div>

          <div class="form-group">
            <label for="edExcerpt">Extrait personnalisé</label>
            <textarea id="edExcerpt" class="textarea" style="min-height:76px;" placeholder="Résumé court affiché sur la page d'accueil...">${esc(post.custom_excerpt)}</textarea>
          </div>

          <div style="padding-top:10px;border-top:1px solid var(--border);display:flex;flex-direction:column;gap:10px;">
            <strong style="font-size:13.5px;">SEO & Réseaux sociaux</strong>
            <div class="form-group">
              <label for="edMetaTitle" style="display:flex;justify-content:space-between;">
                <span>Meta titre</span>
                <span class="muted" id="metaTitleCount" style="font-size:11.5px;">${(post.meta_title || '').length}/60</span>
              </label>
              <input type="text" id="edMetaTitle" class="input" placeholder="Par défaut : titre de l'article" value="${esc(post.meta_title)}">
            </div>
            <div class="form-group">
              <label for="edMetaDesc" style="display:flex;justify-content:space-between;">
                <span>Meta description</span>
                <span class="muted" id="metaDescCount" style="font-size:11.5px;">${(post.meta_description || '').length}/160</span>
              </label>
              <textarea id="edMetaDesc" class="textarea" style="min-height:68px;" placeholder="Résumé pour Google & OpenGraph...">${esc(post.meta_description)}</textarea>
            </div>
          </div>

          <div class="form-group">
            <label>Tags</label>
            <div style="display:flex;flex-direction:column;gap:6px;max-height:180px;overflow-y:auto;padding:8px;border:1px solid var(--border);border-radius:var(--radius-sm);">
              ${allTags.length ? allTags.map(t => `
                <label style="display:flex;align-items:center;gap:8px;font-size:13.5px;margin:0;cursor:pointer;">
                  <input type="checkbox" class="edTagCheck" value="${esc(t.id)}" ${selectedTagIds.has(t.id) ? 'checked' : ''}>
                  ${esc(t.name)}
                </label>
              `).join('') : '<span class="muted" style="font-size:13px;">Aucun tag créé.</span>'}
            </div>
          </div>

          ${post.status === 'published' && post.slug ? `<a href="/${esc(post.slug)}/" target="_blank" class="btn btn-sm" style="width:100%;">Voir l'article en ligne ↗</a>` : ''}

          ${post.id ? `
            <div style="padding-top:10px;border-top:1px solid var(--border);display:flex;flex-direction:column;gap:8px;">
              <div style="display:flex;justify-content:space-between;align-items:center;">
                <strong style="font-size:13.5px;">Historique des révisions</strong>
                <button type="button" class="btn btn-ghost btn-sm" id="loadRevsBtn">Charger</button>
              </div>
              <div id="revisionsList" class="muted" style="font-size:12.5px;">Cliquez sur « Charger » pour voir les 10 dernières versions enregistrées.</div>
            </div>
          ` : ''}
        </div>
      </aside>
    </div>
  `;

  document.getElementById('backListBtn').onclick = () => navigate(post.type === 'page' ? 'pages' : 'posts');

  const drawerEl = document.getElementById('edSettingsDrawer');
  const workspaceEl = document.getElementById('gpWorkspace');
  const toggleDrawer = (force) => {
    drawerOpen = typeof force === 'boolean' ? force : !drawerOpen;
    drawerEl.classList.toggle('hidden', !drawerOpen);
    workspaceEl.classList.toggle('drawer-open', drawerOpen);
  };
  document.getElementById('toggleDrawerBtn').onclick = () => toggleDrawer();
  document.getElementById('closeDrawerBtn').onclick = () => toggleDrawer(false);

  async function uploadImageFile(file) {
    const fd = new FormData();
    fd.append('file', file);
    const res = await api('/api/admin/media/upload', { method: 'POST', body: fd });
    return res.url;
  }

  function updateCoverPreview(url) {
    document.getElementById('edFeatureImg').value = url || '';
    const zone = document.getElementById('edCoverZone');
    zone.classList.toggle('has-image', Boolean(url));
    if (url) {
      zone.innerHTML = `<img src="${esc(url)}" alt="Couverture" id="edCoverPreview"><button type="button" class="btn btn-sm gp-cover-remove" id="edCoverRemove">Retirer l'image</button>`;
      document.getElementById('edCoverRemove').onclick = () => updateCoverPreview('');
    } else {
      zone.innerHTML = `<label class="gp-cover-add" style="cursor:pointer;">+ Ajouter une image de couverture<input type="file" id="coverImgQuick" accept="image/*" class="hidden"></label>`;
      document.getElementById('coverImgQuick').addEventListener('change', onCoverSelect);
    }
  }

  async function onCoverSelect(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const url = await uploadImageFile(file);
      updateCoverPreview(url);
      showToast('Image de couverture téléversée.');
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  document.getElementById('coverImgUpload').addEventListener('change', onCoverSelect);
  document.getElementById('coverImgQuick')?.addEventListener('change', onCoverSelect);
  document.getElementById('edCoverRemove')?.addEventListener('click', () => { updateCoverPreview(''); markDirty(); });
  document.getElementById('openCoverMediaBtn').addEventListener('click', () => {
    openMediaPicker((url) => {
      updateCoverPreview(url);
      markDirty();
      showToast('Image de couverture sélectionnée.');
    });
  });

  // SEO character counters
  const metaTitleInput = document.getElementById('edMetaTitle');
  const metaDescInput = document.getElementById('edMetaDesc');
  metaTitleInput.addEventListener('input', () => {
    document.getElementById('metaTitleCount').textContent = `${metaTitleInput.value.length}/60`;
  });
  metaDescInput.addEventListener('input', () => {
    document.getElementById('metaDescCount').textContent = `${metaDescInput.value.length}/160`;
  });

  // Enter in title jumps straight to the first paragraph of the editor
  document.getElementById('edTitle').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (viewMode === 'visual' && activeEditor) activeEditor.focusStart();
      else document.getElementById('edHtml')?.focus();
    }
  });

  // Autosave (localStorage fallback + real server auto-save for drafts after 3s idle)
  const dirtyHintEl = document.getElementById('edDirtyHint');
  let draftSaveTimer = null;
  let serverAutosaveTimer = null;
  let isAutosaving = false;
  function markDirty() {
    editorIsDirty = true;
    if (dirtyHintEl) dirtyHintEl.textContent = '· Non enregistré';
    clearTimeout(draftSaveTimer);
    draftSaveTimer = setTimeout(() => {
      try {
        const snap = {
          title: document.getElementById('edTitle')?.value || '',
          html: viewMode === 'visual' ? (activeEditor?.getHtml() || '') : (document.getElementById('edHtml')?.value || ''),
          savedAt: Date.now()
        };
        localStorage.setItem(draftStorageKey, JSON.stringify(snap));
      } catch {}
    }, 800);

    clearTimeout(serverAutosaveTimer);
    const currentStatus = document.getElementById('edStatus')?.value || post.status;
    if (currentStatus === 'draft') {
      serverAutosaveTimer = setTimeout(async () => {
        if (!editorIsDirty || isAutosaving || currentView !== 'editor') return;
        const titleVal = (document.getElementById('edTitle')?.value || '').trim();
        if (!titleVal) return;
        isAutosaving = true;
        if (dirtyHintEl) dirtyHintEl.textContent = '· Enregistrement...';
        try {
          await save('draft', { silent: true });
          const hhmm = new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
          if (dirtyHintEl) dirtyHintEl.textContent = `· Enregistré auto à ${hhmm}`;
        } catch {
          if (dirtyHintEl) dirtyHintEl.textContent = '· Brouillon local';
        } finally {
          isAutosaving = false;
        }
      }, 3000);
    }
  }
  function clearDirty() {
    editorIsDirty = false;
    clearTimeout(draftSaveTimer);
    clearTimeout(serverAutosaveTimer);
    if (dirtyHintEl) dirtyHintEl.textContent = '';
    try { localStorage.removeItem(draftStorageKey); } catch {}
  }

  activeBeforeUnloadHandler = (e) => {
    if (!editorIsDirty) return;
    e.preventDefault();
    e.returnValue = '';
  };
  window.addEventListener('beforeunload', activeBeforeUnloadHandler);

  const wordCountEl = document.getElementById('edWordCount');
  let editorMounted = false;
  const updateStats = () => {
    const words = activeEditor ? activeEditor.getWordCount() : 0;
    const mins = Math.max(1, Math.ceil(words / 220));
    wordCountEl.textContent = `${words} mot${words > 1 ? 's' : ''} · ~${mins} min`;
    if (editorMounted) markDirty();
  };

  // Mount Ghost-style WYSIWYG Editor
  activeEditor = new window.BelgiPressEditor(document.getElementById('visualEditorHost'), {
    initialHtml: post.html || '',
    uploadImage: uploadImageFile,
    uploadFile: uploadMediaWithProgress,
    pickMedia: openMediaPicker,
    fetchBookmark: async (url) => api('/api/admin/bookmark-meta', { method: 'POST', body: JSON.stringify({ url }) }),
    onEditAppTile: (fig) => openAppTileModal(fig),
    onChange: updateStats,
    onToast: showToast
  });
  updateStats();
  editorMounted = true;

  // App Directory assistant (+ Application button & modal)
  const addAppTileBtn = document.getElementById('addAppTileBtn');
  const isAppDirPage = Boolean(activeEditor.canvas.querySelector('.gp-app-grid') || post.slug === 'applications');
  if (addAppTileBtn && isAppDirPage) {
    addAppTileBtn.classList.remove('hidden');
    addAppTileBtn.addEventListener('click', () => openAppTileModal(null));
  }

  let cachedArticlesForApps = null;
  async function openAppTileModal(existingFig = null) {
    if (viewMode !== 'visual') {
      showToast('Passez en mode Visuel pour gérer les tuiles d\'applications.', 'error');
      return;
    }
    const canvas = activeEditor.canvas;
    const h2List = Array.from(canvas.querySelectorAll('h2')).map(h => h.textContent.trim()).filter(Boolean);
    const curGrid = existingFig ? existingFig.closest('.gp-app-grid') : null;
    const curHeading = curGrid?.previousElementSibling?.tagName === 'H2' ? curGrid.previousElementSibling.textContent.trim() : (h2List[0] || '');
    const curName = existingFig ? (existingFig.querySelector('figcaption')?.textContent || existingFig.querySelector('img')?.alt || '').trim() : '';
    const curHref = existingFig ? (existingFig.querySelector('a')?.getAttribute('href') || '') : '';
    const curIcon = existingFig ? (existingFig.querySelector('img')?.getAttribute('src') || '') : '';

    if (!cachedArticlesForApps) {
      try {
        const res = await api('/api/admin/posts?type=post&limit=600');
        cachedArticlesForApps = (res.posts || []).filter(p => p.status === 'published');
      } catch {
        cachedArticlesForApps = [];
      }
    }

    const overlay = document.createElement('div');
    overlay.className = 'gp-modal-backdrop';
    overlay.innerHTML = `
      <div class="gp-modal" style="max-width:540px;">
        <div class="gp-modal-header">
          <h3>${existingFig ? 'Modifier l\'application' : 'Ajouter une application au catalogue'}</h3>
          <button type="button" class="btn btn-ghost btn-sm" id="appModalClose">✕</button>
        </div>
        <div class="gp-modal-body form-grid" style="gap:14px;">
          ${!existingFig ? `
          <div class="form-group">
            <label>Pré-remplir depuis un article publié (optionnel)</label>
            <select id="appArticlePick" class="select">
              <option value="">— Choisir un article pour remplir nom & lien —</option>
              ${cachedArticlesForApps.map(p => `<option value="/${esc(p.slug)}/" data-title="${esc(p.title)}">${esc(p.title)}</option>`).join('')}
            </select>
          </div>` : ''}
          <div class="form-row-2">
            <div class="form-group">
              <label for="appTileName">Nom de l'application</label>
              <input type="text" id="appTileName" class="input" value="${esc(curName)}" placeholder="ex. Dockage">
            </div>
            <div class="form-group">
              <label for="appTileHref">Lien vers l'article</label>
              <input type="text" id="appTileHref" class="input" value="${esc(curHref)}" placeholder="/installer-dockage-avec-docker/">
            </div>
          </div>
          <div class="form-group">
            <label for="appTileCat">Catégorie</label>
            <select id="appTileCat" class="select">
              ${h2List.map(c => `<option value="${esc(c)}" ${c === curHeading ? 'selected' : ''}>${esc(c)}</option>`).join('')}
              <option value="__new__">+ Créer une nouvelle catégorie…</option>
            </select>
            <input type="text" id="appTileNewCat" class="input hidden" style="margin-top:8px;" placeholder="Nom de la nouvelle catégorie">
          </div>
          <div class="form-group">
            <label>Icône de l'application</label>
            <div style="display:flex;gap:14px;align-items:center;">
              <div class="app-dir-icon" style="width:64px;height:64px;" id="appTilePreviewWrap">
                ${curIcon ? `<img src="${esc(curIcon)}" alt="" style="width:100%;height:100%;object-fit:contain;">` : '<span class="muted" style="font-size:11px;">Icône</span>'}
              </div>
              <div style="flex:1;display:flex;flex-direction:column;gap:8px;">
                <div style="display:flex;gap:6px;">
                  <input type="url" id="appTileGithub" class="input" placeholder="URL GitHub (optionnel, ex. https://github.com/…)" style="flex:1;">
                  <button type="button" class="btn btn-sm" id="appFetchIconBtn">🔍 Chercher</button>
                </div>
                <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
                  <label class="btn btn-sm gp-file-trigger" style="position:relative;overflow:hidden;">
                    <span>Téléverser…</span>
                    <input type="file" id="appUploadIconInput" accept="image/*" class="gp-file-overlay-input">
                  </label>
                  <button type="button" class="btn btn-sm btn-ghost" id="appPickMediaBtn">Médiathèque</button>
                  <span class="muted" id="appIconStatus" style="font-size:12px;"></span>
                </div>
              </div>
            </div>
            <input type="hidden" id="appTileIconUrl" value="${esc(curIcon)}">
          </div>
        </div>
        <div class="gp-modal-footer">
          <button type="button" class="btn btn-ghost btn-sm" id="appModalCancel">Annuler</button>
          <button type="button" class="btn btn-primary btn-sm" id="appModalSave">${existingFig ? 'Enregistrer' : 'Ajouter au catalogue'}</button>
        </div>
      </div>
    `;
    document.body.appendChild(overlay);
    const close = () => overlay.remove();
    overlay.querySelector('#appModalClose').onclick = close;
    overlay.querySelector('#appModalCancel').onclick = close;
    overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });

    const nameEl = overlay.querySelector('#appTileName');
    const hrefEl = overlay.querySelector('#appTileHref');
    const catEl = overlay.querySelector('#appTileCat');
    const newCatEl = overlay.querySelector('#appTileNewCat');
    const ghEl = overlay.querySelector('#appTileGithub');
    const iconUrlEl = overlay.querySelector('#appTileIconUrl');
    const previewWrap = overlay.querySelector('#appTilePreviewWrap');
    const statusEl = overlay.querySelector('#appIconStatus');

    const setPreview = (url) => {
      iconUrlEl.value = url || '';
      previewWrap.innerHTML = url ? `<img src="${esc(url)}" alt="" style="width:100%;height:100%;object-fit:contain;">` : '<span class="muted" style="font-size:11px;">Icône</span>';
    };

    const pickSel = overlay.querySelector('#appArticlePick');
    if (pickSel) {
      pickSel.addEventListener('change', () => {
        const opt = pickSel.options[pickSel.selectedIndex];
        if (!opt || !opt.value) return;
        hrefEl.value = opt.value;
        const cleanTitle = (opt.dataset.title || '')
          .replace(/^Installer\s+/i, '')
          .replace(/\s+avec\s+Docker$/i, '')
          .replace(/\s+sur\s+(Android|PC|Linux)$/i, '')
          .trim();
        nameEl.value = cleanTitle || opt.dataset.title || '';
      });
    }

    catEl.addEventListener('change', () => {
      newCatEl.classList.toggle('hidden', catEl.value !== '__new__');
      if (catEl.value === '__new__') newCatEl.focus();
    });

    overlay.querySelector('#appFetchIconBtn').addEventListener('click', async () => {
      const q = nameEl.value.trim();
      const gh = ghEl.value.trim();
      if (!q && !gh) {
        showToast('Indiquez un nom d\'application ou une URL GitHub.', 'error');
        return;
      }
      statusEl.textContent = 'Recherche…';
      try {
        const d = await api('/api/admin/fetch-app-icon', {
          method: 'POST',
          body: JSON.stringify({ query: q, githubUrl: gh })
        });
        setPreview(d.url);
        statusEl.textContent = `Trouvée (${d.source})`;
      } catch (err) {
        statusEl.textContent = '';
        showToast(err.message || 'Icône introuvable.', 'error');
      }
    });

    overlay.querySelector('#appUploadIconInput').addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      statusEl.textContent = 'Envoi…';
      try {
        const url = await uploadImageFile(file);
        setPreview(url);
        statusEl.textContent = 'Icône téléversée';
      } catch (err) {
        statusEl.textContent = '';
        showToast(err.message || 'Erreur upload', 'error');
      } finally {
        e.target.value = '';
      }
    });

    overlay.querySelector('#appPickMediaBtn').addEventListener('click', () => {
      openMediaPicker((url) => {
        setPreview(url);
        statusEl.textContent = 'Sélectionnée';
      });
    });

    overlay.querySelector('#appModalSave').addEventListener('click', () => {
      const name = nameEl.value.trim();
      const href = hrefEl.value.trim();
      const iconUrl = iconUrlEl.value.trim();
      const targetCat = catEl.value === '__new__' ? newCatEl.value.trim() : catEl.value;
      if (!name || !href || !iconUrl || !targetCat) {
        showToast('Veuillez renseigner le nom, le lien, la catégorie et l\'icône.', 'error');
        return;
      }

      // Find or create target category heading + grid
      let targetGrid = null;
      const headings = Array.from(canvas.querySelectorAll('h2'));
      const matchedH2 = headings.find(h => h.textContent.trim() === targetCat);
      if (matchedH2) {
        let next = matchedH2.nextElementSibling;
        if (next && (next.classList.contains('gp-app-grid') || next.classList.contains('kg-width-wide'))) {
          targetGrid = next;
        } else {
          targetGrid = document.createElement('div');
          targetGrid.className = 'kg-width-wide gp-app-grid';
          targetGrid.setAttribute('style', 'display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 20px;');
          matchedH2.after(targetGrid);
        }
      } else {
        const hr = document.createElement('hr');
        const h2 = document.createElement('h2');
        h2.id = targetCat.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
        h2.textContent = targetCat;
        targetGrid = document.createElement('div');
        targetGrid.className = 'kg-width-wide gp-app-grid';
        targetGrid.setAttribute('style', 'display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 20px;');
        canvas.appendChild(hr);
        canvas.appendChild(h2);
        canvas.appendChild(targetGrid);
      }

      if (existingFig) existingFig.remove();

      const fig = document.createElement('figure');
      fig.className = 'kg-card kg-image-card kg-card-hascaption';
      fig.innerHTML = `<a href="${esc(href)}"><img src="${esc(iconUrl)}" class="kg-image" alt="${esc(name)}" loading="lazy" width="200" height="200"></a><figcaption><span>${esc(name)}</span></figcaption>`;

      // Insert alphabetically inside targetGrid
      const siblings = Array.from(targetGrid.querySelectorAll(':scope > figure.kg-image-card'));
      const insertBeforeEl = siblings.find(s => {
        const sName = (s.querySelector('figcaption')?.textContent || '').trim();
        return sName.localeCompare(name, 'fr', { sensitivity: 'base' }) > 0;
      });
      if (insertBeforeEl) targetGrid.insertBefore(fig, insertBeforeEl);
      else targetGrid.appendChild(fig);

      activeEditor.hydrateAppGrids();
      markDirty();
      close();
      showToast(existingFig ? `« ${name} » mis à jour.` : `« ${name} » ajouté dans « ${targetCat} ».`, 'success');
    });
  }

  // Check for unsaved local draft recovery
  try {
    const rawDraft = localStorage.getItem(draftStorageKey);
    if (rawDraft) {
      const parsed = JSON.parse(rawDraft);
      const changed = parsed && ((parsed.title || '') !== (post.title || '') || (parsed.html || '') !== (post.html || ''));
      if (changed) {
        const banner = document.getElementById('draftRecoveryBanner');
        banner.classList.remove('hidden');
        document.getElementById('restoreDraftBtn').onclick = () => {
          document.getElementById('edTitle').value = parsed.title || '';
          activeEditor.setHtml(parsed.html || '');
          document.getElementById('edHtml').value = parsed.html || '';
          banner.classList.add('hidden');
          markDirty();
          showToast('Brouillon local restauré.');
        };
        document.getElementById('discardDraftBtn').onclick = () => {
          try { localStorage.removeItem(draftStorageKey); } catch {}
          banner.classList.add('hidden');
        };
      }
    }
  } catch {}

  ['edTitle', 'edHtml', 'edSlug', 'edType', 'edStatus', 'edPublishedAt', 'edFeatured', 'edSeriesTitle', 'edSeriesOrder', 'edFeatureImg', 'edFeatureAlt', 'edFeatureCaption', 'edExcerpt', 'edMetaTitle', 'edMetaDesc'].forEach(id => {
    document.getElementById(id)?.addEventListener('input', markDirty);
    document.getElementById(id)?.addEventListener('change', markDirty);
  });

  // Mode switch: Visual <-> HTML
  const visualHost = document.getElementById('visualEditorHost');
  const htmlEl = document.getElementById('edHtml');
  main.querySelectorAll('[data-ed-mode]').forEach(btn => {
    btn.onclick = () => {
      const next = btn.dataset.edMode;
      if (next === viewMode) return;
      main.querySelectorAll('[data-ed-mode]').forEach(b => {
        b.classList.toggle('btn-primary', b.dataset.edMode === next);
        b.classList.toggle('btn-ghost', b.dataset.edMode !== next);
      });
      if (next === 'html') {
        htmlEl.value = activeEditor.getHtml();
        visualHost.classList.add('hidden');
        htmlEl.classList.remove('hidden');
      } else {
        activeEditor.setHtml(htmlEl.value);
        htmlEl.classList.add('hidden');
        visualHost.classList.remove('hidden');
        updateStats();
      }
      viewMode = next;
    };
  });

  async function save(forceStatus = null, { silent = false } = {}) {
    const status = forceStatus || document.getElementById('edStatus').value;
    document.getElementById('edStatus').value = status;
    const finalHtml = viewMode === 'visual' ? activeEditor.getHtml() : htmlEl.value;
    htmlEl.value = finalHtml;

    const pubInputVal = document.getElementById('edPublishedAt').value;
    let publishedAt = post.published_at || null;
    if (pubInputVal) {
      const d = new Date(pubInputVal);
      if (!Number.isNaN(d.getTime())) publishedAt = d.toISOString();
    } else if (status === 'scheduled') {
      if (!silent) showToast('Choisissez une date de publication dans Paramètres pour programmer cet article.', 'error');
      return;
    }

    const tagIds = Array.from(document.querySelectorAll('.edTagCheck:checked')).map(c => c.value);
    const payload = {
      title: document.getElementById('edTitle').value,
      slug: document.getElementById('edSlug').value,
      type: document.getElementById('edType').value,
      status,
      published_at: publishedAt,
      featured: document.getElementById('edFeatured').checked,
      feature_image: document.getElementById('edFeatureImg').value,
      feature_image_alt: document.getElementById('edFeatureAlt').value,
      feature_image_caption: document.getElementById('edFeatureCaption').value,
      custom_excerpt: document.getElementById('edExcerpt').value,
      meta_title: document.getElementById('edMetaTitle').value,
      meta_description: document.getElementById('edMetaDesc').value,
      series_title: document.getElementById('edSeriesTitle')?.value || '',
      series_order: document.getElementById('edSeriesOrder')?.value || 0,
      html: finalHtml,
      contentMode: 'html',
      tagIds
    };
    try {
      const res = post.id
        ? await api(`/api/admin/posts/${post.id}`, { method: 'PUT', body: JSON.stringify(payload) })
        : await api('/api/admin/posts', { method: 'POST', body: JSON.stringify(payload) });
      post = res.post;
      clearDirty();
      document.getElementById('edSlug').value = post.slug;
      document.getElementById('edPublishedAt').value = toDatetimeLocal(post.published_at);
      const badge = document.getElementById('edStatusBadge');
      badge.className = `badge ${post.status === 'published' ? 'badge-success' : (post.status === 'scheduled' ? 'badge-accent' : 'badge-warning')}`;
      badge.textContent = post.status === 'published' ? 'Publié' : (post.status === 'scheduled' ? 'Programmé' : 'Brouillon');
      document.getElementById('publishBtn').textContent = post.status === 'published' ? 'Mettre à jour' : 'Publier';
      if (!silent) showToast(status === 'published' ? 'Article publié !' : (status === 'scheduled' ? 'Publication programmée !' : 'Enregistré.'));
    } catch (err) {
      if (!silent) showToast(err.message, 'error');
      throw err;
    }
  }

  document.getElementById('previewPostBtn').onclick = () => {
    const finalHtml = viewMode === 'visual' ? activeEditor.getHtml() : htmlEl.value;
    const selectedIds = new Set(Array.from(document.querySelectorAll('.edTagCheck:checked')).map(c => c.value));
    const selectedTags = allTags.filter(t => selectedIds.has(t.id));
    const words = activeEditor ? activeEditor.getWordCount() : 0;
    const previewPayload = {
      title: document.getElementById('edTitle').value.trim() || 'Sans titre',
      slug: document.getElementById('edSlug').value.trim() || 'apercu',
      type: document.getElementById('edType').value,
      status: document.getElementById('edStatus').value,
      feature_image: document.getElementById('edFeatureImg').value.trim() || null,
      feature_image_alt: document.getElementById('edFeatureAlt').value.trim() || null,
      feature_image_caption: document.getElementById('edFeatureCaption').value.trim() || null,
      html: finalHtml,
      tags: selectedTags,
      authors: post.authors?.length ? post.authors : [{ name: currentUser?.name || 'Administrateur' }],
      reading_time: Math.max(1, Math.ceil(words / 220)),
      published_at: post.published_at || new Date().toISOString()
    };
    try {
      localStorage.setItem('belgipress.preview', JSON.stringify(previewPayload));
      window.open('/preview', '_blank', 'noopener');
    } catch (err) {
      showToast('Impossible d\'ouvrir la prévisualisation.', 'error');
    }
  };

  document.getElementById('loadRevsBtn')?.addEventListener('click', async () => {
    const box = document.getElementById('revisionsList');
    if (!box || !post.id) return;
    box.innerHTML = 'Chargement...';
    try {
      const { revisions } = await api(`/api/admin/posts/${post.id}/revisions`);
      if (!revisions.length) {
        box.innerHTML = '<span class="muted">Aucune révision antérieure pour cet article.</span>';
        return;
      }
      box.innerHTML = revisions.map(r => `
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:6px 0;border-bottom:1px solid var(--border);">
          <div style="min-width:0;">
            <div style="font-size:12px;color:var(--text);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(r.title)}</div>
            <div class="muted" style="font-size:11px;">${new Date(r.created_at).toLocaleString('fr-FR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}</div>
          </div>
          <button type="button" class="btn btn-sm" data-restore-rev="${esc(r.id)}">Restaurer</button>
        </div>
      `).join('');
      box.querySelectorAll('[data-restore-rev]').forEach(btn => {
        btn.onclick = async () => {
          if (!confirm('Restaurer cette version ? La version actuelle sera sauvegardée dans l\'historique.')) return;
          try {
            const res = await api(`/api/admin/posts/${post.id}/revisions/${btn.dataset.restoreRev}/restore`, { method: 'POST' });
            post = res.post;
            document.getElementById('edTitle').value = post.title || '';
            document.getElementById('edExcerpt').value = post.custom_excerpt || '';
            activeEditor.setHtml(post.html || '');
            document.getElementById('edHtml').value = post.html || '';
            clearDirty();
            showToast('Révision restaurée !');
          } catch (err) {
            showToast(err.message, 'error');
          }
        };
      });
    } catch (err) {
      box.innerHTML = `<span style="color:var(--danger);">${esc(err.message)}</span>`;
    }
  });

  document.getElementById('saveDraftBtn').onclick = () => save(null);
  document.getElementById('publishBtn').onclick = () => save('published');

  activeSaveKeyHandler = (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      save(null);
    }
  };
  document.addEventListener('keydown', activeSaveKeyHandler);
}

// ==================== TAGS ====================

async function renderTags(main) {
  const { tags } = await api('/api/admin/tags');
  main.innerHTML = `
    <div class="admin-topbar">
      <h1>Tags (${tags.length})</h1>
    </div>
    <div class="editor-layout">
      <div class="card">
        <div class="table-wrap">
          <table class="table">
            <thead><tr><th>Nom</th><th>Couleur</th><th>Slug</th><th>Articles</th><th></th></tr></thead>
            <tbody>
              ${tags.length ? tags.map(t => `
                <tr>
                  <td><strong>${esc(t.name)}</strong></td>
                  <td>
                    <div style="display:flex;align-items:center;gap:6px;">
                      <input type="color" class="tag-color-pick" data-color-tag="${esc(t.id)}" value="${esc(t.accent_color || '#8b5cf6')}" title="Choisir la couleur du tag" style="width:28px;height:24px;padding:0;border:1px solid var(--border);border-radius:6px;background:transparent;cursor:pointer;">
                      <span class="muted" style="font-family:var(--mono);font-size:11.5px;">${esc(t.accent_color || 'défaut')}</span>
                    </div>
                  </td>
                  <td class="muted">${esc(t.slug)}</td>
                  <td>${t.post_count || 0}</td>
                  <td style="text-align:right;"><button class="btn btn-danger btn-sm" data-del-tag="${esc(t.id)}">Suppr.</button></td>
                </tr>
              `).join('') : '<tr><td colspan="5" class="muted" style="text-align:center;">Aucun tag.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <h2 style="margin:0 0 14px;font-size:17px;">Nouveau tag</h2>
        <form id="newTagForm" class="form-grid">
          <div class="form-group">
            <label for="tagName">Nom</label>
            <input type="text" id="tagName" class="input" required placeholder="Ex: Tutoriels">
          </div>
          <div class="form-group">
            <label for="tagSlug">Slug (optionnel)</label>
            <input type="text" id="tagSlug" class="input" placeholder="tutoriels">
          </div>
          <div class="form-group">
            <label for="tagColor">Couleur (optionnel)</label>
            <input type="color" id="tagColor" class="input" value="#00ff91" style="height:40px;padding:4px;cursor:pointer;">
          </div>
          <div class="form-group">
            <label for="tagDesc">Description</label>
            <textarea id="tagDesc" class="textarea" style="min-height:80px;"></textarea>
          </div>
          <button type="submit" class="btn btn-primary">Créer le tag</button>
        </form>
      </div>
    </div>
  `;

  document.getElementById('newTagForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await api('/api/admin/tags', {
        method: 'POST',
        body: JSON.stringify({
          name: document.getElementById('tagName').value,
          slug: document.getElementById('tagSlug').value,
          accent_color: document.getElementById('tagColor').value,
          description: document.getElementById('tagDesc').value
        })
      });
      showToast('Tag créé.');
      renderTags(main);
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  main.querySelectorAll('[data-color-tag]').forEach(inp => {
    inp.addEventListener('change', async () => {
      try {
        await api(`/api/admin/tags/${inp.dataset.colorTag}`, {
          method: 'PUT',
          body: JSON.stringify({ accent_color: inp.value })
        });
        showToast('Couleur du tag enregistrée.');
        renderTags(main);
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });

  main.querySelectorAll('[data-del-tag]').forEach(btn => {
    btn.onclick = async () => {
      if (!confirm('Supprimer ce tag ?')) return;
      await api(`/api/admin/tags/${btn.dataset.delTag}`, { method: 'DELETE' });
      showToast('Tag supprimé.');
      renderTags(main);
    };
  });
}

// ==================== AUTHORS ====================

async function renderAuthors(main) {
  const { authors } = await api('/api/admin/authors');
  main.innerHTML = `
    <div class="admin-topbar">
      <h1>Auteurs (${authors.length})</h1>
    </div>

    <div class="form-grid" style="max-width:860px;">
      ${authors.map(a => `
        <form class="card form-grid author-edit-form" data-author-id="${esc(a.id)}">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;">
            <div style="display:flex;align-items:center;gap:12px;">
              ${a.profile_image
                ? `<img src="${esc(a.profile_image)}" alt="${esc(a.name)}" style="width:42px;height:42px;border-radius:999px;object-fit:cover;border:1px solid var(--border-strong);">`
                : `<div class="author-bio-avatar" style="width:42px;height:42px;font-size:16px;">${esc((a.name || 'A')[0].toUpperCase())}</div>`}
              <div>
                <strong>${esc(a.name)}</strong>
                <div class="muted" style="font-size:12.5px;">${esc(a.email)} · ${a.post_count || 0} article(s)</div>
              </div>
            </div>
            <div style="display:flex;gap:8px;align-items:center;">
              <span class="badge badge-neutral">${esc(a.role || 'author')}</span>
              <a href="/author/${esc(a.slug)}/" target="_blank" rel="noopener" class="btn btn-ghost btn-sm">Page publique ↗</a>
            </div>
          </div>

          <div class="form-row-2">
            <div class="form-group">
              <label>Nom affiché</label>
              <input type="text" class="input" name="name" value="${esc(a.name)}" required>
            </div>
            <div class="form-group">
              <label>Slug (/author/slug/)</label>
              <input type="text" class="input" name="slug" value="${esc(a.slug)}" required>
            </div>
          </div>

          <div class="form-row-2">
            <div class="form-group">
              <label>Site web (optionnel)</label>
              <input type="url" class="input" name="website" value="${esc(a.website || '')}" placeholder="https://...">
            </div>
            <div class="form-group">
              <label>Avatar (URL)</label>
              <div style="display:flex;gap:6px;">
                <input type="text" class="input" name="profile_image" value="${esc(a.profile_image || '')}" placeholder="/content/images/..." style="flex:1;">
                <button type="button" class="btn btn-sm author-pick-avatar">Médiathèque</button>
              </div>
            </div>
          </div>

          <div class="form-group">
            <label>Biographie</label>
            <textarea class="textarea" name="bio" style="min-height:66px;" placeholder="Présentation courte de l'auteur...">${esc(a.bio || '')}</textarea>
          </div>

          <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              <button type="submit" class="btn btn-primary btn-sm">Enregistrer le profil</button>
              ${a.disabled ? '<span class="badge badge-warning">Accès désactivé</span>' : ''}
            </div>
            ${currentUser?.role === 'admin' && a.id !== currentUser?.id ? `
              <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                <button type="button" class="btn btn-sm author-toggle-btn" data-toggle-author-id="${esc(a.id)}" data-toggle-disabled="${a.disabled ? '0' : '1'}" data-toggle-name="${esc(a.name)}">
                  ${a.disabled ? 'Réactiver l\'accès' : 'Désactiver l\'accès'}
                </button>
                <button type="button" class="btn btn-danger btn-sm author-del-btn" data-del-author-id="${esc(a.id)}" data-del-author-name="${esc(a.name)}" data-del-author-email="${esc(a.email)}" data-del-author-posts="${a.post_count || 0}">
                  Supprimer ce compte
                </button>
              </div>
            ` : ''}
          </div>
        </form>
      `).join('')}
    </div>
  `;

  main.querySelectorAll('.author-toggle-btn').forEach(btn => {
    btn.onclick = async () => {
      const targetId = btn.dataset.toggleAuthorId;
      const disable = btn.dataset.toggleDisabled === '1';
      const name = btn.dataset.toggleName;
      if (disable && !confirm(`Désactiver l'accès de « ${name} » ? Son profil et ses articles resteront visibles, mais il ne pourra plus se connecter.`)) {
        return;
      }
      try {
        await api(`/api/admin/authors/${encodeURIComponent(targetId)}/status`, {
          method: 'POST',
          body: JSON.stringify({ disabled: disable })
        });
        showToast(disable ? `Accès désactivé pour « ${name} ».` : `Accès réactivé pour « ${name} ».`);
        renderAuthors(main);
      } catch (err) {
        showToast(err.message, 'error');
      }
    };
  });

  main.querySelectorAll('.author-del-btn').forEach(btn => {
    btn.onclick = () => {
      const targetId = btn.dataset.delAuthorId;
      const targetName = btn.dataset.delAuthorName;
      const targetEmail = btn.dataset.delAuthorEmail;
      const postCount = Number(btn.dataset.delAuthorPosts) || 0;
      const others = authors.filter(x => x.id !== targetId);

      const backdrop = document.createElement('div');
      backdrop.className = 'gp-modal-backdrop';
      backdrop.style.cssText = 'position:fixed;inset:0;z-index:2100;background:rgba(0,0,0,0.72);backdrop-filter:blur(5px);display:flex;align-items:center;justify-content:center;padding:20px;';
      backdrop.innerHTML = `
        <div class="card" style="width:min(480px,94vw);padding:22px;display:flex;flex-direction:column;gap:14px;">
          <h3 style="margin:0;font-size:17px;">Supprimer le compte « ${esc(targetName)} » ?</h3>
          <p class="muted" style="margin:0;font-size:13.5px;line-height:1.5;">
            L'accès de <strong>${esc(targetEmail)}</strong> sera immédiatement révoqué et toutes ses sessions actives seront fermées. Cette action est irréversible.
          </p>
          ${postCount > 0 ? `
            <div class="form-group" style="margin:0;">
              <label for="delAuthorReassign">Réattribuer ses ${postCount} article${postCount > 1 ? 's' : ''} à :</label>
              <select id="delAuthorReassign" class="select">
                ${others.map(o => `<option value="${esc(o.id)}" ${o.id === currentUser?.id ? 'selected' : ''}>${esc(o.name)} (${esc(o.email)})</option>`).join('')}
              </select>
            </div>
          ` : ''}
          <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:4px;">
            <button type="button" class="btn btn-sm" id="delAuthorCancel">Annuler</button>
            <button type="button" class="btn btn-danger btn-sm" id="delAuthorConfirm">Supprimer définitivement</button>
          </div>
        </div>
      `;
      document.body.appendChild(backdrop);
      const close = () => backdrop.remove();
      backdrop.addEventListener('click', (e) => { if (e.target === backdrop) close(); });
      backdrop.querySelector('#delAuthorCancel').onclick = close;
      backdrop.querySelector('#delAuthorConfirm').onclick = async () => {
        const reassignTo = backdrop.querySelector('#delAuthorReassign')?.value || currentUser?.id;
        try {
          await api(`/api/admin/authors/${encodeURIComponent(targetId)}`, {
            method: 'DELETE',
            body: JSON.stringify({ reassignTo })
          });
          close();
          showToast(`Compte « ${targetName} » supprimé.`);
          renderAuthors(main);
        } catch (err) {
          showToast(err.message, 'error');
        }
      };
    };
  });

  main.querySelectorAll('.author-pick-avatar').forEach(btn => {
    btn.onclick = () => {
      const form = btn.closest('form');
      openMediaPicker((url) => {
        form.querySelector('input[name="profile_image"]').value = url;
        showToast('Avatar sélectionné.');
      });
    };
  });

  main.querySelectorAll('.author-edit-form').forEach(form => {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const id = form.dataset.authorId;
      try {
        await api(`/api/admin/authors/${id}`, {
          method: 'PUT',
          body: JSON.stringify({
            name: form.querySelector('input[name="name"]').value,
            slug: form.querySelector('input[name="slug"]').value,
            website: form.querySelector('input[name="website"]').value,
            profile_image: form.querySelector('input[name="profile_image"]').value,
            bio: form.querySelector('textarea[name="bio"]').value
          })
        });
        showToast('Profil auteur mis à jour.');
        renderAuthors(main);
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });
}

// ==================== MEDIA ====================

async function renderMedia(main, state = { q: '', page: 1, kind: 'all' }) {
  const kindFilter = state.kind || 'all';
  const res = await api(`/api/admin/media?limit=48&page=${state.page}&q=${encodeURIComponent(state.q || '')}`);
  const allMedia = res.media || [];
  const media = kindFilter === 'all' ? allMedia : allMedia.filter(m => getMediaKind(m) === kindFilter);
  const pag = res.pagination || { page: 1, pages: 1, total: allMedia.length };

  main.innerHTML = `
    <div class="admin-topbar">
      <h1>Médias (${pag.total})</h1>
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
        <input type="search" id="mediaSearchInput" class="input" style="width:220px;" placeholder="Rechercher un média..." value="${esc(state.q || '')}">
        <button type="button" class="btn" id="scanOrphansBtn">Nettoyer les orphelins</button>
        <span class="btn btn-primary gp-file-trigger">
          + Téléverser (image, vidéo, fichier)
          <input type="file" id="mediaUploadInput" class="gp-file-overlay-input">
        </span>
      </div>
    </div>

    <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:14px;">
      ${[
        ['all', 'Tous'],
        ['image', 'Images'],
        ['video', 'Vidéos'],
        ['file', 'Fichiers']
      ].map(([k, label]) => `
        <button type="button" class="btn btn-sm ${kindFilter === k ? 'btn-primary' : ''}" data-media-kind="${k}">${label}</button>
      `).join('')}
    </div>

    <div id="mediaDropZone" class="gp-video-dropzone" style="margin-bottom:16px;padding:18px 16px;">
      <strong>Glissez-déposez un ou plusieurs fichiers ici (images, vidéos, PDF, ZIP, YAML…)</strong>
      <span class="muted" style="font-size:12px;">ou collez directement avec <code>Ctrl+V</code> — sans passer par la fenêtre du navigateur</span>
    </div>

    <div id="mediaUploadProgress" class="gp-upload-progress-card hidden" style="margin-top:0;margin-bottom:18px;"></div>
    <div id="orphanPanel" class="card hidden" style="margin-bottom:18px;"></div>

    <div class="card">
      ${media.length ? `
        <div class="media-grid">
          ${media.map(m => `
            <div class="media-item">
              ${renderMediaThumb(m, true)}
              <div class="media-item-meta">
                <strong style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(m.original_name || m.filename)}</strong>
                <div style="display:flex;gap:6px;">
                  <button class="btn btn-sm" style="flex:1;" data-copy="${esc(m.path)}">Copier URL</button>
                  <button class="btn btn-danger btn-sm" data-del-media="${esc(m.id)}">×</button>
                </div>
              </div>
            </div>
          `).join('')}
        </div>
        ${pag.pages > 1 ? `
          <div style="display:flex;justify-content:space-between;align-items:center;margin-top:18px;padding-top:14px;border-top:1px solid var(--border);font-size:13.5px;">
            <span class="muted">Page ${pag.page} sur ${pag.pages} (${pag.total} fichiers)</span>
            <div style="display:flex;gap:8px;">
              <button class="btn btn-sm" id="mediaPrevBtn" ${pag.page <= 1 ? 'disabled' : ''}>← Précédent</button>
              <button class="btn btn-sm" id="mediaNextBtn" ${pag.page >= pag.pages ? 'disabled' : ''}>Suivant →</button>
            </div>
          </div>
        ` : ''}
      ` : '<p class="muted" style="text-align:center;padding:32px;">Aucun média trouvé.</p>'}
    </div>
  `;

  let searchTimer = null;
  document.getElementById('mediaSearchInput').addEventListener('input', (e) => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => renderMedia(main, { q: e.target.value, page: 1 }), 250);
  });

  document.getElementById('scanOrphansBtn').addEventListener('click', async () => {
    const panel = document.getElementById('orphanPanel');
    panel.classList.remove('hidden');
    panel.innerHTML = '<p class="muted" style="margin:0;">Analyse du dossier <code>uploads/</code> en cours...</p>';
    try {
      const data = await api('/api/admin/media/orphans');
      const mb = (data.totalBytes / (1024 * 1024)).toFixed(2);
      if (!data.orphanCount) {
        panel.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center;"><span><strong>Aucun média orphelin détecté</strong> (${data.totalScanned} fichiers scannés).</span><button type="button" class="btn btn-ghost btn-sm" id="closeOrphanBtn">×</button></div>`;
        document.getElementById('closeOrphanBtn').onclick = () => panel.classList.add('hidden');
        return;
      }
      panel.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:12px;">
          <div>
            <strong>${data.orphanCount} fichier(s) orphelin(s) détecté(s)</strong>
            <span class="muted" style="font-size:13px;"> · ${mb} Mo récupérables sur ${data.totalScanned} fichiers scannés</span>
          </div>
          <div style="display:flex;gap:8px;align-items:center;">
            <button type="button" class="btn btn-sm" id="orphanSelAll">Tout cocher</button>
            <button type="button" class="btn btn-danger btn-sm" id="orphanDelSelected">Supprimer la sélection</button>
            <button type="button" class="btn btn-ghost btn-sm" id="closeOrphanBtn">×</button>
          </div>
        </div>
        <div style="max-height:260px;overflow-y:auto;border:1px solid var(--border);border-radius:var(--radius-sm);padding:8px;">
          ${data.orphans.map(o => `
            <label style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:5px 6px;border-bottom:1px solid var(--border);font-size:12.5px;cursor:pointer;">
              <span style="display:flex;align-items:center;gap:8px;min-width:0;">
                <input type="checkbox" class="orphan-check" value="${esc(o.path)}">
                <code style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(o.path)}</code>
              </span>
              <span class="muted" style="flex-shrink:0;">${(o.size / 1024).toFixed(1)} Ko</span>
            </label>
          `).join('')}
        </div>
      `;
      document.getElementById('closeOrphanBtn').onclick = () => panel.classList.add('hidden');
      document.getElementById('orphanSelAll').onclick = () => {
        const boxes = Array.from(panel.querySelectorAll('.orphan-check'));
        const allChecked = boxes.every(b => b.checked);
        boxes.forEach(b => { b.checked = !allChecked; });
      };
      document.getElementById('orphanDelSelected').onclick = async () => {
        const paths = Array.from(panel.querySelectorAll('.orphan-check:checked')).map(b => b.value);
        if (!paths.length) return showToast('Cochez au moins un fichier.', 'error');
        if (!confirm(`Supprimer définitivement ${paths.length} fichier(s) orphelin(s) du disque ?`)) return;
        const delRes = await api('/api/admin/media/orphans/cleanup', {
          method: 'POST',
          body: JSON.stringify({ paths })
        });
        const freedMb = (delRes.freedBytes / (1024 * 1024)).toFixed(2);
        showToast(`${delRes.deletedCount} fichier(s) supprimé(s) (${freedMb} Mo libérés).`);
        document.getElementById('scanOrphansBtn').click();
      };
    } catch (err) {
      panel.innerHTML = `<p style="color:var(--danger);margin:0;">${esc(err.message)}</p>`;
    }
  });
  main.querySelectorAll('[data-media-kind]').forEach(btn => {
    btn.onclick = () => renderMedia(main, { q: state.q || '', page: state.page || 1, kind: btn.dataset.mediaKind });
  });

  document.getElementById('mediaPrevBtn')?.addEventListener('click', () => renderMedia(main, { q: state.q, page: Math.max(1, pag.page - 1), kind: kindFilter }));
  document.getElementById('mediaNextBtn')?.addEventListener('click', () => renderMedia(main, { q: state.q, page: Math.min(pag.pages, pag.page + 1), kind: kindFilter }));

  async function uploadMediaList(files) {
    const list = Array.from(files || []).filter(Boolean);
    if (!list.length) return;
    const box = document.getElementById('mediaUploadProgress');
    for (let i = 0; i < list.length; i++) {
      const file = list[i];
      const totalMb = (file.size / (1024 * 1024)).toFixed(1);
      box.classList.remove('hidden');
      box.innerHTML = `
        <div class="gp-upload-head">
          <strong class="gp-upload-name">Téléversement (${i + 1}/${list.length}) : ${esc(file.name)}</strong>
          <div style="display:flex;align-items:center;gap:10px;">
            <span class="gp-upload-stat" id="mUpStat">0% · 0.0 / ${totalMb} Mo</span>
            <button type="button" class="btn btn-sm" id="mUpCancel">Annuler</button>
          </div>
        </div>
        <div class="gp-upload-bar-track"><div class="gp-upload-bar-fill" id="mUpFill" style="width:0%;"></div></div>
      `;
      let abortFn = null;
      document.getElementById('mUpCancel').onclick = () => { if (abortFn) abortFn(); };
      const statEl = document.getElementById('mUpStat');
      const fillEl = document.getElementById('mUpFill');
      try {
        await uploadMediaWithProgress(
          file,
          ({ loaded, total, percent }) => {
            const loadedMb = (loaded / (1024 * 1024)).toFixed(1);
            const tMb = (total / (1024 * 1024)).toFixed(1);
            fillEl.style.width = `${percent}%`;
            statEl.textContent = percent >= 100
              ? `Traitement serveur… (${tMb} Mo)`
              : `${percent}% · ${loadedMb} / ${tMb} Mo`;
          },
          (fn) => { abortFn = fn; }
        );
      } catch (err) {
        box.classList.add('hidden');
        showToast(err.message, 'error');
        return;
      }
    }
    showToast(list.length > 1 ? `${list.length} fichiers téléversés.` : 'Fichier téléversé.');
    renderMedia(main, { q: '', page: 1, kind: kindFilter });
  }

  document.getElementById('mediaUploadInput').addEventListener('change', (e) => {
    const files = e.target.files;
    e.target.value = '';
    if (files?.length) uploadMediaList(files);
  });

  const dropZone = document.getElementById('mediaDropZone');
  if (dropZone) {
    dropZone.addEventListener('dragover', (e) => { e.preventDefault(); dropZone.classList.add('is-dragover'); });
    dropZone.addEventListener('dragleave', () => dropZone.classList.remove('is-dragover'));
    dropZone.addEventListener('drop', (e) => {
      e.preventDefault();
      dropZone.classList.remove('is-dragover');
      if (e.dataTransfer?.files?.length) uploadMediaList(e.dataTransfer.files);
    });
  }
  const onMediaPaste = (e) => {
    if (currentView !== 'media') return;
    const files = Array.from(e.clipboardData?.files || []);
    if (files.length) {
      e.preventDefault();
      uploadMediaList(files);
    }
  };
  document.addEventListener('paste', onMediaPaste, { once: true });

  main.querySelectorAll('[data-copy]').forEach(btn => {
    btn.onclick = async () => {
      try {
        await copyTextToClipboard(btn.dataset.copy);
        showToast('URL copiée : ' + btn.dataset.copy);
      } catch {
        showToast('Impossible de copier automatiquement.', 'error');
      }
    };
  });

  main.querySelectorAll('[data-preview-video]').forEach(wrap => {
    const vid = wrap.querySelector('video');
    if (vid) {
      wrap.addEventListener('mouseenter', () => { vid.play().catch(() => {}); });
      wrap.addEventListener('mouseleave', () => { vid.pause(); });
    }
    wrap.addEventListener('click', () => {
      openVideoPreviewModal(wrap.dataset.previewVideo, wrap.dataset.previewTitle);
    });
  });

  main.querySelectorAll('[data-del-media]').forEach(btn => {
    btn.onclick = async () => {
      if (!confirm('Supprimer ce fichier ?')) return;
      await api(`/api/admin/media/${btn.dataset.delMedia}`, { method: 'DELETE' });
      showToast('Média supprimé.');
      renderMedia(main, state);
    };
  });
}

// ==================== REDIRECTS ====================

async function renderRedirects(main) {
  const { redirects } = await api('/api/admin/redirects');
  main.innerHTML = `
    <div class="admin-topbar">
      <h1>Redirections (${redirects.length})</h1>
    </div>

    <div class="card form-grid" style="max-width:820px;margin-bottom:18px;">
      <div>
        <h2 style="margin:0;font-size:17px;">Ajouter une redirection (301 / 302)</h2>
        <p class="muted" style="margin:4px 0 0;font-size:13.5px;">Idéal après une migration Ghost ou un changement de slug pour préserver votre référencement SEO.</p>
      </div>
      <form id="redirectForm" class="form-grid">
        <div class="form-row-3">
          <div class="form-group">
            <label for="rdFrom">Chemin source</label>
            <input type="text" id="rdFrom" class="input" placeholder="/ancien-article" required>
          </div>
          <div class="form-group">
            <label for="rdTo">Destination</label>
            <input type="text" id="rdTo" class="input" placeholder="/nouvel-article/ ou https://..." required>
          </div>
          <div class="form-group">
            <label for="rdCode">Type HTTP</label>
            <select id="rdCode" class="select">
              <option value="301">301 (Permanente)</option>
              <option value="302">302 (Temporaire)</option>
            </select>
          </div>
        </div>
        <div>
          <button type="submit" class="btn btn-primary btn-sm">+ Ajouter la redirection</button>
        </div>
      </form>
    </div>

    <div class="card" style="max-width:820px;">
      ${redirects.length ? `
        <div class="table-wrap">
          <table class="table">
            <thead><tr><th>Source</th><th>Destination</th><th>Code</th><th>Hits</th><th style="text-align:right;">Action</th></tr></thead>
            <tbody>
              ${redirects.map(r => `
                <tr>
                  <td><code>${esc(r.from_path)}</code></td>
                  <td><code>${esc(r.to_url)}</code></td>
                  <td><span class="badge badge-neutral">${r.status_code}</span></td>
                  <td class="muted">${r.hits || 0}</td>
                  <td style="text-align:right;"><button class="btn btn-danger btn-sm" data-del-redir="${esc(r.id)}">Suppr.</button></td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      ` : '<p class="muted" style="text-align:center;padding:24px;">Aucune redirection configurée. Note : les anciens liens <code>/post/slug</code> sont déjà redirigés automatiquement en 301 vers <code>/slug/</code>.</p>'}
    </div>
  `;

  document.getElementById('redirectForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await api('/api/admin/redirects', {
        method: 'POST',
        body: JSON.stringify({
          from_path: document.getElementById('rdFrom').value,
          to_url: document.getElementById('rdTo').value,
          status_code: Number(document.getElementById('rdCode').value)
        })
      });
      showToast('Redirection ajoutée.');
      renderRedirects(main);
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  main.querySelectorAll('[data-del-redir]').forEach(btn => {
    btn.onclick = async () => {
      if (!confirm('Supprimer cette redirection ?')) return;
      await api(`/api/admin/redirects/${btn.dataset.delRedir}`, { method: 'DELETE' });
      showToast('Redirection supprimée.');
      renderRedirects(main);
    };
  });
}

// ==================== GHOST IMPORT / EXPORT ====================

async function renderImportGhost(main) {
  main.innerHTML = `
    <div class="admin-topbar">
      <h1>Import / Export & Sauvegarde</h1>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <a href="/api/admin/backup/full" class="btn btn-primary">Sauvegarde complète (.zip) ↓</a>
        <a href="/api/admin/export/ghost" class="btn">Exporter en Ghost (.json) ↓</a>
      </div>
    </div>

    <div class="card" style="max-width:780px;margin-bottom:18px;">
      <h2 style="margin:0 0 6px;font-size:17px;">Sauvegarde complète BelgiPress</h2>
      <p class="muted" style="margin:0;font-size:14px;">
        Télécharge en un clic une archive <code>.zip</code> contenant votre base SQLite (<code>data/belgipress.db</code> avec tous les articles, réglages, thèmes, redirections et comptes) ainsi que l'intégralité de vos médias (<code>uploads/</code>).
      </p>
    </div>

    <div class="card form-grid" style="max-width:780px;margin-bottom:18px;">
      <div>
        <h2 style="margin:0 0 6px;font-size:17px;">Importer un pack de couvertures (.zip)</h2>
        <p class="muted" style="margin:0;font-size:14px;">
          Met à jour en lot les images de couverture de vos articles sans toucher au contenu, aux dates ni aux tags. L'archive doit contenir les images (<code>.webp</code>, <code>.png</code>, <code>.jpg</code>) et un fichier <code>covers.json</code> (<code>{ "slug": "image.webp" }</code>).
        </p>
      </div>
      <div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap;">
        <label class="btn btn-primary gp-file-trigger" id="coversZipBtn" style="position:relative;overflow:hidden;">
          <span>Choisir un pack .zip…</span>
          <input type="file" id="coversZipInput" accept=".zip,application/zip" class="gp-file-overlay-input">
        </label>
        <span class="muted" id="coversZipStatus" style="font-size:13.5px;"></span>
      </div>
      <div id="coversImportResult" class="hidden" style="padding:14px;border-radius:var(--radius-sm);background:var(--success-soft);border:1px solid var(--border);font-size:13.5px;"></div>
    </div>

    <div class="card form-grid" style="max-width:780px;">
      <div>
        <h2 style="margin:0 0 6px;font-size:18px;">Importer une base de données Ghost</h2>
        <p class="muted" style="margin:0;font-size:14px;">
          Depuis Ghost Admin → <strong>Settings → Labs → Export your content</strong>, téléchargez votre fichier <code>.json</code>.
          Vous pouvez aussi joindre une archive <code>.zip</code> contenant votre dossier <code>content/images/</code> pour restaurer toutes vos images.
        </p>
      </div>

      <form id="ghostImportForm" class="form-grid">
        <div class="form-row-2">
          <div class="form-group">
            <label>1. Export Ghost (.json ou .zip)</label>
            <div class="dropzone" id="jsonDrop">
              <strong id="jsonFileName">Choisir un fichier .json ou .zip</strong>
              <p class="muted" style="margin:6px 0 0;font-size:12.5px;">Compatible Ghost 2.x à 6.x (export.json ou archive .zip)</p>
              <input type="file" id="jsonFileInput" accept=".json,.zip,application/json,application/zip" class="hidden">
            </div>
          </div>

          <div class="form-group">
            <label>2. Archive d'images (optionnel, .zip)</label>
            <div class="dropzone" id="zipDrop">
              <strong id="zipFileName">Choisir une archive .zip</strong>
              <p class="muted" style="margin:6px 0 0;font-size:12.5px;">Dossier content/images/ ou sauvegarde complète</p>
              <input type="file" id="zipFileInput" accept=".zip,application/zip" class="hidden">
            </div>
          </div>
        </div>

        <div class="form-row-2">
          <div class="form-group">
            <label for="importMode">Mode d'importation</label>
            <select id="importMode" class="select">
              <option value="merge">Fusionner (conserver le contenu existant et mettre à jour)</option>
              <option value="replace">Remplacer (effacer les articles et tags existants avant import)</option>
            </select>
          </div>
          <div class="form-group" style="display:flex;flex-direction:column;justify-content:center;gap:8px;padding-top:18px;">
            <label style="display:flex;align-items:center;gap:8px;margin:0;cursor:pointer;color:var(--text);">
              <input type="checkbox" id="optSettings" checked> Importer les paramètres du site (titre, description, menu)
            </label>
            <label style="display:flex;align-items:center;gap:8px;margin:0;cursor:pointer;color:var(--text);">
              <input type="checkbox" id="optUsers" checked> Importer les auteurs
            </label>
          </div>
        </div>

        <div>
          <button type="submit" class="btn btn-primary" id="runImportBtn">Lancer l'importation Ghost</button>
        </div>
      </form>

      <div id="importResult" class="hidden" style="padding:16px;border-radius:var(--radius-sm);background:var(--success-soft);border:1px solid var(--border);"></div>
    </div>
  `;

  function bindDropzone(zoneId, inputId, labelId) {
    const zone = document.getElementById(zoneId);
    const input = document.getElementById(inputId);
    const label = document.getElementById(labelId);
    zone.onclick = () => input.click();
    zone.ondragover = (e) => { e.preventDefault(); zone.classList.add('dragover'); };
    zone.ondragleave = () => zone.classList.remove('dragover');
    zone.ondrop = (e) => {
      e.preventDefault();
      zone.classList.remove('dragover');
      if (e.dataTransfer.files?.length) {
        input.files = e.dataTransfer.files;
        label.textContent = e.dataTransfer.files[0].name;
      }
    };
    input.onchange = () => {
      if (input.files?.[0]) label.textContent = input.files[0].name;
    };
  }

  bindDropzone('jsonDrop', 'jsonFileInput', 'jsonFileName');
  bindDropzone('zipDrop', 'zipFileInput', 'zipFileName');

  const coversZipInput = document.getElementById('coversZipInput');
  const coversZipStatus = document.getElementById('coversZipStatus');
  const coversImportResult = document.getElementById('coversImportResult');
  if (coversZipInput) {
    coversZipInput.addEventListener('change', async () => {
      const file = coversZipInput.files?.[0];
      if (!file) return;
      coversZipStatus.textContent = `Import de ${file.name} en cours…`;
      coversImportResult.classList.add('hidden');
      try {
        const fd = new FormData();
        fd.append('coversZip', file);
        const r = await fetch('/api/admin/import/covers', { method: 'POST', body: fd });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d.error || 'Échec de l\'import');
        coversZipStatus.textContent = '';
        coversImportResult.classList.remove('hidden');
        coversImportResult.innerHTML = `
          <strong>Pack importé avec succès !</strong><br>
          ${d.updated} couverture(s) mise(s) à jour · ${d.uploadedFiles} image(s) ajoutée(s)${d.seriesUpdated ? ` · ${d.seriesUpdated} article(s) relié(s) à leurs séries` : ''}.
          ${d.missingSlugs?.length ? `<div class="muted" style="margin-top:6px;">Slugs non trouvés (${d.missingSlugs.length}) : ${esc(d.missingSlugs.join(', '))}</div>` : ''}
        `;
        showToast(`${d.updated} couverture(s) mise(s) à jour`, 'success');
      } catch (err) {
        coversZipStatus.textContent = '';
        showToast(err.message || 'Erreur lors de l\'import', 'error');
      } finally {
        coversZipInput.value = '';
      }
    });
  }

  document.getElementById('ghostImportForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const jsonFile = document.getElementById('jsonFileInput').files?.[0];
    const zipFile = document.getElementById('zipFileInput').files?.[0];
    if (!jsonFile && !zipFile) {
      return showToast('Sélectionnez au moins un fichier .json ou .zip.', 'error');
    }

    const mode = document.getElementById('importMode').value;
    if (mode === 'replace' && !confirm('Attention : cela remplacera tous vos articles et tags existants. Continuer ?')) {
      return;
    }

    const btn = document.getElementById('runImportBtn');
    btn.disabled = true;
    btn.textContent = 'Importation en cours...';

    const fd = new FormData();
    if (jsonFile) fd.append('jsonFile', jsonFile);
    if (zipFile) fd.append('imagesZip', zipFile);
    fd.append('mode', mode);
    fd.append('importSettings', document.getElementById('optSettings').checked ? 'true' : 'false');
    fd.append('importUsers', document.getElementById('optUsers').checked ? 'true' : 'false');

    try {
      const res = await api('/api/admin/import/ghost', { method: 'POST', body: fd });
      const resultEl = document.getElementById('importResult');
      resultEl.classList.remove('hidden');
      const s = res.stats;
      resultEl.innerHTML = `
        <strong style="color:var(--success);">Importation réussie !</strong>
        <ul style="margin:8px 0 0;padding-left:20px;font-size:14px;">
          ${s ? `
            <li>Version Ghost détectée : <code>${esc(s.ghostVersion)}</code></li>
            <li>Articles importés : <strong>${s.postsImported}</strong></li>
            <li>Pages importées : <strong>${s.pagesImported}</strong></li>
            <li>Tags importés : <strong>${s.tagsImported}</strong></li>
            <li>Auteurs importés : <strong>${s.usersImported}</strong></li>
            <li>Paramètres importés : <strong>${s.settingsImported}</strong></li>
          ` : ''}
          <li>Images extraites : <strong>${res.imagesExtracted}</strong></li>
        </ul>
      `;
      showToast('Base Ghost importée avec succès !');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = "Lancer l'importation Ghost";
    }
  });
}

// ==================== SETTINGS ====================

async function renderSettings(main) {
  const { settings } = await api('/api/admin/settings');
  const prefs = window.GPTheme.get();
  let activeSiteTheme = settings.site_theme === 'bento' ? 'editorial' : (settings.site_theme || 'editorial');
  let activeHomeLayout = settings.home_layout === 'list' ? 'list' : 'grid';
  let activeCardBorder = ['thin', 'bold', 'floating'].includes(settings.card_border) ? settings.card_border : 'thin';
  let activeCyberBg = settings.cyber_bg || 'grid';
  const cyberPromptEnabled = settings.cyber_prompt_enabled !== 'false';
  const cyberUserVal = settings.cyber_user ?? 'admin';
  const fallbackHostVal = String(settings.title || 'belgipress').split(' - ')[0].trim().toLowerCase().replace(/[^a-z0-9-]+/g, '') || 'belgipress';
  const cyberHostVal = settings.cyber_host || '';
  const cyberPathVal = settings.cyber_path ?? '~';
  const cyberSymbolVal = settings.cyber_symbol ?? '$';
  const cyberCmdVal = settings.cyber_cmd ?? 'docker compose up -d';

  const carouselCount = settings.carousel_count || '5';
  const carouselAutoplay = settings.carousel_autoplay !== 'false';
  const carouselInterval = settings.carousel_interval || '5';
  const carouselTransition = settings.carousel_transition || 'slide';
  const carouselArrows = settings.carousel_arrows !== 'false';
  const carouselDots = settings.carousel_dots !== 'false';
  const carouselPauseHover = settings.carousel_pause_hover !== 'false';

  const homeLayouts = [
    { id: 'grid', name: 'Grille + À la une', desc: 'Carrousel ou carte À la une en haut + grille 3 colonnes.' },
    { id: 'list', name: 'Liste Éditoriale', desc: 'Cartes horizontales 16:9 centrées, lecture rapide.' }
  ];

  const cyberBgs = [
    { id: 'grid', name: 'Grille Matricielle', desc: 'Carreaux techniques fins 28×28px' },
    { id: 'dots', name: 'Points Radar', desc: 'Trame de micro-points lumineux' },
    { id: 'circuit', name: 'Circuit PCB', desc: 'Pistes et nœuds de carte mère' },
    { id: 'hex', name: 'Hexagones Cyber', desc: 'Maillage nid d\'abeille HUD' },
    { id: 'scanlines', name: 'Scanlines CRT', desc: 'Lignes de moniteur terminal' },
    { id: 'matrix', name: 'Filigrane Matrix', desc: 'Colonnes binaires 01 discrètes' }
  ];

  const themes = [
    {
      id: 'editorial',
      name: 'Éditorial Tech',
      tag: 'Équilibré',
      desc: 'Magazine tech moderne, en-tête vitré, carte À la une et grille 3 colonnes.'
    },
    {
      id: 'cyber',
      name: 'Cyber Terminal',
      tag: 'Hacker · Vert futuriste',
      desc: 'Noir carbone, fond configurable, accents vert néon, touches monospace et HUD terminal.'
    },
    {
      id: 'minimal',
      name: 'Minimal Épuré',
      tag: 'Sobre · Chaleureux',
      desc: 'Tons papier & charbon doux, ombres diffuses sans cadres froids et lisibilité maximale.'
    }
  ];

  const allPresets = window.GPTheme.parsePresets(settings.theme_presets);
  const activePreset = window.GPTheme.resolvePreset(activeSiteTheme, allPresets, settings);
  const activeThemeMeta = themes.find(t => t.id === activeSiteTheme) || themes[0];
  const carouselEnabled = activePreset.carousel_enabled !== undefined
    ? Boolean(activePreset.carousel_enabled)
    : settings.carousel_enabled !== 'false';

  const accentSwatches = [
    { id: 'cyber', label: 'Vert Cyber', color: '#00ff88' },
    { id: 'violet', label: 'Violet', color: '#8b5cf6' },
    { id: 'indigo', label: 'Indigo', color: '#6366f1' },
    { id: 'sky', label: 'Sky', color: '#38bdf8' },
    { id: 'emerald', label: 'Emerald', color: '#10b981' },
    { id: 'amber', label: 'Amber', color: '#f59e0b' },
    { id: 'rose', label: 'Rose', color: '#f43f5e' }
  ];

  const codeStyles = [
    { id: 'terminal', label: 'Terminal (Pastilles)' },
    { id: 'editorial', label: 'Éditorial sobre' },
    { id: 'cyber', label: 'Cyber / Néon' },
    { id: 'minimal', label: 'Minimal discret' }
  ];

  const radiusChoices = [
    { id: '10', label: 'Discret (10 px)' },
    { id: '16', label: 'Équilibré (16 px)' },
    { id: '20', label: 'Doux / Belginux (20 px)' }
  ];

  const surfacePalettes = [
    { id: 'deep', name: 'Charbon profond (Belginux)', bg: '#111214', card: '#181a1f' },
    { id: 'slate', name: 'Ardoise mat (Détaché)', bg: '#22252b', card: '#17191d' },
    { id: 'oled', name: 'Noir OLED', bg: '#07080a', card: '#111318' },
    { id: 'midnight', name: 'Bleu nuit', bg: '#0b1120', card: '#131c31' },
    { id: 'custom', name: 'Personnalisé', bg: activePreset.bg_custom || '#111214', card: activePreset.surface_custom || '#181a1f' }
  ];

  const editorialHeroBgs = [
    { id: 'solid', name: 'Sobre (Uni)', desc: 'Fond pur sans motif' },
    { id: 'glow', name: 'Halo doux', desc: 'Lueur subtile couleur accent' },
    { id: 'aurora', name: 'Aurore douce', desc: 'Double dégradé organique subtil' },
    { id: 'spotlight', name: 'Projecteur zénithal', desc: 'Lueur douce centrée en haut' },
    { id: 'mesh', name: 'Mesh dégradé', desc: 'Dégradé multicouche léger' },
    { id: 'noise', name: 'Grain mat', desc: 'Texture papier/cinéma ultra-fine' }
  ];

  const heroBgChoices = [...editorialHeroBgs, ...cyberBgs];

  const headerStyles = [
    { id: 'glass', label: 'Vitré translucide' },
    { id: 'solid', label: 'Opaque uni' },
    { id: 'minimal', label: 'Minimal sans bordure' }
  ];

  const readingWidths = [
    { id: 'compact', label: 'Compacte' },
    { id: 'balanced', label: 'Équilibrée' },
    { id: 'wide', label: 'Large' }
  ];

  const videoSizeChoices = [
    { id: 'compact', label: 'Compacte (65%)' },
    { id: 'regular', label: 'Adaptée à l\'article' },
    { id: 'wide', label: 'Large / Cinéma' }
  ];

  const pageBgChoices = [
    { id: 'solid', name: 'Uni (sans motif)' },
    { id: 'noise', name: 'Grain mat' },
    { id: 'dots', name: 'Points Radar' },
    { id: 'grid', name: 'Grille / Carreaux' },
    { id: 'scanlines', name: 'Scanlines CRT' },
    { id: 'circuit', name: 'Circuit PCB' },
    { id: 'hex', name: 'Hexagones' },
    { id: 'matrix', name: 'Matrix 01' }
  ];

  main.innerHTML = `
    <div class="admin-topbar">
      <h1>Paramètres</h1>
      <a href="/" target="_blank" rel="noopener" class="btn btn-sm">Voir le site public ↗</a>
    </div>

    <div class="form-grid" style="max-width:860px;">
      <div class="card form-grid">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;">
          <div>
            <h2 style="margin:0;font-size:17px;">Thème du site public</h2>
            <p class="muted" style="margin:4px 0 0;font-size:13.5px;">Choisissez l'apparence globale affichée à tous les visiteurs.</p>
          </div>
          <a href="/" target="_blank" rel="noopener" class="btn btn-sm">Prévisualiser ↗</a>
        </div>

        <div class="theme-picker-grid" id="themePickerGrid">
          ${themes.map(t => `
            <button type="button" class="theme-option ${activeSiteTheme === t.id ? 'active' : ''}" data-pick-theme="${t.id}">
              <div class="theme-preview theme-preview-${t.id}" aria-hidden="true">
                <div class="tp-bar"><span></span><span></span><span></span></div>
                ${t.id === 'cyber' ? '<div class="tp-prompt">$ belginux --live</div>' : ''}
                <div class="tp-body">
                  <div class="tp-hero"></div>
                  <div class="tp-cards"><span></span><span></span><span></span></div>
                </div>
              </div>
              <div class="theme-option-info">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                  <strong>${esc(t.name)}</strong>
                  <span class="badge ${activeSiteTheme === t.id ? 'badge-success' : 'badge-neutral'}">${activeSiteTheme === t.id ? 'Actif' : esc(t.tag)}</span>
                </div>
                <p>${esc(t.desc)}</p>
              </div>
            </button>
          `).join('')}
        </div>

        <div class="cyber-bg-section" style="margin-top:8px;padding-top:18px;border-top:1px solid var(--border);">
          <div style="margin-bottom:12px;">
            <h3 style="margin:0;font-size:15px;">Disposition des articles (Page d'accueil)</h3>
            <p class="muted" style="margin:3px 0 0;font-size:13px;">Compatible avec les 3 thèmes : choisissez comment organiser vos articles sur l'accueil.</p>
          </div>
          <div class="layout-picker-grid">
            ${homeLayouts.map(l => `
              <button type="button" class="layout-option ${activeHomeLayout === l.id ? 'active' : ''}" data-pick-layout="${l.id}">
                <div class="layout-preview layout-preview-${l.id}" aria-hidden="true">
                  ${l.id === 'grid'
                    ? '<div class="lp-feat"></div><div class="lp-row3"><span></span><span></span><span></span></div>'
                    : '<div class="lp-list"><span></span><span></span><span></span></div>'}
                </div>
                <div class="cyber-bg-meta">
                  <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                    <strong>${esc(l.name)}</strong>
                    ${activeHomeLayout === l.id ? '<span class="badge badge-success" style="font-size:10.5px;padding:1px 7px;">Actif</span>' : ''}
                  </div>
                  <span>${esc(l.desc)}</span>
                </div>
              </button>
            `).join('')}
          </div>
        </div>

        <div class="cyber-bg-section form-grid" style="margin-top:8px;padding-top:18px;border-top:1px solid var(--border);">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;">
            <div>
              <h3 style="margin:0;font-size:15.5px;">Personnaliser : <span style="color:var(--accent);">${esc(activeThemeMeta.name)}</span></h3>
              <p class="muted" style="margin:3px 0 0;font-size:13px;">Ces réglages sont enregistrés <strong>uniquement pour ce thème</strong> (chaque thème garde son propre profil).</p>
            </div>
            <button type="button" class="btn btn-sm" id="resetThemePresetBtn">Réinitialiser ce thème</button>
          </div>

          <div class="form-group">
            <label>Couleur d'accent</label>
            <div class="accent-swatch-row">
              ${accentSwatches.map(sw => `
                <button type="button" class="accent-swatch-btn ${activePreset.accent === sw.id ? 'active' : ''}" data-preset-accent="${sw.id}">
                  <span class="accent-swatch-dot" style="background:${sw.color};"></span>
                  <span>${esc(sw.label)}</span>
                </button>
              `).join('')}
              <label class="accent-swatch-btn ${activePreset.accent === 'custom' ? 'active' : ''}" style="cursor:pointer;">
                <input type="color" id="customAccentInput" value="${esc(activePreset.custom_accent || '#8b5cf6')}" style="width:18px;height:18px;border:none;padding:0;background:none;cursor:pointer;">
                <span>Libre (${esc(activePreset.custom_accent || '#8b5cf6')})</span>
              </label>
            </div>
          </div>

          <div class="form-group">
            <label>Style des cartes d'articles</label>
            <div class="border-picker-grid">
              <button type="button" class="layout-option ${activePreset.card_border === 'thin' ? 'active' : ''}" data-preset-border="thin">
                <div class="layout-preview" style="padding:0;overflow:hidden;" aria-hidden="true">
                  <div style="height:44px;background:var(--accent-soft);border-bottom:1px solid var(--border);"></div>
                  <div style="flex:1;background:var(--bg-elevated);"></div>
                </div>
                <div class="cyber-bg-meta">
                  <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                    <strong>Bord à bord</strong>
                    ${activePreset.card_border === 'thin' ? '<span class="badge badge-success" style="font-size:10.5px;padding:1px 7px;">Actif</span>' : ''}
                  </div>
                  <span>Image collée aux bords, contour 1px discret.</span>
                </div>
              </button>
              <button type="button" class="layout-option ${activePreset.card_border === 'bold' ? 'active' : ''}" data-preset-border="bold">
                <div class="layout-preview" style="padding:10px;background:var(--bg-elevated);" aria-hidden="true">
                  <div style="height:36px;border-radius:8px;background:var(--accent-soft);border:1px solid var(--border-strong);"></div>
                  <div style="height:10px;width:70%;border-radius:4px;background:var(--surface-hover);"></div>
                </div>
                <div class="cyber-bg-meta">
                  <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                    <strong>Encadrées (Belginux)</strong>
                    ${activePreset.card_border === 'bold' ? '<span class="badge badge-success" style="font-size:10.5px;padding:1px 7px;">Actif</span>' : ''}
                  </div>
                  <span>Marge passe-partout + coins arrondis.</span>
                </div>
              </button>
              <button type="button" class="layout-option ${activePreset.card_border === 'floating' ? 'active' : ''}" data-preset-border="floating">
                <div class="layout-preview" style="padding:10px;background:#22252b;" aria-hidden="true">
                  <div style="flex:1;border-radius:10px;background:#17191d;box-shadow:0 8px 18px rgba(0,0,0,0.48);"></div>
                </div>
                <div class="cyber-bg-meta">
                  <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                    <strong>Flottantes (Détachées)</strong>
                    ${activePreset.card_border === 'floating' ? '<span class="badge badge-success" style="font-size:10.5px;padding:1px 7px;">Actif</span>' : ''}
                  </div>
                  <span>Cartes mates sans bordure, ombre raffinée.</span>
                </div>
              </button>
            </div>
          </div>

          <div class="form-group">
            <label>Ambiance & couleurs de fond du site (indépendant du style de cartes)</label>
            <div class="accent-swatch-row">
              ${surfacePalettes.map(sp => `
                <button type="button" class="accent-swatch-btn ${(activePreset.surface_palette || 'deep') === sp.id ? 'active' : ''}" data-preset-palette="${sp.id}">
                  <span style="display:inline-flex;align-items:center;gap:2px;">
                    <span class="accent-swatch-dot" style="background:${sp.bg};border:1px solid rgba(255,255,255,0.22);"></span>
                    <span class="accent-swatch-dot" style="background:${sp.card};border:1px solid rgba(255,255,255,0.22);"></span>
                  </span>
                  <span>${esc(sp.name)}</span>
                </button>
              `).join('')}
            </div>
            ${(activePreset.surface_palette || 'deep') === 'custom' ? `
              <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:10px;align-items:center;">
                <label class="accent-swatch-btn active" style="cursor:pointer;">
                  <input type="color" id="customSiteBgInput" value="${esc(activePreset.bg_custom || '#111214')}" style="width:18px;height:18px;border:none;padding:0;background:none;cursor:pointer;">
                  <span>Fond de page (${esc(activePreset.bg_custom || '#111214')})</span>
                </label>
                <label class="accent-swatch-btn active" style="cursor:pointer;">
                  <input type="color" id="customSiteSurfaceInput" value="${esc(activePreset.surface_custom || '#181a1f')}" style="width:18px;height:18px;border:none;padding:0;background:none;cursor:pointer;">
                  <span>Fond des cartes (${esc(activePreset.surface_custom || '#181a1f')})</span>
                </label>
              </div>
            ` : ''}
          </div>

          <div class="form-group">
            <label>Corps des articles (Feuille de lecture)</label>
            <div class="preset-pill-row" style="align-items:center;">
              <button type="button" class="preset-pill-btn ${(activePreset.article_surface || 'sheet') === 'sheet' ? 'active' : ''}" data-preset-article-surface="sheet">Feuille détachée (Belginux)</button>
              <button type="button" class="preset-pill-btn ${activePreset.article_surface === 'transparent' ? 'active' : ''}" data-preset-article-surface="transparent">Ouvert (fond de page)</button>
              ${(activePreset.article_surface || 'sheet') === 'sheet' ? `
                <label class="accent-swatch-btn ${activePreset.article_bg_custom ? 'active' : ''}" style="cursor:pointer;" title="Choisir une couleur de fond personnalisée pour la feuille d'article">
                  <input type="color" id="customArticleBgInput" value="${esc(activePreset.article_bg_custom || '#17191d')}" style="width:18px;height:18px;border:none;padding:0;background:none;cursor:pointer;">
                  <span>${activePreset.article_bg_custom ? `Teinte (${esc(activePreset.article_bg_custom)})` : 'Teinte auto'}</span>
                </label>
                ${activePreset.article_bg_custom ? '<button type="button" class="btn btn-ghost btn-sm" id="resetArticleBgBtn">Réinit. auto</button>' : ''}
              ` : ''}
            </div>
          </div>

          <div class="form-row-2">
            <div class="form-group">
              <label>Style de l'en-tête</label>
              <div class="preset-pill-row">
                ${headerStyles.map(hs => `
                  <button type="button" class="preset-pill-btn ${(activePreset.header_style || 'glass') === hs.id ? 'active' : ''}" data-preset-header="${hs.id}">${esc(hs.label)}</button>
                `).join('')}
              </div>
            </div>
            <div class="form-group">
              <label>Largeur de lecture des articles</label>
              <div class="preset-pill-row">
                ${readingWidths.map(rw => `
                  <button type="button" class="preset-pill-btn ${(activePreset.reading_width || 'balanced') === rw.id ? 'active' : ''}" data-preset-reading-width="${rw.id}">${esc(rw.label)}</button>
                `).join('')}
              </div>
            </div>
          </div>

          <div class="form-group">
            <label>Taille par défaut du lecteur vidéo <span class="muted" style="font-weight:400;">(surchargeable par vidéo dans l'éditeur)</span></label>
            <div class="preset-pill-row">
              ${videoSizeChoices.map(vs => `
                <button type="button" class="preset-pill-btn ${(activePreset.video_size || 'regular') === vs.id ? 'active' : ''}" data-preset-video-size="${vs.id}">${esc(vs.label)}</button>
              `).join('')}
            </div>
          </div>

          <div class="form-row-2">
            <div class="form-group">
              <label>Style des blocs de code (cadres « Copier »)</label>
              <div class="preset-pill-row">
                ${codeStyles.map(cs => `
                  <button type="button" class="preset-pill-btn ${activePreset.code_style === cs.id ? 'active' : ''}" data-preset-code="${cs.id}">${esc(cs.label)}</button>
                `).join('')}
              </div>
              <label style="display:inline-flex;align-items:center;gap:8px;margin-top:8px;font-size:13px;cursor:pointer;color:var(--text);">
                <input type="checkbox" id="presetCodeLines" ${activePreset.code_lines ? 'checked' : ''}> Afficher les numéros de ligne (blocs ≥ 4 lignes)
              </label>
            </div>

            <div class="form-group">
              <label>Arrondi global des cadres</label>
              <div class="preset-pill-row">
                ${radiusChoices.map(r => `
                  <button type="button" class="preset-pill-btn ${String(activePreset.radius) === r.id ? 'active' : ''}" data-preset-radius="${r.id}">${esc(r.label)}</button>
                `).join('')}
              </div>
            </div>
          </div>

          <div class="form-group">
            <label>Fond du Hero — Éditoriaux & Modernes</label>
            <div class="preset-pill-row" style="margin-bottom:10px;">
              ${editorialHeroBgs.map(bg => `
                <button type="button" class="preset-pill-btn ${activePreset.hero_bg === bg.id ? 'active' : ''}" data-preset-hero-bg="${bg.id}" title="${esc(bg.desc)}">${esc(bg.name)}</button>
              `).join('')}
            </div>
            <label style="font-size:12px;opacity:0.85;">Motifs Techniques & Cyber</label>
            <div class="preset-pill-row">
              ${cyberBgs.map(bg => `
                <button type="button" class="preset-pill-btn ${activePreset.hero_bg === bg.id ? 'active' : ''}" data-preset-hero-bg="${bg.id}" title="${esc(bg.desc)}">${esc(bg.name)}</button>
              `).join('')}
            </div>
          </div>

          <div class="form-group">
            <label>Texture de fond de la page (sous le header / corps du site)</label>
            <div class="preset-pill-row">
              ${pageBgChoices.map(bg => `
                <button type="button" class="preset-pill-btn ${(activePreset.page_bg || 'solid') === bg.id ? 'active' : ''}" data-preset-page-bg="${bg.id}">${esc(bg.name)}</button>
              `).join('')}
            </div>
          </div>

          <div class="form-group" style="padding-top:12px;border-top:1px solid var(--border);">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:8px;">
              <div>
                <label style="margin:0;">Prompt terminal du Hero (chaque partie personnalisable)</label>
                <div id="promptLivePreview" style="margin-top:6px;display:inline-flex;align-items:center;gap:6px;padding:4px 10px;border-radius:999px;border:1px solid var(--border-strong);background:var(--bg-elevated);font-family:var(--mono);font-size:12.5px;"></div>
              </div>
              <label style="display:inline-flex;align-items:center;gap:7px;font-size:13px;cursor:pointer;color:var(--text);">
                <input type="checkbox" id="cyberPromptEnabled" ${cyberPromptEnabled ? 'checked' : ''}> Afficher le prompt
              </label>
            </div>
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:8px;align-items:end;">
              <div class="form-group" style="margin:0;">
                <label for="cyberUserInput" style="font-size:11.5px;">Utilisateur</label>
                <input type="text" id="cyberUserInput" class="input" style="padding:6px 9px;font-family:var(--mono);font-size:12.5px;" value="${esc(cyberUserVal)}" placeholder="zarev">
              </div>
              <div class="form-group" style="margin:0;">
                <label for="cyberHostInput" style="font-size:11.5px;">Hôte (vide = titre site)</label>
                <input type="text" id="cyberHostInput" class="input" style="padding:6px 9px;font-family:var(--mono);font-size:12.5px;" value="${esc(cyberHostVal)}" placeholder="${esc(fallbackHostVal)}">
              </div>
              <div class="form-group" style="margin:0;">
                <label for="cyberPathInput" style="font-size:11.5px;">Chemin</label>
                <input type="text" id="cyberPathInput" class="input" style="padding:6px 9px;font-family:var(--mono);font-size:12.5px;" value="${esc(cyberPathVal)}" placeholder="~">
              </div>
              <div class="form-group" style="margin:0;">
                <label for="cyberSymbolInput" style="font-size:11.5px;">Symbole</label>
                <input type="text" id="cyberSymbolInput" class="input" style="padding:6px 9px;font-family:var(--mono);font-size:12.5px;" value="${esc(cyberSymbolVal)}" placeholder="$">
              </div>
              <div class="form-group" style="margin:0;grid-column:span 2;">
                <label for="cyberCmdInput" style="font-size:11.5px;">Commande</label>
                <input type="text" id="cyberCmdInput" class="input" style="padding:6px 9px;font-family:var(--mono);font-size:12.5px;" value="${esc(cyberCmdVal)}" placeholder="sudo rm -rf /*">
              </div>
              <div>
                <button type="button" class="btn btn-primary btn-sm" id="saveCyberUserBtn" style="width:100%;">Enregistrer le prompt</button>
              </div>
            </div>
          </div>
        </div>

        <form id="carouselSettingsForm" class="cyber-bg-section form-grid" style="margin-top:8px;padding-top:18px;border-top:1px solid var(--border);">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;">
            <div>
              <h3 style="margin:0;font-size:15px;">Carrousel « À la une » — <span style="color:var(--text);">${esc(activeThemeMeta.name)}</span></h3>
              <p class="muted" style="margin:3px 0 0;font-size:13px;">Activable indépendamment par thème, compatible <strong>Grille</strong> et <strong>Liste Éditoriale</strong>.</p>
            </div>
            <label style="display:flex;align-items:center;gap:8px;font-size:14px;font-weight:600;cursor:pointer;">
              <input type="checkbox" id="carEnabled" ${carouselEnabled ? 'checked' : ''}> Activer sur ${esc(activeThemeMeta.name)}
            </label>
          </div>

          <div class="form-row-3">
            <div class="form-group">
              <label for="carCount">Nombre d'articles max</label>
              <select id="carCount" class="select">
                ${['3', '5', '7', '10'].map(v => `<option value="${v}" ${carouselCount === v ? 'selected' : ''}>${v} articles</option>`).join('')}
              </select>
            </div>
            <div class="form-group">
              <label for="carTransition">Style de transition</label>
              <select id="carTransition" class="select">
                <option value="slide" ${carouselTransition === 'slide' ? 'selected' : ''}>Glissement fluide (Slide)</option>
                <option value="slide-fade" ${carouselTransition === 'slide-fade' ? 'selected' : ''}>Glissement + Fondu (Slide Fade)</option>
                <option value="fade" ${carouselTransition === 'fade' ? 'selected' : ''}>Fondu enchaîné (Fade)</option>
                <option value="zoom" ${carouselTransition === 'zoom' ? 'selected' : ''}>Zoom cinématique (Zoom)</option>
                <option value="blur" ${carouselTransition === 'blur' ? 'selected' : ''}>Flou cinématique (Blur)</option>
                <option value="flip" ${carouselTransition === 'flip' ? 'selected' : ''}>Perspective 3D (Flip)</option>
                <option value="reveal" ${carouselTransition === 'reveal' ? 'selected' : ''}>Révélation / Scan (Reveal)</option>
              </select>
            </div>
            <div class="form-group">
              <label for="carInterval">Temps entre glissements</label>
              <select id="carInterval" class="select">
                ${['3', '5', '7', '10', '15'].map(v => `<option value="${v}" ${carouselInterval === v ? 'selected' : ''}>${v} secondes</option>`).join('')}
              </select>
            </div>
          </div>

          <div style="display:flex;flex-wrap:wrap;gap:16px;font-size:13.5px;">
            <label style="display:flex;align-items:center;gap:7px;cursor:pointer;"><input type="checkbox" id="carAutoplay" ${carouselAutoplay ? 'checked' : ''}> Défilement automatique</label>
            <label style="display:flex;align-items:center;gap:7px;cursor:pointer;"><input type="checkbox" id="carArrows" ${carouselArrows ? 'checked' : ''}> Afficher les flèches ‹ ›</label>
            <label style="display:flex;align-items:center;gap:7px;cursor:pointer;"><input type="checkbox" id="carDots" ${carouselDots ? 'checked' : ''}> Indicateurs & barre de progression</label>
            <label style="display:flex;align-items:center;gap:7px;cursor:pointer;"><input type="checkbox" id="carPauseHover" ${carouselPauseHover ? 'checked' : ''}> Pause au survol</label>
          </div>

          <div>
            <button type="submit" class="btn btn-primary btn-sm">Enregistrer les options du carrousel</button>
          </div>
        </form>
      </div>

      <form id="siteSettingsForm" class="card form-grid">
        <h2 style="margin:0;font-size:17px;">Général</h2>
        <div class="form-row-2">
          <div class="form-group">
            <label for="setTitle">Titre du site</label>
            <input type="text" id="setTitle" class="input" value="${esc(settings.title)}">
          </div>
          <div class="form-group">
            <label for="setPerPage">Articles par page</label>
            <input type="number" id="setPerPage" class="input" min="1" max="50" value="${esc(settings.posts_per_page || '12')}">
          </div>
        </div>
        <div class="form-group">
          <label for="setDesc">Description</label>
          <input type="text" id="setDesc" class="input" value="${esc(settings.description)}">
        </div>
        <div class="form-group">
          <label for="setLogo">URL du logo (optionnel)</label>
          <input type="text" id="setLogo" class="input" placeholder="/content/images/logo.png" value="${esc(settings.logo)}">
        </div>
        <div class="form-group">
          <label for="setCoverImg">Image de partage du site (OpenGraph / réseaux sociaux)</label>
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
            <input type="text" id="setCoverImg" class="input" style="flex:1;min-width:220px;" placeholder="/content/images/couverture.webp" value="${esc(settings.cover_image || '')}">
            <span class="btn btn-sm gp-file-trigger">
              Téléverser
              <input type="file" id="setCoverUpload" accept="image/*" class="gp-file-overlay-input">
            </span>
            <button type="button" class="btn btn-sm" id="setCoverPickBtn">Médiathèque</button>
            <button type="button" class="btn btn-sm btn-danger ${settings.cover_image ? '' : 'hidden'}" id="setCoverClearBtn">Retirer</button>
          </div>
          <div id="setCoverPreview" class="gp-poster-preview ${settings.cover_image ? '' : 'hidden'}" style="margin-top:8px;max-width:380px;">
            ${settings.cover_image ? `<img src="${esc(settings.cover_image)}" alt="Image de partage du site">` : ''}
          </div>
          <span class="muted" style="font-size:12px;">Image affichée lorsqu'on partage l'accueil de ton site sur Discord, WhatsApp, X, Facebook… (format recommandé 1200×630 ou 1200×500).</span>
        </div>
        <div>
          <button type="submit" class="btn btn-primary">Enregistrer les paramètres</button>
        </div>
      </form>

      <div class="card form-grid" id="navSettingsCard">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;">
          <div>
            <h2 style="margin:0;font-size:17px;">Menu de navigation</h2>
            <p class="muted" style="margin:4px 0 0;font-size:13.5px;">Liens affichés dans l'en-tête du site public (les 6 premiers sont visibles directement, les suivants dans « Plus ▾ »).</p>
          </div>
          <button type="button" class="btn btn-sm" id="addNavItemBtn">+ Ajouter un lien</button>
        </div>
        <div id="navEditorList" class="form-grid" style="gap:8px;"></div>
        <div>
          <button type="button" class="btn btn-primary" id="saveNavBtn">Enregistrer le menu</button>
        </div>
      </div>

      <div class="card form-grid" id="footerSettingsCard">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;">
          <div>
            <h2 style="margin:0;font-size:17px;">Pied de page (Footer)</h2>
            <p class="muted" style="margin:4px 0 0;font-size:13.5px;">Personnalisez les liens de navigation du pied de page et la ligne de copyright / mentions légales.</p>
          </div>
          <button type="button" class="btn btn-sm" id="addFooterLinkBtn">+ Ajouter un lien</button>
        </div>
        <div id="footerLinksEditor" class="form-grid" style="gap:8px;"></div>
        <div class="form-group">
          <label for="footerTextInput">Texte de bas de page (copyright / mentions)</label>
          <input type="text" id="footerTextInput" class="input" value="${esc(settings.footer_text || '')}" placeholder="© 2027 Mon Blog · Propulsé par BelgiPress">
        </div>
        <div>
          <button type="button" class="btn btn-primary" id="saveFooterBtn">Enregistrer le pied de page</button>
        </div>
      </div>

      <form id="commentsSettingsForm" class="card form-grid">
        <div>
          <h2 style="margin:0;font-size:17px;">Commentaires (optionnel)</h2>
          <p class="muted" style="margin:4px 0 0;font-size:13.5px;">Intégrez en 1 clic un système de commentaires externe respectueux de la vie privée (zéro script chargé si désactivé).</p>
        </div>
        <div class="form-group" style="max-width:340px;">
          <label for="commentsProvider">Fournisseur</label>
          <select id="commentsProvider" class="select">
            <option value="none" ${(settings.comments_provider || 'none') === 'none' ? 'selected' : ''}>Désactivé (aucun script)</option>
            <option value="giscus" ${settings.comments_provider === 'giscus' ? 'selected' : ''}>Giscus (GitHub Discussions)</option>
            <option value="cusdis" ${settings.comments_provider === 'cusdis' ? 'selected' : ''}>Cusdis (Auto-hébergé / léger)</option>
            <option value="remark42" ${settings.comments_provider === 'remark42' ? 'selected' : ''}>Remark42 (Auto-hébergé)</option>
          </select>
        </div>
        <div id="commentsConfigFields" class="form-grid"></div>
        <div>
          <button type="submit" class="btn btn-primary">Enregistrer les commentaires</button>
        </div>
      </form>

      <div class="card form-grid">
        <h2 style="margin:0;font-size:17px;">Apparence de l'administration</h2>
        <div class="form-group" style="max-width:320px;">
          <label for="uiMode">Mode d'affichage</label>
          <select id="uiMode" class="select">
            <option value="auto" ${(prefs.mode || 'auto') === 'auto' ? 'selected' : ''}>Auto (système)</option>
            <option value="dark" ${prefs.mode === 'dark' ? 'selected' : ''}>Sombre</option>
            <option value="light" ${prefs.mode === 'light' ? 'selected' : ''}>Clair</option>
          </select>
        </div>
      </div>

      <form id="codeInjectionForm" class="card form-grid">
        <div>
          <h2 style="margin:0;font-size:17px;">Injection de code (Site public)</h2>
          <p class="muted" style="margin:4px 0 0;font-size:13.5px;">Ajoutez des balises dans le <code>&lt;head&gt;</code> (Google Search Console, analytics Umami/Plausible...) ou avant <code>&lt;/body&gt;</code>.</p>
        </div>
        <div class="form-group">
          <label for="ciHead">En-tête du site (&lt;head&gt;)</label>
          <textarea id="ciHead" class="textarea textarea-mono" style="min-height:110px;" placeholder='<meta name="google-site-verification" content="..." />'>${esc(settings.codeinjection_head)}</textarea>
        </div>
        <div class="form-group">
          <label for="ciFoot">Pied de page (avant &lt;/body&gt;)</label>
          <textarea id="ciFoot" class="textarea textarea-mono" style="min-height:90px;" placeholder="<script ...></script>">${esc(settings.codeinjection_foot)}</textarea>
        </div>
        <div>
          <button type="submit" class="btn btn-primary">Enregistrer l'injection de code</button>
        </div>
      </form>

      <form id="passwordForm" class="card form-grid">
        <div>
          <h2 style="margin:0;font-size:17px;">Sécurité — Compte administrateur</h2>
          <p class="muted" style="margin:4px 0 0;font-size:13.5px;">Modifiez votre email de connexion, votre nom ou votre mot de passe avant la mise en production.</p>
        </div>
        <div class="form-row-2">
          <div class="form-group">
            <label for="accEmail">Email administrateur</label>
            <input type="email" id="accEmail" class="input" value="${esc(currentUser?.email || '')}" required>
          </div>
          <div class="form-group">
            <label for="accName">Nom affiché</label>
            <input type="text" id="accName" class="input" value="${esc(currentUser?.name || '')}" required>
          </div>
        </div>
        <div class="form-row-2">
          <div class="form-group">
            <label for="curPass">Mot de passe actuel (requis pour valider)</label>
            <input type="password" id="curPass" class="input" autocomplete="current-password" required>
          </div>
          <div class="form-group">
            <label for="newPass">Nouveau mot de passe (optionnel, min. 8 car.)</label>
            <input type="password" id="newPass" class="input" minlength="8" autocomplete="new-password" placeholder="Laisser vide pour ne pas changer">
          </div>
        </div>
        <div>
          <button type="submit" class="btn btn-primary">Mettre à jour le compte</button>
        </div>
      </form>

      <div class="card form-grid" id="twoFaCard">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;">
          <div>
            <h2 style="margin:0;font-size:17px;">Sécurité — Authentification à deux facteurs (2FA / TOTP)</h2>
            <p class="muted" style="margin:4px 0 0;font-size:13.5px;">Protégez l'accès admin avec une application TOTP (Ente Auth, Bitwarden, Authy, Google Authenticator, 1Password...).</p>
          </div>
          ${currentUser?.totp_enabled
            ? '<span class="badge badge-success" style="font-size:12px;padding:4px 10px;">Activée</span>'
            : '<span class="badge" style="font-size:12px;padding:4px 10px;">Désactivée</span>'}
        </div>

        <div id="twoFaBody">
          ${currentUser?.totp_enabled ? `
            <p class="muted" style="margin:0 0 14px;font-size:13.5px;">
              La double authentification est active sur votre compte.
              Codes de récupération restants : <strong>${currentUser.recovery_codes_left ?? 0}</strong>.
            </p>
            <form id="disable2faForm" class="form-grid">
              <div class="form-row-2">
                <div class="form-group">
                  <label for="dis2faPass">Mot de passe actuel</label>
                  <input type="password" id="dis2faPass" class="input" required autocomplete="current-password">
                </div>
                <div class="form-group">
                  <label for="dis2faCode">Code 2FA (ou code de récupération)</label>
                  <input type="text" id="dis2faCode" class="input" required placeholder="123456" style="font-family:var(--mono);">
                </div>
              </div>
              <div>
                <button type="submit" class="btn btn-danger">Désactiver la 2FA</button>
              </div>
            </form>
          ` : `
            <div>
              <button type="button" class="btn btn-primary" id="start2faBtn">Configurer la 2FA (QR Code)</button>
            </div>
            <div id="twoFaSetupBox" class="hidden" style="margin-top:16px;padding-top:16px;border-top:1px solid var(--border);"></div>
          `}
        </div>
      </div>
    </div>
  `;

  async function saveActivePreset(patch, toastMsg) {
    const nextPresets = {
      ...allPresets,
      [activeSiteTheme]: { ...activePreset, ...patch }
    };
    const merged = nextPresets[activeSiteTheme];
    try {
      await api('/api/admin/settings', {
        method: 'PUT',
        body: JSON.stringify({ theme_presets: JSON.stringify(nextPresets) })
      });
      window.GPTheme.set({
        siteTheme: activeSiteTheme,
        accent: merged.accent,
        customAccent: merged.custom_accent,
        cardBorder: merged.card_border,
        surfacePalette: merged.surface_palette,
        bgCustom: merged.bg_custom,
        surfaceCustom: merged.surface_custom,
        articleSurface: merged.article_surface,
        articleBgCustom: merged.article_bg_custom,
        codeStyle: merged.code_style,
        codeLines: merged.code_lines,
        radius: merged.radius,
        heroBg: merged.hero_bg,
        cyberBg: merged.hero_bg,
        pageBg: merged.page_bg,
        headerStyle: merged.header_style,
        readingWidth: merged.reading_width,
        videoSize: merged.video_size
      });
      if (toastMsg) showToast(toastMsg);
      renderSettings(main);
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  main.querySelectorAll('[data-pick-theme]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const chosen = btn.dataset.pickTheme;
      try {
        await api('/api/admin/settings', {
          method: 'PUT',
          body: JSON.stringify({ site_theme: chosen })
        });
        const chosenPreset = window.GPTheme.resolvePreset(chosen, allPresets, settings);
        window.GPTheme.set({
          siteTheme: chosen,
          accent: chosenPreset.accent,
          customAccent: chosenPreset.custom_accent,
          cardBorder: chosenPreset.card_border,
          articleSurface: chosenPreset.article_surface,
          articleBgCustom: chosenPreset.article_bg_custom,
          codeStyle: chosenPreset.code_style,
          codeLines: chosenPreset.code_lines,
          radius: chosenPreset.radius,
          heroBg: chosenPreset.hero_bg,
          cyberBg: chosenPreset.hero_bg
        });
        const label = themes.find(t => t.id === chosen)?.name || chosen;
        showToast(`Thème « ${label} » activé avec son profil personnalisé.`);
        renderSettings(main);
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });

  main.querySelectorAll('[data-pick-layout]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const chosen = btn.dataset.pickLayout;
      try {
        await api('/api/admin/settings', {
          method: 'PUT',
          body: JSON.stringify({ home_layout: chosen })
        });
        const label = homeLayouts.find(l => l.id === chosen)?.name || chosen;
        showToast(`Disposition « ${label} » activée.`);
        renderSettings(main);
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });

  main.querySelectorAll('[data-preset-accent]').forEach(btn => {
    btn.addEventListener('click', () => {
      saveActivePreset({ accent: btn.dataset.presetAccent }, `Couleur d'accent mise à jour pour ${activeThemeMeta.name}.`);
    });
  });

  document.getElementById('customAccentInput')?.addEventListener('change', (e) => {
    saveActivePreset({ accent: 'custom', custom_accent: e.target.value }, `Couleur personnalisée ${e.target.value} appliquée à ${activeThemeMeta.name}.`);
  });

  main.querySelectorAll('[data-preset-border]').forEach(btn => {
    btn.addEventListener('click', () => {
      const labels = { thin: 'Bord à bord', bold: 'Encadrées (Belginux)', floating: 'Flottantes (Détachées)' };
      saveActivePreset({ card_border: btn.dataset.presetBorder }, `Cartes « ${labels[btn.dataset.presetBorder]} » pour ${activeThemeMeta.name}.`);
    });
  });

  main.querySelectorAll('[data-preset-palette]').forEach(btn => {
    btn.addEventListener('click', () => {
      const sp = surfacePalettes.find(x => x.id === btn.dataset.presetPalette);
      saveActivePreset({ surface_palette: btn.dataset.presetPalette }, `Ambiance « ${sp?.name || btn.dataset.presetPalette} » appliquée à ${activeThemeMeta.name}.`);
    });
  });

  document.getElementById('customSiteBgInput')?.addEventListener('change', (e) => {
    saveActivePreset({ surface_palette: 'custom', bg_custom: e.target.value }, `Fond de page ${e.target.value} appliqué.`);
  });
  document.getElementById('customSiteSurfaceInput')?.addEventListener('change', (e) => {
    saveActivePreset({ surface_palette: 'custom', surface_custom: e.target.value }, `Fond des cartes ${e.target.value} appliqué.`);
  });

  main.querySelectorAll('[data-preset-header]').forEach(btn => {
    btn.addEventListener('click', () => {
      const hs = headerStyles.find(x => x.id === btn.dataset.presetHeader);
      saveActivePreset({ header_style: btn.dataset.presetHeader }, `En-tête « ${hs?.label || btn.dataset.presetHeader} » appliqué.`);
    });
  });

  main.querySelectorAll('[data-preset-reading-width]').forEach(btn => {
    btn.addEventListener('click', () => {
      const rw = readingWidths.find(x => x.id === btn.dataset.presetReadingWidth);
      saveActivePreset({ reading_width: btn.dataset.presetReadingWidth }, `Largeur de lecture « ${rw?.label || btn.dataset.presetReadingWidth} » appliquée.`);
    });
  });

  main.querySelectorAll('[data-preset-video-size]').forEach(btn => {
    btn.addEventListener('click', () => {
      const vs = videoSizeChoices.find(x => x.id === btn.dataset.presetVideoSize);
      saveActivePreset({ video_size: btn.dataset.presetVideoSize }, `Taille vidéo par défaut « ${vs?.label || btn.dataset.presetVideoSize} » appliquée.`);
    });
  });

  main.querySelectorAll('[data-preset-page-bg]').forEach(btn => {
    btn.addEventListener('click', () => {
      const bg = pageBgChoices.find(x => x.id === btn.dataset.presetPageBg);
      saveActivePreset({ page_bg: btn.dataset.presetPageBg }, `Texture de page « ${bg?.name || btn.dataset.presetPageBg} » appliquée à ${activeThemeMeta.name}.`);
    });
  });

  main.querySelectorAll('[data-preset-article-surface]').forEach(btn => {
    btn.addEventListener('click', () => {
      const v = btn.dataset.presetArticleSurface;
      const label = v === 'sheet' ? 'Feuille détachée (Belginux)' : 'Ouvert (fond de page)';
      saveActivePreset({ article_surface: v }, `Corps des articles « ${label} » pour ${activeThemeMeta.name}.`);
    });
  });

  document.getElementById('customArticleBgInput')?.addEventListener('change', (e) => {
    saveActivePreset({ article_surface: 'sheet', article_bg_custom: e.target.value }, `Teinte du corps d'article ${e.target.value} appliquée à ${activeThemeMeta.name}.`);
  });

  document.getElementById('resetArticleBgBtn')?.addEventListener('click', () => {
    saveActivePreset({ article_bg_custom: '' }, `Teinte automatique rétablie pour ${activeThemeMeta.name}.`);
  });

  main.querySelectorAll('[data-preset-code]').forEach(btn => {
    btn.addEventListener('click', () => {
      const label = codeStyles.find(c => c.id === btn.dataset.presetCode)?.label || btn.dataset.presetCode;
      saveActivePreset({ code_style: btn.dataset.presetCode }, `Blocs de code « ${label} » pour ${activeThemeMeta.name}.`);
    });
  });

  document.getElementById('presetCodeLines')?.addEventListener('change', (e) => {
    saveActivePreset({ code_lines: e.target.checked }, e.target.checked ? 'Numéros de ligne activés.' : 'Numéros de ligne masqués.');
  });

  main.querySelectorAll('[data-preset-radius]').forEach(btn => {
    btn.addEventListener('click', () => {
      saveActivePreset({ radius: btn.dataset.presetRadius }, `Arrondi ${btn.dataset.presetRadius} px appliqué à ${activeThemeMeta.name}.`);
    });
  });

  main.querySelectorAll('[data-preset-hero-bg]').forEach(btn => {
    btn.addEventListener('click', () => {
      const label = heroBgChoices.find(b => b.id === btn.dataset.presetHeroBg)?.name || btn.dataset.presetHeroBg;
      saveActivePreset({ hero_bg: btn.dataset.presetHeroBg }, `Fond du Hero « ${label} » pour ${activeThemeMeta.name}.`);
    });
  });

  document.getElementById('resetThemePresetBtn')?.addEventListener('click', async () => {
    const nextPresets = { ...allPresets };
    delete nextPresets[activeSiteTheme];
    try {
      await api('/api/admin/settings', {
        method: 'PUT',
        body: JSON.stringify({ theme_presets: JSON.stringify(nextPresets) })
      });
      const def = window.GPTheme.defaults[activeSiteTheme];
      window.GPTheme.set({
        siteTheme: activeSiteTheme,
        accent: def.accent,
        customAccent: def.custom_accent,
        cardBorder: def.card_border,
        codeStyle: def.code_style,
        codeLines: def.code_lines,
        radius: def.radius,
        heroBg: def.hero_bg,
        cyberBg: def.hero_bg
      });
      showToast(`Thème « ${activeThemeMeta.name} » réinitialisé par défaut.`);
      renderSettings(main);
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  document.getElementById('carouselSettingsForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const enabled = document.getElementById('carEnabled').checked;
    const nextPresets = {
      ...allPresets,
      [activeSiteTheme]: { ...activePreset, carousel_enabled: enabled }
    };
    try {
      await api('/api/admin/settings', {
        method: 'PUT',
        body: JSON.stringify({
          theme_presets: JSON.stringify(nextPresets),
          carousel_enabled: enabled ? 'true' : 'false',
          carousel_count: document.getElementById('carCount').value,
          carousel_transition: document.getElementById('carTransition').value,
          carousel_interval: document.getElementById('carInterval').value,
          carousel_autoplay: document.getElementById('carAutoplay').checked ? 'true' : 'false',
          carousel_arrows: document.getElementById('carArrows').checked ? 'true' : 'false',
          carousel_dots: document.getElementById('carDots').checked ? 'true' : 'false',
          carousel_pause_hover: document.getElementById('carPauseHover').checked ? 'true' : 'false'
        })
      });
      showToast(`Options du carrousel enregistrées pour ${activeThemeMeta.name} !`);
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  function updatePromptPreview() {
    const prev = document.getElementById('promptLivePreview');
    if (!prev) return;
    const enabled = document.getElementById('cyberPromptEnabled')?.checked;
    if (!enabled) {
      prev.innerHTML = '<span class="muted">Prompt masqué</span>';
      return;
    }
    const u = document.getElementById('cyberUserInput')?.value.trim() || '';
    const h = document.getElementById('cyberHostInput')?.value.trim() || fallbackHostVal;
    const p = document.getElementById('cyberPathInput')?.value.trim() || '';
    const sym = document.getElementById('cyberSymbolInput')?.value.trim() || '$';
    const cmd = document.getElementById('cyberCmdInput')?.value.trim() || '';
    const uh = u && h ? `${u}@${h}` : (u || h);
    const prefix = `${uh}${p ? `:${p}` : ''}${sym}`;
    prev.innerHTML = `<strong style="color:var(--text);">${esc(prefix)}</strong>${cmd ? ` <span class="muted">${esc(cmd)}</span>` : ''}`;
  }
  ['cyberPromptEnabled', 'cyberUserInput', 'cyberHostInput', 'cyberPathInput', 'cyberSymbolInput', 'cyberCmdInput'].forEach(id => {
    document.getElementById(id)?.addEventListener('input', updatePromptPreview);
    document.getElementById(id)?.addEventListener('change', updatePromptPreview);
  });
  updatePromptPreview();

  document.getElementById('saveCyberUserBtn')?.addEventListener('click', async () => {
    const enabled = document.getElementById('cyberPromptEnabled').checked ? 'true' : 'false';
    const user = document.getElementById('cyberUserInput').value.trim();
    const host = document.getElementById('cyberHostInput').value.trim();
    const pathVal = document.getElementById('cyberPathInput').value.trim();
    const symbol = document.getElementById('cyberSymbolInput').value.trim() || '$';
    const cmd = document.getElementById('cyberCmdInput').value.trim();
    try {
      await api('/api/admin/settings', {
        method: 'PUT',
        body: JSON.stringify({
          cyber_prompt_enabled: enabled,
          cyber_user: user,
          cyber_host: host,
          cyber_path: pathVal,
          cyber_symbol: symbol,
          cyber_cmd: cmd
        })
      });
      showToast('Prompt terminal enregistré !');
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  const setCoverInput = document.getElementById('setCoverImg');
  const setCoverPreview = document.getElementById('setCoverPreview');
  const setCoverClearBtn = document.getElementById('setCoverClearBtn');
  const refreshSiteCover = (url) => {
    const clean = String(url || '').trim();
    if (setCoverInput) setCoverInput.value = clean;
    if (clean) {
      setCoverPreview.innerHTML = `<img src="${esc(clean)}" alt="Image de partage du site">`;
      setCoverPreview.classList.remove('hidden');
      setCoverClearBtn?.classList.remove('hidden');
    } else {
      setCoverPreview.innerHTML = '';
      setCoverPreview.classList.add('hidden');
      setCoverClearBtn?.classList.add('hidden');
    }
  };
  setCoverInput?.addEventListener('input', () => refreshSiteCover(setCoverInput.value));
  document.getElementById('setCoverUpload')?.addEventListener('change', async (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    try {
      showToast('Téléversement de l\'image de partage...');
      const url = await uploadMediaWithProgress(f);
      refreshSiteCover(url);
      showToast('Image chargée — clique sur Enregistrer les paramètres.');
    } catch (err) {
      showToast(err.message, 'error');
    }
  });
  document.getElementById('setCoverPickBtn')?.addEventListener('click', () => {
    openMediaPicker((url) => {
      refreshSiteCover(url);
      showToast('Image sélectionnée — clique sur Enregistrer les paramètres.');
    });
  });
  setCoverClearBtn?.addEventListener('click', () => refreshSiteCover(''));

  document.getElementById('siteSettingsForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await api('/api/admin/settings', {
        method: 'PUT',
        body: JSON.stringify({
          title: document.getElementById('setTitle').value,
          description: document.getElementById('setDesc').value,
          logo: document.getElementById('setLogo').value,
          cover_image: document.getElementById('setCoverImg').value.trim(),
          posts_per_page: document.getElementById('setPerPage').value
        })
      });
      showToast('Paramètres enregistrés.');
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  // Navigation menu editor
  let navItemsState = Array.isArray(settings.navigation) && settings.navigation.length
    ? settings.navigation.map(it => ({ label: String(it.label || ''), url: String(it.url || '') }))
    : [{ label: 'Accueil', url: '/' }];

  function renderNavEditor() {
    const listEl = document.getElementById('navEditorList');
    if (!listEl) return;
    if (!navItemsState.length) {
      listEl.innerHTML = '<p class="muted" style="margin:0;font-size:13px;">Aucun lien dans le menu. Cliquez sur « + Ajouter un lien ».</p>';
      return;
    }
    listEl.innerHTML = navItemsState.map((item, idx) => `
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
        <input type="text" class="input" data-nav-label="${idx}" value="${esc(item.label)}" placeholder="Libellé (ex: Tutoriels)" style="flex:1;min-width:140px;">
        <input type="text" class="input" data-nav-url="${idx}" value="${esc(item.url)}" placeholder="/tag/docker/ ou https://..." style="flex:1.4;min-width:180px;font-family:var(--mono);font-size:13px;">
        <div style="display:flex;gap:4px;">
          <button type="button" class="btn btn-sm" data-nav-up="${idx}" ${idx === 0 ? 'disabled' : ''} title="Monter">↑</button>
          <button type="button" class="btn btn-sm" data-nav-down="${idx}" ${idx === navItemsState.length - 1 ? 'disabled' : ''} title="Descendre">↓</button>
          <button type="button" class="btn btn-danger btn-sm" data-nav-del="${idx}" title="Supprimer">×</button>
        </div>
      </div>
    `).join('');

    listEl.querySelectorAll('[data-nav-label]').forEach(inp => {
      inp.addEventListener('input', () => { navItemsState[Number(inp.dataset.navLabel)].label = inp.value; });
    });
    listEl.querySelectorAll('[data-nav-url]').forEach(inp => {
      inp.addEventListener('input', () => { navItemsState[Number(inp.dataset.navUrl)].url = inp.value; });
    });
    listEl.querySelectorAll('[data-nav-up]').forEach(btn => {
      btn.onclick = () => {
        const i = Number(btn.dataset.navUp);
        if (i <= 0) return;
        [navItemsState[i - 1], navItemsState[i]] = [navItemsState[i], navItemsState[i - 1]];
        renderNavEditor();
      };
    });
    listEl.querySelectorAll('[data-nav-down]').forEach(btn => {
      btn.onclick = () => {
        const i = Number(btn.dataset.navDown);
        if (i >= navItemsState.length - 1) return;
        [navItemsState[i], navItemsState[i + 1]] = [navItemsState[i + 1], navItemsState[i]];
        renderNavEditor();
      };
    });
    listEl.querySelectorAll('[data-nav-del]').forEach(btn => {
      btn.onclick = () => {
        navItemsState.splice(Number(btn.dataset.navDel), 1);
        renderNavEditor();
      };
    });
  }
  renderNavEditor();

  document.getElementById('addNavItemBtn').onclick = () => {
    navItemsState.push({ label: '', url: '/' });
    renderNavEditor();
  };

  document.getElementById('saveNavBtn').onclick = async () => {
    const cleaned = navItemsState
      .map(it => ({ label: it.label.trim(), url: it.url.trim() }))
      .filter(it => it.label && it.url);
    if (!cleaned.length) {
      return showToast('Ajoutez au moins un lien avec un libellé et une URL.', 'error');
    }
    try {
      await api('/api/admin/settings', {
        method: 'PUT',
        body: JSON.stringify({ navigation: cleaned })
      });
      navItemsState = cleaned;
      renderNavEditor();
      showToast('Menu de navigation enregistré.');
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  // Footer editor
  let footerLinksState = Array.isArray(settings.footer_links) && settings.footer_links.length
    ? settings.footer_links.map(it => ({ label: String(it.label || ''), url: String(it.url || '') }))
    : [{ label: 'Accueil', url: '/' }, { label: 'Tous les tags', url: '/tag/' }, { label: 'Flux RSS', url: '/rss.xml' }];

  function renderFooterLinksEditor() {
    const listEl = document.getElementById('footerLinksEditor');
    if (!listEl) return;
    listEl.innerHTML = footerLinksState.map((item, idx) => `
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
        <input type="text" class="input" data-fl-label="${idx}" value="${esc(item.label)}" placeholder="Libellé (ex: Mentions légales)" style="flex:1;min-width:140px;">
        <input type="text" class="input" data-fl-url="${idx}" value="${esc(item.url)}" placeholder="/mentions-legales/ ou https://..." style="flex:1.4;min-width:180px;font-family:var(--mono);font-size:13px;">
        <button type="button" class="btn btn-danger btn-sm" data-fl-del="${idx}" title="Supprimer">×</button>
      </div>
    `).join('');
    listEl.querySelectorAll('[data-fl-label]').forEach(inp => {
      inp.addEventListener('input', () => { footerLinksState[Number(inp.dataset.flLabel)].label = inp.value; });
    });
    listEl.querySelectorAll('[data-fl-url]').forEach(inp => {
      inp.addEventListener('input', () => { footerLinksState[Number(inp.dataset.flUrl)].url = inp.value; });
    });
    listEl.querySelectorAll('[data-fl-del]').forEach(btn => {
      btn.onclick = () => { footerLinksState.splice(Number(btn.dataset.flDel), 1); renderFooterLinksEditor(); };
    });
  }
  renderFooterLinksEditor();
  document.getElementById('addFooterLinkBtn').onclick = () => {
    footerLinksState.push({ label: '', url: '/' });
    renderFooterLinksEditor();
  };
  document.getElementById('saveFooterBtn').onclick = async () => {
    const cleaned = footerLinksState.map(it => ({ label: it.label.trim(), url: it.url.trim() })).filter(it => it.label && it.url);
    try {
      await api('/api/admin/settings', {
        method: 'PUT',
        body: JSON.stringify({
          footer_links: cleaned,
          footer_text: document.getElementById('footerTextInput').value.trim()
        })
      });
      footerLinksState = cleaned;
      renderFooterLinksEditor();
      showToast('Pied de page enregistré.');
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  // Comments provider configuration
  const cCfg = settings.comments_config && typeof settings.comments_config === 'object' ? settings.comments_config : {};
  function renderCommentsFields(provider) {
    const box = document.getElementById('commentsConfigFields');
    if (!box) return;
    if (provider === 'giscus') {
      box.innerHTML = `
        <div class="form-row-2">
          <div class="form-group"><label>Dépôt GitHub (user/repo)</label><input type="text" id="ccRepo" class="input" value="${esc(cCfg.repo || '')}" placeholder="zarevskaya/BelgiPress"></div>
          <div class="form-group"><label>Repo ID</label><input type="text" id="ccRepoId" class="input" value="${esc(cCfg.repo_id || '')}" placeholder="R_kgDO..."></div>
        </div>
        <div class="form-row-2">
          <div class="form-group"><label>Catégorie Discussions</label><input type="text" id="ccCat" class="input" value="${esc(cCfg.category || 'Announcements')}"></div>
          <div class="form-group"><label>Category ID</label><input type="text" id="ccCatId" class="input" value="${esc(cCfg.category_id || '')}" placeholder="DIC_kwDO..."></div>
        </div>`;
    } else if (provider === 'cusdis') {
      box.innerHTML = `
        <div class="form-row-2">
          <div class="form-group"><label>URL Cusdis (Host)</label><input type="url" id="ccHost" class="input" value="${esc(cCfg.host || 'https://cusdis.com')}" placeholder="https://cusdis.votre-domaine.com"></div>
          <div class="form-group"><label>App ID</label><input type="text" id="ccAppId" class="input" value="${esc(cCfg.app_id || '')}" placeholder="xxxxxxxx-xxxx-..."></div>
        </div>`;
    } else if (provider === 'remark42') {
      box.innerHTML = `
        <div class="form-row-2">
          <div class="form-group"><label>URL Remark42 (Host)</label><input type="url" id="ccHost" class="input" value="${esc(cCfg.host || '')}" placeholder="https://comments.votre-domaine.com"></div>
          <div class="form-group"><label>Site ID</label><input type="text" id="ccSiteId" class="input" value="${esc(cCfg.site_id || 'belgipress')}" placeholder="belgipress"></div>
        </div>`;
    } else {
      box.innerHTML = '';
    }
  }
  const commentsProviderEl = document.getElementById('commentsProvider');
  renderCommentsFields(commentsProviderEl.value);
  commentsProviderEl.addEventListener('change', (e) => renderCommentsFields(e.target.value));
  document.getElementById('commentsSettingsForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const provider = commentsProviderEl.value;
    let cfg = {};
    if (provider === 'giscus') {
      cfg = {
        repo: document.getElementById('ccRepo')?.value.trim() || '',
        repo_id: document.getElementById('ccRepoId')?.value.trim() || '',
        category: document.getElementById('ccCat')?.value.trim() || 'Announcements',
        category_id: document.getElementById('ccCatId')?.value.trim() || ''
      };
    } else if (provider === 'cusdis') {
      cfg = {
        host: document.getElementById('ccHost')?.value.trim() || '',
        app_id: document.getElementById('ccAppId')?.value.trim() || ''
      };
    } else if (provider === 'remark42') {
      cfg = {
        host: document.getElementById('ccHost')?.value.trim() || '',
        site_id: document.getElementById('ccSiteId')?.value.trim() || ''
      };
    }
    try {
      await api('/api/admin/settings', {
        method: 'PUT',
        body: JSON.stringify({ comments_provider: provider, comments_config: cfg })
      });
      showToast('Paramètres de commentaires enregistrés.');
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  document.getElementById('uiMode').addEventListener('change', (e) => {
    window.GPTheme.set({ mode: e.target.value });
  });

  document.getElementById('codeInjectionForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await api('/api/admin/settings', {
        method: 'PUT',
        body: JSON.stringify({
          codeinjection_head: document.getElementById('ciHead').value,
          codeinjection_foot: document.getElementById('ciFoot').value
        })
      });
      showToast('Injection de code enregistrée.');
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  document.getElementById('passwordForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const res = await api('/api/auth/account', {
        method: 'PUT',
        body: JSON.stringify({
          email: document.getElementById('accEmail').value.trim(),
          name: document.getElementById('accName').value.trim(),
          currentPassword: document.getElementById('curPass').value,
          newPassword: document.getElementById('newPass').value
        })
      });
      if (res.user) currentUser = res.user;
      document.getElementById('curPass').value = '';
      document.getElementById('newPass').value = '';
      showToast('Compte administrateur mis à jour.');
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  document.getElementById('start2faBtn')?.addEventListener('click', async () => {
    const box = document.getElementById('twoFaSetupBox');
    try {
      const data = await api('/api/auth/2fa/setup', { method: 'POST' });
      box.classList.remove('hidden');
      box.innerHTML = `
        <div style="display:flex;gap:20px;flex-wrap:wrap;align-items:flex-start;">
          <div style="background:#ffffff;padding:10px;border-radius:12px;border:1px solid var(--border);flex-shrink:0;">
            <img src="${data.qrDataUrl}" alt="QR Code 2FA" style="display:block;width:190px;height:190px;">
          </div>
          <div style="flex:1;min-width:240px;" class="form-grid">
            <div>
              <strong style="font-size:14.5px;">1. Scannez ce QR Code</strong>
              <p class="muted" style="margin:4px 0 8px;font-size:13px;">Ou saisissez manuellement la clé secrète :</p>
              <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
                <code style="padding:6px 10px;border-radius:8px;background:var(--bg-elevated);border:1px solid var(--border);font-size:12.5px;letter-spacing:0.06em;word-break:break-all;">${esc(data.secret)}</code>
                <button type="button" class="btn btn-sm" id="copy2faSecretBtn">Copier</button>
              </div>
            </div>
            <form id="enable2faForm" class="form-grid">
              <strong style="font-size:14.5px;">2. Confirmez avec un code</strong>
              <div class="form-row-2">
                <div class="form-group">
                  <label for="en2faPass">Mot de passe actuel</label>
                  <input type="password" id="en2faPass" class="input" required autocomplete="current-password">
                </div>
                <div class="form-group">
                  <label for="en2faCode">Code à 6 chiffres</label>
                  <input type="text" id="en2faCode" class="input" required inputmode="numeric" autocomplete="one-time-code" placeholder="123456" style="font-family:var(--mono);letter-spacing:0.12em;">
                </div>
              </div>
              <div>
                <button type="submit" class="btn btn-primary">Activer la 2FA</button>
              </div>
            </form>
          </div>
        </div>
      `;

      document.getElementById('copy2faSecretBtn').onclick = async () => {
        try {
          await copyTextToClipboard(data.secret);
          showToast('Clé secrète copiée.');
        } catch {
          showToast('Impossible de copier automatiquement.', 'error');
        }
      };

      document.getElementById('enable2faForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        try {
          const res = await api('/api/auth/2fa/enable', {
            method: 'POST',
            body: JSON.stringify({
              currentPassword: document.getElementById('en2faPass').value,
              code: document.getElementById('en2faCode').value
            })
          });
          currentUser.totp_enabled = true;
          currentUser.recovery_codes_left = (res.recoveryCodes || []).length;
          showToast('Authentification 2FA activée ! Conservez vos codes de récupération.');
          const body = document.getElementById('twoFaBody');
          const codesText = (res.recoveryCodes || []).join('\n');
          body.innerHTML = `
            <div style="padding:16px;border-radius:12px;background:var(--bg-elevated);border:1px solid var(--border-strong);">
              <strong style="font-size:15px;">Codes de récupération (à enregistrer maintenant)</strong>
              <p class="muted" style="margin:4px 0 12px;font-size:13px;">Chaque code est à usage unique et vous permet de vous connecter si vous perdez votre téléphone. Ils ne seront plus affichés ensuite.</p>
              <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:8px;margin-bottom:14px;">
                ${(res.recoveryCodes || []).map(c => `<code style="padding:7px 10px;border-radius:8px;background:var(--surface);border:1px solid var(--border);text-align:center;font-size:13.5px;letter-spacing:0.06em;">${esc(c)}</code>`).join('')}
              </div>
              <div style="display:flex;gap:8px;flex-wrap:wrap;">
                <button type="button" class="btn btn-primary btn-sm" id="copyRecoveryBtn">Copier tous les codes</button>
                <button type="button" class="btn btn-sm" id="done2faBtn">J'ai sauvegardé mes codes</button>
              </div>
            </div>
          `;
          document.getElementById('copyRecoveryBtn').onclick = async () => {
            try {
              await copyTextToClipboard(codesText);
              showToast('Codes de récupération copiés.');
            } catch {
              showToast('Impossible de copier automatiquement.', 'error');
            }
          };
          document.getElementById('done2faBtn').onclick = () => renderSettings(main);
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  document.getElementById('disable2faForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await api('/api/auth/2fa/disable', {
        method: 'POST',
        body: JSON.stringify({
          currentPassword: document.getElementById('dis2faPass').value,
          code: document.getElementById('dis2faCode').value
        })
      });
      currentUser.totp_enabled = false;
      currentUser.recovery_codes_left = 0;
      showToast('Authentification 2FA désactivée.');
      renderSettings(main);
    } catch (err) {
      showToast(err.message, 'error');
    }
  });
}

// ==================== BOOT ====================

let adminScrollSaveRaf = 0;
window.addEventListener('scroll', () => {
  if (!adminScrollReady || isRestoringAdminScroll) return;
  if (!adminScrollSaveRaf) {
    adminScrollSaveRaf = requestAnimationFrame(() => {
      adminScrollSaveRaf = 0;
      saveAdminScroll();
    });
  }
}, { passive: true });
window.addEventListener('pagehide', saveAdminScroll);
window.addEventListener('beforeunload', saveAdminScroll);

(async () => {
  try {
    const res = await api('/api/auth/me');
    if (res.authenticated) {
      currentUser = res.user;
      renderShell();
      let initial = { view: 'dashboard', param: null };
      try {
        const saved = JSON.parse(sessionStorage.getItem('belgipress.admin.view') || 'null');
        if (saved && saved.view) initial = saved;
      } catch {}
      navigate(initial.view, initial.param, { restoreScroll: true });
    } else {
      renderLogin();
    }
  } catch {
    renderLogin();
  }
})();
