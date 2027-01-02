const appEl = document.getElementById('app');
const siteTitleEl = document.getElementById('siteTitle');
const siteBrandEl = document.getElementById('siteBrand');
const siteNavEl = document.getElementById('siteNav');
const mobileNavDrawer = document.getElementById('mobileNavDrawer');
const mobileMenuBtn = document.getElementById('mobileMenuBtn');
const footerBrandEl = document.getElementById('footerBrand');
const footerTitleEl = document.getElementById('footerTitle');
const footerDescEl = document.getElementById('footerDesc');
const footerTagsEl = document.getElementById('footerTags');
const footerCopyEl = document.getElementById('footerCopy');
const progressBar = document.getElementById('readingProgress');
const backToTopBtn = document.getElementById('backToTop');

// Command Palette elements
const cmdPalette = document.getElementById('cmdPalette');
const cmdInput = document.getElementById('cmdInput');
const cmdResults = document.getElementById('cmdResults');
const cmdCloseBtn = document.getElementById('cmdCloseBtn');

// Lightbox elements
const lightbox = document.getElementById('lightbox');
const lightboxImg = document.getElementById('lightboxImg');
const lightboxCaption = document.getElementById('lightboxCaption');
const lightboxClose = document.getElementById('lightboxClose');
const lightboxCounter = document.getElementById('lightboxCounter');
const lightboxPrev = document.getElementById('lightboxPrev');
const lightboxNext = document.getElementById('lightboxNext');
const lightboxThumbs = document.getElementById('lightboxThumbs');
let lightboxItems = [];
let lightboxIndex = 0;

let siteData = { settings: {}, tags: [], pages: [] };
let searchTimeout = null;
let scrollSpyCleanup = null;
let carouselCleanup = null;
let bootReady = false;
let pendingScrollRestore = true;
let isRestoringScroll = false;
let scrollRestoreCancel = null;

function scrollStorageKey() {
  const cleanPath = (window.location.pathname || '/').replace(/\/+$/, '') || '/';
  return `belgipress.scroll.${cleanPath}${window.location.search || ''}`;
}

function saveCurrentScroll() {
  if (!bootReady || pendingScrollRestore || isRestoringScroll) return;
  try {
    const y = Math.round(window.scrollY || document.documentElement.scrollTop || 0);
    sessionStorage.setItem(scrollStorageKey(), String(y));
  } catch {}
}

function cancelScrollRestore() {
  if (scrollRestoreCancel) {
    scrollRestoreCancel();
    scrollRestoreCancel = null;
  }
  isRestoringScroll = false;
}

function restoreSavedScroll() {
  cancelScrollRestore();
  let saved = 0;
  try {
    saved = parseInt(sessionStorage.getItem(scrollStorageKey()) || '0', 10) || 0;
  } catch { saved = 0; }
  if (saved <= 0) return;

  isRestoringScroll = true;
  const startedAt = Date.now();
  const stopOnUserInput = () => cancelScrollRestore();
  const stopOnScrollKey = (e) => {
    if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '].includes(e.key)) {
      cancelScrollRestore();
    }
  };
  window.addEventListener('wheel', stopOnUserInput, { passive: true, once: true });
  window.addEventListener('touchstart', stopOnUserInput, { passive: true, once: true });
  window.addEventListener('pointerdown', stopOnUserInput, { passive: true, once: true });
  window.addEventListener('keydown', stopOnScrollKey);

  const apply = () => {
    if (!isRestoringScroll) return;
    window.scrollTo({ top: saved, behavior: 'instant' });
    if (Date.now() - startedAt >= 1800) {
      cancelScrollRestore();
    }
  };

  let ro = null;
  if (typeof ResizeObserver !== 'undefined') {
    ro = new ResizeObserver(() => apply());
    ro.observe(document.body);
  }
  const onMediaLoad = () => apply();
  document.addEventListener('load', onMediaLoad, true);
  const timers = [0, 50, 140, 320, 650, 1100, 1800].map(ms => setTimeout(apply, ms));

  scrollRestoreCancel = () => {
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

if ('scrollRestoration' in history) {
  history.scrollRestoration = 'manual';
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

const ICON_CAL = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>';
const ICON_CLOCK = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>';

function esc(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatDate(iso) {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleDateString('fr-FR', {
      day: 'numeric',
      month: 'short',
      year: 'numeric'
    });
  } catch {
    return '';
  }
}

function renderTagBadge(t, asLink = false) {
  const color = t.accent_color && /^#[0-9a-fA-F]{3,8}$/.test(t.accent_color) ? t.accent_color : '';
  const styleAttr = color ? ` style="--tag-color:${esc(color)}"` : '';
  const cls = color ? 'badge badge-colored' : 'badge';
  const dot = color ? '<span class="tag-dot" aria-hidden="true"></span>' : '';
  if (asLink) {
    return `<a href="/tag/${esc(t.slug)}/" class="${cls}"${styleAttr}>${dot}${esc(t.name)}</a>`;
  }
  return `<span class="${cls}"${styleAttr}>${dot}${esc(t.name)}</span>`;
}

function renderTagPill(t, activeSlug) {
  const color = t.accent_color && /^#[0-9a-fA-F]{3,8}$/.test(t.accent_color) ? t.accent_color : '';
  const styleAttr = color ? ` style="--tag-color:${esc(color)}"` : '';
  const cls = `tag-pill ${activeSlug === t.slug ? 'active' : ''} ${color ? 'tag-pill-colored' : ''}`;
  const dot = color ? '<span class="tag-dot" aria-hidden="true"></span>' : '';
  return `<a href="/tag/${esc(t.slug)}/" class="${cls}"${styleAttr}>${dot}${esc(t.name)} <span class="count">${t.post_count}</span></a>`;
}
function shortSiteTitle(title) {
  if (!title) return 'BelgiPress';
  return title.split(' - ')[0].trim();
}

async function fetchJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'Erreur réseau');
  return res.json();
}

function handleBrokenImg(img, label) {
  const wrap = img.parentElement;
  if (!wrap) return;
  const div = document.createElement('div');
  div.className = 'img-placeholder';
  div.textContent = label || 'Article';
  img.replaceWith(div);
}
window.__gpImgFallback = handleBrokenImg;

async function loadSite() {
  siteData = await fetchJson('/api/public/site');
  const s = siteData.settings || {};
  const displayName = shortSiteTitle(s.title);
  siteTitleEl.textContent = displayName;
  footerTitleEl.textContent = s.title || 'BelgiPress';
  footerDescEl.textContent = s.description || 'Publication indépendante propulsée par BelgiPress.';
  footerCopyEl.textContent = (s.footer_text && String(s.footer_text).trim())
    ? String(s.footer_text).trim()
    : `© ${new Date().getFullYear()} ${displayName} · BelgiPress`;

  const footerLinksEl = document.getElementById('footerLinks');
  if (footerLinksEl && Array.isArray(s.footer_links) && s.footer_links.length) {
    footerLinksEl.innerHTML = s.footer_links.map(item => {
      const isExt = /^https?:\/\//i.test(item.url) || String(item.url || '').endsWith('.xml');
      return `<a href="${esc(item.url)}" ${isExt ? 'target="_blank" rel="noopener"' : ''}>${esc(item.label)}</a>`;
    }).join('');
  }

  if (s.logo) {
    siteBrandEl.innerHTML = `<img src="${esc(s.logo)}" alt="${esc(displayName)}" onerror="this.style.display='none'"><span>${esc(displayName)}</span>`;
    footerBrandEl.innerHTML = `<img src="${esc(s.logo)}" alt="${esc(displayName)}" onerror="this.style.display='none'"><strong>${esc(displayName)}</strong>`;
  }
  const siteTheme = s.site_theme === 'bento' ? 'editorial' : (s.site_theme || 'editorial');
  const preset = window.GPTheme.resolvePreset(siteTheme, s.theme_presets, s);
  window.GPTheme.set({
    siteTheme,
    accent: preset.accent,
    customAccent: preset.custom_accent,
    cardBorder: preset.card_border,
    surfacePalette: preset.surface_palette,
    bgCustom: preset.bg_custom,
    surfaceCustom: preset.surface_custom,
    articleSurface: preset.article_surface,
    articleBgCustom: preset.article_bg_custom,
    codeStyle: preset.code_style,
    codeLines: preset.code_lines,
    radius: preset.radius,
    heroBg: preset.hero_bg,
    cyberBg: preset.hero_bg,
    pageBg: preset.page_bg,
    headerStyle: preset.header_style,
    readingWidth: preset.reading_width,
    videoSize: preset.video_size
  });

  // Clean navigation: 6 primary items + "Plus ▾" dropdown for the rest
  const navItems = Array.isArray(s.navigation) && s.navigation.length
    ? s.navigation
    : [{ label: 'Accueil', url: '/' }];

  const primaryNav = navItems.slice(0, 6);
  const overflowNav = navItems.slice(6);

  const linkTag = (item) => {
    const isExternal = /^https?:\/\//i.test(item.url);
    return `<a href="${esc(item.url)}" ${isExternal ? 'target="_blank" rel="noopener"' : ''}>${esc(item.label)}</a>`;
  };

  let navHtml = primaryNav.map(linkTag).join('');
  if (overflowNav.length) {
    navHtml += `
      <div class="nav-more" id="navMore">
        <button type="button" class="nav-more-btn" id="navMoreBtn" aria-expanded="false">Plus ▾</button>
        <div class="nav-more-menu hidden" id="navMoreMenu">
          ${overflowNav.map(linkTag).join('')}
        </div>
      </div>
    `;
  }
  siteNavEl.innerHTML = navHtml;
  mobileNavDrawer.innerHTML = navItems.map(linkTag).join('');

  const navMoreBtn = document.getElementById('navMoreBtn');
  const navMoreMenu = document.getElementById('navMoreMenu');
  if (navMoreBtn && navMoreMenu) {
    navMoreBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const open = navMoreMenu.classList.toggle('hidden');
      navMoreBtn.setAttribute('aria-expanded', String(!open));
    });
    document.addEventListener('click', () => {
      navMoreMenu.classList.add('hidden');
      navMoreBtn.setAttribute('aria-expanded', 'false');
    });
  }

  // Footer popular tags
  const popTags = (siteData.tags || []).slice(0, 8);
  footerTagsEl.innerHTML = popTags.length
    ? popTags.map(t => {
        const c = t.accent_color && /^#[0-9a-fA-F]{3,8}$/.test(t.accent_color) ? t.accent_color : '';
        return `<a href="/tag/${esc(t.slug)}/" class="footer-tag-pill ${c ? 'tag-pill-colored' : ''}"${c ? ` style="--tag-color:${esc(c)}"` : ''}>${c ? '<span class="tag-dot" aria-hidden="true"></span>' : ''}${esc(t.name)}</a>`;
      }).join('')
    : '<span class="muted">Aucun tag</span>';
}

function updateActiveNav() {
  const current = window.location.pathname.replace(/\/+$/, '') || '/';
  document.querySelectorAll('.site-nav a, .mobile-nav-drawer a').forEach(a => {
    const href = (a.getAttribute('href') || '').replace(/\/+$/, '') || '/';
    a.classList.toggle('active', href === current);
  });
}

function renderCardMedia(p) {
  const primaryTag = (p.tags || []).find(t => t.visibility !== 'internal')?.name || 'Article';
  if (p.feature_image) {
    return `<img src="${esc(p.feature_image)}" alt="${esc(p.feature_image_alt || p.title)}" loading="lazy" decoding="async" onerror="window.__gpImgFallback(this, '${esc(primaryTag).replace(/'/g, '')}')">`;
  }
  return `<div class="img-placeholder">${esc(primaryTag)}</div>`;
}

function renderSkeletonGrid(count = 6) {
  return `<div class="posts-grid">${Array.from({ length: count }).map(() => `
    <div class="skeleton-card" aria-hidden="true">
      <div class="skeleton-media"></div>
      <div class="skeleton-body">
        <div class="skeleton-line short"></div>
        <div class="skeleton-line title"></div>
        <div class="skeleton-line"></div>
        <div class="skeleton-line med"></div>
      </div>
    </div>
  `).join('')}</div>`;
}

function renderFeaturedCard(p) {
  const tags = (p.tags || []).filter(t => t.visibility !== 'internal').slice(0, 3)
    .map(t => renderTagBadge(t)).join('');
  return `
    <a class="featured-card" href="/${esc(p.slug)}/">
      <div class="featured-card-media">
        ${renderCardMedia(p)}
      </div>
      <div class="featured-card-body">
        <div class="post-card-tags">
          <span class="badge badge-solid">À la une</span>
          ${tags}
        </div>
        <h2 class="featured-card-title">${esc(p.title)}</h2>
        ${p.excerpt ? `<p class="featured-card-excerpt">${esc(p.excerpt)}</p>` : ''}
        <div class="featured-card-footer">
          <div class="meta-chips">
            <span class="meta-chip">${ICON_CAL} ${formatDate(p.published_at || p.created_at)}</span>
            <span class="meta-chip">${ICON_CLOCK} ${p.reading_time || 1} min</span>
          </div>
          <span class="read-more-cta">Lire l'article <span class="arrow">→</span></span>
        </div>
      </div>
    </a>
  `;
}

const CAROUSEL_TRANSITIONS = ['slide', 'slide-fade', 'fade', 'zoom', 'blur', 'flip', 'reveal'];

function renderFeaturedCarouselHtml(posts, s) {
  const transition = CAROUSEL_TRANSITIONS.includes(s.carousel_transition) ? s.carousel_transition : 'slide';
  const showArrows = s.carousel_arrows !== 'false';
  const showDots = s.carousel_dots !== 'false';
  const intervalSec = Math.max(2, Math.min(30, Number(s.carousel_interval || 5)));

  const slidesHtml = posts.map((p, idx) => {
    const tags = (p.tags || []).filter(t => t.visibility !== 'internal').slice(0, 3)
      .map(t => renderTagBadge(t)).join('');
    return `
      <div class="gp-car-slide ${idx === 0 ? 'is-active' : ''}" data-slide="${idx}">
        <a class="featured-card gp-car-card" href="/${esc(p.slug)}/">
          <div class="featured-card-media">${renderCardMedia(p)}</div>
          <div class="featured-card-body">
            <div class="post-card-tags">
              <span class="badge badge-solid">À la une</span>
              ${tags}
            </div>
            <h2 class="featured-card-title">${esc(p.title)}</h2>
            ${p.excerpt ? `<p class="featured-card-excerpt">${esc(p.excerpt)}</p>` : ''}
            <div class="featured-card-footer">
              <div class="meta-chips">
                <span class="meta-chip">${ICON_CAL} ${formatDate(p.published_at || p.created_at)}</span>
                <span class="meta-chip">${ICON_CLOCK} ${p.reading_time || 1} min</span>
              </div>
              <span class="read-more-cta">Lire l'article <span class="arrow">→</span></span>
            </div>
          </div>
        </a>
      </div>
    `;
  }).join('');

  return `
    <div class="gp-carousel gp-car-${transition}" id="featuredCarousel" style="--car-dur:${intervalSec}s">
      <div class="gp-car-viewport">
        <div class="gp-car-track" id="gpCarTrack">${slidesHtml}</div>
      </div>
      ${showArrows ? `
        <button type="button" class="gp-car-arrow gp-car-prev" id="gpCarPrev" aria-label="Article précédent">‹</button>
        <button type="button" class="gp-car-arrow gp-car-next" id="gpCarNext" aria-label="Article suivant">›</button>
      ` : ''}
      ${showDots ? `
        <div class="gp-car-bottom">
          <div class="gp-car-dots" id="gpCarDots">
            ${posts.map((_, i) => `<button type="button" class="gp-car-dot ${i === 0 ? 'is-active' : ''}" data-car-dot="${i}" aria-label="Slide ${i + 1}"><span class="gp-car-dot-fill"></span></button>`).join('')}
          </div>
          <span class="gp-car-counter" id="gpCarCounter">01 / ${String(posts.length).padStart(2, '0')}</span>
        </div>
      ` : ''}
    </div>
  `;
}

