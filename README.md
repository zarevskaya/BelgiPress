# BelgiPress

Blog et CMS autonome léger (**Node.js + SQLite**), conçu pour importer directement votre base de données **Ghost CMS** (`.json` + archive `.zip` d'images) et la remplacer avec une interface publique rapide et un panneau d'administration complet.

## Fonctionnalités

- **Import Ghost CMS complet** (compatible Ghost 2.x, 3.x, 4.x et 5.x) :
  - Import des articles, pages, brouillons, tags, auteurs, métadonnées SEO et paramètres du site.
  - Prise en charge de `html`, `lexical` (Ghost 5.x) et `mobiledoc` (Ghost 2.x–4.x).
  - Réécriture automatique des liens `__GHOST_URL__/content/images/...`.
  - Import d'archive `.zip` contenant vos images (`content/images/`) ou d'une sauvegarde complète.
  - Export au format Ghost `.json` à tout moment.
- **Site public** : page d'accueil, recherche instantanée, filtrage par tags, pages statiques, flux `/rss.xml`, mode clair / sombre / auto.
- **Administration (`/admin`)** : tableau de bord, éditeur Markdown & HTML avec aperçu, gestion des tags et médias, paramètres du site et d'apparence.

## Démarrage rapide (local)

```bash
npm install
npm start
```

Ouvrez ensuite :
- Site public : `http://localhost:3099`
- Administration : `http://localhost:3099/admin`

Identifiants par défaut (configurables via `ADMIN_EMAIL` et `ADMIN_PASSWORD`) :
- **Email** : `admin@belgipress.local`
- **Mot de passe** : `admin1234`

## Déploiement Docker

```bash
docker compose up -d --build
```

## Comment exporter depuis Ghost CMS ?

1. Connectez-vous à votre ancien tableau de bord Ghost (`/ghost`).
2. Allez dans **Settings → Labs**.
3. Cliquez sur **Export your content** pour télécharger le fichier `.json`.
4. Dans BelgiPress (`/admin` → **Import / Export Ghost**), déposez ce `.json` (et optionnellement une archive `.zip` de votre dossier `content/images/`).
