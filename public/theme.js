(function () {
  const STORAGE_KEY = 'belgipress.ui';
  const mq = window.matchMedia('(prefers-color-scheme: light)');

  const DEFAULT_PRESETS = {
    editorial: {
      accent: 'violet',
      custom_accent: '#8b5cf6',
      card_border: 'floating',
      surface_palette: 'deep',
      bg_custom: '',
      surface_custom: '',
      article_surface: 'sheet',
      article_bg_custom: '',
      code_style: 'editorial',
      code_lines: true,
      radius: '16',
      hero_bg: 'glow',
      page_bg: 'solid',
      header_style: 'glass',
      reading_width: 'balanced',
      video_size: 'regular',
      carousel_enabled: true
    },
    cyber: {
      accent: 'cyber',
      custom_accent: '#00ff88',
      card_border: 'thin',
      surface_palette: 'deep',
      bg_custom: '',
      surface_custom: '',
      article_surface: 'sheet',
      article_bg_custom: '',
      code_style: 'cyber',
      code_lines: true,
      radius: '16',
      hero_bg: 'grid',
      page_bg: 'grid',
      header_style: 'glass',
      reading_width: 'balanced',
      video_size: 'regular',
      carousel_enabled: true
    },
    minimal: {
      accent: 'sky',
      custom_accent: '#3b82f6',
      card_border: 'floating',
      surface_palette: 'deep',
      bg_custom: '',
      surface_custom: '',
      article_surface: 'sheet',
      article_bg_custom: '',
      code_style: 'minimal',
      code_lines: false,
      radius: '20',
      hero_bg: 'solid',
      page_bg: 'solid',
      header_style: 'glass',
      reading_width: 'balanced',
      video_size: 'regular',
      carousel_enabled: true
    }
  };

  function parsePresets(raw) {
    if (!raw) return {};
    if (typeof raw === 'object') return raw;
    try { return JSON.parse(raw) || {}; } catch { return {}; }
  }

  function resolvePreset(themeId, presetsRaw, legacySettings) {
    const id = DEFAULT_PRESETS[themeId] ? themeId : 'editorial';
    const base = { ...DEFAULT_PRESETS[id] };
    const all = parsePresets(presetsRaw);
    const saved = all[id] && typeof all[id] === 'object' ? all[id] : null;
    if (saved) return { ...base, ...saved };
    if (legacySettings) {
      if (legacySettings.card_border && ['thin', 'bold', 'floating'].includes(legacySettings.card_border) && id !== 'cyber') {
        base.card_border = legacySettings.card_border;
      }
      if (id === 'cyber' && legacySettings.cyber_bg) {
        base.hero_bg = legacySettings.cyber_bg;
      }
    }
    return base;
  }

  function applyCustomAccentVars(root, hex) {
    const m = /^#([0-9a-f]{6})$/i.exec(String(hex || '').trim());
    if (!m) return clearCustomAccentVars(root);
    const n = parseInt(m[1], 16);
    const r = (n >> 16) & 255;
    const g = (n >> 8) & 255;
    const b = n & 255;
    const dr = Math.max(0, Math.round(r * 0.84));
    const dg = Math.max(0, Math.round(g * 0.84));
    const db = Math.max(0, Math.round(b * 0.84));
    const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    root.style.setProperty('--accent', `#${m[1]}`);
    root.style.setProperty('--accent-hover', `rgb(${dr}, ${dg}, ${db})`);
    root.style.setProperty('--accent-soft', `rgba(${r}, ${g}, ${b}, 0.14)`);
    root.style.setProperty('--accent-ink', lum > 0.62 ? '#07110d' : '#ffffff');
  }

  function clearCustomAccentVars(root) {
    root.style.removeProperty('--accent');
    root.style.removeProperty('--accent-hover');
    root.style.removeProperty('--accent-soft');
    root.style.removeProperty('--accent-ink');
  }

  function loadPrefs() {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    } catch {
      return {};
    }
  }

  function savePrefs(prefs) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
    } catch { /* ignore */ }
  }

  function resolveMode(modePref) {
    if (modePref === 'light' || modePref === 'dark') return modePref;
    return mq.matches ? 'light' : 'dark';
  }

  function applyTheme(prefs) {
    const p = prefs || loadPrefs();
    const effective = resolveMode(p.mode || 'auto');
    const siteTheme = DEFAULT_PRESETS[p.siteTheme] ? p.siteTheme : 'editorial';
    const isAdmin = document.documentElement.hasAttribute('data-admin') || Boolean(document.getElementById('adminRoot'));
    const root = document.documentElement;
    root.setAttribute('data-mode', effective);

    if (!isAdmin) {
      const def = DEFAULT_PRESETS[siteTheme];
      const accent = p.accent || def.accent;
      const customAccent = p.customAccent || def.custom_accent;
      const cardBorder = p.cardBorder || def.card_border;
      const surfacePalette = p.surfacePalette || def.surface_palette || 'deep';
      const bgCustom = p.bgCustom !== undefined ? p.bgCustom : (def.bg_custom || '');
      const surfaceCustom = p.surfaceCustom !== undefined ? p.surfaceCustom : (def.surface_custom || '');
      const articleSurface = p.articleSurface || def.article_surface || 'sheet';
      const articleBgCustom = p.articleBgCustom !== undefined ? p.articleBgCustom : (def.article_bg_custom || '');
      const codeStyle = p.codeStyle || def.code_style;
      const codeLines = p.codeLines === undefined ? def.code_lines : Boolean(p.codeLines);
      const radius = p.radius || def.radius;
      const heroBg = p.heroBg || p.cyberBg || def.hero_bg;
      const pageBg = p.pageBg || def.page_bg || 'solid';
      const headerStyle = p.headerStyle || def.header_style || 'glass';
      const readingWidth = p.readingWidth || def.reading_width || 'balanced';
      const videoSize = p.videoSize || def.video_size || 'regular';

      root.setAttribute('data-site-theme', siteTheme);
      root.setAttribute('data-accent', accent);
      root.setAttribute('data-card-border', cardBorder);
      root.setAttribute('data-surface-palette', surfacePalette);
      root.setAttribute('data-article-surface', articleSurface);
      root.setAttribute('data-code-style', codeStyle);
      root.setAttribute('data-code-lines', codeLines ? 'on' : 'off');
      root.setAttribute('data-radius', String(radius));
      root.setAttribute('data-hero-bg', heroBg);
      root.setAttribute('data-cyber-bg', heroBg);
      root.setAttribute('data-page-bg', pageBg);
      root.setAttribute('data-header-style', headerStyle);
      root.setAttribute('data-reading-width', readingWidth);
      root.setAttribute('data-video-size', videoSize);

      if (surfacePalette === 'custom' && /^#[0-9a-f]{6}$/i.test(String(bgCustom || '').trim())) {
        root.style.setProperty('--bg', String(bgCustom).trim());
        root.style.setProperty('--header-bg', String(bgCustom).trim() + 'e0');
      } else {
        root.style.removeProperty('--bg');
        root.style.removeProperty('--header-bg');
      }
      if (surfacePalette === 'custom' && /^#[0-9a-f]{6}$/i.test(String(surfaceCustom || '').trim())) {
        root.style.setProperty('--surface', String(surfaceCustom).trim());
      } else {
        root.style.removeProperty('--surface');
      }

      if (articleSurface === 'sheet' && /^#[0-9a-f]{6}$/i.test(String(articleBgCustom || '').trim())) {
        root.style.setProperty('--article-sheet-custom', String(articleBgCustom).trim());
      } else {
        root.style.removeProperty('--article-sheet-custom');
      }

      if (accent === 'custom') applyCustomAccentVars(root, customAccent);
      else clearCustomAccentVars(root);
    } else {
      root.setAttribute('data-accent', 'neutral');
      root.style.removeProperty('--bg');
      root.style.removeProperty('--header-bg');
      root.style.removeProperty('--surface');
      root.style.removeProperty('--article-sheet-custom');
      clearCustomAccentVars(root);
    }

    let metaScheme = document.querySelector('meta[name="color-scheme"]');
    if (!metaScheme) {
      metaScheme = document.createElement('meta');
      metaScheme.name = 'color-scheme';
      document.head.appendChild(metaScheme);
    }
    metaScheme.content = effective;

    let metaTheme = document.querySelector('meta[name="theme-color"]');
    if (!metaTheme) {
      metaTheme = document.createElement('meta');
      metaTheme.name = 'theme-color';
      document.head.appendChild(metaTheme);
    }
    if (isAdmin) {
      metaTheme.content = effective === 'light' ? '#f6f7f8' : '#0e1013';
    } else if (siteTheme === 'cyber') {
      metaTheme.content = effective === 'light' ? '#f2f7f4' : '#050a08';
    } else if (!isAdmin && siteTheme === 'minimal') {
      metaTheme.content = effective === 'light' ? '#f7f6f3' : '#111214';
    } else {
      metaTheme.content = effective === 'light' ? '#f8fafc' : '#0c0e14';
    }

    document.querySelectorAll('[data-theme-toggle]').forEach(btn => {
      btn.setAttribute('aria-label', effective === 'dark' ? 'Passer en mode clair' : 'Passer en mode sombre');
      btn.title = effective === 'dark' ? 'Passer en mode clair' : 'Passer en mode sombre';
      btn.innerHTML = effective === 'dark'
        ? '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32l1.41 1.41M2 12h2m16 0h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>'
        : '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>';
    });
  }

  mq.addEventListener('change', () => {
    const p = loadPrefs();
    if (!p.mode || p.mode === 'auto') applyTheme(p);
  });

  window.GPTheme = {
    defaults: DEFAULT_PRESETS,
    parsePresets,
    resolvePreset,
    get: loadPrefs,
    set(partial) {
      const next = { ...loadPrefs(), ...partial };
      savePrefs(next);
      applyTheme(next);
      return next;
    },
    toggle() {
      const current = document.documentElement.getAttribute('data-mode');
      return this.set({ mode: current === 'dark' ? 'light' : 'dark' });
    },
    apply: applyTheme
  };

  applyTheme();
})();