function initFeaturedCarousel(total, s) {
  if (carouselCleanup) { carouselCleanup(); carouselCleanup = null; }
  const root = document.getElementById('featuredCarousel');
  if (!root || total < 2) return;

  const track = document.getElementById('gpCarTrack');
  const slides = Array.from(root.querySelectorAll('.gp-car-slide'));
  const dots = Array.from(root.querySelectorAll('[data-car-dot]'));
  const counter = document.getElementById('gpCarCounter');
  const transition = CAROUSEL_TRANSITIONS.includes(s.carousel_transition) ? s.carousel_transition : 'slide';
  const autoplay = s.carousel_autoplay !== 'false';
  const intervalMs = Math.max(2000, Math.min(30000, Number(s.carousel_interval || 5) * 1000));
  const pauseHover = s.carousel_pause_hover !== 'false';

  let current = 0;
  let timer = null;
  let paused = false;
  let settleTimer = null;

  function syncSlideVisibility(settling = false) {
    slides.forEach((sl, i) => {
      sl.classList.toggle('is-active', i === current);
      if (transition === 'slide') {
        sl.classList.toggle('is-settled-hidden', settling && i !== current);
      }
    });
  }

  function goTo(idx) {
    const prev = current;
    current = (idx + total) % total;
    clearTimeout(settleTimer);
    if (transition === 'slide') {
      // Reveal transitioning slides before moving, then hide inactive ones after 580ms to prevent 1px sub-pixel bleed
      slides.forEach((sl, i) => sl.classList.toggle('is-settled-hidden', i !== current && i !== prev));
      track.style.transform = `translate3d(-${current * 100}%, 0, 0)`;
      settleTimer = setTimeout(() => syncSlideVisibility(true), 580);
    }
    syncSlideVisibility(false);
    dots.forEach((d, i) => {
      d.classList.remove('is-active', 'is-running');
      if (i === current) {
        d.classList.add('is-active');
        void d.offsetWidth;
        if (autoplay && !paused) d.classList.add('is-running');
      }
    });
    if (counter) {
      counter.textContent = `${String(current + 1).padStart(2, '0')} / ${String(total).padStart(2, '0')}`;
    }
  }

  // Initial state: hide non-active slides in slide mode to avoid any 1px sub-pixel edge bleed
  if (transition === 'slide') syncSlideVisibility(true);

  function startTimer() {
    clearInterval(timer);
    if (!autoplay || paused) return;
    dots[current]?.classList.add('is-running');
    timer = setInterval(() => goTo(current + 1), intervalMs);
  }

  function stopTimer() {
    clearInterval(timer);
    timer = null;
    dots.forEach(d => d.classList.remove('is-running'));
  }

  document.getElementById('gpCarPrev')?.addEventListener('click', () => { goTo(current - 1); startTimer(); });
  document.getElementById('gpCarNext')?.addEventListener('click', () => { goTo(current + 1); startTimer(); });
  dots.forEach((d, i) => d.addEventListener('click', () => { goTo(i); startTimer(); }));

  if (pauseHover) {
    root.addEventListener('mouseenter', () => { paused = true; stopTimer(); });
    root.addEventListener('mouseleave', () => { paused = false; startTimer(); });
  }

  // Touch swipe on mobile
  let touchX = 0;
  root.addEventListener('touchstart', (e) => { touchX = e.touches[0].clientX; }, { passive: true });
  root.addEventListener('touchend', (e) => {
    const dx = e.changedTouches[0].clientX - touchX;
    if (Math.abs(dx) > 45) {
      goTo(dx < 0 ? current + 1 : current - 1);
      startTimer();
    }
  }, { passive: true });

  goTo(0);
  startTimer();
  carouselCleanup = () => stopTimer();
}

function renderPostCard(p) {
  const tags = (p.tags || []).filter(t => t.visibility !== 'internal').slice(0, 2)
    .map(t => renderTagBadge(t)).join('');
  return `
    <a class="post-card" href="/${esc(p.slug)}/">
      <div class="post-card-cover">
        ${renderCardMedia(p)}
      </div>
      <div class="post-card-body">
        ${tags ? `<div class="post-card-tags">${tags}</div>` : ''}
        <h2 class="post-card-title">${esc(p.title)}</h2>
        ${p.excerpt ? `<p class="post-card-excerpt">${esc(p.excerpt)}</p>` : ''}
        <div class="post-card-meta">
          <span class="meta-chip">${ICON_CAL} ${formatDate(p.published_at || p.created_at)}</span>
          <span class="meta-chip">${ICON_CLOCK} ${p.reading_time || 1} min</span>
        </div>
      </div>
    </a>
  `;
}

function renderPostListCard(p) {
  const tags = (p.tags || []).filter(t => t.visibility !== 'internal').slice(0, 3)
    .map(t => renderTagBadge(t)).join('');
  return `
    <a class="post-list-card" href="/${esc(p.slug)}/">
      <div class="post-list-cover">
        ${renderCardMedia(p)}
      </div>
      <div class="post-list-body">
        ${tags ? `<div class="post-card-tags">${tags}</div>` : ''}
        <h2 class="post-list-title">${esc(p.title)}</h2>
        ${p.excerpt ? `<p class="post-list-excerpt">${esc(p.excerpt)}</p>` : ''}
        <div class="post-list-meta">
          <div class="meta-chips">
            <span class="meta-chip">${ICON_CAL} ${formatDate(p.published_at || p.created_at)}</span>
            <span class="meta-chip">${ICON_CLOCK} ${p.reading_time || 1} min</span>
          </div>
          <span class="read-more-cta">Lire <span class="arrow">→</span></span>
        </div>
      </div>
    </a>
  `;
}

function buildPagination(pag) {
  if (pag.pages <= 1) return '';
  const nums = [];
  const cur = pag.page;
  const total = pag.pages;
  const add = (n) => { if (!nums.includes(n)) nums.push(n); };
  add(1);
  for (let i = Math.max(2, cur - 2); i <= Math.min(total - 1, cur + 2); i++) add(i);
  if (total > 1) add(total);

  let html = `<div class="pagination">
    <button class="btn btn-sm" ${cur <= 1 ? 'disabled' : ''} data-page="${cur - 1}">← Précédent</button>`;
  let last = 0;
  for (const n of nums) {
    if (last && n - last > 1) html += `<span class="muted" style="padding:0 4px;">…</span>`;
    html += `<button class="page-num ${n === cur ? 'active' : ''}" data-page="${n}">${n}</button>`;
    last = n;
  }
  html += `<button class="btn btn-sm" ${cur >= total ? 'disabled' : ''} data-page="${cur + 1}">Suivant →</button></div>`;
  return html;
}

async function renderHome(params = {}) {
  clearArticleObservers();
  let page = Number(params.page || 1);
  const tag = params.tag || '';
  let q = params.q || '';
  const s = siteData.settings || {};
  const activeTagObj = tag ? (siteData.tags || []).find(t => t.slug === tag) : null;
  document.title = activeTagObj ? `${activeTagObj.name} — ${s.title || 'BelgiPress'}` : (s.title || 'BelgiPress');

  const activeTheme = s.site_theme === 'bento' ? 'editorial' : (s.site_theme || 'editorial');
  const promptEnabled = s.cyber_prompt_enabled !== 'false';
  const cyberUser = String(s.cyber_user ?? 'admin').trim();
  const fallbackHost = shortSiteTitle(s.title).toLowerCase().replace(/[^a-z0-9-]+/g, '') || 'belgipress';
  const cyberHost = String(s.cyber_host || '').trim() || fallbackHost;
  const cyberPath = String(s.cyber_path ?? '~').trim();
  const cyberSymbol = String(s.cyber_symbol ?? '$').trim() || '$';
  const cyberCmd = String(s.cyber_cmd ?? 'docker compose up -d').trim();
  const userHostPart = cyberUser && cyberHost ? `${cyberUser}@${cyberHost}` : (cyberUser || cyberHost);
  const promptPrefix = `${userHostPart}${cyberPath ? `:${cyberPath}` : ''}${cyberSymbol}`;
  const cmdPart = activeTagObj ? `cd ./tags/${activeTagObj.slug}` : cyberCmd;
  const eyebrowHtml = promptEnabled
    ? `<div class="hero-eyebrow terminal-eyebrow"><span class="cyber-prompt">${esc(promptPrefix)}</span>${cmdPart ? ` <span>${esc(cmdPart)}</span>` : ''}<span class="cyber-cursor" aria-hidden="true"></span></div>`
    : '';

  appEl.innerHTML = `
    <section class="site-hero">
      <div class="container">
        <div class="hero-top">
          <div>
            ${eyebrowHtml}
            <h1>${esc(activeTagObj ? activeTagObj.name : (s.title || 'BelgiPress'))}</h1>
            <p>${esc(activeTagObj?.description || s.description || '')}</p>
            ${activeTagObj ? `<div style="margin-top:12px;"><a href="/tag/${esc(activeTagObj.slug)}/rss.xml" target="_blank" rel="noopener" class="btn btn-sm btn-ghost" style="display:inline-flex;align-items:center;gap:6px;">Flux RSS « ${esc(activeTagObj.name)} » ↗</a></div>` : ''}
          </div>
        </div>
      </div>
    </section>
    <section class="posts-section">
      <div class="container" id="postsContainer">
        ${renderSkeletonGrid(6)}
      </div>
    </section>
  `;

  function buildTagFilterDropdown(totalCount) {
    const tags = siteData.tags || [];
    if (!tags.length) return `<span>${totalCount} article${totalCount > 1 ? 's' : ''}</span>`;
    const activeColor = activeTagObj?.accent_color && /^#[0-9a-fA-F]{3,8}$/.test(activeTagObj.accent_color) ? activeTagObj.accent_color : '';
    return `
      <div class="section-controls">
        <span class="section-count">${totalCount} article${totalCount > 1 ? 's' : ''}</span>
        <div class="tag-dropdown" id="tagDropdown">
          <button type="button" class="tag-dropdown-btn" id="tagDropdownBtn" aria-expanded="false">
            ${activeColor ? `<span class="tag-dot" style="--tag-color:${esc(activeColor)}"></span>` : ''}
            <span>${activeTagObj ? esc(activeTagObj.name) : 'Tags'}</span>
            <span aria-hidden="true">▾</span>
          </button>
          <div class="tag-dropdown-menu hidden" id="tagDropdownMenu">
            <a href="/" class="tag-dd-item ${!tag ? 'active' : ''}">
              <span>Tous les articles</span>
            </a>
            ${tags.map(t => {
              const c = t.accent_color && /^#[0-9a-fA-F]{3,8}$/.test(t.accent_color) ? t.accent_color : '';
              return `<a href="/tag/${esc(t.slug)}/" class="tag-dd-item ${tag === t.slug ? 'active' : ''}">
                <span style="display:flex;align-items:center;gap:8px;">${c ? `<span class="tag-dot" style="--tag-color:${esc(c)}"></span>` : ''}${esc(t.name)}</span>
                <span class="muted" style="font-size:12px;">${t.post_count}</span>
              </a>`;
            }).join('')}
            <a href="/tag/" class="tag-dd-item tag-dd-all">Voir tous les tags →</a>
          </div>
        </div>
      </div>
    `;
  }

  let reqSeq = 0;

  async function loadPosts(showSkel = false) {
    const seq = ++reqSeq;
    const container = document.getElementById('postsContainer');
    if (!container) return;
    if (showSkel) container.innerHTML = renderSkeletonGrid(6);

    const limit = Number(s.posts_per_page || 12);
    const homeLayout = s.home_layout === 'list' ? 'list' : 'grid';
    const isSpotlight = page === 1 && !tag && !q;
    const activePreset = window.GPTheme.resolvePreset(activeTheme, s.theme_presets, s);
    const carouselOn = activePreset.carousel_enabled !== undefined
      ? Boolean(activePreset.carousel_enabled)
      : s.carousel_enabled !== 'false';
    const carouselCount = Math.max(2, Math.min(10, Number(s.carousel_count || 5)));

    const fetchLimit = isSpotlight
      ? Math.min(50, limit + (carouselOn ? carouselCount : (homeLayout === 'grid' ? 1 : 0)))
      : limit;
    const qs = new URLSearchParams({ page: String(page), limit: String(fetchLimit) });
    if (tag) qs.set('tag', tag);
    if (q) qs.set('q', q);

    const [data, featData] = await Promise.all([
      fetchJson(`/api/public/posts?${qs.toString()}`),
      isSpotlight && carouselOn
        ? fetchJson(`/api/public/posts?featured=1&limit=${carouselCount}`)
        : Promise.resolve({ posts: [] })
    ]);
    if (seq !== reqSeq) return;

    const allPosts = data.posts || [];
    const featuredList = featData.posts || [];
    const useCarousel = isSpotlight && carouselOn && featuredList.length >= 2;
    const useListLayout = homeLayout === 'list';
    const singleFeatured = !useCarousel && !useListLayout && isSpotlight
      ? (featuredList[0] || allPosts[0] || null)
      : null;

    let displayPosts = allPosts;
    if (useCarousel) {
      const carIds = new Set(featuredList.map(p => p.id));
      displayPosts = allPosts.filter(p => !carIds.has(p.id)).slice(0, limit);
    } else if (singleFeatured) {
      displayPosts = allPosts.filter(p => p.id !== singleFeatured.id).slice(0, limit);
    } else {
      displayPosts = allPosts.slice(0, limit);
    }

    let bodyHtml = '';
    if (!allPosts.length) {
      bodyHtml = `
        <div class="empty-state">
          <h2>Aucun article trouvé</h2>
          <p>${q ? 'Essayez avec un autre mot-clé.' : 'Aucun article publié pour le moment.'}</p>
          ${q ? `<button class="btn btn-sm" id="resetSearchBtn" style="margin-top:10px;">Réinitialiser la recherche</button>` : ''}
        </div>
      `;
    } else if (useListLayout) {
      bodyHtml = `
        ${useCarousel ? renderFeaturedCarouselHtml(featuredList, s) : ''}
        <div class="posts-list-wrap">
          <div class="section-heading">
            <span>${q ? `Résultats pour « ${esc(q)} »` : (activeTagObj ? `Articles dans ${esc(activeTagObj.name)}` : 'Derniers articles')}</span>
            ${buildTagFilterDropdown(data.pagination.total)}
          </div>
          <div class="posts-list">${displayPosts.map(renderPostListCard).join('')}</div>
          ${buildPagination(data.pagination)}
        </div>
      `;
    } else {
      bodyHtml = `
        ${useCarousel ? renderFeaturedCarouselHtml(featuredList, s) : (singleFeatured ? renderFeaturedCard(singleFeatured) : '')}
        <div class="section-heading">
          <span>${q ? `Résultats pour « ${esc(q)} »` : (activeTagObj ? `Articles dans ${esc(activeTagObj.name)}` : 'Derniers articles')}</span>
          ${buildTagFilterDropdown(data.pagination.total)}
        </div>
        <div class="posts-grid">${displayPosts.map(renderPostCard).join('')}</div>
        ${buildPagination(data.pagination)}
      `;
    }

    container.innerHTML = bodyHtml;
    if (useCarousel) initFeaturedCarousel(featuredList.length, s);

    const ddBtn = document.getElementById('tagDropdownBtn');
    const ddMenu = document.getElementById('tagDropdownMenu');
    if (ddBtn && ddMenu) {
      ddBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const hidden = ddMenu.classList.toggle('hidden');
        ddBtn.setAttribute('aria-expanded', String(!hidden));
      });
      document.addEventListener('click', () => {
        ddMenu.classList.add('hidden');
        ddBtn.setAttribute('aria-expanded', 'false');
      });
    }

    const resetBtn = document.getElementById('resetSearchBtn');
    if (resetBtn) {
      resetBtn.onclick = () => {
        q = '';
        page = 1;
        const input = document.getElementById('searchInput');
        if (input) { input.value = ''; input.focus(); }
        loadPosts(true);
      };
    }

    container.querySelectorAll('[data-page]').forEach(btn => {
      btn.addEventListener('click', () => {
        const targetPage = Number(btn.dataset.page);
        if (targetPage >= 1 && targetPage <= data.pagination.pages) {
          page = targetPage;
          const url = new URL(window.location.href);
          if (page > 1) url.searchParams.set('page', String(page));
          else url.searchParams.delete('page');
          history.pushState({}, '', `${url.pathname}${url.search}${url.hash}`);
          loadPosts(true);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
      });
    });
  }

  await loadPosts(false);
}

