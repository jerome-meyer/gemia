# Gemio Web & iOS (PWA)

Version **Web / PWA pour iPhone, iPad, macOS, Windows et Linux** de **Gemio**, au design **iOS 26 Liquid Glass** (`backdrop-filter: blur(28px) saturate(185%)`, reflets spéculaires, barre flottante avec indicateur glissant à ressort, orbe Recherche détaché et feuilles glissables 1:1 à inertie physique).

> Cette version vit dans le dossier [`web/`](./) sans rien modifier ni supprimer de la [version Android APK](../README.md).

---

## Aperçu de l'interface (iPhone / Safari iOS)

| Explorer (Accueil) | Recherche & Catégories | Fiche & Sources | Réglages & Lecteurs | Choix de lecteur iOS |
| :---: | :---: | :---: | :---: | :---: |
| ![Explorer](docs/screenshots/01_home.png) | ![Recherche](docs/screenshots/02_search.png) | ![Fiche détail](docs/screenshots/03_detail.png) | ![Réglages](docs/screenshots/04_settings.png) | ![Lecteurs iOS](docs/screenshots/05_player_sheet.png) |

---

## Fonctionnement & Architecture

Sur iOS (Safari / Web App), les navigateurs imposent la politique CORS sur les requêtes directes vers TorBox, Torrentio ou les trackers privés. **Gemio Web** inclut donc un micro-proxy HTTPS local (`/api/proxy`) qui :

1. Relaie uniquement les requêtes HTTPS publiques (protection anti-SSRF bloquant `localhost`, `127.0.0.1` et les réseaux privés LAN).
2. Ne journalise **jamais** et ne stocke **aucune** clé API sur le serveur : toutes vos clés restent exclusivement dans le `localStorage` de votre iPhone / navigateur.
3. Conserve strictement l'architecture souveraine **Option B** : Torrentio et vos addons Stremio sont interrogés **sans clé TorBox**, puis le cache (`checkcached`), l'ajout (`createtorrent`) et le lien de lecture (`requestdl`) sont résolus en direct via `api.torbox.app`.

```mermaid
flowchart LR
    PWA["Gemio Web / PWA iOS<br/>React 19 · iOS 26 Liquid Glass<br/>Clés stockées en localStorage"]
    PROXY["Serveur Node (server.mjs)<br/>Statique dist/ + /api/proxy (HTTPS anti-SSRF)"]
    API["TMDB · Torrentio · Addons Stremio<br/>C411 & Tr4ker (Torznab) · TorBox v1 · Trakt"]
    PLAY["Lecteur choisi<br/>Lecteur par défaut (Safari/AirPlay/PiP)<br/>ou VLC · Outplayer · Infuse"]

    PWA --> PROXY
    PROXY --> API
    API --> PLAY
```

### Fonctionnalités incluses (parité complète avec l'APK Android)

- **Catalogue & 10 bandes découverte façon Netflix (TMDB)** : *Populaires cette semaine*, *Nouveautés*, *Films populaires*, *Séries du moment*, *Animés incontournables*, *Les 10/10 & Chefs-d'œuvre*, *Grands classiques*, *Action & Science-Fiction*, *Thrillers & Mystère*, *Comédies*.
- **Affichage clair Audio / Sous-titres séparés** avec uniquement les drapeaux (`🇫🇷`, `🇬🇧`, `🇨🇦`, `🇯🇵`), sans surcharge d'emojis.
- **Plafond intelligent des sources** : **10 résultats max** si vous filtrez sur 1 seul fournisseur (`Torrentio`, `C411` ou `Tr4ker`), **15 résultats max** pour 0 (toutes sources), 2 ou 3 fournisseurs sélectionnés.
- **Protection anti-ratio trackers privés (`c411.org` & `tr4ker.net`)** : mode fallback uniquement par défaut, confirmation obligatoire avant tout torrent privé non caché (envoi sur TorBox avec `seed=2`), sonde silencieuse de ratio, et **bouton Télécharger strictement réservé aux sources Torrentio**.
- **Bibliothèque complète** : *Ma Liste*, *Historique* (reprise automatique) et *Cloud TorBox* (lecture et suppression directe).

---

## Lecteurs vidéo supportés (iOS & Web)

Dans **Réglages → Lecteur vidéo (iOS & Web)** ou à tout moment via la feuille **« Ça ne marche pas ? Essayez une autre application »**, vous pouvez choisir :

