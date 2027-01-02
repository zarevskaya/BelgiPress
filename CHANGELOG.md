# Historique des versions (Changelog)

## v1.1.0

### Éditeur & Vidéos
- **Module `/video` complet** : glisser-déposer ou parcourir (MP4, WebM, MOV jusqu'à 250 Mo) et sélection depuis la médiathèque.
- **Barre de progression en direct** lors de l'envoi d'une vidéo (dans l'éditeur et dans l'onglet Médias) avec pourcentage, Mo envoyés/total et annulation.
- **Couverture / miniature vidéo (`poster`)** : import d'image, choix dans la médiathèque ou **capture directe de l'image en cours de lecture** en 1 clic.
- **Lecteur vidéo modernisé** : barre de contrôles flottante en glassmorphism, tailles par vidéo (`S / M / L / XL`) et par défaut par thème, format `16:9` ou `Auto` (vertical) et **Mode Cinéma** (`T`).
- **Menu `/` enrichi** : `/fichier` (téléchargement sécurisé), `/mediatheque`, `/tableau`, sortie facile des blocs HTML/code (`↵`, `Échap`, `Ctrl+Entrée`) et touche `Entrée` depuis le titre vers le texte.
- **Sauvegarde automatique serveur** des brouillons, **historique des révisions** avec restauration et **duplication d'articles**.

### Médiathèque & Administration
- **Aperçu des vidéos** dans l'onglet Médias et la Médiathèque (vignette, lecture muette au survol, modale de lecture au clic) + badges pour les fichiers joints + filtres (*Tous / Images / Vidéos / Fichiers*).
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