async function renderTagsDirectory() {
  clearArticleObservers();
  const s = siteData.settings || {};
  document.title = `Tags — ${s.title || 'BelgiPress'}`;
  const tags = siteData.tags || [];
  appEl.innerHTML = `
    <section class="site-hero">
      <div class="container">
        <div class="hero-eyebrow">Explorer par thème</div>
        <h1>Tous les tags (${tags.length})</h1>
        <p>Parcourez l'ensemble des thématiques et tutoriels du site.</p>
      </div>
    </section>
    <section class="posts-section">
      <div class="container">
        <div class="tags-directory">
          ${tags.map(t => {
            const c = t.accent_color && /^#[0-9a-fA-F]{3,8}$/.test(t.accent_color) ? t.accent_color : '';
            return `
            <a class="tag-dir-card ${c ? 'tag-dir-colored' : ''}" href="/tag/${esc(t.slug)}/"${c ? ` style="--tag-color:${esc(c)}"` : ''}>
              <div style="display:flex;justify-content:space-between;align-items:center;">
                <h3 style="display:flex;align-items:center;gap:8px;">${c ? '<span class="tag-dot" aria-hidden="true"></span>' : ''}${esc(t.name)}</h3>
                <span class="badge">${t.post_count}</span>
              </div>
              ${t.description ? `<p>${esc(t.description)}</p>` : `<p>Voir les ${t.post_count} articles associés →</p>`}
            </a>`;
          }).join('')}
        </div>
      </div>
    </section>
  `;
}

