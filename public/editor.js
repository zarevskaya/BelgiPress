(function () {
  const LANGUAGES = [
    { id: 'code', label: 'code' },
    { id: 'bash', label: 'bash' },
    { id: 'yml', label: 'yml' },
    { id: 'dockerfile', label: 'dockerfile' },
    { id: 'json', label: 'json' },
    { id: 'javascript', label: 'js' },
    { id: 'html', label: 'html' },
    { id: 'css', label: 'css' },
    { id: 'sql', label: 'sql' },
    { id: 'nginx', label: 'nginx' },
    { id: 'python', label: 'python' }
  ];

  function escHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function createSvg(pathD) {
    return `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${pathD}</svg>`;
  }

  const EMOJIS = [
    ['🚀', 'rocket', 'fusee lancement deploy'],
    ['🐳', 'whale', 'docker baleine container'],
    ['🐧', 'penguin', 'linux pingouin tux'],
    ['💾', 'floppy_disk', 'disquette install sauvegarde save'],
    ['💡', 'bulb', 'idee astuce tip ampoule'],
    ['⚠️', 'warning', 'attention alerte danger'],
    ['✅', 'white_check_mark', 'check ok valide oui succes'],
    ['❌', 'x', 'croix non erreur fail'],
    ['🔥', 'fire', 'feu chaud top'],
    ['⚡', 'zap', 'eclair rapide vitesse'],
    ['✨', 'sparkles', 'etoiles nouveau magie'],
    ['🎉', 'tada', 'fete bravo celebration'],
    ['🔧', 'wrench', 'cle outil config reglage'],
    ['⚙️', 'gear', 'engrenage parametre config'],
    ['🛠️', 'hammer_and_wrench', 'outils maintenance build'],
    ['🔨', 'hammer', 'marteau construire'],
    ['📦', 'package', 'colis paquet docker image'],
    ['🔒', 'lock', 'cadenas securite ssl https'],
    ['🔓', 'unlock', 'ouvert cadenas'],
    ['🔑', 'key', 'cle ssh mot de passe token'],
    ['🛡️', 'shield', 'bouclier securite firewall'],
    ['💻', 'computer', 'ordinateur pc terminal laptop'],
    ['🖥️', 'desktop_computer', 'ecran serveur bureau'],
    ['⌨️', 'keyboard', 'clavier commande'],
    ['🖱️', 'computer_mouse', 'souris clic'],
    ['🌐', 'globe_with_meridians', 'web internet reseau dns'],
    ['☁️', 'cloud', 'nuage selfhost'],
    ['📡', 'satellite', 'reseau api signal'],
    ['🔌', 'electric_plug', 'plugin prise connexion'],
    ['🔋', 'battery', 'batterie energie'],
    ['📁', 'file_folder', 'dossier repertoire'],
    ['📂', 'open_file_folder', 'dossier ouvert'],
    ['📄', 'page_facing_up', 'fichier document compose'],
    ['📝', 'memo', 'note ecrire editer'],
    ['📋', 'clipboard', 'presse-papier copier'],
    ['📌', 'pushpin', 'epingle important'],
    ['📎', 'paperclip', 'trombone piece jointe'],
    ['🔗', 'link', 'lien url'],
    ['🔍', 'mag', 'loupe recherche'],
    ['📚', 'books', 'livres documentation docs'],
    ['📖', 'book', 'livre guide manuel'],
    ['📊', 'bar_chart', 'graphique stats monitoring'],
    ['📈', 'chart_with_upwards_trend', 'courbe hausse'],
    ['📉', 'chart_with_downwards_trend', 'courbe baisse'],
    ['⏱️', 'stopwatch', 'chrono temps'],
    ['🕒', 'clock', 'horloge heure cron'],
    ['📅', 'calendar', 'calendrier date'],
    ['🔔', 'bell', 'cloche notification alerte'],
    ['📢', 'loudspeaker', 'annonce megaphone'],
    ['💬', 'speech_balloon', 'commentaire chat discord'],
    ['🗣️', 'speaking_head', 'parler interview voix'],
    ['📧', 'email', 'mail courriel'],
    ['📥', 'inbox_tray', 'telecharger entree download'],
    ['📤', 'outbox_tray', 'envoyer sortie upload'],
    ['🗑️', 'wastebasket', 'poubelle supprimer'],
    ['♻️', 'recycle', 'recycler renouveler'],
    ['🔄', 'arrows_counterclockwise', 'sync rafraichir maj update'],
    ['🆕', 'new', 'nouveau'],
    ['🆙', 'up', 'mise a jour'],
    ['ℹ️', 'information_source', 'info information'],
    ['❓', 'question', 'aide pourquoi'],
    ['❗', 'exclamation', 'important attention'],
    ['🛑', 'stop_sign', 'stop arret'],
    ['⛔', 'no_entry', 'interdit'],
    ['🚨', 'rotating_light', 'urgence alerte sirene'],
    ['🐛', 'bug', 'bogue erreur'],
    ['🤖', 'robot', 'bot ia automatisation'],
    ['🧠', 'brain', 'cerveau ia reflexion'],
    ['👀', 'eyes', 'yeux voir regarder'],
    ['👉', 'point_right', 'doigt droite ici'],
    ['👈', 'point_left', 'doigt gauche'],
    ['👇', 'point_down', 'doigt bas'],
    ['👆', 'point_up', 'doigt haut'],
    ['➡️', 'arrow_right', 'fleche droite'],
    ['⬅️', 'arrow_left', 'fleche gauche'],
    ['⬇️', 'arrow_down', 'fleche bas'],
    ['⬆️', 'arrow_up', 'fleche haut'],
    ['👍', 'thumbsup', 'pouce bien ok +1'],
    ['👎', 'thumbsdown', 'pouce bas -1'],
    ['👏', 'clap', 'bravo applaudir'],
    ['🙌', 'raised_hands', 'super merci'],
    ['🙏', 'pray', 'merci sil vous plait'],
    ['🤝', 'handshake', 'accord partenariat'],
    ['💪', 'muscle', 'force puissant'],
    ['❤️', 'heart', 'coeur amour aime'],
    ['💚', 'green_heart', 'coeur vert'],
    ['💜', 'purple_heart', 'coeur violet'],
    ['⭐', 'star', 'etoile favori github'],
    ['🌟', 'star2', 'etoile brillante'],
    ['💯', '100', 'cent parfait'],
    ['🏆', 'trophy', 'trophee gagnant'],
    ['🎯', 'dart', 'cible objectif'],
    ['🎨', 'art', 'design theme couleur'],
    ['🎵', 'musical_note', 'musique audio'],
    ['🎬', 'clapper', 'video film media'],
    ['📸', 'camera_flash', 'photo capture'],
    ['📱', 'iphone', 'mobile telephone android'],
    ['🏠', 'house', 'maison accueil homelab'],
    ['☕', 'coffee', 'cafe pause'],
    ['🍺', 'beer', 'biere belgique'],
    ['🍕', 'pizza', 'pizza'],
    ['😀', 'grinning', 'sourire content'],
    ['😄', 'smile', 'sourire heureux'],
    ['😉', 'wink', 'clin doeil'],
    ['😎', 'sunglasses', 'cool lunettes'],
    ['🤔', 'thinking', 'reflechir question'],
    ['😅', 'sweat_smile', 'oups sueur'],
    ['😂', 'joy', 'rire lol'],
    ['😍', 'heart_eyes', 'adore'],
    ['🤯', 'exploding_head', 'incroyable wow'],
    ['🥳', 'partying_face', 'fete'],
    ['😢', 'cry', 'triste'],
    ['😡', 'rage', 'colere'],
    ['👍', '+1', 'pouce ok'],
    ['🇧🇪', 'belgium', 'belgique belginux'],
    ['🇫🇷', 'france', 'france francais']
  ];

  const SLASH_ITEMS = [
    { id: 'image', group: 'Contenu principal', label: 'Image (téléverser)', hint: '/image', keywords: 'image photo img upload', icon: createSvg('<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/>') },
    { id: 'mediatheque', group: 'Contenu principal', label: 'Médiathèque', hint: '/mediatheque', keywords: 'mediatheque media image bibliotheque existante', icon: createSvg('<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18"/><path d="M9 21V9"/>') },
    { id: 'video', group: 'Contenu principal', label: 'Vidéo (MP4 / WebM)', hint: '/video', keywords: 'video mp4 webm film upload media', icon: createSvg('<rect x="2" y="5" width="15" height="14" rx="2"/><polygon points="23 7 17 12 23 17 23 7"/>') },
    { id: 'file', group: 'Contenu principal', label: 'Fichier joint (PDF, ZIP, YAML…)', hint: '/fichier', keywords: 'fichier file joint attachment pdf zip yaml download telecharger', icon: createSvg('<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="12" y1="18" x2="12" y2="12"/><polyline points="9 15 12 18 15 15"/>') },
    { id: 'code', group: 'Contenu principal', label: 'Bloc de code', hint: '/code', keywords: 'code yaml yml bash docker snippet pre', icon: createSvg('<polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/>') },
    { id: 'table', group: 'Contenu principal', label: 'Tableau', hint: '/tableau', keywords: 'table tableau grille colonnes lignes', icon: createSvg('<rect x="3" y="3" width="18" height="18" rx="2"/><line x1="3" y1="9" x2="21" y2="9"/><line x1="3" y1="15" x2="21" y2="15"/><line x1="12" y1="3" x2="12" y2="21"/>') },
    { id: 'bookmark', group: 'Contenu principal', label: 'Bookmark / Lien GitHub', hint: '/bookmark', keywords: 'bookmark github repo lien carte link', icon: createSvg('<path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"/>') },
    { id: 'divider', group: 'Contenu principal', label: 'Séparateur', hint: '/divider', keywords: 'divider hr ligne separateur', icon: createSvg('<line x1="3" y1="12" x2="21" y2="12"/>') },
    { id: 'callout', group: 'Contenu principal', label: 'Encadré (Callout)', hint: '/callout', keywords: 'callout info note astuce warning encadre', icon: createSvg('<circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>') },
    { id: 'toggle', group: 'Contenu principal', label: 'Accordéon (Toggle)', hint: '/toggle', keywords: 'toggle details accordeon depliable', icon: createSvg('<rect x="3" y="3" width="18" height="18" rx="2"/><path d="m9 10 3 3 3-3"/>') },
    { id: 'button', group: 'Contenu principal', label: 'Bouton', hint: '/button', keywords: 'button bouton cta lien', icon: createSvg('<rect x="2" y="7" width="20" height="10" rx="3"/><line x1="8" y1="12" x2="16" y2="12"/>') },
    { id: 'gallery', group: 'Contenu principal', label: 'Galerie d\'images', hint: '/gallery', keywords: 'gallery galerie images photos', icon: createSvg('<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>') },
    { id: 'html', group: 'Contenu principal', label: 'HTML brut', hint: '/html', keywords: 'html raw embed custom', icon: createSvg('<path d="m18 16 4-4-4-4"/><path d="m6 8-4 4 4 4"/><path d="m14.5 4-5 16"/>') },
    { id: 'youtube', group: 'Intégrations', label: 'YouTube', hint: '/youtube', keywords: 'youtube video embed', icon: createSvg('<polygon points="6 4 20 12 6 20 6 4"/>') },
    { id: 'vimeo', group: 'Intégrations', label: 'Vimeo', hint: '/vimeo', keywords: 'vimeo video embed', icon: createSvg('<polygon points="6 4 20 12 6 20 6 4"/>') },
    { id: 'codepen', group: 'Intégrations', label: 'CodePen', hint: '/codepen', keywords: 'codepen code embed', icon: createSvg('<polygon points="12 2 22 8.5 22 15.5 12 22 2 15.5 2 8.5 12 2"/>') },
    { id: 'embed', group: 'Intégrations', label: 'Autre intégration...', hint: '/embed', keywords: 'embed iframe url autre', icon: createSvg('<circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>') }
  ];

  function formatFileSize(bytes) {
    const n = Number(bytes || 0);
    if (n < 1024) return `${n} o`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} Ko`;
    return `${(n / (1024 * 1024)).toFixed(1)} Mo`;
  }

  class BelgiPressEditor {
    constructor(hostEl, options = {}) {
      this.host = hostEl;
      this.uploadImage = options.uploadImage;
      this.uploadFile = options.uploadFile || options.uploadImage;
      this.pickMedia = options.pickMedia || null;
      this.fetchBookmark = options.fetchBookmark;
      this.onChange = options.onChange || (() => {});
      this.onToast = options.onToast || (() => {});

      this.slashOpen = false;
      this.slashQuery = '';
      this.slashIndex = 0;
      this.slashRange = null;
      this.emojiOpen = false;
      this.emojiQuery = '';
      this.emojiIndex = 0;
      this.emojiContext = null;
      this.savedSelection = null;

      this._buildDom();
      this._bindEvents();
      this.setHtml(options.initialHtml || '');
    }

    _buildDom() {
      this.host.innerHTML = `
        <div class="gp-editor-shell">
          <button type="button" class="gp-plus-btn hidden" title="Insérer un bloc (ou tapez /)" aria-label="Insérer un bloc">+</button>
          <div class="gp-editor-canvas article-content" contenteditable="true" spellcheck="true" data-placeholder="Commencez à écrire votre article, ou tapez / pour insérer un bloc..."></div>

          <div class="gp-float-toolbar hidden" role="toolbar" aria-label="Mise en forme">
            <div class="gp-ft-buttons">
              <button type="button" data-cmd="bold" title="Gras (Ctrl+B)"><strong>B</strong></button>
              <button type="button" data-cmd="italic" title="Italique (Ctrl+I)"><em>I</em></button>
              <button type="button" data-cmd="code" title="Code en ligne">&lt;/&gt;</button>
              <span class="gp-ft-sep"></span>
              <button type="button" data-cmd="h2" title="Titre H2">H2</button>
              <button type="button" data-cmd="h3" title="Titre H3">H3</button>
              <span class="gp-ft-sep"></span>
              <button type="button" data-cmd="quote" title="Citation">“”</button>
              <button type="button" data-cmd="link" title="Lien">${createSvg('<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>')}</button>
            </div>
            <div class="gp-ft-link-box hidden">
              <input type="url" class="gp-ft-link-input" placeholder="https://...">
              <button type="button" class="gp-ft-link-apply">OK</button>
              <button type="button" class="gp-ft-link-cancel">×</button>
            </div>
          </div>

          <div class="gp-slash-menu hidden" role="listbox"></div>
          <div class="gp-emoji-menu hidden" role="listbox"></div>
          <input type="file" class="gp-file-single hidden" accept="image/*">
          <input type="file" class="gp-file-multi hidden" accept="image/*" multiple>
          <input type="file" class="gp-file-video hidden" accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov,.m4v">
          <input type="file" class="gp-file-attach hidden" accept=".pdf,.zip,.tar,.gz,.tgz,.txt,.yml,.yaml,.json,.sh,.conf,.md,.csv">

          <div class="gp-modal-backdrop hidden">
            <div class="gp-modal-card">
              <h3 class="gp-modal-title"></h3>
              <div class="gp-modal-body"></div>
              <div class="gp-modal-actions">
                <button type="button" class="btn btn-sm gp-modal-cancel">Annuler</button>
                <button type="button" class="btn btn-primary btn-sm gp-modal-ok">Insérer</button>
              </div>
            </div>
          </div>
        </div>
      `;

      this.shell = this.host.querySelector('.gp-editor-shell');
      this.canvas = this.host.querySelector('.gp-editor-canvas');
      this.plusBtn = this.host.querySelector('.gp-plus-btn');
      this.toolbar = this.host.querySelector('.gp-float-toolbar');
      this.ftButtons = this.host.querySelector('.gp-ft-buttons');
      this.ftLinkBox = this.host.querySelector('.gp-ft-link-box');
      this.ftLinkInput = this.host.querySelector('.gp-ft-link-input');
      this.slashMenu = this.host.querySelector('.gp-slash-menu');
      this.emojiMenu = this.host.querySelector('.gp-emoji-menu');
      this.fileSingle = this.host.querySelector('.gp-file-single');
      this.fileMulti = this.host.querySelector('.gp-file-multi');
      this.fileVideo = this.host.querySelector('.gp-file-video');
      this.fileAttach = this.host.querySelector('.gp-file-attach');
      this.modalBackdrop = this.host.querySelector('.gp-modal-backdrop');
      this.modalTitle = this.host.querySelector('.gp-modal-title');
      this.modalBody = this.host.querySelector('.gp-modal-body');
      this.modalOk = this.host.querySelector('.gp-modal-ok');
      this.modalCancel = this.host.querySelector('.gp-modal-cancel');
    }

    _bindEvents() {
      // Keep track of selection & show floating toolbar
      this._onSelectionChange = () => this._handleSelectionChange();
      document.addEventListener('selectionchange', this._onSelectionChange);

      this.canvas.addEventListener('input', () => {
        this._checkSlashTrigger();
        this._checkEmojiTrigger();
        this._positionPlusButton();
        this.onChange();
      });

      this.canvas.addEventListener('click', () => {
        this._positionPlusButton();
      });

      this.canvas.addEventListener('keydown', (e) => this._handleKeydown(e));

      // Paste image directly
      this.canvas.addEventListener('paste', async (e) => {
        const items = Array.from(e.clipboardData?.items || []);
        const imgItem = items.find(it => it.type && it.type.startsWith('image/'));
        if (imgItem) {
          e.preventDefault();
          const file = imgItem.getAsFile();
          if (file) await this._insertUploadedImage(file);
        }
      });

      // Drag & drop image directly
      this.canvas.addEventListener('dragover', (e) => {
        if (e.dataTransfer?.types?.includes('Files')) {
          e.preventDefault();
          this.canvas.classList.add('dragover');
        }
      });
      this.canvas.addEventListener('dragleave', () => this.canvas.classList.remove('dragover'));
      this.canvas.addEventListener('drop', async (e) => {
        this.canvas.classList.remove('dragover');
        const files = Array.from(e.dataTransfer?.files || []).filter(f => f.type.startsWith('image/'));
        if (files.length) {
          e.preventDefault();
          for (const f of files) await this._insertUploadedImage(f);
        }
      });

      // Plus button opens slash menu at current block
      this.plusBtn.addEventListener('mousedown', (e) => {
        e.preventDefault();
        this.canvas.focus();
        this._openSlashMenu('');
      });

      // Floating toolbar buttons
      this.toolbar.addEventListener('mousedown', (e) => {
        if (e.target.closest('input')) return;
        e.preventDefault();
      });

      this.ftButtons.querySelectorAll('button[data-cmd]').forEach(btn => {
        btn.addEventListener('click', () => this._execFormat(btn.dataset.cmd));
      });

      this.host.querySelector('.gp-ft-link-apply').addEventListener('click', () => this._applyLink());
      this.host.querySelector('.gp-ft-link-cancel').addEventListener('click', () => this._closeLinkBox());
      this.ftLinkInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); this._applyLink(); }
        if (e.key === 'Escape') { e.preventDefault(); this._closeLinkBox(); }
      });

      // File inputs
      this.fileSingle.addEventListener('change', async (e) => {
        const file = e.target.files?.[0];
        this.fileSingle.value = '';
        if (file) await this._insertUploadedImage(file);
      });

      this.fileMulti.addEventListener('change', async (e) => {
        const files = Array.from(e.target.files || []);
        this.fileMulti.value = '';
        if (files.length) await this._insertGallery(files);
      });

      this.fileVideo.addEventListener('change', async (e) => {
        const file = e.target.files?.[0];
        this.fileVideo.value = '';
        if (file) await this._insertUploadedVideo(file);
      });

      this.fileAttach.addEventListener('change', async (e) => {
        const file = e.target.files?.[0];
        this.fileAttach.value = '';
        if (file) await this._insertUploadedAttachment(file);
      });

      // Close menus when clicking outside
      this._onDocClick = (e) => {
        if (!this.host.contains(e.target)) {
          this._closeSlashMenu();
          this._closeEmojiMenu();
          this.toolbar.classList.add('hidden');
        }
      };
      document.addEventListener('mousedown', this._onDocClick);
    }

    destroy() {
      document.removeEventListener('selectionchange', this._onSelectionChange);
      document.removeEventListener('mousedown', this._onDocClick);
    }

    focusStart() {
      let first = this.canvas.firstElementChild;
      if (!first || first.getAttribute('contenteditable') === 'false') {
        const p = document.createElement('p');
        p.innerHTML = '<br>';
        this.canvas.prepend(p);
        first = p;
      }
      const range = document.createRange();
      range.setStart(first, 0);
      range.collapse(true);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
      this.canvas.focus();
      this._positionPlusButton();
    }

    _ensureTrailingParagraph() {
      const last = this.canvas.lastElementChild;
      if (!last || last.tagName !== 'P' || last.getAttribute('contenteditable') === 'false') {
        const p = document.createElement('p');
        p.innerHTML = '<br>';
        this.canvas.appendChild(p);
      }
    }

    setHtml(html) {
      const cleaned = (html || '').trim();
      this.canvas.innerHTML = cleaned || '<p><br></p>';
      this._hydrateCards();
      this._ensureTrailingParagraph();
      this._positionPlusButton();
    }

    getHtml() {
      const clone = this.canvas.cloneNode(true);

      // Serialize interactive code cards back to clean <pre><code class="language-...">
      clone.querySelectorAll('.gp-code-card').forEach(card => {
        const lang = card.querySelector('.gp-code-lang')?.value || 'code';
        const codeText = card.querySelector('.gp-code-input')?.value || '';
        const pre = document.createElement('pre');
        const code = document.createElement('code');
        if (lang && lang !== 'code') code.className = `language-${lang}`;
        code.textContent = codeText;
        pre.appendChild(code);
        card.replaceWith(pre);
      });

      // Remove editor-only toolbars, delete buttons & contenteditable attributes
      clone.querySelectorAll('.gp-card-del, .gp-card-tools').forEach(el => el.remove());
      clone.querySelectorAll('[contenteditable]').forEach(el => el.removeAttribute('contenteditable'));
      clone.querySelectorAll('.gp-editable-card').forEach(el => el.classList.remove('gp-editable-card'));

      // Remove trailing empty <p><br></p>
      while (clone.lastElementChild && clone.lastElementChild.tagName === 'P' && (clone.lastElementChild.innerHTML.trim() === '' || clone.lastElementChild.innerHTML.trim() === '<br>')) {
        clone.lastElementChild.remove();
      }
      return clone.innerHTML.trim();
    }

    getWordCount() {
      const clone = this.canvas.cloneNode(true);
      clone.querySelectorAll('.gp-card-del, .gp-card-tools, select').forEach(el => el.remove());
      const text = (clone.textContent || '').replace(/\s+/g, ' ').trim();
      return text ? text.split(' ').length : 0;
    }

    // Hydrate existing <pre> and cards into editable Ghost-like cards
    _hydrateCards() {
      this.canvas.querySelectorAll('pre').forEach(pre => {
        if (pre.closest('.gp-code-card')) return;
        const code = pre.querySelector('code');
        const rawText = (code || pre).textContent || '';
        const langMatch = (code?.className || pre.className || '').match(/language-([\w-]+)/i);
        const lang = langMatch ? langMatch[1].toLowerCase() : 'code';
        const card = this._createCodeCard(rawText, lang);
        pre.replaceWith(card);
      });

      this.canvas.querySelectorAll('figure.kg-card, div.kg-callout-card, details.kg-toggle-card, div.kg-button-card, div.kg-html-card, div.kg-file-card').forEach(el => {
        if (el.classList.contains('kg-html-card') || el.classList.contains('kg-file-card') || el.classList.contains('kg-video-card')) {
          el.contentEditable = 'false';
        }
        this._attachCardDelete(el);
      });
    }

    _attachCardDelete(el) {
      if (el.querySelector(':scope > .gp-card-tools')) return;
      el.classList.add('gp-editable-card');
      const tools = document.createElement('div');
      tools.className = 'gp-card-tools';
      tools.contentEditable = 'false';

      if (el.classList.contains('kg-video-card')) {
        el.contentEditable = 'false';
        const widths = [
          { cls: 'kg-width-compact', label: 'S', title: 'Compacte (65%)' },
          { cls: 'kg-width-regular', label: 'M', title: 'Adaptée à l\'article (100%)' },
          { cls: 'kg-width-wide', label: 'L', title: 'Large / Cinéma' },
          { cls: 'kg-width-full', label: 'XL', title: 'Pleine largeur' }
        ];
        const curW = widths.find(w => el.classList.contains(w.cls))?.cls || 'kg-width-regular';
        widths.forEach(w => {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = `gp-card-tool-btn${curW === w.cls ? ' is-active' : ''}`;
          b.title = w.title;
          b.textContent = w.label;
          b.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            widths.forEach(x => el.classList.remove(x.cls));
            el.classList.add(w.cls);
            tools.querySelectorAll('.gp-card-tool-btn[data-vid-w]').forEach(x => x.classList.toggle('is-active', x.dataset.vidW === w.cls));
            this.onChange();
          });
          b.dataset.vidW = w.cls;
          tools.appendChild(b);
        });
        const ratioBtn = document.createElement('button');
        ratioBtn.type = 'button';
        ratioBtn.className = `gp-card-tool-btn${el.classList.contains('gp-ratio-auto') ? ' is-active' : ''}`;
        ratioBtn.title = 'Basculer le ratio (16:9 fixe ou Auto/Vertical)';
        ratioBtn.textContent = el.classList.contains('gp-ratio-auto') ? 'Auto' : '16:9';
        ratioBtn.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          const isAuto = el.classList.toggle('gp-ratio-auto');
          ratioBtn.classList.toggle('is-active', isAuto);
          ratioBtn.textContent = isAuto ? 'Auto' : '16:9';
          this.onChange();
        });
        tools.appendChild(ratioBtn);
      }

      if (el.classList.contains('kg-html-card')) {
        el.contentEditable = 'false';
        const editBtn = document.createElement('button');
        editBtn.type = 'button';
        editBtn.className = 'gp-card-tool-btn';
        editBtn.title = 'Modifier le code HTML';
        editBtn.textContent = 'HTML';
        editBtn.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          const clone = el.cloneNode(true);
          clone.querySelectorAll('.gp-card-tools, .gp-card-del').forEach(n => n.remove());
          this._openModal('Modifier le HTML brut', `
            <div class="form-group">
              <label>Code HTML</label>
              <textarea class="textarea textarea-mono" id="gpRawHtml" style="min-height:160px;">${escHtml(clone.innerHTML.trim())}</textarea>
            </div>
          `, () => {
            const raw = document.getElementById('gpRawHtml').value.trim();
            if (!raw) return false;
            el.innerHTML = raw;
            this._attachCardDelete(el);
            this._focusAfterNode(el);
            this.onChange();
          });
        });
        tools.appendChild(editBtn);
      }

      const afterBtn = document.createElement('button');
      afterBtn.type = 'button';
      afterBtn.className = 'gp-card-tool-btn';
      afterBtn.title = 'Insérer un paragraphe dessous (sortir du bloc)';
      afterBtn.textContent = '↵';
      afterBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const p = document.createElement('p');
        p.innerHTML = '<br>';
        el.after(p);
        this._focusAfterNode(el);
        this.onChange();
      });
      tools.appendChild(afterBtn);

      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'gp-card-tool-btn gp-card-tool-del';
      del.title = 'Supprimer ce bloc';
      del.textContent = '×';
      del.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        el.remove();
        this._ensureTrailingParagraph();
        this.onChange();
      });
      tools.appendChild(del);

      el.appendChild(tools);
    }

    _createCodeCard(initialCode = '', initialLang = 'yml') {
      const card = document.createElement('div');
      card.className = 'gp-code-card gp-editable-card';
      card.contentEditable = 'false';

      const normLang = LANGUAGES.some(l => l.id === initialLang) ? initialLang : (initialLang === 'yaml' ? 'yml' : 'code');
      const optionsHtml = LANGUAGES.map(l => `<option value="${l.id}" ${l.id === normLang ? 'selected' : ''}>${l.label}</option>`).join('');

      card.innerHTML = `
        <textarea class="gp-code-input" spellcheck="false" placeholder="Tapez ou collez votre code ici... (Échap ou Ctrl+Entrée pour sortir)"></textarea>
        <select class="gp-code-lang" title="Langage du bloc de code">${optionsHtml}</select>
        <button type="button" class="gp-card-exit" title="Sortir du bloc (paragraphe dessous)">↵</button>
        <button type="button" class="gp-card-del" title="Supprimer ce bloc">×</button>
      `;

      const ta = card.querySelector('.gp-code-input');
      ta.value = initialCode;

      const autoResize = () => {
        ta.style.height = 'auto';
        ta.style.height = Math.max(44, ta.scrollHeight) + 'px';
      };
      requestAnimationFrame(autoResize);
      ta.addEventListener('input', () => { autoResize(); this.onChange(); });
      ta.addEventListener('keydown', (e) => {
        if (e.key === 'Tab') {
          e.preventDefault();
          const start = ta.selectionStart;
          const end = ta.selectionEnd;
          ta.value = ta.value.slice(0, start) + '  ' + ta.value.slice(end);
          ta.selectionStart = ta.selectionEnd = start + 2;
          autoResize();
          this.onChange();
        }
        // Escape or Ctrl+Enter exits the code block into a new paragraph below
        if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) {
          e.preventDefault();
          this._focusAfterNode(card);
        }
      });

      card.querySelector('.gp-code-lang').addEventListener('change', () => this.onChange());
      card.querySelector('.gp-card-exit').addEventListener('click', () => this._focusAfterNode(card));
      card.querySelector('.gp-card-del').addEventListener('click', () => {
        card.remove();
        this._ensureTrailingParagraph();
        this.onChange();
      });

      return card;
    }

    _focusAfterNode(node) {
      let next = node.nextElementSibling;
      if (!next) {
        next = document.createElement('p');
        next.innerHTML = '<br>';
        node.after(next);
      }
      const range = document.createRange();
      range.setStart(next, 0);
      range.collapse(true);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
      this.canvas.focus();
    }

    _getCurrentBlock() {
      const sel = window.getSelection();
      if (!sel || !sel.rangeCount) return null;
      let node = sel.anchorNode;
      if (!this.canvas.contains(node)) return null;
      if (node.nodeType === 3) node = node.parentElement;
      while (node && node.parentElement !== this.canvas) {
        node = node.parentElement;
      }
      return node && node !== this.canvas ? node : null;
    }

    _positionPlusButton() {
      const block = this._getCurrentBlock();
      if (!block || block.tagName !== 'P' || block.textContent.trim() !== '') {
        this.plusBtn.classList.add('hidden');
        return;
      }
      const shellRect = this.shell.getBoundingClientRect();
      const blockRect = block.getBoundingClientRect();
      this.plusBtn.style.top = (blockRect.top - shellRect.top + 1) + 'px';
      this.plusBtn.classList.remove('hidden');
    }

    // ==================== FLOATING SELECTION TOOLBAR ====================

    _handleSelectionChange() {
      if (!this.ftLinkBox.classList.contains('hidden')) return;
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || !sel.rangeCount) {
        this.toolbar.classList.add('hidden');
        return;
      }
      const range = sel.getRangeAt(0);
      if (!this.canvas.contains(range.commonAncestorContainer)) {
        this.toolbar.classList.add('hidden');
        return;
      }
      // Don't show toolbar inside code cards
      const parentEl = range.commonAncestorContainer.nodeType === 3
        ? range.commonAncestorContainer.parentElement
        : range.commonAncestorContainer;
      if (parentEl?.closest('.gp-code-card')) {
        this.toolbar.classList.add('hidden');
        return;
      }
      if (!sel.toString().trim()) {
        this.toolbar.classList.add('hidden');
        return;
      }

      const rect = range.getBoundingClientRect();
      const shellRect = this.shell.getBoundingClientRect();
      this.toolbar.classList.remove('hidden');

      const tbWidth = this.toolbar.offsetWidth || 280;
      let left = rect.left - shellRect.left + (rect.width / 2) - (tbWidth / 2);
      left = Math.max(8, Math.min(left, shellRect.width - tbWidth - 8));
      const top = Math.max(4, rect.top - shellRect.top - 48);

      this.toolbar.style.left = left + 'px';
      this.toolbar.style.top = top + 'px';

      // Highlight active states
      const block = this._getCurrentBlock();
      this.ftButtons.querySelector('[data-cmd="bold"]').classList.toggle('active', document.queryCommandState('bold'));
      this.ftButtons.querySelector('[data-cmd="italic"]').classList.toggle('active', document.queryCommandState('italic'));
      this.ftButtons.querySelector('[data-cmd="h2"]').classList.toggle('active', block?.tagName === 'H2');
      this.ftButtons.querySelector('[data-cmd="h3"]').classList.toggle('active', block?.tagName === 'H3');
      this.ftButtons.querySelector('[data-cmd="quote"]').classList.toggle('active', block?.tagName === 'BLOCKQUOTE');
      this.ftButtons.querySelector('[data-cmd="code"]').classList.toggle('active', Boolean(parentEl?.closest('code')));
      this.ftButtons.querySelector('[data-cmd="link"]').classList.toggle('active', Boolean(parentEl?.closest('a')));
    }

    _execFormat(cmd) {
      const sel = window.getSelection();
      if (!sel || !sel.rangeCount) return;

      if (cmd === 'bold') {
        document.execCommand('bold');
      } else if (cmd === 'italic') {
        document.execCommand('italic');
      } else if (cmd === 'h2' || cmd === 'h3') {
        const block = this._getCurrentBlock();
        const tag = block?.tagName === cmd.toUpperCase() ? 'p' : cmd;
        document.execCommand('formatBlock', false, `<${tag}>`);
      } else if (cmd === 'quote') {
        const block = this._getCurrentBlock();
        const tag = block?.tagName === 'BLOCKQUOTE' ? 'p' : 'blockquote';
        document.execCommand('formatBlock', false, `<${tag}>`);
      } else if (cmd === 'code') {
        const range = sel.getRangeAt(0);
        const parentEl = range.commonAncestorContainer.nodeType === 3
          ? range.commonAncestorContainer.parentElement
          : range.commonAncestorContainer;
        const existingCode = parentEl?.closest('code');
        if (existingCode && this.canvas.contains(existingCode)) {
          const text = document.createTextNode(existingCode.textContent);
          existingCode.replaceWith(text);
        } else {
          const codeEl = document.createElement('code');
          codeEl.textContent = sel.toString();
          range.deleteContents();
          range.insertNode(codeEl);
        }
      } else if (cmd === 'link') {
        this.savedSelection = sel.getRangeAt(0).cloneRange();
        const parentEl = this.savedSelection.commonAncestorContainer.nodeType === 3
          ? this.savedSelection.commonAncestorContainer.parentElement
          : this.savedSelection.commonAncestorContainer;
        const existingA = parentEl?.closest('a');
        this.ftLinkInput.value = existingA ? existingA.getAttribute('href') || '' : '';
        this.ftButtons.classList.add('hidden');
        this.ftLinkBox.classList.remove('hidden');
        this.ftLinkInput.focus();
        return;
      }

      this.onChange();
      this._handleSelectionChange();
    }

    _applyLink() {
      const url = this.ftLinkInput.value.trim();
      if (this.savedSelection) {
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(this.savedSelection);
        if (url) {
          document.execCommand('createLink', false, url);
        } else {
          document.execCommand('unlink');
        }
      }
      this._closeLinkBox();
      this.toolbar.classList.add('hidden');
      this.onChange();
    }

    _closeLinkBox() {
      this.ftLinkBox.classList.add('hidden');
      this.ftButtons.classList.remove('hidden');
      this.savedSelection = null;
    }

    // ==================== MARKDOWN SHORTCUTS & KEYBOARD ====================

    _handleKeydown(e) {
      if (this.emojiOpen) {
        const items = this._filteredEmojis();
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          this.emojiIndex = (this.emojiIndex + 1) % Math.max(1, items.length);
          this._renderEmojiMenu();
          return;
        }
        if (e.key === 'ArrowUp') {
          e.preventDefault();
          this.emojiIndex = (this.emojiIndex - 1 + Math.max(1, items.length)) % Math.max(1, items.length);
          this._renderEmojiMenu();
          return;
        }
        if (e.key === 'Enter' || e.key === 'Tab') {
          if (items[this.emojiIndex]) {
            e.preventDefault();
            this._insertEmoji(items[this.emojiIndex][0]);
            return;
          }
        }
        if (e.key === 'Escape') {
          e.preventDefault();
          this._closeEmojiMenu();
          return;
        }
      }

      if (this.slashOpen) {
        const items = this._filteredSlashItems();
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          this.slashIndex = (this.slashIndex + 1) % Math.max(1, items.length);
          this._renderSlashMenu();
          return;
        }
        if (e.key === 'ArrowUp') {
          e.preventDefault();
          this.slashIndex = (this.slashIndex - 1 + Math.max(1, items.length)) % Math.max(1, items.length);
          this._renderSlashMenu();
          return;
        }
        if (e.key === 'Enter') {
          e.preventDefault();
          if (items[this.slashIndex]) this._selectSlashItem(items[this.slashIndex].id);
          return;
        }
        if (e.key === 'Escape') {
          e.preventDefault();
          this._closeSlashMenu();
          return;
        }
      }

      const block = this._getCurrentBlock();
      if (!block) return;
      const text = block.textContent || '';

      // Live Markdown shortcuts on Space
      if (e.key === ' ' && block.tagName === 'P') {
        if (text === '##') {
          e.preventDefault();
          block.textContent = '';
          document.execCommand('formatBlock', false, '<h2>');
          this.onChange();
          return;
        }
        if (text === '###') {
          e.preventDefault();
          block.textContent = '';
          document.execCommand('formatBlock', false, '<h3>');
          this.onChange();
          return;
        }
        if (text === '-' || text === '*') {
          e.preventDefault();
          block.textContent = '';
          document.execCommand('insertUnorderedList');
          this.onChange();
          return;
        }
        if (text === '1.') {
          e.preventDefault();
          block.textContent = '';
          document.execCommand('insertOrderedList');
          this.onChange();
          return;
        }
        if (text === '>') {
          e.preventDefault();
          block.textContent = '';
          document.execCommand('formatBlock', false, '<blockquote>');
          this.onChange();
          return;
        }
      }

      // Live Markdown shortcuts on Enter: --- or ```lang
      if (e.key === 'Enter' && block.tagName === 'P') {
        const trimmed = text.trim();
        if (trimmed === '---' || trimmed === '***') {
          e.preventDefault();
          const hr = document.createElement('hr');
          block.replaceWith(hr);
          this._focusAfterNode(hr);
          this.onChange();
          return;
        }
        const fence = trimmed.match(/^```([\w-]*)$/);
        if (fence) {
          e.preventDefault();
          const lang = (fence[1] || 'code').toLowerCase();
          const card = this._createCodeCard('', lang);
          block.replaceWith(card);
          card.querySelector('.gp-code-input')?.focus();
          this.onChange();
          return;
        }
      }
    }

    // ==================== EMOJI AUTOCOMPLETE (:nom) ====================

    _checkEmojiTrigger() {
      const sel = window.getSelection();
      if (!sel || !sel.isCollapsed || !sel.rangeCount) {
        this._closeEmojiMenu();
        return;
      }
      const range = sel.getRangeAt(0);
      const node = range.startContainer;
      if (node.nodeType !== 3 || !this.canvas.contains(node) || node.parentElement?.closest('.gp-code-card')) {
        this._closeEmojiMenu();
        return;
      }
      const offset = range.startOffset;
      const before = node.textContent.slice(0, offset);
      const m = before.match(/(?:^|\s):([a-zA-Z0-9_+-]{1,24})$/);
      if (!m) {
        this._closeEmojiMenu();
        return;
      }
      const query = m[1];
      const matchStart = offset - query.length - 1; // index of ':'
      this.emojiContext = { node, start: matchStart, end: offset };
      this.emojiQuery = query;
      this.emojiIndex = 0;

      const items = this._filteredEmojis();
      if (!items.length) {
        this._closeEmojiMenu();
        return;
      }

      this.emojiOpen = true;
      const caretRect = range.getBoundingClientRect();
      const shellRect = this.shell.getBoundingClientRect();
      const left = Math.max(0, Math.min(caretRect.left - shellRect.left, shellRect.width - 250));
      this.emojiMenu.style.top = (caretRect.bottom - shellRect.top + 6) + 'px';
      this.emojiMenu.style.left = left + 'px';
      this.emojiMenu.classList.remove('hidden');
      this._renderEmojiMenu();
    }

    _filteredEmojis() {
      const q = (this.emojiQuery || '').toLowerCase();
      if (!q) return EMOJIS.slice(0, 8);
      return EMOJIS.filter(([, name, kw]) =>
        name.toLowerCase().includes(q) || kw.includes(q)
      ).slice(0, 8);
    }

    _renderEmojiMenu() {
      const items = this._filteredEmojis();
      this.emojiMenu.innerHTML = items.map(([emoji, name], idx) => `
        <button type="button" class="gp-emoji-item ${idx === this.emojiIndex ? 'active' : ''}" data-emoji="${emoji}">
          <span class="gp-emoji-char">${emoji}</span>
          <span class="gp-emoji-name">:${escHtml(name)}:</span>
        </button>
      `).join('');

      this.emojiMenu.querySelectorAll('.gp-emoji-item').forEach((btn, idx) => {
        btn.addEventListener('mouseenter', () => {
          this.emojiIndex = idx;
          this.emojiMenu.querySelectorAll('.gp-emoji-item').forEach((b, i) => b.classList.toggle('active', i === idx));
        });
        btn.addEventListener('mousedown', (e) => {
          e.preventDefault();
          this._insertEmoji(btn.dataset.emoji);
        });
      });
    }

    _insertEmoji(emojiChar) {
      if (!this.emojiContext) return;
      const { node, start, end } = this.emojiContext;
      const txt = node.textContent;
      const replacement = emojiChar + ' ';
      node.textContent = txt.slice(0, start) + replacement + txt.slice(end);
      const newPos = start + replacement.length;
      const range = document.createRange();
      range.setStart(node, newPos);
      range.collapse(true);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
      this._closeEmojiMenu();
      this.onChange();
    }

    _closeEmojiMenu() {
      this.emojiOpen = false;
      this.emojiQuery = '';
      this.emojiContext = null;
      this.emojiMenu?.classList.add('hidden');
    }

    // ==================== SLASH MENU ====================

    _checkSlashTrigger() {
      const block = this._getCurrentBlock();
      if (!block || (block.tagName !== 'P' && block.tagName !== 'DIV')) {
        this._closeSlashMenu();
        return;
      }
      const text = block.textContent || '';
      const match = text.match(/^\/([a-zA-Z0-9-]*)$/);
      if (match) {
        this._openSlashMenu(match[1]);
      } else {
        this._closeSlashMenu();
      }
    }

    _filteredSlashItems() {
      const q = (this.slashQuery || '').toLowerCase();
      if (!q) return SLASH_ITEMS;
      return SLASH_ITEMS.filter(it =>
        it.label.toLowerCase().includes(q) ||
        it.id.includes(q) ||
        it.keywords.includes(q)
      );
    }

    _openSlashMenu(query) {
      this.slashOpen = true;
      this.slashQuery = query;
      this.slashIndex = 0;

      const block = this._getCurrentBlock();
      const shellRect = this.shell.getBoundingClientRect();
      const rect = block ? block.getBoundingClientRect() : this.canvas.getBoundingClientRect();

      this.slashMenu.style.top = (rect.bottom - shellRect.top + 6) + 'px';
      this.slashMenu.style.left = Math.max(0, rect.left - shellRect.left) + 'px';
      this.slashMenu.classList.remove('hidden');
      this._renderSlashMenu();
    }

    _closeSlashMenu() {
      this.slashOpen = false;
      this.slashQuery = '';
      this.slashMenu.classList.add('hidden');
    }

    _renderSlashMenu() {
      const items = this._filteredSlashItems();
      if (!items.length) {
        this.slashMenu.innerHTML = '<div class="gp-slash-empty">Aucun bloc correspondant</div>';
        return;
      }

      let lastGroup = '';
      let html = '';
      items.forEach((it, idx) => {
        if (it.group !== lastGroup) {
          html += `<div class="gp-slash-group">${escHtml(it.group)}</div>`;
          lastGroup = it.group;
        }
        html += `
          <button type="button" class="gp-slash-item ${idx === this.slashIndex ? 'active' : ''}" data-slash-id="${it.id}">
            <span class="gp-slash-icon">${it.icon}</span>
            <span class="gp-slash-label">${escHtml(it.label)}</span>
            <span class="gp-slash-hint">${escHtml(it.hint)}</span>
          </button>
        `;
      });
      this.slashMenu.innerHTML = html;

      this.slashMenu.querySelectorAll('.gp-slash-item').forEach((btn, idx) => {
        btn.addEventListener('mouseenter', () => {
          this.slashIndex = idx;
          this.slashMenu.querySelectorAll('.gp-slash-item').forEach((b, i) => b.classList.toggle('active', i === idx));
        });
        btn.addEventListener('mousedown', (e) => {
          e.preventDefault();
          this._selectSlashItem(btn.dataset.slashId);
        });
      });

      const activeBtn = this.slashMenu.querySelector('.gp-slash-item.active');
      activeBtn?.scrollIntoView({ block: 'nearest' });
    }

    _consumeSlashBlock() {
      const block = this._getCurrentBlock();
      if (block && /^\/[a-zA-Z0-9-]*$/.test((block.textContent || '').trim())) {
        return block;
      }
      return block;
    }

    _insertNodeAtBlock(newNode, replaceBlock) {
      if (replaceBlock && replaceBlock.parentElement === this.canvas && (/^\/[a-zA-Z0-9-]*$/.test((replaceBlock.textContent || '').trim()) || replaceBlock.textContent.trim() === '')) {
        replaceBlock.replaceWith(newNode);
      } else if (replaceBlock && replaceBlock.parentElement === this.canvas) {
        replaceBlock.after(newNode);
      } else {
        this.canvas.appendChild(newNode);
      }
      this._focusAfterNode(newNode);
      this.onChange();
    }

    async _selectSlashItem(id) {
      const targetBlock = this._consumeSlashBlock();
      this._closeSlashMenu();

      if (id === 'image') {
        this._pendingBlock = targetBlock;
        this.fileSingle.click();
        return;
      }

      if (id === 'mediatheque') {
        if (!this.pickMedia) return;
        this.pickMedia((url) => {
          const fig = document.createElement('figure');
          fig.className = 'kg-card kg-image-card';
          fig.innerHTML = `<img src="${escHtml(url)}" alt="" class="kg-image"><figcaption contenteditable="true" data-placeholder="Ajouter une légende..."></figcaption>`;
          this._attachCardDelete(fig);
          this._insertNodeAtBlock(fig, targetBlock);
        });
        return;
      }

      if (id === 'video') {
        this._pendingBlock = targetBlock;
        this.fileVideo.click();
        return;
      }

      if (id === 'file') {
        this._pendingBlock = targetBlock;
        this.fileAttach.click();
        return;
      }

      if (id === 'table') {
        this._openModal('Insérer un tableau', `
          <div class="form-row-2">
            <div class="form-group">
              <label>Colonnes</label>
              <input type="number" class="input" id="gpTblCols" min="1" max="8" value="3">
            </div>
            <div class="form-group">
              <label>Lignes (hors en-tête)</label>
              <input type="number" class="input" id="gpTblRows" min="1" max="20" value="3">
            </div>
          </div>
        `, () => {
          const cols = Math.max(1, Math.min(8, parseInt(document.getElementById('gpTblCols').value, 10) || 3));
          const rows = Math.max(1, Math.min(20, parseInt(document.getElementById('gpTblRows').value, 10) || 3));
          const tbl = document.createElement('table');
          const ths = Array.from({ length: cols }, (_, i) => `<th>Colonne ${i + 1}</th>`).join('');
          const trs = Array.from({ length: rows }, () => `<tr>${Array.from({ length: cols }, () => '<td>Valeur</td>').join('')}</tr>`).join('');
          tbl.innerHTML = `<thead><tr>${ths}</tr></thead><tbody>${trs}</tbody>`;
          this._insertNodeAtBlock(tbl, targetBlock);
        });
        return;
      }

      if (id === 'gallery') {
        this._pendingBlock = targetBlock;
        this.fileMulti.click();
        return;
      }

      if (id === 'code') {
        const card = this._createCodeCard('', 'yml');
        this._insertNodeAtBlock(card, targetBlock);
        card.querySelector('.gp-code-input')?.focus();
        return;
      }

      if (id === 'divider') {
        const hr = document.createElement('hr');
        this._insertNodeAtBlock(hr, targetBlock);
        return;
      }

      if (id === 'callout') {
        const div = document.createElement('div');
        div.className = 'kg-card kg-callout-card';
        div.innerHTML = `<span class="kg-callout-emoji">💡</span><div class="kg-callout-text">Votre note ou astuce importante ici...</div>`;
        this._attachCardDelete(div);
        this._insertNodeAtBlock(div, targetBlock);
        return;
      }

      if (id === 'toggle') {
        const det = document.createElement('details');
        det.className = 'kg-card kg-toggle-card';
        det.open = true;
        det.innerHTML = `<summary>Titre de la section dépliable</summary><div style="margin-top:10px;">Contenu masqué par défaut...</div>`;
        this._attachCardDelete(det);
        this._insertNodeAtBlock(det, targetBlock);
        return;
      }

      if (id === 'bookmark') {
        this._openModal('Insérer un Bookmark / Dépôt GitHub', `
          <div class="form-group">
            <label>URL de la page ou du dépôt GitHub</label>
            <input type="url" class="input" id="gpModalUrl" placeholder="https://github.com/owner/repo" required>
          </div>
        `, async () => {
          const url = document.getElementById('gpModalUrl').value.trim();
          if (!url) return false;
          let meta = { url, title: url, description: '', site: '', image: '' };
          if (this.fetchBookmark) {
            try { meta = await this.fetchBookmark(url); } catch { /* fallback */ }
          }
          const fig = document.createElement('figure');
          fig.className = 'kg-card kg-bookmark-card';
          fig.contentEditable = 'false';
          fig.innerHTML = `
            <a class="kg-bookmark-container" href="${escHtml(meta.url)}" target="_blank" rel="noopener">
              <div class="kg-bookmark-content">
                <div class="kg-bookmark-title">${escHtml(meta.title)}</div>
                ${meta.description ? `<div class="kg-bookmark-description">${escHtml(meta.description)}</div>` : ''}
                <div class="kg-bookmark-metadata"><span class="kg-bookmark-author">${escHtml(meta.site)}</span></div>
              </div>
              ${meta.image ? `<div class="kg-bookmark-thumbnail"><img src="${escHtml(meta.image)}" alt=""></div>` : ''}
            </a>
          `;
          this._attachCardDelete(fig);
          this._insertNodeAtBlock(fig, targetBlock);
        });
        return;
      }

      if (id === 'button') {
        this._openModal('Insérer un bouton', `
          <div class="form-grid">
            <div class="form-group">
              <label>Texte du bouton</label>
              <input type="text" class="input" id="gpBtnLabel" placeholder="Télécharger / Voir le projet">
            </div>
            <div class="form-group">
              <label>URL de destination</label>
              <input type="url" class="input" id="gpBtnUrl" placeholder="https://...">
            </div>
          </div>
        `, () => {
          const label = document.getElementById('gpBtnLabel').value.trim() || 'En savoir plus';
          const url = document.getElementById('gpBtnUrl').value.trim() || '#';
          const div = document.createElement('div');
          div.className = 'kg-card kg-button-card';
          div.contentEditable = 'false';
          div.innerHTML = `<a href="${escHtml(url)}" class="btn btn-primary" target="_blank" rel="noopener">${escHtml(label)}</a>`;
          this._attachCardDelete(div);
          this._insertNodeAtBlock(div, targetBlock);
        });
        return;
      }

      if (id === 'html') {
        this._openModal('Insérer du HTML brut', `
          <div class="form-group">
            <label>Code HTML</label>
            <textarea class="textarea textarea-mono" id="gpRawHtml" placeholder="<div>...</div>" style="min-height:140px;"></textarea>
          </div>
        `, () => {
          const raw = document.getElementById('gpRawHtml').value.trim();
          if (!raw) return false;
          const wrap = document.createElement('div');
          wrap.className = 'kg-card kg-html-card';
          wrap.contentEditable = 'false';
          wrap.innerHTML = raw;
          this._attachCardDelete(wrap);
          this._insertNodeAtBlock(wrap, targetBlock);
        });
        return;
      }

      if (['youtube', 'vimeo', 'codepen', 'embed'].includes(id)) {
        const titles = { youtube: 'Intégrer une vidéo YouTube', vimeo: 'Intégrer une vidéo Vimeo', codepen: 'Intégrer un CodePen', embed: 'Intégrer une URL (iframe)' };
        const ph = { youtube: 'https://www.youtube.com/watch?v=...', vimeo: 'https://vimeo.com/...', codepen: 'https://codepen.io/user/pen/...', embed: 'https://...' };
        this._openModal(titles[id], `
          <div class="form-group">
            <label>URL à intégrer</label>
            <input type="url" class="input" id="gpEmbedUrl" placeholder="${ph[id]}">
          </div>
        `, () => {
          const url = document.getElementById('gpEmbedUrl').value.trim();
          if (!url) return false;
          const embedSrc = this._toEmbedUrl(id, url);
          const fig = document.createElement('figure');
          fig.className = 'kg-card kg-embed-card';
          fig.contentEditable = 'false';
          fig.innerHTML = `<div class="gp-embed-ratio"><iframe src="${escHtml(embedSrc)}" frameborder="0" allowfullscreen loading="lazy"></iframe></div>`;
          this._attachCardDelete(fig);
          this._insertNodeAtBlock(fig, targetBlock);
        });
      }
    }

    _toEmbedUrl(kind, url) {
      if (kind === 'youtube') {
        const m = url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/)([\w-]{6,})/);
        if (m) return `https://www.youtube-nocookie.com/embed/${m[1]}`;
      }
      if (kind === 'vimeo') {
        const m = url.match(/vimeo\.com\/(\d+)/);
        if (m) return `https://player.vimeo.com/video/${m[1]}`;
      }
      if (kind === 'codepen') {
        const m = url.match(/codepen\.io\/([^/]+)\/pen\/([^/?#]+)/);
        if (m) return `https://codepen.io/${m[1]}/embed/${m[2]}?default-tab=result`;
      }
      return url;
    }

    async _insertUploadedImage(file) {
      if (!this.uploadImage) return;
      try {
        this.onToast('Téléversement de l\'image...');
        const url = await this.uploadImage(file);
        const fig = document.createElement('figure');
        fig.className = 'kg-card kg-image-card';
        fig.innerHTML = `<img src="${escHtml(url)}" alt="${escHtml(file.name)}" class="kg-image"><figcaption contenteditable="true" data-placeholder="Ajouter une légende..."></figcaption>`;
        this._attachCardDelete(fig);
        this._insertNodeAtBlock(fig, this._pendingBlock || this._getCurrentBlock());
        this._pendingBlock = null;
        this.onToast('Image insérée.');
      } catch (err) {
        this.onToast(err.message || 'Erreur lors de l\'upload', 'error');
      }
    }

    async _insertUploadedVideo(file) {
      if (!this.uploadFile) return;
      try {
        this.onToast('Téléversement de la vidéo...');
        const url = await this.uploadFile(file);
        const fig = document.createElement('figure');
        fig.className = 'kg-card kg-video-card';
        fig.contentEditable = 'false';
        fig.innerHTML = `<video src="${escHtml(url)}" controls preload="metadata" playsinline></video><figcaption contenteditable="true" data-placeholder="Ajouter une légende..."></figcaption>`;
        this._attachCardDelete(fig);
        this._insertNodeAtBlock(fig, this._pendingBlock || this._getCurrentBlock());
        this._pendingBlock = null;
        this.onToast('Vidéo insérée.');
      } catch (err) {
        this.onToast(err.message || 'Erreur lors de l\'upload vidéo', 'error');
      }
    }

    async _insertUploadedAttachment(file) {
      if (!this.uploadFile) return;
      try {
        this.onToast('Téléversement du fichier joint...');
        const url = await this.uploadFile(file);
        const card = document.createElement('div');
        card.className = 'kg-card kg-file-card';
        card.contentEditable = 'false';
        const sizeStr = formatFileSize(file.size);
        card.innerHTML = `
          <a class="kg-file-card-container" href="${escHtml(url)}" download="${escHtml(file.name)}">
            <div class="kg-file-card-contents">
              <div class="kg-file-card-title">${escHtml(file.name)}</div>
              <div class="kg-file-card-metadata"><span class="kg-file-card-filesize">${escHtml(sizeStr)}</span></div>
            </div>
            <span class="kg-file-card-cta">Télécharger ↓</span>
          </a>
        `;
        this._attachCardDelete(card);
        this._insertNodeAtBlock(card, this._pendingBlock || this._getCurrentBlock());
        this._pendingBlock = null;
        this.onToast('Fichier joint inséré.');
      } catch (err) {
        this.onToast(err.message || 'Erreur lors de l\'upload du fichier', 'error');
      }
    }

    async _insertGallery(files) {
      if (!this.uploadImage) return;
      try {
        this.onToast(`Téléversement de ${files.length} image(s)...`);
        const urls = [];
        for (const f of files) urls.push(await this.uploadImage(f));
        const fig = document.createElement('figure');
        fig.className = 'kg-card kg-gallery-card';
        fig.contentEditable = 'false';
        fig.innerHTML = `<div class="kg-gallery-row">${urls.map(u => `<div class="kg-gallery-image"><img src="${escHtml(u)}" alt=""></div>`).join('')}</div>`;
        this._attachCardDelete(fig);
        this._insertNodeAtBlock(fig, this._pendingBlock || this._getCurrentBlock());
        this._pendingBlock = null;
        this.onToast('Galerie insérée.');
      } catch (err) {
        this.onToast(err.message || 'Erreur lors de l\'upload', 'error');
      }
    }

    _openModal(title, bodyHtml, onConfirm) {
      this.modalTitle.textContent = title;
      this.modalBody.innerHTML = bodyHtml;
      this.modalBackdrop.classList.remove('hidden');
      const firstInput = this.modalBody.querySelector('input, textarea');
      firstInput?.focus();

      const close = () => {
        this.modalBackdrop.classList.add('hidden');
        this.modalOk.onclick = null;
        this.modalCancel.onclick = null;
      };

      const submit = async () => {
        this.modalOk.disabled = true;
        try {
          const res = await onConfirm();
          if (res !== false) close();
        } finally {
          this.modalOk.disabled = false;
        }
      };

      this.modalCancel.onclick = close;
      this.modalOk.onclick = submit;
      if (firstInput && firstInput.tagName === 'INPUT') {
        firstInput.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') { e.preventDefault(); submit(); }
          if (e.key === 'Escape') { e.preventDefault(); close(); }
        });
      }
    }
  }

  window.BelgiPressEditor = BelgiPressEditor;
})();
