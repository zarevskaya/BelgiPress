# BelgiPress

**BelgiPress** est un moteur de blog léger, rapide et auto-hébergé (**Node.js + SQLite**).  
Il est pensé pour être simple à installer, agréable à utiliser au quotidien et **compatible avec Ghost CMS** si vous souhaitez migrer un blog existant.

<p align="center">
  <img src="docs/screenshots/site-public.webp" alt="BelgiPress — Site public avec carrousel À la une et grille d'articles" width="100%">
</p>

---

## Aperçu de l'interface

| Tableau de bord | Gestion des articles |
| :---: | :---: |
| ![Tableau de bord](docs/screenshots/dashboard.webp) | ![Liste des articles](docs/screenshots/articles.webp) |
| *Statistiques, articles les plus lus et import Ghost en 1 clic* | *Filtres, tri, duplication et actions groupées* |

| Éditeur visuel & menu rapide `/` | Thèmes & personnalisation |
| :---: | :---: |
| ![Éditeur visuel](docs/screenshots/editeur.webp) | ![Paramètres et thèmes](docs/screenshots/themes-parametres.webp) |
| *Menu `/`, tableaux, vidéos, fichiers joints, galeries et sauvegarde auto* | *3 thèmes prêts à l'emploi, dispositions, couleurs et cartes au choix* |

| Galeries photo & Lightbox interactive |
| :---: |
| ![Galerie photo Lightbox interactive](docs/screenshots/galerie-lightbox.webp) |
| *Lightbox plein écran avec navigation flèches, swipe mobile, compteur et bandeau de miniatures* |

---

## Ce que BelgiPress sait faire

### Écrire et publier facilement
- **Éditeur visuel fluide** avec menu rapide `/` : insérez en un instant une image, une **galerie photo**, une **vidéo**, une **tuile de téléchargement moderne** (PDF, ZIP, YAML, SH, DOCX… avec icône automatique selon le format, description et image optionnelles, barre de progression), un **tableau**, un bloc de code, un **encadré configurable** (couleur, icône, titre), un accordéon, un bouton ou une carte **Lien**.
- **Séries d'articles** : regroupez vos tutoriels en plusieurs parties (*« Partie 2 sur 4 »*) avec un sommaire de série automatique en haut et en bas de chaque article et une page dédiée `/series/<nom>/` présentant chaque étape avec sa vignette 16:9.
- **Annuaire d'applications intégré** : transformez automatiquement une page en grille façon *App Store* (tuiles compactes, recherche instantanée, filtre par catégorie, vue *Catégories / A → Z*), avec gestion directe depuis l'éditeur visuel (modale **+ Application**, tri alphabétique automatique et récupération d'icônes depuis *dashboard-icons* ou GitHub).
- **Sauvegarde automatique** des brouillons sur le serveur + **historique des révisions** pour revenir à une version précédente en un clic.
- **Duplication d'articles**, publication programmée, champs SEO personnalisables, **image de partage OpenGraph** et aperçu avant publication.

### Galeries, vidéos et médiathèque
- **Galeries photo modernes** (100 % compatibles avec vos anciennes galeries Ghost) :
  - 3 mises en page au choix : **Mosaïque proportionnelle**, **Grille uniforme** ou **Carrousel horizontal (Filmstrip)**, avec ajout/suppression de photos directement dans l'éditeur.
  - **Lightbox interactive** : navigation Précédent / Suivant (flèches, clavier, swipe tactile sur mobile), compteur et **bandeau de miniatures** cliquable en bas de l'écran.
- **Lecteur vidéo cinéma intégré** :
  - Barre de lecture cinéma bord à bord, tailles au choix par vidéo (**S / M / L / XL**) ou par défaut pour tout le site, format **16:9** ou **Auto** (vertical) et **Mode Cinéma** (`T`).
  - **Couverture / miniature au choix** : importez une image, piochez dans la médiathèque ou **capturez l'image actuelle de la vidéo en 1 clic**.
  - **Barre de progression en direct** lors de l'envoi d'une vidéo ou d'un fichier joint (jusqu'à 250 Mo).
- **Compression automatique des images** : chaque image PNG ou JPEG envoyée est automatiquement redimensionnée (1600 px max), convertie en **WebP léger** et l'original lourd est supprimé pour économiser votre espace disque.
- **Médiathèque complète** : envoi par clic, **glisser-déposer ou `Ctrl+V`** avec barre de progression, aperçu des vidéos au survol et lecture en modale, filtres (*Images / Vidéos / Fichiers*) et **nettoyage des fichiers inutilisés** en un clic.

### Un site à votre image
- **3 thèmes prêts à l'emploi** (*Éditorial Tech*, *Cyber Terminal*, *Minimal Épuré*), modes clair / sombre / auto et personnalisation fine (couleurs, fonds, style des cartes, largeur de lecture, prompt terminal personnalisable).
- **Carrousel *À la une*** activable ou non pour chaque thème, aussi bien en grille qu'en liste éditoriale.
- **Confort de lecture** : recherche instantanée (`Ctrl+K`) plein texte, sommaire automatique, **blocs de code colorés avec copie et téléchargement direct en 1 clic** (`docker-compose.yml`, `script.sh`…), **articles similaires** en bas de page, zoom sur les images, **barre de partage social avec icônes** (X, Bluesky, Mastodon, Threads, LinkedIn, Reddit, WhatsApp, Telegram, Facebook, Email + partage natif mobile), flux RSS global et par tag, et commentaires optionnels (*Giscus*, *Cusdis* ou *Remark42*).
- **Statistiques de lecture (sans cookies)** : page dédiée dans l'administration avec sélecteur de période (*7j / 30j / 90j / Tout*), indicateurs clés, graphique en barres SVG jour par jour, classement filtrable et triable des articles, et **Top Tags / Top Séries**.
- **Gestion complète** : tri et actions groupées sur les articles, **gestion de l'équipe** (profils auteurs, suspension ou suppression de compte avec réattribution des articles), éditeur de menu et de pied de page, et redirections `301`/`302`.