// Auto-detect language for imported Ghost code blocks without language-xxx class
function detectCodeLanguage(rawText) {
  const t = String(rawText || '').trim();
  if (!t) return 'code';
  if (/^#!\/(?:usr\/bin\/env\s+)?(?:ba|z|a|da)?sh\b/m.test(t)) return 'bash';
  if (/^\s*(?:FROM|ARG)\s+\S+/m.test(t) && /^\s*(?:RUN|COPY|ADD|WORKDIR|EXPOSE|CMD|ENTRYPOINT|ENV)\s+/m.test(t)) return 'dockerfile';
  if (/^\s*(?:server|http|events|upstream)\s*\{/m.test(t) || /\b(?:proxy_pass|server_name|listen\s+\d+)\b/.test(t)) return 'nginx';
  if (/^[\[{][\s\S]*[\]}]$/.test(t) && /"[^"]+"\s*:/.test(t)) return 'json';
  if (/^\s*(?:services|version|networks|volumes)\s*:/m.test(t) || (/^\s*[\w.-]+\s*:\s*\S+/m.test(t) && /^\s{2,}(?:image|ports|volumes|environment|restart|container_name|depends_on|command)\s*:/m.test(t))) return 'yaml';
  if (/^\s*(?:SELECT|INSERT\s+INTO|UPDATE|DELETE\s+FROM|CREATE\s+TABLE|ALTER\s+TABLE)\b/i.test(t)) return 'sql';
  if (/^<!DOCTYPE\s+html|^<(?:html|head|body|div|section|script|meta|link)\b/i.test(t)) return 'html';
  const nonEmptyLines = t.split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('#'));
  if (nonEmptyLines.length >= 1 && nonEmptyLines.every(l => /^[A-Z][A-Z0-9_]*=/.test(l))) return 'env';
  if (/^(?:\$\s*)?(?:sudo\s+)?(?:docker(?:-compose)?|wget|curl|apt(?:-get)?|apk|dnf|yum|pacman|systemctl|service|git|cd|mkdir|rm|cp|mv|ls|chmod|chown|nano|vim|vi|cat|echo|export|source|rsync|ssh|scp|ufw|iptables|nginx|certbot|openssl|tar|unzip|zip|grep|sed|awk|tail|head|journalctl|crontab|npm|npx|yarn|pnpm|node|python3?|pip3?|bash|sh|chmod|tee|ln|find|df|du|free|htop|ps|kill|ip|ss|ping|dig|nslookup|wg|tailscale|proxmox|qm|pct)\b/m.test(t)) return 'bash';
  if (nonEmptyLines.length >= 2 && nonEmptyLines.filter(l => /^\s*-?\s*[\w.-]+\s*:(?:\s|$)/.test(l)).length >= Math.ceil(nonEmptyLines.length * 0.6)) return 'yaml';
  return 'code';
}

function normalizeLangMeta(rawLang) {
  const l = String(rawLang || 'code').toLowerCase().trim();
  const map = {
    bash: { id: 'bash', label: 'bash', dot: '#34d399' },
    sh: { id: 'bash', label: 'sh', dot: '#34d399' },
    shell: { id: 'bash', label: 'shell', dot: '#34d399' },
    zsh: { id: 'bash', label: 'zsh', dot: '#34d399' },
    yaml: { id: 'yaml', label: 'yaml', dot: '#c084fc' },
    yml: { id: 'yaml', label: 'yml', dot: '#c084fc' },
    dockerfile: { id: 'dockerfile', label: 'dockerfile', dot: '#38bdf8' },
    docker: { id: 'dockerfile', label: 'docker', dot: '#38bdf8' },
    nginx: { id: 'nginx', label: 'nginx', dot: '#4ade80' },
    json: { id: 'json', label: 'json', dot: '#fbbf24' },
    env: { id: 'env', label: '.env', dot: '#fb923c' },
    ini: { id: 'env', label: 'ini', dot: '#fb923c' },
    js: { id: 'js', label: 'javascript', dot: '#facc15' },
    javascript: { id: 'js', label: 'javascript', dot: '#facc15' },
    ts: { id: 'js', label: 'typescript', dot: '#60a5fa' },
    sql: { id: 'sql', label: 'sql', dot: '#f472b6' },
    html: { id: 'html', label: 'html', dot: '#fb7185' },
    css: { id: 'css', label: 'css', dot: '#38bdf8' },
    python: { id: 'python', label: 'python', dot: '#60a5fa' },
    py: { id: 'python', label: 'python', dot: '#60a5fa' }
  };
  return map[l] || { id: l || 'code', label: l || 'code', dot: 'var(--accent)' };
}

// Single-pass zero-CDN syntax highlighter (no overlapping regex corruption)
function highlightCode(text, lang) {
  const l = normalizeLangMeta(lang).id;
  if (l === 'code') return esc(text);

  if (l === 'yaml') {
    return text.split('\n').map(line => {
      if (/^\s*#/.test(line)) return `<span class="syn-com">${esc(line)}</span>`;
      const m = line.match(/^(\s*(?:-\s+)?)([\w.-]+)(\s*:)(.*)$/);
      if (m) {
        const [, indent, key, colon, rest] = m;
        return `${esc(indent)}<span class="syn-key">${esc(key)}</span><span class="syn-punct">${esc(colon)}</span>${highlightYamlValue(rest)}`;
      }
      const listM = line.match(/^(\s*-\s+)(.*)$/);
      if (listM) {
        return `<span class="syn-punct">${esc(listM[1])}</span>${highlightYamlValue(listM[2])}`;
      }
      return highlightYamlValue(line);
    }).join('\n');
  }

  if (l === 'env') {
    return text.split('\n').map(line => {
      if (/^\s*#/.test(line)) return `<span class="syn-com">${esc(line)}</span>`;
      const m = line.match(/^(\s*[A-Za-z_][\w.-]*)(=)(.*)$/);
      if (m) return `<span class="syn-key">${esc(m[1])}</span><span class="syn-punct">=</span><span class="syn-str">${esc(m[3])}</span>`;
      return esc(line);
    }).join('\n');
  }

  if (l === 'bash') {
    const tokenRe = /(#[^\n]*)|("(?:\\.|[^"\\])*"|'(?:[^'\\]|\\.)*')|(\$\{[^}]+\}|\$[A-Za-z_]\w*)|(\s--?[A-Za-z0-9][\w-]*)|(\b(?:sudo|docker(?:-compose)?|compose|wget|curl|apt(?:-get)?|apk|systemctl|service|git|cd|mkdir|rm|cp|mv|ls|chmod|chown|nano|vim|cat|echo|export|source|rsync|ssh|scp|ufw|nginx|certbot|openssl|tar|unzip|grep|sed|awk|tail|journalctl|crontab|npm|npx|node|python3?|pip3?|bash|sh|tee|ln|find|qm|pct)\b)|(&&|\|\||\|>>?|>>?)/g;
    return highlightByRegex(text, tokenRe, (m) => {
      if (m[1]) return `<span class="syn-com">${esc(m[1])}</span>`;
      if (m[2]) return `<span class="syn-str">${esc(m[2])}</span>`;
      if (m[3]) return `<span class="syn-num">${esc(m[3])}</span>`;
      if (m[4]) return `<span class="syn-flag">${esc(m[4])}</span>`;
      if (m[5]) return `<span class="syn-kw">${esc(m[5])}</span>`;
      if (m[6]) return `<span class="syn-punct">${esc(m[6])}</span>`;
      return esc(m[0]);
    });
  }

  if (l === 'dockerfile') {
    const tokenRe = /(#[^\n]*)|("(?:\\.|[^"\\])*"|'[^']*')|(\$\{[^}]+\}|\$[A-Za-z_]\w*)|(\b(?:FROM|AS|RUN|CMD|LABEL|EXPOSE|ENV|ADD|COPY|ENTRYPOINT|VOLUME|USER|WORKDIR|ARG|HEALTHCHECK|SHELL)\b)/g;
    return highlightByRegex(text, tokenRe, (m) => {
      if (m[1]) return `<span class="syn-com">${esc(m[1])}</span>`;
      if (m[2]) return `<span class="syn-str">${esc(m[2])}</span>`;
      if (m[3]) return `<span class="syn-num">${esc(m[3])}</span>`;
      if (m[4]) return `<span class="syn-kw">${esc(m[4])}</span>`;
      return esc(m[0]);
    });
  }

  if (l === 'nginx') {
    const tokenRe = /(#[^\n]*)|("(?:\\.|[^"\\])*"|'[^']*')|(\$[A-Za-z_]\w*)|(\b(?:server|location|http|events|upstream|listen|server_name|root|index|proxy_pass|proxy_set_header|proxy_http_version|ssl_certificate|ssl_certificate_key|return|rewrite|try_files|include|add_header|client_max_body_size)\b)|(\b\d+[kmgKMG]?\b)/g;
    return highlightByRegex(text, tokenRe, (m) => {
      if (m[1]) return `<span class="syn-com">${esc(m[1])}</span>`;
      if (m[2]) return `<span class="syn-str">${esc(m[2])}</span>`;
      if (m[3]) return `<span class="syn-num">${esc(m[3])}</span>`;
      if (m[4]) return `<span class="syn-kw">${esc(m[4])}</span>`;
      if (m[5]) return `<span class="syn-num">${esc(m[5])}</span>`;
      return esc(m[0]);
    });
  }

  if (l === 'json') {
    const tokenRe = /("(?:\\.|[^"\\])*")(\s*:)|("(?:\\.|[^"\\])*")|(\b(?:true|false|null)\b)|(-?\b\d+(?:\.\d+)?\b)/g;
    return highlightByRegex(text, tokenRe, (m) => {
      if (m[1]) return `<span class="syn-key">${esc(m[1])}</span><span class="syn-punct">${esc(m[2])}</span>`;
      if (m[3]) return `<span class="syn-str">${esc(m[3])}</span>`;
      if (m[4]) return `<span class="syn-kw">${esc(m[4])}</span>`;
      if (m[5]) return `<span class="syn-num">${esc(m[5])}</span>`;
      return esc(m[0]);
    });
  }

  if (l === 'js' || l === 'python' || l === 'sql') {
    const tokenRe = /(\/\/[^\n]*|--[^\n]*|#[^\n]*)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)|(\b(?:const|let|var|function|return|async|await|if|else|for|while|try|catch|import|from|export|class|def|True|False|None|true|false|null|SELECT|FROM|WHERE|INSERT|INTO|VALUES|UPDATE|SET|DELETE|CREATE|TABLE|JOIN|ON|ORDER|BY|LIMIT|AND|OR|AS)\b)|(\b\d+(?:\.\d+)?\b)/g;
    return highlightByRegex(text, tokenRe, (m) => {
      if (m[1]) return `<span class="syn-com">${esc(m[1])}</span>`;
      if (m[2]) return `<span class="syn-str">${esc(m[2])}</span>`;
      if (m[3]) return `<span class="syn-kw">${esc(m[3])}</span>`;
      if (m[4]) return `<span class="syn-num">${esc(m[4])}</span>`;
      return esc(m[0]);
    });
  }

  return esc(text);
}

function highlightYamlValue(val) {
  if (!val) return '';
  const tokenRe = /(#[^\n]*)|("(?:\\.|[^"\\])*"|'[^']*')|(\$\{[^}]+\})|(\b(?:true|false|null|yes|no|unless-stopped|always|on-failure)\b)|(\b\d+(?::\d+)?\b)/g;
  return highlightByRegex(val, tokenRe, (m) => {
    if (m[1]) return `<span class="syn-com">${esc(m[1])}</span>`;
    if (m[2]) return `<span class="syn-str">${esc(m[2])}</span>`;
    if (m[3]) return `<span class="syn-num">${esc(m[3])}</span>`;
    if (m[4]) return `<span class="syn-kw">${esc(m[4])}</span>`;
    if (m[5]) return `<span class="syn-num">${esc(m[5])}</span>`;
    return esc(m[0]);
  });
}

function highlightByRegex(text, regex, renderMatch) {
  let out = '';
  let last = 0;
  let m;
  regex.lastIndex = 0;
  while ((m = regex.exec(text)) !== null) {
    if (m.index > last) out += esc(text.slice(last, m.index));
    out += renderMatch(m);
    last = m.index + m[0].length;
    if (m[0].length === 0) regex.lastIndex++;
  }
  if (last < text.length) out += esc(text.slice(last));
  return out;
}

const ICON_COPY_SVG = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>';
const ICON_CHECK_SVG = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>';
const ICON_WRAP_SVG = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="3 6 21 6"/><path d="M3 12h15a3 3 0 1 1 0 6h-4"/><polyline points="16 16 14 18 16 20"/><line x1="3" y1="18" x2="10" y2="18"/></svg>';

function guessCodeFilename(langId, rawText) {
  const txt = String(rawText || '');
  if (langId === 'yaml' || langId === 'yml') {
    return /^\s*services\s*:/m.test(txt) ? 'docker-compose.yml' : 'config.yml';
  }
  if (langId === 'bash' || langId === 'sh' || langId === 'shell') return 'script.sh';
  if (langId === 'dockerfile' || langId === 'docker') return 'Dockerfile';
  if (langId === 'json') return 'config.json';
  if (langId === 'nginx' || langId === 'conf') return 'nginx.conf';
  if (langId === 'python' || langId === 'py') return 'script.py';
  if (langId === 'sql') return 'query.sql';
  if (langId === 'toml') return 'config.toml';
  if (langId === 'ini' || langId === 'env') return /^\s*[A-Z0-9_]+=/.test(txt) ? 'config.env' : 'config.ini';
  if (langId === 'js' || langId === 'javascript') return 'script.js';
  if (langId === 'css') return 'styles.css';
  if (langId === 'html' || langId === 'xml') return 'snippet.html';
  return 'snippet.txt';
}

function enhanceCodeBlocks(container) {
  container.querySelectorAll('pre').forEach(pre => {
    const code = pre.querySelector('code');
    const rawText = ((code || pre).textContent || '').replace(/\n$/, '');
    const langMatch = (code?.className || pre.className || '').match(/language-([\w-]+)/i);
    const detectedLang = langMatch ? langMatch[1] : detectCodeLanguage(rawText);
    const meta = normalizeLangMeta(detectedLang);

    const lines = rawText.split('\n');
    const isCompactSingleLine = lines.length === 1 && meta.id === 'bash' && !rawText.trim().startsWith('#');
    const showLineNums = lines.length >= 4;

    if (code) {
      const highlighted = meta.id !== 'code' ? highlightCode(rawText, meta.id) : esc(rawText);
      if (showLineNums) {
        code.innerHTML = highlighted.split('\n').map((ln, idx) =>
          `<span class="code-line"><span class="code-ln" aria-hidden="true">${idx + 1}</span><span class="code-lt">${ln || ' '}</span></span>`
        ).join('');
        pre.classList.add('has-line-nums');
      } else {
        code.innerHTML = highlighted;
      }
    }

    const wrapper = document.createElement('div');
    wrapper.className = isCompactSingleLine ? 'code-block-wrap code-block-compact' : 'code-block-wrap';
    wrapper.dataset.lang = meta.id;

    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'code-copy-btn';
    copyBtn.setAttribute('aria-label', 'Copier le code');
    copyBtn.innerHTML = isCompactSingleLine ? ICON_COPY_SVG : `${ICON_COPY_SVG}<span>Copier</span>`;
    copyBtn.addEventListener('click', async () => {
      try {
        await copyTextToClipboard(rawText);
        copyBtn.innerHTML = isCompactSingleLine ? ICON_CHECK_SVG : `${ICON_CHECK_SVG}<span>Copié</span>`;
        copyBtn.classList.add('copied');
        setTimeout(() => {
          copyBtn.innerHTML = isCompactSingleLine ? ICON_COPY_SVG : `${ICON_COPY_SVG}<span>Copier</span>`;
          copyBtn.classList.remove('copied');
        }, 1800);
      } catch {
        copyBtn.textContent = 'Erreur';
        setTimeout(() => {
          copyBtn.innerHTML = isCompactSingleLine ? ICON_COPY_SVG : `${ICON_COPY_SVG}<span>Copier</span>`;
        }, 1800);
      }
    });

    if (isCompactSingleLine) {
      const prompt = document.createElement('span');
      prompt.className = 'code-compact-prompt';
      prompt.setAttribute('aria-hidden', 'true');
      prompt.textContent = '$';
      pre.parentNode.insertBefore(wrapper, pre);
      wrapper.appendChild(prompt);
      wrapper.appendChild(pre);
      wrapper.appendChild(copyBtn);
      return;
    }

    const header = document.createElement('div');
    header.className = 'code-block-header';
    header.innerHTML = `
      <div class="code-header-left">
        <span class="code-dots" aria-hidden="true"><span></span><span></span><span></span></span>
        <span class="code-lang-pill">
          <span class="code-lang-dot" style="background:${meta.dot};" aria-hidden="true"></span>
          <span>${esc(meta.label)}</span>
          ${showLineNums ? `<span class="code-line-count">· ${lines.length} lignes</span>` : ''}
        </span>
      </div>`;

    const actions = document.createElement('div');
    actions.className = 'code-header-actions';

    const wrapBtn = document.createElement('button');
    wrapBtn.type = 'button';
    wrapBtn.className = 'code-copy-btn code-wrap-btn';
    wrapBtn.title = 'Activer/désactiver le retour à la ligne';
    wrapBtn.innerHTML = `${ICON_WRAP_SVG}<span>Retour ligne</span>`;
    wrapBtn.addEventListener('click', () => {
      const wrapped = pre.classList.toggle('code-wrapped');
      wrapBtn.classList.toggle('copied', wrapped);
    });

    const dlFilename = guessCodeFilename(meta.id, rawText);
    const dlBtn = document.createElement('button');
    dlBtn.type = 'button';
    dlBtn.className = 'code-copy-btn code-dl-btn';
    dlBtn.title = `Télécharger (${dlFilename})`;
    dlBtn.innerHTML = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg><span>${esc(dlFilename)}</span>`;
    dlBtn.addEventListener('click', () => {
      const blob = new Blob([rawText + '\n'], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = dlFilename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    });

    if (lines.length >= 2) {
      actions.appendChild(wrapBtn);
      actions.appendChild(dlBtn);
    }
    actions.appendChild(copyBtn);
    header.appendChild(actions);
    pre.parentNode.insertBefore(wrapper, pre);
    wrapper.appendChild(header);
    wrapper.appendChild(pre);
  });
}

function formatMediaTime(sec) {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

function buildCustomVideoPlayer(src, poster, caption, initialDuration = '', opts = {}) {
  const icoPlay = '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><polygon points="6 4 20 12 6 20 6 4"/></svg>';
  const icoPause = '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><rect x="5" y="4" width="5" height="16" rx="1"/><rect x="14" y="4" width="5" height="16" rx="1"/></svg>';
  const icoVol = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>';
  const icoMute = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>';
  const icoTheater = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="6" width="20" height="12" rx="2"/><path d="M7 12h10"/></svg>';
  const icoPip = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="3" width="20" height="14" rx="2"/><rect x="12" y="10" width="8" height="6" rx="1" fill="currentColor"/></svg>';
  const icoFs = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3"/></svg>';
  const icoBack10 = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>';
  const icoFwd10 = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/></svg>';

  const fig = document.createElement('figure');
  const widthCls = opts.widthClass ? ` ${opts.widthClass}` : '';
  const ratioCls = opts.ratioClass ? ` ${opts.ratioClass}` : '';
  fig.className = `gp-video-card${widthCls}${ratioCls}`;
  fig.innerHTML = `
    <div class="gp-player is-paused" tabindex="0">
      <video playsinline preload="metadata"${poster ? ` poster="${esc(poster)}"` : ''}>
        <source src="${esc(src)}">
        Votre navigateur ne supporte pas la lecture vidéo HTML5.
      </video>

      <button type="button" class="gp-player-bigplay" aria-label="Lire la vidéo">
        <span class="gp-player-bigplay-circle">
          <svg width="28" height="28" viewBox="0 0 24 24" fill="currentColor"><polygon points="7 4 21 12 7 20 7 4"/></svg>
        </span>
        ${initialDuration ? `<span class="gp-player-dur-badge">${esc(initialDuration)}</span>` : ''}
      </button>

      <div class="gp-player-controls">
        <div class="gp-player-progress" role="slider" aria-label="Progression">
          <div class="gp-player-progress-track">
            <div class="gp-player-progress-buf"></div>
            <div class="gp-player-progress-fill"></div>
          </div>
        </div>
        <div class="gp-player-bar">
          <div class="gp-player-left">
            <button type="button" class="gp-pbtn gp-pbtn-play" aria-label="Lecture / Pause" title="Lecture / Pause (Espace)">${icoPlay}</button>
            <button type="button" class="gp-pbtn gp-pbtn-back" aria-label="Reculer de 10 secondes" title="-10s (←)">${icoBack10}<span>10</span></button>
            <button type="button" class="gp-pbtn gp-pbtn-fwd" aria-label="Avancer de 10 secondes" title="+10s (→)">${icoFwd10}<span>10</span></button>
            <span class="gp-player-time"><span class="gp-t-cur">0:00</span> / <span class="gp-t-dur">${esc(initialDuration || '0:00')}</span></span>
          </div>
          <div class="gp-player-right">
            <button type="button" class="gp-pbtn gp-pbtn-rate" title="Vitesse de lecture">1×</button>
            <div class="gp-player-vol">
              <button type="button" class="gp-pbtn gp-pbtn-mute" aria-label="Couper le son" title="Muet (M)">${icoVol}</button>
              <input type="range" class="gp-vol-slider" min="0" max="1" step="0.05" value="1" aria-label="Volume">
            </div>
            ${document.pictureInPictureEnabled ? `<button type="button" class="gp-pbtn gp-pbtn-pip" aria-label="Picture-in-Picture" title="Mini-lecteur flottant (PiP)">${icoPip}</button>` : ''}
            <button type="button" class="gp-pbtn gp-pbtn-theater" aria-label="Mode Cinéma / Agrandir" title="Mode Cinéma (T)">${icoTheater}</button>
            <button type="button" class="gp-pbtn gp-pbtn-fs" aria-label="Plein écran" title="Plein écran (F)">${icoFs}</button>
          </div>
        </div>
      </div>
    </div>
    ${caption ? `<figcaption>${caption}</figcaption>` : ''}
  `;

  const player = fig.querySelector('.gp-player');
  const video = fig.querySelector('video');
  const bigPlay = fig.querySelector('.gp-player-bigplay');
  const btnPlay = fig.querySelector('.gp-pbtn-play');
  const btnBack = fig.querySelector('.gp-pbtn-back');
  const btnFwd = fig.querySelector('.gp-pbtn-fwd');
  const btnRate = fig.querySelector('.gp-pbtn-rate');
  const btnMute = fig.querySelector('.gp-pbtn-mute');
  const volSlider = fig.querySelector('.gp-vol-slider');
  const btnPip = fig.querySelector('.gp-pbtn-pip');
  const btnTheater = fig.querySelector('.gp-pbtn-theater');
  const btnFs = fig.querySelector('.gp-pbtn-fs');
  const tCur = fig.querySelector('.gp-t-cur');
  const tDur = fig.querySelector('.gp-t-dur');
  const prog = fig.querySelector('.gp-player-progress');
  const progFill = fig.querySelector('.gp-player-progress-fill');
  const progBuf = fig.querySelector('.gp-player-progress-buf');

  const rates = [1, 1.25, 1.5, 2, 0.75];
  let rateIdx = 0;
  let hideTimer = null;

  const showControls = () => {
    player.classList.add('show-controls');
    clearTimeout(hideTimer);
    if (!video.paused) {
      hideTimer = setTimeout(() => player.classList.remove('show-controls'), 2400);
    }
  };

  const togglePlay = () => {
    if (video.paused) video.play().catch(() => {});
    else video.pause();
  };

  video.addEventListener('loadedmetadata', () => {
    if (video.videoWidth && video.videoHeight) {
      player.style.aspectRatio = `${video.videoWidth} / ${video.videoHeight}`;
    }
    const durTxt = formatMediaTime(video.duration);
    tDur.textContent = durTxt;
    const badge = fig.querySelector('.gp-player-dur-badge');
    if (badge) badge.textContent = durTxt;
  });

  video.addEventListener('play', () => {
    player.classList.remove('is-paused');
    player.classList.add('has-started');
    btnPlay.innerHTML = icoPause;
    showControls();
  });

  video.addEventListener('pause', () => {
    player.classList.add('is-paused');
    btnPlay.innerHTML = icoPlay;
    clearTimeout(hideTimer);
    player.classList.add('show-controls');
  });

  video.addEventListener('timeupdate', () => {
    if (!video.duration) return;
    tCur.textContent = formatMediaTime(video.currentTime);
    progFill.style.width = `${(video.currentTime / video.duration) * 100}%`;
  });

  video.addEventListener('progress', () => {
    if (!video.duration || !video.buffered.length) return;
    const end = video.buffered.end(video.buffered.length - 1);
    progBuf.style.width = `${Math.min(100, (end / video.duration) * 100)}%`;
  });

  const toggleFullscreen = () => {
    const fsEl = document.fullscreenElement || document.webkitFullscreenElement;
    if (fsEl) {
      (document.exitFullscreen || document.webkitExitFullscreen)?.call(document);
    } else if (player.requestFullscreen) {
      player.requestFullscreen();
    } else if (player.webkitRequestFullscreen) {
      player.webkitRequestFullscreen();
    } else if (video.webkitEnterFullscreen) {
      video.webkitEnterFullscreen();
    }
  };

  let clickTimer = null;
  const handleSurfaceClick = (e) => {
    if (e.target.closest('.gp-player-controls')) return;
    if (clickTimer) {
      clearTimeout(clickTimer);
      clickTimer = null;
      toggleFullscreen();
      return;
    }
    clickTimer = setTimeout(() => {
      clickTimer = null;
      togglePlay();
    }, 220);
  };

  player.addEventListener('click', handleSurfaceClick);
  btnPlay.addEventListener('click', (e) => { e.stopPropagation(); togglePlay(); });

  btnBack.addEventListener('click', () => {
    video.currentTime = Math.max(0, video.currentTime - 10);
    showControls();
  });
  btnFwd.addEventListener('click', () => {
    video.currentTime = Math.min(video.duration || 0, video.currentTime + 10);
    showControls();
  });

  btnRate.addEventListener('click', () => {
    rateIdx = (rateIdx + 1) % rates.length;
    video.playbackRate = rates[rateIdx];
    btnRate.textContent = `${rates[rateIdx]}×`;
    showControls();
  });

  const syncMuteIcon = () => {
    btnMute.innerHTML = (video.muted || video.volume === 0) ? icoMute : icoVol;
  };
  btnMute.addEventListener('click', () => {
    video.muted = !video.muted;
    volSlider.value = video.muted ? '0' : String(video.volume || 1);
    syncMuteIcon();
  });
  volSlider.addEventListener('input', () => {
    video.volume = Number(volSlider.value);
    video.muted = video.volume === 0;
    syncMuteIcon();
  });

  btnPip?.addEventListener('click', async () => {
    try {
      if (document.pictureInPictureElement === video) await document.exitPictureInPicture();
      else await video.requestPictureInPicture();
    } catch { /* ignore */ }
  });

  btnTheater?.addEventListener('click', (e) => {
    e.stopPropagation();
    const isTheater = fig.classList.toggle('gp-video-theater');
    btnTheater.classList.toggle('is-active', isTheater);
  });

  btnFs.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleFullscreen();
  });

  const seekAt = (clientX) => {
    const rect = prog.getBoundingClientRect();
    const pct = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    if (video.duration) video.currentTime = pct * video.duration;
  };
  let dragging = false;
  prog.addEventListener('pointerdown', (e) => {
    dragging = true;
    prog.setPointerCapture?.(e.pointerId);
    seekAt(e.clientX);
  });
  prog.addEventListener('pointermove', (e) => { if (dragging) seekAt(e.clientX); });
  prog.addEventListener('pointerup', () => { dragging = false; });

  player.addEventListener('mousemove', showControls);
  player.addEventListener('touchstart', showControls, { passive: true });
  player.addEventListener('keydown', (e) => {
    if (e.key === ' ') { e.preventDefault(); togglePlay(); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); btnBack.click(); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); btnFwd.click(); }
    else if (e.key.toLowerCase() === 'f') { e.preventDefault(); btnFs.click(); }
    else if (e.key.toLowerCase() === 't') { e.preventDefault(); btnTheater?.click(); }
    else if (e.key.toLowerCase() === 'm') { e.preventDefault(); btnMute.click(); }
  });

  return fig;
}

function enhanceMediaCards(container) {
  // 1. Replace Ghost native video cards (.kg-video-card) with our custom themed player
  container.querySelectorAll('figure.kg-video-card').forEach(fig => {
    const oldVideo = fig.querySelector('video');
    if (!oldVideo) return;
    const src = oldVideo.getAttribute('src') || oldVideo.querySelector('source')?.getAttribute('src') || '';
    if (!src) return;

    let poster = fig.getAttribute('data-kg-custom-thumbnail') || '';
    if (!poster) {
      const styleAttr = oldVideo.getAttribute('style') || '';
      const bgMatch = styleAttr.match(/url\(['"]?([^'")]+)['"]?\)/i);
      if (bgMatch) poster = bgMatch[1];
    }
    if (!poster) poster = fig.getAttribute('data-kg-thumbnail') || '';
    if (!poster) {
      const oldPoster = oldVideo.getAttribute('poster') || '';
      if (oldPoster && !oldPoster.includes('spacergif.org')) poster = oldPoster;
    }
    poster = poster.replace(/^https?:\/\/[^/]+\/content\//i, '/content/');

    const durText = fig.querySelector('.kg-video-duration')?.textContent?.trim() || '';
    const caption = fig.querySelector('figcaption')?.innerHTML || '';
    const widthClass = ['kg-width-compact', 'kg-width-regular', 'kg-width-wide', 'kg-width-full'].find(c => fig.classList.contains(c)) || '';
    const ratioClass = fig.classList.contains('gp-ratio-auto') ? 'gp-ratio-auto' : '';
    const playerFig = buildCustomVideoPlayer(src, poster, caption, durText, { widthClass, ratioClass });
    fig.replaceWith(playerFig);
  });

  // 2. Upgrade standalone <video> elements into the same sleek player
  container.querySelectorAll('video').forEach(v => {
    if (v.closest('.gp-player')) return;
    const src = v.getAttribute('src') || v.querySelector('source')?.getAttribute('src') || '';
    if (!src) return;
    const poster = (v.getAttribute('poster') || '').replace(/^https?:\/\/[^/]+\/content\//i, '/content/');
    const playerFig = buildCustomVideoPlayer(src, poster.includes('spacergif.org') ? '' : poster, '');
    v.replaceWith(playerFig);
  });

  // 3. Wrap YouTube / Vimeo / iframe embeds (Ghost often hardcodes width="200" height="113")
  container.querySelectorAll('iframe').forEach(iframe => {
    if (iframe.closest('.gp-embed-ratio')) return;
    iframe.removeAttribute('width');
    iframe.removeAttribute('height');
    iframe.setAttribute('loading', 'lazy');
    const ratio = document.createElement('div');
    ratio.className = 'gp-embed-ratio';
    iframe.parentNode.insertBefore(ratio, iframe);
    ratio.appendChild(iframe);
  });
}

function enhanceTables(container) {
  container.querySelectorAll('table').forEach(table => {
    if (table.closest('.table-scroll-wrap')) return;

    // Preserve only explicit horizontal text alignment on cells while stripping
    // pasted fixed widths (e.g. width:836px) and hardcoded light-mode colors
    table.querySelectorAll('th, td').forEach(cell => {
      const align = cell.style?.textAlign || cell.getAttribute('align') || '';
      cell.removeAttribute('style');
      cell.removeAttribute('width');
      cell.removeAttribute('bgcolor');
      if (align && ['center', 'right', 'left'].includes(align.toLowerCase())) {
        cell.style.textAlign = align.toLowerCase();
      }
    });
    table.querySelectorAll('thead, tbody, tfoot, tr, col, colgroup').forEach(el => {
      el.removeAttribute('style');
      el.removeAttribute('width');
    });
    table.removeAttribute('style');
    table.removeAttribute('width');
    table.removeAttribute('border');

    const colCount = table.querySelectorAll('thead tr:first-child th, tr:first-child td').length;
    const wrap = document.createElement('div');
    wrap.className = colCount >= 6 ? 'table-scroll-wrap table-compact' : 'table-scroll-wrap';
    table.parentNode.insertBefore(wrap, table);
    wrap.appendChild(table);
  });
}

function enhanceBookmarkCards(container) {
  const ghSvg = '<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.58.11.79-.25.79-.56 0-.28-.01-1.02-.02-2-3.2.7-3.88-1.54-3.88-1.54-.52-1.33-1.28-1.69-1.28-1.69-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.7 1.26 3.36.96.1-.75.4-1.26.73-1.55-2.55-.29-5.24-1.28-5.24-5.68 0-1.26.45-2.28 1.19-3.09-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.18 1.18a11.04 11.04 0 0 1 5.79 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.83 1.19 3.09 0 4.41-2.69 5.39-5.26 5.67.41.36.78 1.06.78 2.14 0 1.55-.01 2.8-.01 3.18 0 .31.21.67.8.56A11.51 11.51 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z"/></svg>';

  container.querySelectorAll('figure.kg-bookmark-card').forEach(fig => {
    const link = fig.querySelector('a.kg-bookmark-container');
    if (!link) return;
    const href = link.getAttribute('href') || '';
    link.setAttribute('target', '_blank');
    link.setAttribute('rel', 'noopener noreferrer');

    const ghMatch = href.match(/^https?:\/\/(?:www\.)?github\.com\/([^/?#]+)\/([^/?#]+)(\/.*)?$/i);
    if (ghMatch) {
      const owner = ghMatch[1];
      const repo = ghMatch[2];
      const extraPath = ghMatch[3] && ghMatch[3] !== '/' ? ghMatch[3] : '';
      const rawTitle = (fig.querySelector('.kg-bookmark-title')?.textContent || '').trim();
      let desc = (fig.querySelector('.kg-bookmark-description')?.textContent || '').trim();

      const escRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const pairRe = `${escRe(owner)}/${escRe(repo)}`;
      desc = desc
        .replace(new RegExp(`\\s*-\\s*(?:GitHub\\s*-\\s*)?${pairRe}.*$`, 'i'), '')
        .replace(new RegExp(`^GitHub\\s*-\\s*${pairRe}:?\\s*`, 'i'), '')
        .trim();

      if (!desc && rawTitle) {
        desc = rawTitle.replace(new RegExp(`^GitHub\\s*-\\s*${pairRe}:?\\s*`, 'i'), '').trim();
      }

      const card = document.createElement('div');
      card.className = 'gh-repo-card';
      card.innerHTML = `
        <a class="gh-repo-link" href="${esc(href)}" target="_blank" rel="noopener noreferrer">
          <div class="gh-repo-left">
            <div class="gh-repo-icon">${ghSvg}</div>
            <div class="gh-repo-info">
              <div class="gh-repo-header">
                <span class="gh-repo-name"><span class="gh-repo-owner">${esc(owner)} / </span>${esc(repo)}</span>
                <span class="gh-repo-badge">${extraPath ? 'Fichier GitHub' : 'Dépôt GitHub'}</span>
              </div>
              ${desc ? `<p class="gh-repo-desc">${esc(desc)}</p>` : ''}
            </div>
          </div>
          <span class="gh-repo-cta">Voir sur GitHub ↗</span>
        </a>
      `;
      fig.replaceWith(card);
      return;
    }

    const thumbImg = fig.querySelector('.kg-bookmark-thumbnail img');
    if (thumbImg) {
      thumbImg.addEventListener('error', () => {
        const thumbBox = thumbImg.closest('.kg-bookmark-thumbnail');
        if (thumbBox) thumbBox.style.display = 'none';
      });
    }
    const iconImg = fig.querySelector('.kg-bookmark-icon');
    if (iconImg) {
      iconImg.addEventListener('error', () => { iconImg.style.display = 'none'; });
    }
  });

  // Transform Ghost Reddit embeds (<blockquote class="reddit-embed-bq">) into clean native cards
  const redditSvg = '<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0zm5.01 4.744c.688 0 1.25.561 1.25 1.249a1.25 1.25 0 0 1-2.498.056l-2.597-.547-.8 3.747c1.824.07 3.48.632 4.674 1.488.308-.309.73-.491 1.207-.491.968 0 1.754.786 1.754 1.754 0 .716-.435 1.333-1.01 1.614a3.111 3.111 0 0 1 .042.52c0 2.694-3.13 4.87-7.004 4.87-3.874 0-7.004-2.176-7.004-4.87 0-.183.015-.366.043-.534A1.748 1.748 0 0 1 4.028 12c0-.968.786-1.754 1.754-1.754.463 0 .898.196 1.207.49 1.207-.883 2.878-1.43 4.744-1.487l.885-4.182a.342.342 0 0 1 .14-.197.35.35 0 0 1 .238-.042l2.906.617a1.214 1.214 0 0 1 1.108-.701zM9.25 12C8.561 12 8 12.562 8 13.25c0 .687.561 1.248 1.25 1.248.687 0 1.248-.561 1.248-1.249 0-.688-.561-1.249-1.249-1.249zm5.5 0c-.687 0-1.248.561-1.248 1.25 0 .687.561 1.248 1.249 1.248.688 0 1.249-.561 1.249-1.249 0-.687-.562-1.249-1.25-1.249zm-5.466 3.99a.327.327 0 0 0-.231.094.33.33 0 0 0 0 .463c.842.842 2.484.913 2.961.913.477 0 2.105-.056 2.961-.913a.361.361 0 0 0 .029-.463.33.33 0 0 0-.464 0c-.547.533-1.684.73-2.512.73-.828 0-1.979-.196-2.512-.73a.326.326 0 0 0-.232-.095z"/></svg>';

  container.querySelectorAll('blockquote.reddit-embed-bq, blockquote.reddit-card').forEach(bq => {
    const links = Array.from(bq.querySelectorAll('a'));
    if (!links.length) return;
    const postLink = links.find(a => /\/comments\//i.test(a.getAttribute('href') || '')) || links[0];
    const userLink = links.find(a => /\/(?:user|u)\//i.test(a.getAttribute('href') || ''));
    const subLink = links.find(a => /\/r\/[^/]+\/?$/i.test(a.getAttribute('href') || ''));

    const href = postLink.getAttribute('href') || '#';
    const title = postLink.textContent.trim() || 'Discussion Reddit';
    const subFromUrl = (href.match(/\/r\/([^/?#]+)/i) || [])[1] || '';
    const subName = subLink ? subLink.textContent.trim().replace(/^r\//i, '') : subFromUrl;
    const authorName = userLink ? userLink.textContent.trim().replace(/^u\//i, '') : '';

    const card = document.createElement('div');
    card.className = 'reddit-embed-card';
    card.innerHTML = `
      <a class="reddit-embed-link" href="${esc(href)}" target="_blank" rel="noopener noreferrer">
        <div class="reddit-embed-left">
          <div class="reddit-embed-icon">${redditSvg}</div>
          <div class="reddit-embed-info">
            <div class="reddit-embed-meta">
              ${subName ? `<span class="reddit-sub-badge">r/${esc(subName)}</span>` : '<span class="reddit-sub-badge">Reddit</span>'}
              ${authorName ? `<span class="reddit-author">par u/${esc(authorName)}</span>` : ''}
            </div>
            <div class="reddit-embed-title">${esc(title)}</div>
          </div>
        </div>
        <span class="reddit-embed-cta">Voir sur Reddit ↗</span>
      </a>
    `;

    const fig = bq.closest('figure.kg-embed-card');
    if (fig) fig.replaceWith(card);
    else bq.replaceWith(card);
  });
}

function buildToc(contentEl, tocSidebar) {
  const headings = Array.from(contentEl.querySelectorAll('h2, h3'));
  const used = new Set();

  // Always assign clean ASCII IDs (Ghost exports URL-encoded %XX IDs for accents/emojis which break #hash links)
  headings.forEach((h, idx) => {
    const rawText = h.textContent.trim();
    let id = rawText
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || `section-${idx + 1}`;
    if (used.has(id)) id = `${id}-${idx + 1}`;
    used.add(id);
    h.id = id;

    const anchor = document.createElement('a');
    anchor.className = 'heading-anchor';
    anchor.href = `#${id}`;
    anchor.textContent = '#';
    anchor.title = 'Copier le lien vers cette section';
    anchor.addEventListener('click', (e) => {
      e.preventDefault();
      history.replaceState(null, '', `#${id}`);
      h.scrollIntoView({ behavior: 'smooth', block: 'start' });
      copyTextToClipboard(window.location.href).catch(() => {});
    });
    h.appendChild(anchor);
  });

  if (headings.length < 2) {
    tocSidebar.remove();
    document.querySelector('.article-layout')?.classList.add('no-toc');
    return;
  }

  const headingById = new Map(headings.map(h => [h.id, h]));

  function createTocList(onPick) {
    const list = document.createElement('ul');
    list.className = 'toc-list';
    headings.forEach((h) => {
      const li = document.createElement('li');
      li.className = h.tagName === 'H3' ? 'toc-h3' : 'toc-h2';
      const a = document.createElement('a');
      a.href = `#${h.id}`;
      a.textContent = h.textContent.replace(/#$/, '').trim();
      a.dataset.tocId = h.id;
      a.addEventListener('click', (e) => {
        e.preventDefault();
        const target = headingById.get(h.id);
        if (target) {
          history.replaceState(null, '', `#${h.id}`);
          target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
        if (onPick) onPick();
      });
      li.appendChild(a);
      list.appendChild(li);
    });
    return list;
  }

  tocSidebar.innerHTML = '<div class="toc-title">Sommaire</div>';
  tocSidebar.appendChild(createTocList());

  // Collapsible Mobile/Tablet TOC right above article content
  const mobileToc = document.createElement('details');
  mobileToc.className = 'mobile-toc';
  mobileToc.innerHTML = `<summary>Sommaire de l'article (${headings.length} sections)</summary>`;
  mobileToc.appendChild(createTocList(() => { mobileToc.open = false; }));
  contentEl.parentNode.insertBefore(mobileToc, contentEl);

  const onScroll = () => {
    let activeId = headings[0].id;
    for (const h of headings) {
      if (h.getBoundingClientRect().top <= 120) activeId = h.id;
    }
    tocSidebar.querySelectorAll('a').forEach(a => {
      a.classList.toggle('active', a.dataset.tocId === activeId);
    });
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();
  scrollSpyCleanup = () => window.removeEventListener('scroll', onScroll);
}

function getPublicFileFormatMeta(urlOrName) {
  return window.GPUtils.getFileFormatMeta(urlOrName);
}

function enhanceFileCards(container) {
  if (!container) return;
  container.querySelectorAll('.kg-file-card').forEach(card => {
    const link = card.querySelector('.kg-file-card-container');
    if (!link) return;
    const url = link.getAttribute('href') || '';
    const dl = link.getAttribute('download') || '';
    const meta = getPublicFileFormatMeta(url || dl);
    const thumbImg = link.querySelector('.kg-file-card-thumb');
    if (!thumbImg) {
      let iconWrap = link.querySelector('.kg-file-card-icon');
      if (!iconWrap) {
        iconWrap = document.createElement('div');
        link.prepend(iconWrap);
      }
      iconWrap.className = `kg-file-card-icon kg-file-type-${meta.kind}`;
      iconWrap.innerHTML = `${meta.svg}<span class="kg-file-card-ext-mini">${esc(meta.ext.slice(0, 5))}</span>`;
    }
    const metaRow = link.querySelector('.kg-file-card-metadata');
    if (metaRow && !metaRow.querySelector('.kg-file-card-ext')) {
      const extPill = document.createElement('span');
      extPill.className = `kg-file-card-ext kg-file-type-${meta.kind}`;
      extPill.textContent = meta.ext;
      metaRow.prepend(extPill);
    }
    const cta = link.querySelector('.kg-file-card-cta');
    if (cta && !cta.querySelector('svg')) {
      cta.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg><span>Télécharger</span>`;
    }
  });
}

// ==================== APP DIRECTORY (CATALOGUE D'ICÔNES) ====================

function enhanceAppDirectory(container) {
  if (!container) return;
  const candidateGrids = Array.from(container.querySelectorAll('div.kg-width-wide, div[style*="grid-template-columns"]'))
    .filter(div => {
      const figs = div.querySelectorAll(':scope > figure.kg-image-card');
      if (!figs.length) return false;
      const linked = Array.from(figs).filter(f => f.querySelector('a[href] img'));
      return linked.length >= Math.max(1, Math.floor(figs.length * 0.7));
    });

  if (candidateGrids.length < 2) return;

  const norm = (str) => String(str || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const sections = [];
  let totalApps = 0;

  candidateGrids.forEach(grid => {
    // Find closest preceding h2 (skipping whitespace/comments)
    let prev = grid.previousElementSibling;
    let heading = null;
    let hrBefore = null;
    if (prev && prev.tagName === 'H2') {
      heading = prev;
      if (heading.previousElementSibling && heading.previousElementSibling.tagName === 'HR') {
        hrBefore = heading.previousElementSibling;
      }
    }
    const catName = heading ? heading.textContent.trim() : '';
    const catNorm = norm(catName);

    grid.removeAttribute('style');
    grid.classList.remove('kg-width-wide');
    grid.classList.add('app-dir-grid');

    const tiles = [];
    Array.from(grid.querySelectorAll(':scope > figure.kg-image-card')).forEach(fig => {
      const link = fig.querySelector('a[href]');
      const img = fig.querySelector('img');
      if (!link || !img) return;
      const cap = (fig.querySelector('figcaption')?.textContent || img.alt || '').trim();
      const tile = document.createElement('a');
      tile.className = 'app-dir-tile';
      tile.href = link.getAttribute('href') || '#';
      if (link.target) tile.target = link.target;
      if (link.rel) tile.rel = link.rel;
      tile.dataset.search = `${norm(cap)} ${catNorm}`;
      tile.innerHTML = `
        <span class="app-dir-icon">
          <img src="${esc(img.getAttribute('src') || '')}" alt="${esc(cap)}" loading="lazy" decoding="async">
        </span>
        <span class="app-dir-name">${esc(cap || 'Application')}</span>
      `;
      fig.replaceWith(tile);
      tiles.push(tile);
      totalApps++;
    });

    if (heading && tiles.length) {
      heading.classList.add('app-dir-heading');
      const badge = document.createElement('span');
      badge.className = 'app-dir-count';
      badge.textContent = String(tiles.length);
      heading.appendChild(badge);
    }

    sections.push({ grid, heading, hrBefore, tiles, countEl: heading?.querySelector('.app-dir-count') || null });
  });

  if (!totalApps) return;

  // Build unified A-Z container (cloned tiles, sorted alphabetically)
  const azGrid = document.createElement('div');
  azGrid.className = 'app-dir-grid app-dir-az-grid hidden';
  const allTiles = sections.flatMap(s => s.tiles.map(t => ({
    name: t.querySelector('.app-dir-name')?.textContent || '',
    cat: s.heading?.childNodes[0]?.textContent?.trim() || '',
    search: t.dataset.search || '',
    node: t.cloneNode(true)
  }))).sort((a, b) => a.name.localeCompare(b.name, 'fr', { sensitivity: 'base' }));
  allTiles.forEach(item => {
    item.node.dataset.cat = item.cat;
    item.node.dataset.search = item.search;
    azGrid.appendChild(item.node);
  });

  // Insert sleek search + category filter + A-Z engine before the first category
  const firstAnchor = sections[0].hrBefore || sections[0].heading || sections[0].grid;
  const toolbar = document.createElement('div');
  toolbar.className = 'app-dir-toolbar';
  const catNames = sections.map(s => ({
    name: s.heading?.childNodes[0]?.textContent?.trim() || 'Autres',
    count: s.tiles.length
  }));
  toolbar.innerHTML = `
    <div class="app-dir-controls-row">
      <div class="app-dir-search-wrap">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
        <input type="search" id="appDirSearch" class="app-dir-search-input" placeholder="Rechercher une application ou une catégorie…" autocomplete="off">
        <button type="button" id="appDirClear" class="app-dir-clear hidden" aria-label="Effacer">✕</button>
      </div>
      <select id="appDirCatSelect" class="app-dir-select" aria-label="Filtrer par catégorie">
        <option value="">Toutes les catégories (${totalApps})</option>
        ${catNames.map(c => `<option value="${esc(c.name)}">${esc(c.name)} (${c.count})</option>`).join('')}
      </select>
      <div class="app-dir-mode-group" role="group" aria-label="Mode d'affichage">
        <button type="button" class="app-dir-mode-btn active" data-mode="grouped">Catégories</button>
        <button type="button" class="app-dir-mode-btn" data-mode="az">A → Z</button>
      </div>
    </div>
    <div class="app-dir-pills" id="appDirPills">
      <button type="button" class="app-dir-pill active" data-cat="">Toutes <span>${totalApps}</span></button>
      ${catNames.map(c => `<button type="button" class="app-dir-pill" data-cat="${esc(c.name)}">${esc(c.name)} <span>${c.count}</span></button>`).join('')}
    </div>
    <div class="app-dir-meta-row">
      <span class="app-dir-stats" id="appDirStats">${totalApps} applications · ${sections.length} catégories</span>
      <button type="button" class="app-dir-reset hidden" id="appDirReset">Réinitialiser les filtres</button>
    </div>
  `;
  const emptyBox = document.createElement('div');
  emptyBox.className = 'app-dir-empty hidden';
  emptyBox.textContent = 'Aucune application ne correspond à cette recherche.';

  firstAnchor.parentNode.insertBefore(toolbar, firstAnchor);
  toolbar.after(azGrid);
  sections[sections.length - 1].grid.after(emptyBox);

  const input = toolbar.querySelector('#appDirSearch');
  const clearBtn = toolbar.querySelector('#appDirClear');
  const catSelect = toolbar.querySelector('#appDirCatSelect');
  const pillsWrap = toolbar.querySelector('#appDirPills');
  const statsEl = toolbar.querySelector('#appDirStats');
  const resetBtn = toolbar.querySelector('#appDirReset');
  const modeBtns = toolbar.querySelectorAll('.app-dir-mode-btn');

  let activeCat = '';
  let viewMode = 'grouped';

  function syncCategoryUI() {
    catSelect.value = activeCat;
    pillsWrap.querySelectorAll('.app-dir-pill').forEach(p => {
      p.classList.toggle('active', p.dataset.cat === activeCat);
    });
  }

  function applyFilter() {
    const q = norm(input.value);
    clearBtn.classList.toggle('hidden', !q);
    resetBtn.classList.toggle('hidden', !q && !activeCat && viewMode === 'grouped');

    let visibleApps = 0;
    let visibleCats = 0;

    if (viewMode === 'az') {
      sections.forEach(sec => {
        sec.grid.classList.add('hidden');
        if (sec.heading) sec.heading.classList.add('hidden');
        if (sec.hrBefore) sec.hrBefore.classList.add('hidden');
      });
      const catsSeen = new Set();
      allTiles.forEach(item => {
        const matchCat = !activeCat || item.cat === activeCat;
        const matchQ = !q || item.search.includes(q);
        const show = matchCat && matchQ;
        item.node.classList.toggle('hidden', !show);
        if (show) {
          visibleApps++;
          catsSeen.add(item.cat);
        }
      });
      visibleCats = catsSeen.size;
      azGrid.classList.toggle('hidden', visibleApps === 0);
    } else {
      azGrid.classList.add('hidden');
      for (const sec of sections) {
        const secCatName = sec.heading?.childNodes[0]?.textContent?.trim() || 'Autres';
        const matchCat = !activeCat || secCatName === activeCat;
        let secVisible = 0;
        for (const t of sec.tiles) {
          const match = matchCat && (!q || t.dataset.search.includes(q));
          t.classList.toggle('hidden', !match);
          if (match) secVisible++;
        }
        const showSec = secVisible > 0;
        sec.grid.classList.toggle('hidden', !showSec);
        if (sec.heading) sec.heading.classList.toggle('hidden', !showSec);
        if (sec.hrBefore) sec.hrBefore.classList.toggle('hidden', !showSec);
        if (sec.countEl) sec.countEl.textContent = String(secVisible);
        if (showSec) {
          visibleCats++;
          visibleApps += secVisible;
        }
      }
    }

    statsEl.textContent = (q || activeCat)
      ? `${visibleApps} résultat${visibleApps > 1 ? 's' : ''} · ${visibleCats} catégorie${visibleCats > 1 ? 's' : ''}`
      : `${totalApps} applications · ${sections.length} catégories`;
    emptyBox.classList.toggle('hidden', visibleApps > 0);
  }

  input.addEventListener('input', applyFilter);
  clearBtn.addEventListener('click', () => {
    input.value = '';
    applyFilter();
    input.focus();
  });
  catSelect.addEventListener('change', () => {
    activeCat = catSelect.value;
    syncCategoryUI();
    applyFilter();
  });
  pillsWrap.addEventListener('click', (e) => {
    const btn = e.target.closest('.app-dir-pill');
    if (!btn) return;
    activeCat = btn.dataset.cat || '';
    syncCategoryUI();
    applyFilter();
  });
  modeBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      viewMode = btn.dataset.mode || 'grouped';
      modeBtns.forEach(b => b.classList.toggle('active', b === btn));
      applyFilter();
    });
  });
  resetBtn.addEventListener('click', () => {
    input.value = '';
    activeCat = '';
    viewMode = 'grouped';
    modeBtns.forEach(b => b.classList.toggle('active', b.dataset.mode === 'grouped'));
    syncCategoryUI();
    applyFilter();
  });
}

// ==================== GALLERIES ====================

function enhanceGalleries(container) {
  if (!container) return;
  container.querySelectorAll('figure.kg-gallery-card').forEach(fig => {
    const imgWraps = Array.from(fig.querySelectorAll('.kg-gallery-image'));
    if (!imgWraps.length) return;

    const items = [];
    imgWraps.forEach((wrap) => {
      const img = wrap.querySelector('img');
      if (!img) return;
      const src = img.getAttribute('src') || '';
      if (!src) return;

      const applyRatio = () => {
        const w = parseFloat(img.getAttribute('width')) || img.naturalWidth || 0;
        const h = parseFloat(img.getAttribute('height')) || img.naturalHeight || 0;
        if (w > 0 && h > 0) {
          const ratio = Math.max(0.45, Math.min(3.2, w / h));
          wrap.style.flex = `${ratio.toFixed(4)} 1 0%`;
        }
      };
      applyRatio();
      if (!img.complete) img.addEventListener('load', applyRatio, { once: true });

      const caption = img.getAttribute('alt') || fig.querySelector('figcaption')?.textContent?.trim() || '';
      items.push({ src, caption });

      if (!wrap.querySelector('.gp-gal-zoom-ico')) {
        const ico = document.createElement('span');
        ico.className = 'gp-gal-zoom-ico';
        ico.setAttribute('aria-hidden', 'true');
        ico.innerHTML = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg>';
        wrap.appendChild(ico);
      }

      wrap.dataset.galIdx = String(items.length - 1);
      wrap.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        openLightbox(items, Number(wrap.dataset.galIdx) || 0);
      });
    });

    if (items.length > 1 && !fig.querySelector('.gp-gal-badge')) {
      const badge = document.createElement('span');
      badge.className = 'gp-gal-badge';
      badge.innerHTML = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/></svg> ${items.length} photos`;
      fig.appendChild(badge);
    }

    if (fig.classList.contains('gp-gallery-strip') && !fig.querySelector('.gp-gal-strip-nav')) {
      const containerEl = fig.querySelector('.kg-gallery-container') || fig;
      const prev = document.createElement('button');
      prev.type = 'button';
      prev.className = 'gp-gal-strip-nav is-prev';
      prev.setAttribute('aria-label', 'Précédent');
      prev.textContent = '‹';
      const next = document.createElement('button');
      next.type = 'button';
      next.className = 'gp-gal-strip-nav is-next';
      next.setAttribute('aria-label', 'Suivant');
      next.textContent = '›';
      prev.onclick = (e) => { e.stopPropagation(); containerEl.scrollBy({ left: -containerEl.clientWidth * 0.78, behavior: 'smooth' }); };
      next.onclick = (e) => { e.stopPropagation(); containerEl.scrollBy({ left: containerEl.clientWidth * 0.78, behavior: 'smooth' }); };
      fig.appendChild(prev);
      fig.appendChild(next);
    }
  });
}

// ==================== LIGHTBOX ====================

function renderLightboxFrame() {
  const cur = lightboxItems[lightboxIndex];
  if (!cur) return;
  lightboxImg.src = cur.src;
  lightboxImg.alt = cur.caption || '';
  lightboxCaption.textContent = cur.caption || '';
  lightboxCaption.style.display = cur.caption ? 'block' : 'none';

  const multi = lightboxItems.length > 1;
  if (lightboxCounter) {
    lightboxCounter.textContent = multi ? `${lightboxIndex + 1} / ${lightboxItems.length}` : '';
    lightboxCounter.classList.toggle('hidden', !multi);
  }
  lightboxPrev?.classList.toggle('hidden', !multi);
  lightboxNext?.classList.toggle('hidden', !multi);

  if (lightboxThumbs) {
    lightboxThumbs.classList.toggle('hidden', !multi);
    if (multi) {
      lightboxThumbs.querySelectorAll('.lightbox-thumb').forEach((btn, idx) => {
        const active = idx === lightboxIndex;
        btn.classList.toggle('is-active', active);
        if (active) btn.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
      });
    }
  }
}

function stepLightbox(delta) {
  if (lightboxItems.length <= 1) return;
  lightboxIndex = (lightboxIndex + delta + lightboxItems.length) % lightboxItems.length;
  renderLightboxFrame();
}

function openLightbox(srcOrItems, captionOrIndex = '') {
  if (Array.isArray(srcOrItems)) {
    lightboxItems = srcOrItems.filter(it => it && it.src);
    lightboxIndex = Math.max(0, Math.min(lightboxItems.length - 1, Number(captionOrIndex) || 0));
  } else {
    lightboxItems = [{ src: srcOrItems, caption: String(captionOrIndex || '') }];
    lightboxIndex = 0;
  }
  if (!lightboxItems.length) return;

  if (lightboxThumbs) {
    if (lightboxItems.length > 1) {
      lightboxThumbs.innerHTML = lightboxItems.map((it, idx) => `
        <button type="button" class="lightbox-thumb${idx === lightboxIndex ? ' is-active' : ''}" data-lb-idx="${idx}" aria-label="Image ${idx + 1}">
          <img src="${esc(it.src)}" alt="" loading="lazy">
        </button>
      `).join('');
      lightboxThumbs.querySelectorAll('.lightbox-thumb').forEach(btn => {
        btn.onclick = (e) => {
          e.stopPropagation();
          lightboxIndex = Number(btn.dataset.lbIdx) || 0;
          renderLightboxFrame();
        };
      });
    } else {
      lightboxThumbs.innerHTML = '';
    }
  }

  renderLightboxFrame();
  lightbox.classList.remove('hidden');
  document.body.style.overflow = 'hidden';
}

function closeLightbox() {
  lightbox.classList.add('hidden');
  lightboxImg.src = '';
  lightboxItems = [];
  if (lightboxThumbs) lightboxThumbs.innerHTML = '';
  document.body.style.overflow = '';
}

lightboxClose?.addEventListener('click', closeLightbox);
lightboxPrev?.addEventListener('click', (e) => { e.stopPropagation(); stepLightbox(-1); });
lightboxNext?.addEventListener('click', (e) => { e.stopPropagation(); stepLightbox(1); });
lightbox?.addEventListener('click', (e) => {
  if (e.target === lightbox || e.target.classList.contains('lightbox-figure')) closeLightbox();
});
let lbTouchStartX = 0;
lightbox?.addEventListener('touchstart', (e) => {
  lbTouchStartX = e.touches?.[0]?.clientX || 0;
}, { passive: true });
lightbox?.addEventListener('touchend', (e) => {
  const dx = (e.changedTouches?.[0]?.clientX || 0) - lbTouchStartX;
  if (Math.abs(dx) > 45) stepLightbox(dx < 0 ? 1 : -1);
}, { passive: true });
document.addEventListener('keydown', (e) => {
  if (!lightbox || lightbox.classList.contains('hidden')) return;
  if (e.key === 'ArrowLeft') { e.preventDefault(); stepLightbox(-1); }
  else if (e.key === 'ArrowRight') { e.preventDefault(); stepLightbox(1); }
});

function clearArticleObservers() {
  if (scrollSpyCleanup) {
    scrollSpyCleanup();
    scrollSpyCleanup = null;
  }
  if (carouselCleanup) {
    carouselCleanup();
    carouselCleanup = null;
  }
  progressBar.style.width = '0%';
}

function renderArticleView({ post, prev = null, next = null, related = [], series = null, isPreview = false }) {
  const s = siteData.settings || {};
  document.title = `${isPreview ? '[Aperçu] ' : ''}${post.meta_title || post.title} — ${s.title || 'BelgiPress'}`;

  const tags = (post.tags || []).filter(t => t.visibility !== 'internal')
    .map(t => renderTagBadge(t, true)).join(' ');
  const authorObj = post.authors?.[0] || null;
  const authorName = authorObj?.name || '';
  const authorInitial = authorName ? authorName[0].toUpperCase() : 'A';

  const previewBanner = isPreview ? `
    <div class="preview-banner">
      <div class="container preview-banner-inner">
        <span><strong>Mode prévisualisation</strong> — Cet aperçu reflète votre brouillon tel qu'il apparaîtra publié.</span>
        <button type="button" class="btn btn-sm" onclick="window.close()">Fermer l'aperçu</button>
      </div>
    </div>
  ` : '';

  const featureImg = post.feature_image ? `
    <figure class="article-feature-img">
      <img src="${esc(post.feature_image)}" alt="${esc(post.feature_image_alt || post.title)}" fetchpriority="high" decoding="async" class="zoomable-img" onerror="this.closest('figure').style.display='none'">
      ${post.feature_image_caption ? `<figcaption>${post.feature_image_caption}</figcaption>` : ''}
    </figure>
  ` : '';

  const shareUrl = `${window.location.origin}/${encodeURIComponent(post.slug)}/`;
  const shareText = post.title || '';
  const shareEncUrl = encodeURIComponent(shareUrl);
  const shareEncText = encodeURIComponent(shareText);
  const shareEncBoth = encodeURIComponent(`${shareText} ${shareUrl}`);
  const shareNetworks = [
    {
      id: 'x', label: 'X (Twitter)',
      href: `https://twitter.com/intent/tweet?text=${shareEncText}&url=${shareEncUrl}`,
      svg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/></svg>'
    },
    {
      id: 'bsky', label: 'Bluesky',
      href: `https://bsky.app/intent/compose?text=${shareEncBoth}`,
      svg: '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M12 10.8c-1.087-2.114-4.046-6.053-6.798-7.995C2.566.944 1.561 1.266.902 1.565.139 1.908 0 3.08 0 3.768c0 .69.378 5.65.624 6.479.815 2.736 3.713 3.66 6.383 3.364.136-.02.275-.039.415-.056-.138.022-.276.04-.415.056-3.912.58-7.387 2.005-2.83 7.078 5.013 5.19 6.87-1.113 7.823-4.308.953 3.195 2.05 9.271 7.733 4.308 4.267-4.308 1.172-6.498-2.74-7.078a8.741 8.741 0 0 1-.415-.056c.14.017.279.036.415.056 2.67.297 5.568-.628 6.383-3.364.246-.828.624-5.79.624-6.478 0-.69-.139-1.861-.902-2.206-.659-.298-1.664-.62-4.3 1.24C16.046 4.748 13.087 8.687 12 10.8z"/></svg>'
    },
    {
      id: 'mastodon', label: 'Mastodon',
      href: `https://mastodonshare.com/?text=${shareEncText}&url=${shareEncUrl}`,
      svg: '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M21.327 8.566c0-4.339-2.843-5.61-2.843-5.61-1.433-.658-3.894-.935-6.451-.956h-.063c-2.557.021-5.016.298-6.45.956 0 0-2.843 1.272-2.843 5.61 0 .993-.019 2.181.012 3.441.103 4.243.778 8.425 4.701 9.463 1.809.479 3.362.579 4.612.51 2.268-.126 3.541-.809 3.541-.809l-.075-1.646s-1.621.511-3.441.449c-1.804-.062-3.707-.194-3.999-2.409a4.523 4.523 0 0 1-.04-.621s1.77.433 4.014.536c1.372.063 2.658-.08 3.965-.236 2.506-.299 4.688-1.843 4.962-3.254.434-2.223.398-5.424.398-5.424zm-3.353 5.59h-2.081V9.057c0-1.075-.452-1.62-1.357-1.62-1 0-1.501.647-1.501 1.927v2.791h-2.069V9.364c0-1.28-.501-1.927-1.502-1.927-.905 0-1.357.545-1.357 1.62v5.099H6.026V8.903c0-1.074.273-1.927.823-2.558.566-.631 1.307-.955 2.228-.955 1.065 0 1.872.409 2.405 1.228l.518.869.519-.869c.533-.819 1.34-1.228 2.405-1.228.92 0 1.662.324 2.228.955.55.631.822 1.484.822 2.558v5.253z"/></svg>'
    },
    {
      id: 'threads', label: 'Threads',
      href: `https://www.threads.net/intent/post?text=${shareEncBoth}`,
      svg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><path d="M12.186 24h-.007c-3.581-.024-6.334-1.205-8.184-3.509C2.35 18.44 1.5 15.586 1.472 12.01v-.017c.03-3.579.879-6.43 2.525-8.482C5.845 1.205 8.6.024 12.18 0h.014c2.746.02 5.043.725 6.826 2.098 1.677 1.29 2.858 3.13 3.509 5.467l-2.04.569c-1.104-3.96-3.898-5.984-8.304-6.015-2.91.022-5.11.936-6.54 2.717C4.307 6.504 3.616 8.914 3.589 12c.027 3.086.718 5.496 2.057 7.164 1.43 1.783 3.631 2.698 6.54 2.717 2.623-.02 4.358-.631 5.8-2.045 1.647-1.613 1.618-3.593 1.09-4.798-.31-.71-.873-1.3-1.634-1.75-.192 1.352-.622 2.446-1.284 3.272-.886 1.102-2.14 1.704-3.73 1.79-1.202.065-2.361-.218-3.259-.801-1.063-.689-1.685-1.74-1.752-2.964-.065-1.19.408-2.285 1.33-3.082.88-.76 2.119-1.207 3.583-1.291a13.853 13.853 0 0 1 3.02.142c-.126-.742-.375-1.332-.75-1.757-.513-.586-1.308-.883-2.359-.89h-.029c-.844 0-1.992.232-2.721 1.32L7.734 7.847c.98-1.454 2.568-2.256 4.478-2.256h.044c3.194.02 5.097 1.975 5.287 5.388.108.046.216.094.321.142 1.49.7 2.58 1.761 3.154 3.07.797 1.82.871 4.79-1.548 7.158-1.85 1.81-4.094 2.628-7.277 2.65zm1.003-11.69c-.242 0-.487.007-.739.021-1.836.103-2.98.946-2.916 2.143.067 1.256 1.452 1.839 2.784 1.767 1.224-.065 2.818-.543 3.086-3.71a10.5 10.5 0 0 0-2.215-.221z"/></svg>'
    },
    {
      id: 'linkedin', label: 'LinkedIn',
      href: `https://www.linkedin.com/sharing/share-offsite/?url=${shareEncUrl}`,
      svg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 0 1-2.063-2.065 2.064 2.064 0 1 1 2.063 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z"/></svg>'
    },
    {
      id: 'reddit', label: 'Reddit',
      href: `https://www.reddit.com/submit?url=${shareEncUrl}&title=${shareEncText}`,
      svg: '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M12 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0zm5.01 4.744c.688 0 1.25.561 1.25 1.249a1.25 1.25 0 0 1-2.498.056l-2.597-.547-.8 3.747c1.824.07 3.48.632 4.674 1.488.308-.309.73-.491 1.207-.491.968 0 1.754.786 1.754 1.754 0 .716-.435 1.333-1.01 1.614a3.111 3.111 0 0 1 .042.52c0 2.694-3.13 4.87-7.004 4.87-3.874 0-7.004-2.176-7.004-4.87 0-.183.015-.366.043-.534A1.748 1.748 0 0 1 4.028 12c0-.968.786-1.754 1.754-1.754.463 0 .898.196 1.207.49 1.207-.883 2.878-1.43 4.744-1.487l.885-4.182a.342.342 0 0 1 .14-.197.35.35 0 0 1 .238-.042l2.906.617a1.214 1.214 0 0 1 1.108-.701zM9.25 12C8.561 12 8 12.562 8 13.25c0 .687.561 1.248 1.25 1.248.687 0 1.248-.561 1.248-1.249 0-.688-.561-1.249-1.249-1.249zm5.5 0c-.687 0-1.248.561-1.248 1.25 0 .687.561 1.248 1.249 1.248.688 0 1.249-.561 1.249-1.249 0-.687-.562-1.249-1.25-1.249zm-5.466 3.99a.327.327 0 0 0-.231.094.33.33 0 0 0 0 .463c.842.842 2.484.913 2.961.913.477 0 2.105-.056 2.961-.913a.361.361 0 0 0 .029-.463.33.33 0 0 0-.464 0c-.547.533-1.684.73-2.512.73-.828 0-1.979-.196-2.512-.73a.326.326 0 0 0-.232-.095z"/></svg>'
    },
    {
      id: 'whatsapp', label: 'WhatsApp',
      href: `https://wa.me/?text=${shareEncBoth}`,
      svg: '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M12.031 6.172c-3.181 0-5.767 2.586-5.768 5.766-.001 1.298.38 2.27 1.019 3.287l-.582 2.128 2.182-.573c.978.58 1.911.928 3.145.929 3.178 0 5.767-2.587 5.768-5.766.001-3.187-2.575-5.77-5.764-5.771zm3.392 8.244c-.144.405-.837.774-1.17.824-.299.045-.677.063-1.092-.069-.252-.08-.575-.187-.988-.365-1.739-.751-2.874-2.502-2.961-2.617-.087-.116-.708-.94-.708-1.793s.448-1.273.607-1.446c.159-.173.346-.217.462-.217l.332.006c.106.005.249-.04.39.298.144.347.491 1.2.534 1.287.043.087.072.188.014.304-.058.116-.087.188-.173.289l-.26.304c-.087.086-.177.18-.076.354.101.174.449.741.964 1.201.662.591 1.221.774 1.394.86s.274.072.376-.043c.101-.116.433-.506.549-.68.116-.173.231-.145.39-.087s1.011.477 1.184.564.289.13.332.202c.045.072.045.419-.1.824zm-3.423-14.416c-6.627 0-12 5.373-12 12s5.373 12 12 12 12-5.373 12-12-5.373-12-12-12zm.029 18.88c-1.161 0-2.305-.292-3.318-.844l-3.677.964.984-3.595c-.607-1.052-.927-2.246-.926-3.468.001-3.825 3.113-6.937 6.937-6.937 1.856.001 3.598.723 4.907 2.034 1.31 1.311 2.031 3.054 2.03 4.908-.001 3.825-3.113 6.938-6.937 6.938z"/></svg>'
    },
    {
      id: 'telegram', label: 'Telegram',
      href: `https://t.me/share/url?url=${shareEncUrl}&text=${shareEncText}`,
      svg: '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z"/></svg>'
    },
    {
      id: 'facebook', label: 'Facebook',
      href: `https://www.facebook.com/sharer/sharer.php?u=${shareEncUrl}`,
      svg: '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"/></svg>'
    },
    {
      id: 'email', label: 'Email',
      href: `mailto:?subject=${shareEncText}&body=${shareEncBoth}`,
      svg: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/></svg>'
    }
  ];

  const shareHtml = !isPreview && post.type === 'post' ? `
    <div class="article-share-bar">
      <span class="article-share-label">Partager cet article</span>
      <div class="article-share-actions">
        ${shareNetworks.map(n => `
          <a class="share-icon-btn share-net-${n.id}" href="${n.href}" ${n.id === 'email' ? '' : 'target="_blank" rel="noopener noreferrer"'} title="Partager sur ${n.label}" aria-label="Partager sur ${n.label}">
            ${n.svg}
          </a>
        `).join('')}
        ${typeof navigator !== 'undefined' && navigator.share ? `
          <button type="button" class="share-icon-btn" id="shareNativeBtn" title="Partager…" aria-label="Partager">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg>
          </button>
        ` : ''}
        <button type="button" class="btn btn-sm share-copy-pill" id="shareCopyBtn">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>
          <span>Copier le lien</span>
        </button>
      </div>
    </div>
  ` : '';

  const authorCardHtml = authorName && post.type === 'post' ? `
    <div class="author-bio-card">
      ${authorObj?.profile_image
        ? `<img class="author-bio-avatar" src="${esc(authorObj.profile_image)}" alt="${esc(authorName)}" style="object-fit:cover;">`
        : `<div class="author-bio-avatar">${esc(authorInitial)}</div>`}
      <div>
        <div class="author-bio-label">Rédigé par</div>
        ${authorObj?.slug ? `<a href="/author/${esc(authorObj.slug)}/"><strong>${esc(authorName)}</strong></a>` : `<strong>${esc(authorName)}</strong>`}
        ${authorObj?.bio ? `<p class="muted" style="margin:4px 0 0;font-size:13.5px;">${esc(authorObj.bio)}</p>` : ''}
      </div>
    </div>
  ` : '';

  const commentsProvider = !isPreview && post.type === 'post' ? String(s.comments_provider || 'none') : 'none';
  const commentsSectionHtml = commentsProvider !== 'none'
    ? `<section class="comments-section" id="commentsSection" style="margin-top:36px;padding-top:28px;border-top:1px solid var(--border);"><h2 style="margin:0 0 16px;font-size:19px;">Commentaires</h2><div id="commentsMount"></div></section>`
    : '';

  const seriesTopHtml = series && Array.isArray(series.items) && series.items.length > 0 ? `
    <div class="series-box">
      <div class="series-box-head">
        <div class="series-box-title">
          <span class="series-pill">Série</span>
          <a href="/series/${esc(series.slug)}/"><strong>${esc(series.title)}</strong></a>
        </div>
        <span class="series-counter">Partie ${series.currentIndex} sur ${series.total}</span>
      </div>
      <details class="series-details"${series.items.length <= 6 ? ' open' : ''}>
        <summary>Voir tous les épisodes de la série (${series.total})</summary>
        <ol class="series-list">
          ${series.items.map((it, idx) => {
            const isCur = it.id === post.id;
            const num = it.series_order || (idx + 1);
            return `
              <li class="${isCur ? 'is-current' : ''}">
                <span class="series-num">${num}</span>
                ${isCur ? `<strong>${esc(it.title)}</strong><span class="series-cur-tag">En cours</span>` : `<a href="/${esc(it.slug)}/">${esc(it.title)}</a>`}
              </li>
            `;
          }).join('')}
        </ol>
      </details>
    </div>
  ` : '';

  const seriesBottomHtml = series && (series.prev || series.next) ? `
    <div class="series-bottom-nav">
      <div class="series-bottom-head">
        <span>Série : <a href="/series/${esc(series.slug)}/"><strong>${esc(series.title)}</strong></a> · Partie ${series.currentIndex}/${series.total}</span>
      </div>
      <div class="article-nav" style="margin-top:12px;">
        <div>
          ${series.prev ? `<a class="article-nav-card" style="display:block" href="/${esc(series.prev.slug)}/"><small>← Épisode précédent</small><strong>${esc(series.prev.title)}</strong></a>` : ''}
        </div>
        <div>
          ${series.next ? `<a class="article-nav-card" style="display:block;text-align:right" href="/${esc(series.next.slug)}/"><small>Épisode suivant →</small><strong>${esc(series.next.title)}</strong></a>` : ''}
        </div>
      </div>
    </div>
  ` : '';

  const navHtml = (prev || next) ? `
    <div class="article-nav">
      <div>
        ${prev ? `<a class="article-nav-card" style="display:block" href="/${esc(prev.slug)}/"><small>← Article précédent</small><strong>${esc(prev.title)}</strong></a>` : ''}
      </div>
      <div>
        ${next ? `<a class="article-nav-card" style="display:block;text-align:right" href="/${esc(next.slug)}/"><small>Article suivant →</small><strong>${esc(next.title)}</strong></a>` : ''}
      </div>
    </div>
  ` : '';

  const relatedHtml = Array.isArray(related) && related.length ? `
    <section class="related-section">
      <h2>Articles similaires</h2>
      <div class="posts-grid">${related.map(renderPostCard).join('')}</div>
    </section>
  ` : '';

  appEl.innerHTML = `
    ${previewBanner}
    <article class="article-wrap">
      <div class="container">
        <div class="article-layout">
          <div class="article-main">
            <a href="/" class="muted" style="font-size:13.5px;">← Retour aux articles</a>
            <header class="article-header">
              ${tags ? `<div style="margin-top:16px;display:flex;gap:6px;flex-wrap:wrap;justify-content:inherit;">${tags}</div>` : ''}
              <h1>${esc(post.title)}</h1>
              <div class="article-meta">
                ${authorName ? `<a href="/author/${esc(authorObj?.slug || '')}/" class="author-chip" style="color:inherit;text-decoration:none;"><span class="author-avatar">${esc(authorInitial)}</span><strong>${esc(authorName)}</strong></a>` : ''}
                <span class="meta-chip">${ICON_CAL} ${formatDate(post.published_at || post.created_at)}</span>
                ${post.type === 'post' ? `<span class="meta-chip">${ICON_CLOCK} ${post.reading_time || 1} min de lecture</span>` : ''}
              </div>
            </header>
            ${featureImg}
            ${seriesTopHtml}
            <div class="article-content" id="articleContent">${post.html || ''}</div>
            ${seriesBottomHtml}
            ${shareHtml}
            ${authorCardHtml}
            ${commentsSectionHtml}
            ${navHtml}
          </div>
          <aside class="toc-sidebar" id="tocSidebar" aria-label="Sommaire"></aside>
        </div>
        ${relatedHtml}
      </div>
    </article>
  `;

  const shareNativeBtn = document.getElementById('shareNativeBtn');
  if (shareNativeBtn && navigator.share) {
    shareNativeBtn.addEventListener('click', () => {
      navigator.share({ title: shareText, url: shareUrl }).catch(() => {});
    });
  }

  const shareCopyBtn = document.getElementById('shareCopyBtn');
  if (shareCopyBtn) {
    shareCopyBtn.addEventListener('click', async () => {
      const span = shareCopyBtn.querySelector('span');
      try {
        await copyTextToClipboard(shareUrl);
        if (span) span.textContent = 'Lien copié ✓';
        setTimeout(() => { if (span) span.textContent = 'Copier le lien'; }, 1800);
      } catch {
        if (span) span.textContent = 'Erreur copie';
      }
    });
  }

  const contentEl = document.getElementById('articleContent');
  const tocEl = document.getElementById('tocSidebar');
  enhanceAppDirectory(contentEl);
  enhanceMediaCards(contentEl);
  enhanceGalleries(contentEl);
  enhanceFileCards(contentEl);
  enhanceTables(contentEl);
  enhanceBookmarkCards(contentEl);
  enhanceCodeBlocks(contentEl);
  buildToc(contentEl, tocEl);
  if (commentsProvider !== 'none') mountComments(commentsProvider, s.comments_config || {}, post);

  // Enable Lightbox zoom on article images + hide broken inline images
  appEl.querySelectorAll('.article-content img, .article-feature-img img').forEach(img => {
    if (img.closest('.kg-bookmark-card') || img.closest('.gh-repo-card') || img.closest('.app-dir-grid')) return;
    if (!img.hasAttribute('fetchpriority')) {
      img.loading = 'lazy';
      img.decoding = 'async';
    }
    img.classList.add('zoomable-img');
    img.addEventListener('error', () => { img.style.display = 'none'; });
    if (img.closest('.kg-gallery-card')) return;
    img.addEventListener('click', () => {
      if (img.closest('a')) return;
      const figCap = img.closest('figure')?.querySelector('figcaption')?.textContent?.trim() || img.alt || '';
      openLightbox(img.src, figCap);
    });
  });
}

function renderPreview() {
  clearArticleObservers();
  try {
    const raw = localStorage.getItem('belgipress.preview');
    if (!raw) throw new Error('empty');
    const post = JSON.parse(raw);
    renderArticleView({ post, isPreview: true });
  } catch {
    appEl.innerHTML = `
      <div class="container empty-state">
        <h2>Aucune prévisualisation disponible</h2>
        <p>Cliquez sur « Prévisualiser ↗ » depuis l'éditeur d'articles.</p>
        <a href="/" class="btn btn-primary" style="margin-top:12px;">Retour à l'accueil</a>
      </div>
    `;
  }
}

async function renderPost(slug) {
  clearArticleObservers();
  try {
    const { post, prev, next, related, series } = await fetchJson(`/api/public/posts/${encodeURIComponent(slug)}`);
    renderArticleView({ post, prev, next, related, series, isPreview: false });
  } catch {
    appEl.innerHTML = `
      <div class="container empty-state">
        <h2>Page introuvable</h2>
        <p>Cet article ou cette page n'existe pas ou n'est pas encore publié.</p>
        <a href="/" class="btn btn-primary" style="margin-top:12px;">Retour à l'accueil</a>
      </div>
    `;
  }
}

// ==================== COMMAND PALETTE (CTRL+K) ====================

let cmdOpen = false;
let cmdPushedHistory = false;
let cmdItems = [];
let cmdActiveIdx = 0;
let cmdTimer = null;

function openCmdPalette() {
  if (cmdOpen) return;
  cmdOpen = true;
  cmdPalette.classList.remove('hidden');
  document.body.style.overflow = 'hidden';
  cmdInput.value = '';
  cmdInput.focus();
  history.pushState({ gpSearchModal: true }, '', window.location.href);
  cmdPushedHistory = true;
  runCmdSearch('');
}

function hideCmdPaletteDom() {
  cmdOpen = false;
  cmdInput.blur();
  cmdPalette.classList.add('hidden');
  document.body.style.overflow = '';
}

function closeCmdPalette({ fromPopState = false, navigating = false } = {}) {
  if (!cmdOpen) return;
  hideCmdPaletteDom();
  if (navigating) {
    // Caller will replaceState with destination URL
    cmdPushedHistory = false;
    return;
  }
  if (!fromPopState && cmdPushedHistory) {
    cmdPushedHistory = false;
    history.back();
  } else {
    cmdPushedHistory = false;
  }
}

async function runCmdSearch(q) {
  cmdResults.innerHTML = '<div class="cmd-empty">Recherche...</div>';
  try {
    const qs = new URLSearchParams({ limit: '8', page: '1' });
    if (q) qs.set('q', q);
    const data = await fetchJson(`/api/public/posts?${qs.toString()}`);
    cmdItems = data.posts || [];
    cmdActiveIdx = 0;
    renderCmdResults();
  } catch {
    cmdResults.innerHTML = '<div class="cmd-empty">Erreur lors de la recherche.</div>';
  }
}

function renderCmdResults() {
  if (!cmdItems.length) {
    cmdResults.innerHTML = '<div class="cmd-empty">Aucun article correspondant.</div>';
    return;
  }
  cmdResults.innerHTML = cmdItems.map((p, idx) => `
    <a href="/${esc(p.slug)}/" class="cmd-item ${idx === cmdActiveIdx ? 'active' : ''}" data-cmd-idx="${idx}">
      <div class="cmd-item-main">
        <strong>${esc(p.title)}</strong>
        <span class="muted">${formatDate(p.published_at || p.created_at)} · ${p.reading_time || 1} min</span>
      </div>
      ${p.tags?.[0] ? `<span class="badge">${esc(p.tags[0].name)}</span>` : ''}
    </a>
  `).join('');

  cmdResults.querySelectorAll('.cmd-item').forEach((el, idx) => {
    el.addEventListener('mouseenter', () => {
      cmdActiveIdx = idx;
      cmdResults.querySelectorAll('.cmd-item').forEach((it, i) => it.classList.toggle('active', i === idx));
    });
    el.addEventListener('click', (e) => {
      e.preventDefault();
      const href = el.getAttribute('href');
      closeCmdPalette({ navigating: true });
      history.replaceState(null, '', href);
      router();
    });
  });
}

// Retract mobile keyboard when scrolling results
cmdResults?.addEventListener('touchstart', () => {
  if (document.activeElement === cmdInput) cmdInput.blur();
}, { passive: true });

cmdCloseBtn?.addEventListener('click', () => closeCmdPalette());

cmdInput?.addEventListener('input', (e) => {
  clearTimeout(cmdTimer);
  const val = e.target.value.trim();
  cmdTimer = setTimeout(() => runCmdSearch(val), 180);
});

cmdInput?.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown') {
    e.preventDefault();
    cmdActiveIdx = (cmdActiveIdx + 1) % Math.max(1, cmdItems.length);
    renderCmdResults();
  } else if (e.key === 'ArrowUp') {
    e.preventDefault();
    cmdActiveIdx = (cmdActiveIdx - 1 + Math.max(1, cmdItems.length)) % Math.max(1, cmdItems.length);
    renderCmdResults();
  } else if (e.key === 'Enter' && cmdItems[cmdActiveIdx]) {
    e.preventDefault();
    const slug = cmdItems[cmdActiveIdx].slug;
    closeCmdPalette({ navigating: true });
    history.replaceState(null, '', `/${slug}/`);
    router();
  } else if (e.key === 'Escape') {
    closeCmdPalette();
  }
});

cmdPalette?.addEventListener('click', (e) => {
  if (e.target === cmdPalette) closeCmdPalette();
});

function mountComments(provider, cfg, post) {
  const host = document.getElementById('commentsMount');
  if (!host) return;
  const mode = document.documentElement.getAttribute('data-mode') === 'light' ? 'light' : 'dark';
  if (provider === 'giscus' && cfg.repo && cfg.repo_id && cfg.category_id) {
    const sc = document.createElement('script');
    sc.src = 'https://giscus.app/client.js';
    sc.async = true;
    sc.crossOrigin = 'anonymous';
    sc.setAttribute('data-repo', cfg.repo);
    sc.setAttribute('data-repo-id', cfg.repo_id);
    sc.setAttribute('data-category', cfg.category || 'Announcements');
    sc.setAttribute('data-category-id', cfg.category_id);
    sc.setAttribute('data-mapping', 'pathname');
    sc.setAttribute('data-strict', '0');
    sc.setAttribute('data-reactions-enabled', '1');
    sc.setAttribute('data-emit-metadata', '0');
    sc.setAttribute('data-input-position', 'top');
    sc.setAttribute('data-theme', mode === 'light' ? 'light' : 'dark_dimmed');
    sc.setAttribute('data-lang', 'fr');
    host.appendChild(sc);
  } else if (provider === 'cusdis' && cfg.host && cfg.app_id) {
    const div = document.createElement('div');
    div.id = 'cusdis_thread';
    div.setAttribute('data-host', String(cfg.host).replace(/\/+$/, ''));
    div.setAttribute('data-app-id', cfg.app_id);
    div.setAttribute('data-page-id', post.id || post.slug);
    div.setAttribute('data-page-url', window.location.href);
    div.setAttribute('data-page-title', post.title || '');
    div.setAttribute('data-theme', mode);
    host.appendChild(div);
    const sc = document.createElement('script');
    sc.src = `${String(cfg.host).replace(/\/+$/, '')}/js/cusdis.es.js`;
    sc.async = true;
    sc.defer = true;
    host.appendChild(sc);
  } else if (provider === 'remark42' && cfg.host && cfg.site_id) {
    const div = document.createElement('div');
    div.id = 'remark42';
    host.appendChild(div);
    window.remark_config = {
      host: String(cfg.host).replace(/\/+$/, ''),
      site_id: cfg.site_id,
      theme: mode,
      locale: 'fr'
    };
    const sc = document.createElement('script');
    sc.src = `${window.remark_config.host}/web/embed.js`;
    sc.async = true;
    sc.defer = true;
    host.appendChild(sc);
  } else {
    host.innerHTML = '<p class="muted" style="font-size:13.5px;">Configuration des commentaires incomplète dans les paramètres.</p>';
  }
}

async function renderAuthorPage(slug) {
  clearArticleObservers();
  appEl.innerHTML = `<section class="posts-section"><div class="container">${renderSkeletonGrid(6)}</div></section>`;
  try {
    const { author, posts } = await fetchJson(`/api/public/authors/${encodeURIComponent(slug)}`);
    const s = siteData.settings || {};
    document.title = `${author.name} — ${s.title || 'BelgiPress'}`;
    const initial = (author.name || 'A')[0].toUpperCase();
    appEl.innerHTML = `
      <section class="site-hero">
        <div class="container">
          <div style="display:flex;align-items:center;gap:20px;flex-wrap:wrap;">
            ${author.profile_image
              ? `<img src="${esc(author.profile_image)}" alt="${esc(author.name)}" style="width:72px;height:72px;border-radius:999px;object-fit:cover;border:2px solid var(--border-strong);">`
              : `<div class="author-bio-avatar" style="width:72px;height:72px;font-size:26px;">${esc(initial)}</div>`}
            <div>
              <h1 style="margin:0;">${esc(author.name)}</h1>
              ${author.bio ? `<p style="margin:8px 0 0;">${esc(author.bio)}</p>` : ''}
              ${author.website ? `<p style="margin:8px 0 0;"><a href="${esc(author.website)}" target="_blank" rel="noopener">${esc(author.website)} ↗</a></p>` : ''}
            </div>
          </div>
        </div>
      </section>
      <section class="posts-section">
        <div class="container">
          <div class="section-heading">
            <span>${posts.length} article${posts.length > 1 ? 's' : ''}</span>
            <a href="/" class="muted" style="font-size:13.5px;">← Retour à l'accueil</a>
          </div>
          ${posts.length
            ? `<div class="posts-grid">${posts.map(renderPostCard).join('')}</div>`
            : '<div class="empty-state"><h2>Aucun article publié</h2></div>'}
        </div>
      </section>
    `;
  } catch {
    appEl.innerHTML = `
      <div class="container empty-state">
        <h2>Auteur introuvable</h2>
        <p><a href="/" class="btn" style="margin-top:14px;">← Retour à l'accueil</a></p>
      </div>
    `;
  }
}

async function renderSeriesPage(slug) {
  clearArticleObservers();
  appEl.innerHTML = '<div class="container"><div class="loading">Chargement de la série...</div></div>';
  try {
    const data = await fetchJson(`/api/public/series/${encodeURIComponent(slug)}`);
    const ser = data.series;
    const posts = data.posts || [];
    const s = siteData.settings || {};
    document.title = `Série : ${ser.title} — ${s.title || 'BelgiPress'}`;
    appEl.innerHTML = `
      <section class="site-hero">
        <div class="container">
          <div class="hero-eyebrow">Série d'articles · ${ser.total} partie${ser.total > 1 ? 's' : ''}</div>
          <h1>${esc(ser.title)}</h1>
          <p>Suivez ce guide étape par étape dans l'ordre recommandé.</p>
        </div>
      </section>
      <section class="posts-section">
        <div class="container">
          <div class="series-page-list">
            ${posts.map((p, idx) => `
              <a class="series-page-item" href="/${esc(p.slug)}/">
                <span class="series-page-num">${p.series_order || (idx + 1)}</span>
                <div class="series-page-body">
                  <h3>${esc(p.title)}</h3>
                  <p class="muted">${esc(p.custom_excerpt || p.excerpt || '')}</p>
                  <div class="series-page-meta">
                    <span>${formatDate(p.published_at || p.created_at)}</span>
                    <span>· ${p.reading_time || 1} min de lecture</span>
                  </div>
                </div>
              </a>
            `).join('')}
          </div>
        </div>
      </section>
    `;
  } catch {
    appEl.innerHTML = `
      <div class="container empty-state">
        <h2>Série introuvable</h2>
        <p><a href="/" class="btn" style="margin-top:14px;">← Retour à l'accueil</a></p>
      </div>
    `;
  }
}

async function router({ restoreScroll = false } = {}) {
  pendingScrollRestore = Boolean(restoreScroll);
  mobileNavDrawer.classList.add('hidden');
  const rawPath = window.location.pathname;
  const clean = rawPath.replace(/\/+$/, '') || '/';
  const urlPage = Math.max(1, parseInt(new URLSearchParams(window.location.search).get('page') || '1', 10) || 1);
  updateActiveNav();

  if (clean === '/') {
    await renderHome({ page: urlPage });
  } else if (clean === '/preview') {
    renderPreview();
  } else if (clean === '/tag' || clean === '/tags') {
    await renderTagsDirectory();
  } else if (clean.startsWith('/author/')) {
    await renderAuthorPage(decodeURIComponent(clean.slice('/author/'.length)));
  } else if (clean.startsWith('/series/')) {
    await renderSeriesPage(decodeURIComponent(clean.slice('/series/'.length)));
  } else if (clean.startsWith('/tag/')) {
    await renderHome({ tag: decodeURIComponent(clean.slice('/tag/'.length)), page: urlPage });
  } else if (clean.startsWith('/post/')) {
    await renderPost(decodeURIComponent(clean.slice('/post/'.length)));
  } else if (clean.startsWith('/page/')) {
    await renderPost(decodeURIComponent(clean.slice('/page/'.length)));
  } else {
    await renderPost(decodeURIComponent(clean.slice(1)));
  }

  if (pendingScrollRestore) {
    pendingScrollRestore = false;
    restoreSavedScroll();
  } else {
    cancelScrollRestore();
    window.scrollTo({ top: 0, behavior: 'instant' });
  }
}

// Global UI Listeners
document.addEventListener('click', (e) => {
  const a = e.target.closest('a');
  if (!a) return;
  const href = a.getAttribute('href');
  if (!href || href.startsWith('#') || href.startsWith('http') || href.startsWith('mailto:') || href.startsWith('/admin') || href.startsWith('/rss.xml') || href.startsWith('/content/') || href.startsWith('/uploads/')) return;
  if (a.target === '_blank') return;
  e.preventDefault();
  saveCurrentScroll();
  history.pushState(null, '', href);
  router({ restoreScroll: false });
});

mobileMenuBtn?.addEventListener('click', () => {
  mobileNavDrawer.classList.toggle('hidden');
});

document.getElementById('quickSearchBtn')?.addEventListener('click', openCmdPalette);

document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    if (cmdOpen) closeCmdPalette();
    else openCmdPalette();
    return;
  }
  if (e.key === 'Escape') {
    if (!lightbox.classList.contains('hidden')) closeLightbox();
    else if (cmdOpen) closeCmdPalette();
    return;
  }
  if (e.key === '/' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName) && !cmdOpen) {
    e.preventDefault();
    openCmdPalette();
  }
});

let scrollSaveRaf = 0;
window.addEventListener('scroll', () => {
  const scrollTop = window.scrollY;
  backToTopBtn.classList.toggle('hidden', scrollTop < 420);
  const article = document.getElementById('articleContent');
  if (article) {
    const docHeight = document.documentElement.scrollHeight - window.innerHeight;
    const pct = docHeight > 0 ? Math.min(100, Math.max(0, (scrollTop / docHeight) * 100)) : 0;
    progressBar.style.width = `${pct}%`;
  }
  if (!scrollSaveRaf) {
    scrollSaveRaf = requestAnimationFrame(() => {
      scrollSaveRaf = 0;
      if (!pendingScrollRestore && !isRestoringScroll) saveCurrentScroll();
    });
  }
}, { passive: true });

window.addEventListener('pagehide', saveCurrentScroll);
window.addEventListener('beforeunload', saveCurrentScroll);

backToTopBtn?.addEventListener('click', () => {
  window.scrollTo({ top: 0, behavior: 'smooth' });
});

window.addEventListener('popstate', () => {
  if (cmdOpen) {
    closeCmdPalette({ fromPopState: true });
    return;
  }
  router({ restoreScroll: true });
});

(async () => {
  await loadSite();
  window.GPTheme.apply();
  await router({ restoreScroll: true });
  bootReady = true;
})();
