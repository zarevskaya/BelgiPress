# BelgiPress

Blog et CMS autonome léger (**Node.js + SQLite**), conçu pour remplacer ou migrer facilement **Ghost CMS** avec une interface publique rapide, moderne et un panneau d'administration complet.

## Fonctionnalités

- **Import / Export Ghost CMS** (compatible Ghost 2.x à 6.x) :
  - Import des articles, pages, brouillons, tags, auteurs, métadonnées SEO et paramètres du site (`html`, `lexical`, `mobiledoc`).
  - Import d'archive `.zip` d'images (`content/images/`) avec réécriture automatique des liens `__GHOST_URL__`.
  - Export Ghost `.json` et **sauvegarde complète `.zip`** (base SQLite + médias) en un clic.
- **Site public** :
  - 3 thèmes personnalisables (*Éditorial Tech*, *Cyber Terminal*, *Minimal Épuré*), modes clair / sombre / auto, carrousel *À la une*, feuille de lecture détachée.
  - Recherche instantanée (`Ctrl+K`), filtrage par tags, sommaire automatique, lightbox images, lecteur vidéo custom, boutons de partage.
  - Blocs de code avec auto-détection du langage, coloration syntaxique, barre compacte pour commandes 1 ligne et copie en un clic.
  - **SEO intégré** : pré-rendu SSR léger, OpenGraph, JSON-LD, `robots.txt`, sitemaps XML et flux `/rss.xml` complet.
- **Administration** :
  - Tableau de bord avec compteur de vues local sans cookies, éditeur visuel & HTML avec autosave local, champs SEO, publication programmée, éditeur de navigation et gestionnaire de redirections `301`/`302`.
- **Optimisation automatique des images** :
  - À chaque upload **PNG / JPEG** (jusqu'à 25 Mo), `sharp` corrige l'orientation EXIF, redimensionne à **1600 px max**, convertit en **WebP léger (qualité 84)** et **supprime automatiquement le fichier original lourd**.
  - Résolution transparente des anciennes URLs Ghost (`.png`/`.jpg` et `/size/wXXX/`) vers leur version `.webp`, plus un script d'optimisation en masse (`scripts/optimize-images.js`) pour compresser une médiathèque existante.
- **Sécurité** :
  - Authentification **2FA TOTP** avec codes de récupération, rate limiting anti-bruteforce, chemin d'admin personnalisable (`ADMIN_PATH`), verrouillage de domaine (`SITE_URL` / `ENFORCE_SITE_URL`), protection anti-CSRF, filtrage strict des uploads et conteneur Docker durci (`no-new-privileges`, `cap_drop: ALL`).

---

## Installation avec Docker (recommandé)

### 1. Cloner le dépôt et configurer `.env`

```bash
git clone https://github.com/zarevskaya/BelgiPress.git belgipress
cd belgipress
cp .env.example .env
nano .env
```

Exemple de configuration `.env` pour la production (derrière un reverse proxy HTTPS) :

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

### 2. Démarrer le conteneur

```bash
docker compose up -d --build
```

Ouvrez ensuite :
- **Site public** : `https://votre-domaine.com` (ou `http://localhost:3099` en local)
- **Administration** : `https://votre-domaine.com/mon-admin-secret` *(selon votre `ADMIN_PATH`)*

> **Conseil sécurité** : dès la première connexion, activez la **2FA TOTP** dans **Paramètres → Sécurité**, puis retirez `ADMIN_PASSWORD` de votre `.env` (il n'est utilisé qu'au tout premier démarrage si aucun compte admin n'existe encore en base).

---

## Mettre à jour BelgiPress

Vos données (`data/`, `uploads/`) et votre configuration (`.env`) sont montées en volumes locaux : elles ne sont jamais écrasées lors d'une mise à jour.

**Via l'image pré-construite GHCR (le plus rapide) :**
```bash
cd belgipress
docker compose pull && docker compose up -d
```

**Ou depuis les sources Git :**
```bash
cd belgipress
git pull && docker compose up -d --build
```

---

## Variables d'environnement

| Variable | Défaut | Description |
| --- | --- | --- |
| `BIND` | `127.0.0.1` | Interface d'écoute hôte (`127.0.0.1` derrière un reverse proxy, `0.0.0.0` pour accès LAN direct). |
| `PORT` | `3099` | Port exposé sur l'hôte. |
| `SITE_URL` | *(vide)* | URL publique canonique (ex. `https://monblog.com`). Verrouille SEO/RSS/sitemaps, active HSTS, cookies `Secure` et vérification `Origin` anti-CSRF. |
| `ENFORCE_SITE_URL` | `false` | Si `true`, rejette en HTTP `421` toute requête dont le header `Host` ne correspond pas à `SITE_URL`. |
| `TRUST_PROXY` | `1` | Nombre de reverse proxies devant BelgiPress (`1` pour Nginx/Caddy/Traefik/Cosmos, `2` si Cloudflare Proxy + reverse proxy). |
| `ADMIN_PATH` | `/admin` | Chemin d'accès au panneau d'administration (jamais lié sur le site public). |
| `ADMIN_EMAIL` | `admin@belgipress.local` | Email du compte admin initial (utilisé uniquement si la base est vide). |
| `ADMIN_PASSWORD` | *(vide)* | Mot de passe initial (utilisé uniquement si la base est vide). |

---

## Déploiement derrière un reverse proxy

- **Reverse proxy classique (Nginx / Caddy / Traefik)** : laissez `BIND=127.0.0.1`, proxyfiez vers `http://127.0.0.1:3099` en transmettant `Host`, `X-Real-IP`, `X-Forwarded-For` et `X-Forwarded-Proto`.
- **Cosmos Cloud** : créez une URL en mode **SERVAPP** vers le conteneur `belgipress` (port `3099`, `http`). Vous pouvez ensuite commenter la section `ports:` dans `docker-compose.yml` pour n'exposer aucun port sur l'hôte.

---

## Démarrage en local (sans Docker)

```bash
npm install
npm start
```

---

## Importer depuis Ghost CMS

1. Dans Ghost Admin (`/ghost`), ouvrez **Settings → Labs**.
2. Cliquez sur **Export your content** pour télécharger le fichier `.json`.
3. Dans l'administration BelgiPress → **Import / Export & Sauvegarde**, déposez ce `.json` (et optionnellement une archive `.zip` contenant votre dossier `content/images/`).