| Lecteur | Tarif iOS | Schéma / Mode | Atouts principaux |
| :--- | :--- | :--- | :--- |
| **Lecteur par défaut du téléphone** | Intégré | HTML5 / QuickTime natif iOS | Lecture directe dans Gemio avec **AirPlay**, **Picture-in-Picture**, reprise automatique et scrobble Trakt. Idéal pour MP4/HLS. |
| **VLC for Mobile** | **Gratuit** ([App Store](https://apps.apple.com/app/vlc-media-player/id650377962)) | `vlc-x-callback://` | Lit pratiquement tous les MKV, HEVC, AC3/EAC3, DTS et sous-titres ASS/SRT. |
| **Outplayer** | **Gratuit** ([App Store](https://apps.apple.com/app/outplayer/id1449923287)) | `outplayer://` | Basé sur MPV, léger et redoutable sur les gros MKV 4K HDR et pistes multiples. |
| **Infuse** | Gratuit / Pro ([App Store](https://apps.apple.com/app/infuse/id1136220934)) | `infuse://x-callback-url/` | Interface Apple native haut de gamme, Dolby Vision / Atmos et AirPlay ultra fluide. |
| **Demander à chaque lecture** | Intégré | Feuille iOS 26 | Ouvre la feuille de choix avant chaque lecture (inclut aussi *Copier le lien direct TorBox*). |

> **Astuce iOS** : Safari ne décode pas nativement certains conteneurs `.mkv` ou pistes audio `AC3/DTS`. Si une source ne démarre pas dans le lecteur par défaut du téléphone, touchez simplement **« Ça ne marche pas ? »** en haut à droite du lecteur pour basculer instantanément vers **VLC**, **Outplayer** ou **Infuse**.

---

## Installation et lancement

### 1. Lancer en local (PC / Mac / Raspberry Pi / NAS)

Prérequis : **Node.js 22+**

```bash
git clone https://github.com/jerome-meyer/gemio.git
cd gemio/web
npm install
npm run start
```

L'application est disponible sur **`http://localhost:4173`** (et depuis votre iPhone sur le même Wi-Fi via **`http://<IP-DE-VOTRE-PC>:4173`**).

Pour le développement avec rechargement à chaud :

```bash
npm run dev
```

Pour lancer les tests unitaires :

```bash
npm test
```

### 2. Lancer avec Docker (NAS / VPS / serveur maison)

```bash
cd gemio/web
docker build -t gemio-web .
docker run -d --name gemio-web -p 4173:4173 --restart unless-stopped gemio-web
```

> Pour y accéder depuis l'extérieur (4G/5G) sur iPhone, exposez simplement le port `4173` derrière un reverse proxy HTTPS (Caddy, Nginx, Cloudflare Tunnel ou Tailscale Serve).

### 3. Installer comme application sur l'écran d'accueil iPhone / iPad (PWA)

1. Ouvrez l'URL de votre instance Gemio dans **Safari** sur iPhone ou iPad.
2. Touchez le bouton **Partager** (carré avec flèche vers le haut) en bas de Safari.
3. Sélectionnez **Sur l'écran d'accueil** puis **Ajouter**.
4. Lancez **Gemio** depuis votre écran d'accueil : l'application s'ouvre en plein écran natif sans barre d'adresse Safari.

---

## Quelles clés API mettre dans les Réglages ?

Toutes les clés saisies sont **masquées par des points (`••••••••`)** avec un bouton œil pour vérifier, un bouton **Tester** et un lien direct vers la page officielle d'obtention :

| Paramètre | Obligatoire ? | Où l'obtenir | Rôle |
| :--- | :---: | :--- | :--- |
| **Clé API TorBox** | **Oui** | [torbox.app/settings](https://torbox.app/settings) | Vérification du cache, débridage direct, Cloud TorBox et liens de streaming HTTPS. |
| **Clé API TMDB** | **Oui** | [themoviedb.org/settings/api](https://www.themoviedb.org/settings/api) | Catalogue, tendances, recherche, affiches, épisodes et identifiants IMDb (clé v3 ou Read Access Token v4). |
| **Clé API C411** | Optionnel | [c411.org/user/integrations](https://c411.org/user/integrations) | Tracker privé français via Torznab (`https://c411.org/api`) avec protection anti-ratio. |
| **Clé API Tr4ker** | Optionnel | [tr4ker.net](https://tr4ker.net) | Second tracker privé via Torznab (`https://tr4ker.net/api/torznab`) avec protection anti-ratio. |
| **Trakt Client ID & Secret** | Optionnel | [trakt.tv/oauth/applications](https://trakt.tv/oauth/applications) | Scrobble automatique de vos lectures dans le lecteur natif (appairage par code sur `trakt.tv/activate`). |
| **Addons Stremio** | Préconfiguré | URL `https://.../manifest.json` | **Torrentio** est pré-installé sans clé ; ajoutez d'autres addons Stremio compatibles en un clic. |

---

## Détail des autres réglages

- **Mode anti-ratio : fallback uniquement** : n'interroge C411 et Tr4ker automatiquement que si Torrentio ne propose aucune source française déjà en cache sur TorBox (un bouton manuel reste disponible sur chaque fiche).
- **Confirmer avant un torrent privé non caché (`seed=2`)** : ouvre une feuille de confirmation iOS 26 avant d'ajouter un `.torrent` privé non caché sur TorBox.
- **Adapter la recommandation à la connexion** : met en avant la source la plus fluide selon votre débit estimé.
- **Exiger sous-titres FR ou EN en VO** : masque par défaut les pistes VO sans sous-titres compréhensibles.
- **Résolution minimale (`480p / 720p / 1080p`)** : filtre automatiquement les fichiers trop compressés.