### Migration Ghost & Sauvegarde
- **Import Ghost CMS** (versions 2.x à 6.x) : importez vos articles, pages, brouillons, tags, auteurs et votre archive d'images `.zip` en quelques clics.
- **Import d'un pack de couvertures (`.zip`)** : mettez à jour en lot les images de couverture de plusieurs articles d'un coup (archive `.zip` contenant les images + un fichier `covers.json` associant chaque `slug` à son image) sans toucher au contenu.
- **Sauvegarde complète `.zip`** (base de données + tous vos médias) et export `.json` en un clic depuis l'administration.

### Sécurité intégrée
- Double authentification (**2FA TOTP** avec codes de récupération), protection anti-bruteforce, URL d'administration personnalisable (`ADMIN_PATH`), verrouillage du nom de domaine et filtrage strict des fichiers téléversés.

---

## Installation rapide avec Docker (recommandé)

### 1. Récupérer le projet et créer le fichier `.env`

```bash
git clone https://github.com/zarevskaya/BelgiPress.git belgipress
cd belgipress
cp .env.example .env
nano .env
```

Exemple de fichier `.env` pour un site en production :

```env
BIND=127.0.0.1
PORT=3099
SITE_URL=https://votre-domaine.com
ENFORCE_SITE_URL=true
TRUST_PROXY=1
ADMIN_PATH=/mon-admin-secret
ADMIN_EMAIL=admin@votre-domaine.com
ADMIN_PASSWORD=UnMotDePasseSolide123!
```

### 2. Lancer BelgiPress

```bash
docker compose up -d
```

Accédez ensuite à votre site :
- **Site public** : `https://votre-domaine.com` *(ou `http://localhost:3099` en local)*
- **Administration** : `https://votre-domaine.com/mon-admin-secret` *(selon votre `ADMIN_PATH`)*

> **Bon réflexe sécurité** : dès votre première connexion, activez la **2FA** dans **Paramètres → Sécurité**, puis supprimez la ligne `ADMIN_PASSWORD` de votre fichier `.env` (elle ne sert qu'au tout premier démarrage).

---

## Mettre à jour BelgiPress

Vos articles (`data/`), vos médias (`uploads/`) et vos réglages (`.env`) sont conservés dans vos volumes locaux : **rien n'est perdu lors d'une mise à jour**.

```bash
cd belgipress
docker compose pull && docker compose up -d
```

*(Si vous préférez reconstruire depuis les sources Git : `git pull && docker compose up -d --build`.)*

---

## Importer un blog Ghost existant

1. Dans votre ancien **Ghost Admin**, allez dans **Settings → Labs**.
2. Cliquez sur **Export your content** pour télécharger le fichier `.json`.
3. Dans **BelgiPress → Import / Export & Sauvegarde**, importez ce `.json` (et, si besoin, l'archive `.zip` de votre dossier `content/images/`).

---

## Réglages avancés (variables d'environnement)

| Variable | Défaut | Utilité |
| --- | --- | --- |
| `BIND` | `127.0.0.1` | Adresse d'écoute (`127.0.0.1` derrière un reverse proxy, `0.0.0.0` pour un accès direct sur votre réseau local). |
| `PORT` | `3099` | Port d'accès au conteneur. |
| `SITE_URL` | *(vide)* | Adresse publique du site (ex. `https://monblog.com`). Utilisée pour le SEO, les flux RSS et la sécurité HTTPS. |
| `ENFORCE_SITE_URL` | `false` | Si `true`, bloque les requêtes qui n'utilisent pas le nom de domaine défini dans `SITE_URL`. |
| `TRUST_PROXY` | `1` | Nombre de proxies devant BelgiPress (`1` pour Nginx/Caddy/Traefik/Cosmos Cloud, `2` avec Cloudflare Proxy activé). |
| `ADMIN_PATH` | `/admin` | Chemin secret d'accès à l'administration (jamais affiché sur le site public). |
| `ADMIN_EMAIL` | `admin@belgipress.local` | Adresse email du compte administrateur créé au premier démarrage. |
| `ADMIN_PASSWORD` | *(vide)* | Mot de passe initial créé au premier démarrage (ignoré ensuite). |

### Derrière un reverse proxy ou Cosmos Cloud
- **Nginx / Caddy / Traefik** : gardez `BIND=127.0.0.1` et redirigez votre domaine vers `http://127.0.0.1:3099`.
- **Cosmos Cloud** : créez une URL en mode **SERVAPP** vers le conteneur `belgipress` (port `3099`, `http`). Vous pouvez alors retirer la section `ports:` de votre `docker-compose.yml`.

### Lancer sans Docker (développement local)

```bash
npm install
npm start
```

---

## Historique des versions

Voir [CHANGELOG.md](./CHANGELOG.md).
