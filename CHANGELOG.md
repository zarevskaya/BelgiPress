# Historique des versions (Changelog)

## v1.3.0

### Statistiques & Annuaire d'applications
- **Page dédiée *Statistiques*** dans l'administration (100 % sans cookies) : suivi journalier des lectures, sélecteur de période (**7j / 30j / 90j / Tout**), 4 cartes KPI, graphique en barres SVG avec infobulles, tableau des articles filtrable et triable avec barres proportionnelles, ainsi que les classements **Top Tags** et **Top Séries**.
- **Annuaire d'applications moderne** : mise en page façon *App Store* (tuiles compactes 56×56), barre de recherche instantanée, sélecteur de catégorie et bascule **Catégories / A → Z**.
- **Gestion de l'annuaire depuis l'éditeur visuel** : affichage compact des tuiles avec édition/suppression au survol, modale **+ Application** (auto-remplissage depuis un article existant, insertion alphabétique automatique dans la bonne catégorie) et récupération automatique d'icônes (converties en WebP 128×128) depuis *dashboard-icons* ou un dépôt GitHub.

### Séries, Ergonomie & Corrections
- **Pages de séries enrichies** : affichage des vignettes 16:9 de chaque article sur `/series/:slug/` et suppression du sous-titre générique figé.
- **Pagination persistante** : conservation du numéro de page dans l'URL (`?page=N`) lors d'un rafraîchissement (`F5`) ou de la navigation navigateur.
- **Cartes *Lien* (bookmark)** : affichage des miniatures sans rognage (`object-fit: contain` sur bureau, ratio 16:9 sur mobile).
- **Panneau de paramètres d'article** : défilement indépendant du tiroir latéral pour accéder à tous les champs (extrait, SEO, série, auteurs) même sur petits écrans.
- **Import de pack de couvertures (`.zip`)** : mise à jour groupée des couvertures (et synchronisation optionnelle des séries) depuis *Import / Export*.

---

## v1.2.0

### Partage, Éditeur & Interface
- **Barre de partage social modernisée** : icônes SVG épurées avec couleurs de marque au survol pour **X, Bluesky, Mastodon, Threads, LinkedIn, Reddit, WhatsApp, Telegram, Facebook, Email**, bouton de partage natif sur mobile et pastille *Copier le lien*.
- **Encadrés (`/callout`) entièrement configurables** : choix de la couleur (6 thèmes : Info, Astuce, Attention, Alerte, Note, Neutre), sélecteur d'icône et titre optionnel, modifiables à tout moment via le bouton **Style**.
- **Confort de saisie dans l'éditeur** : `Entrée` depuis le titre crée un espace libre au-dessus du premier bloc (même si c'est une carte) et `Retour arrière` le supprime proprement ; blocs HTML strictement isolés en CSS pour ne jamais déformer l'éditeur.
- **Interface 100 % cohérente en français** : tuiles de téléchargement épurées (sans cadre superflu sous l'icône), libellés unifiés (*Lien*, *Fichier joint*, *Encadré*, *Accordéon*, *Carrousel*).

### Équipe, SEO & Sécurité
- **Gestion complète de l'équipe** : possibilité de **suspendre / réactiver** l'accès d'un membre (en conservant sa fiche auteur et ses articles, tout en révoquant immédiatement ses sessions) ou de **supprimer** un membre en réassignant ses articles à un autre auteur.
- **Image de partage du site (OpenGraph / réseaux sociaux)** : éditable directement depuis *Paramètres → Identité* avec aperçu instantané.
- **Sécurité & qualité** : en-tête **CSP strict** sur l'administration, factorisation des utilitaires partagés (`public/utils.js`) et **suite de tests automatisés** (`npm test`) exécutée dans la CI avant chaque build Docker.

---

## v1.1.0

### Éditeur, Galeries & Vidéos
- **Séries d'articles** : regroupement de tutoriels multi-étapes (nom + numéro dans les paramètres), encadré automatique *Partie X sur Y* en haut/bas d'article et page dédiée `/series/:slug/`.
- **Tuiles de téléchargement (`/fichier`) modernisées** : icône SVG et couleur automatiques selon le format (PDF, ZIP, YAML, SH, DOCX, CSV…), description et miniature personnalisée optionnelles, édition en ligne et barre de progression temps réel (jusqu'à 250 Mo).
- **Blocs de code avec téléchargement direct** : bouton discret à côté de *Copier* pour télécharger le bloc avec son nom auto-détecté (`docker-compose.yml`, `script.sh`, `nginx.conf`…).
- **Galeries photo modernisées** (rétrocompatibles avec les galeries Ghost existantes) : mise en page proportionnelle, modes **Mosaïque / Grille / Carrousel horizontal (Strip)**, **lightbox interactive** (flèches, clavier, swipe mobile, compteur et bandeau de miniatures) et éditeur complet (`/gallery`, `+ Photos`, suppression individuelle).
- **Module `/video` complet** : glisser-déposer ou parcourir (MP4, WebM, MOV jusqu'à 250 Mo), sélection depuis la médiathèque et barre de progression en direct.
- **Couverture / miniature vidéo (`poster`)** : import d'image, choix dans la médiathèque ou **capture directe de l'image en cours de lecture** en 1 clic.
- **Lecteur vidéo cinéma** : barre de contrôles bord à bord avec dégradé fondu et curseur lumineux, tailles par vidéo (`S / M / L / XL`) et par défaut par thème, format `16:9` ou `Auto` (vertical) et **Mode Cinéma** (`T`).
- **Menu `/` enrichi** : `/mediatheque`, `/tableau`, sortie facile des blocs HTML/code (`↵`, `Échap`, `Ctrl+Entrée`) et touche `Entrée` depuis le titre vers le texte.
- **Sauvegarde automatique serveur** des brouillons, **historique des révisions** avec restauration et **duplication d'articles**.

### Médiathèque & Administration
- **Médiathèque enrichie** : envoi par clic, **glisser-déposer ou `Ctrl+V`** avec barre de progression, aperçu des vidéos (vignette, survol, modale centrée), badges de fichiers et filtres (*Tous / Images / Vidéos / Fichiers*).
- **3 articles similaires garantis** en bas de chaque article et **cadrage automatique des images de couverture** (hauteur max 440 px PC / 280 px mobile).
- **Nettoyage des médias orphelins** (détection et suppression sélective des fichiers inutilisés sur le disque).
- **Tri et actions en lot** sur les articles (publier, brouillon, supprimer), **gestion des auteurs** (`/author/:slug/`), éditeur de pied de page et interface d'administration sobre.
- **Conservation fiable de la position de scroll au F5** partout (site public, articles, administration et paramètres).

### Design & Site public
- **Thèmes découplés** : choix indépendant du fond de page, de la palette, du style des cartes, de la largeur de lecture et du prompt terminal personnalisable (avec curseur mobile corrigé).
- **Carrousel *À la une*** activable par thème (grille et liste éditoriale) avec rendu corrigé sans fuite d'image ni double cadre mobile.
- **Recherche plein texte SQLite FTS5**, flux RSS par tag (`/tag/:slug/rss.xml`) et intégration optionnelle de commentaires (*Giscus*, *Cusdis*, *Remark42*).
- **Image Docker multi-arch** (`amd64` + `arm64`) publiée automatiquement sur `ghcr.io/zarevskaya/belgipress`.

---

## v1.0.0
- Première version publique de BelgiPress (Node.js + SQLite, import/export Ghost CMS, 3 thèmes, optimisation automatique WebP, 2FA TOTP, SEO/RSS/Sitemaps).
