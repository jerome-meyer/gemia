# Gemio (`gemia` — v1.2.0)

Application personnelle de streaming (Films, Séries & Animés) au **design cinéma façon Netflix**, dotée d'un **catalogue dynamique rotatif**, d'un assistant **« Propose-moi un titre »** et d'une architecture souveraine sans serveur tiers (**TorBox** & **AllDebrid**).

Disponible sous **deux formes en parité complète** :
1. **Application Android native (`app/`)** — un unique APK universel (~6 Mo en Release R8, décodeur FFmpeg inclus) pour **Smartphone Android**, **Tablette** et **Android TV / Freebox Pop** (`minSdk 26` → Android 8 à 16).
2. **Application Web & Mobile PWA (`web/`)** — pour **PC (Windows, macOS, Linux)**, **iPhone / iPad** et **Android** via navigateur. 👉 [**Lire le guide complet d'installation et d'utilisation Web (PC & Téléphone)**](web/README.md)

---

## Nouveautés & Fonctionnalités clés (`v1.2.0`)

- **Interface cinéma façon Netflix** (Android & Web) :
  - En-tête avec logo **GEMIO**, **barre de recherche accessible dès le haut** (raccourci `/` sur Web), filtres **Accueil / Films / Séries / Animés** et bouton **Propose-moi**.
  - **Hero billboard plein écran** en carrousel avec badge `TOP 10`, accès direct **Lecture / Infos** et bouton **+ Ma Liste**.
  - **Top 10 quotidien numéroté** style Netflix.
- **Catalogue dynamique rotatif (fini la page figée)** :
  - **19 collections éditoriales** (Sorties récentes, Pépites cachées, Thrillers, Films < 1h40, Cinéma coréen/français, Cultes 90/2000, Séries ≥ 8.2, Animés de la saison, Panthéon animation…) renouvelées automatiquement toutes les 6h ou à la demande en 1 clic via **Nouvelle sélection**.
- **Assistant « Propose-moi un film / série / animé »** :
  - **Mode « Sans idée · Surprends-moi »** : pioche une pépite (Film, Série ou Animé) en excluant les titres déjà vus ou déjà proposés.
  - **Mode « Filtrer mon envie »** : choisissez le **Format**, l'**Ambiance/Genre**, l'**Époque** et le **Type** (*Bien notés*, *Valeurs sûres*, *Pépites cachées*, *Format court*).
- **Découpage saisonnier intelligent des animés** :
  - Découpe automatiquement via **Cinemeta** les animés regroupés en 1 saison sur TMDB (ex. *Kaiju No. 8* : Saison 1 = 12 ép., Saison 2 = 11 ép., affichage `S02E01 · Ép. 13`) avec titres/résumés VF TMDB, fallback automatique Torrentio/Kitsu et sélection multi-saisons TorBox/AllDebrid.
- **Double débrideur souverain (« Option B ») — TorBox & AllDebrid** :
  - **Torrentio** et vos **addons Stremio** sont interrogés **sans aucune clé API**.
  - Vérification du cache en direct et génération des flux HTTPS uniquement auprès de `api.torbox.app` et/ou `api.alldebrid.com`.
- **Parseur Audio / Sous-titres séparés & Plafond intelligent** :
  - Bande son (`🇫🇷 VFF`, `MULTI`, `VF`, `VFQ`, `🇯🇵 VO`) et sous-titres (`🇫🇷 FR`, `🇬🇧 EN`) séparés, recommandation adaptée au débit internet, plafond propre de **15 sources max** (10 si un seul fournisseur est filtré).
- **Lecteur hybride** :
  - **Android** : **Media3 (ExoPlayer) + FFmpeg Jellyfin** (MKV, AC3/EAC3/DTS/TrueHD, HDR, reprise automatique, télécommande TV) + bascule vers lecteurs tiers (VLC, Nova, Just Player, mpvKt) + téléchargements hors-ligne en arrière-plan.
  - **Web / iOS** : lecteur intégré navigateur, playlist `.m3u` pour **VLC / MPV / IINA** sur PC, et liens natifs **VLC / Outplayer / Infuse** sur iPhone / iPad.

---

## Architecture

```mermaid
flowchart LR
    UI["Gemio UI (Design Netflix)<br/>Android (Mobile / TV) · Web / PWA (PC / iOS)"]
    TMDB["TMDB + Cinemeta + Kitsu<br/>Catalogue rotatif · Top 10 · Recommandations · Saisons animés"]
    SCRAP["Scrapers sans clé<br/>Torrentio · Addons Stremio"]
    RANK["Parseur & Classement<br/>Audio / ST séparés · Débit réseau · Plafond 10 / 15"]
    DEBRID["Débrideurs directs (Option B)<br/>TorBox API v1 & AllDebrid API v4"]
    PLAY["Lecteur hybride<br/>Android: Media3 + FFmpeg / Tiers<br/>Web & iOS: HTML5 / VLC / Outplayer / Infuse"]

    UI --> TMDB
    UI --> SCRAP
    SCRAP --> RANK
    RANK --> DEBRID
    DEBRID --> PLAY
```

---

## Installation

### 1. Version Web (PC, iPhone, iPad, Android)

👉 Consultez le guide détaillé étape par étape dans [**`web/README.md`**](web/README.md) (lancement PC, accès téléphone Wi-Fi & 4G/5G, installation PWA, Docker et dépannage).

En résumé sur PC (Node.js 22+) :

```bash
git clone https://github.com/jerome-meyer/gemia.git
cd gemia/web
npm install
npm run build
npm run start
# → Ouvrir http://localhost:4173 (ou http://<IP-DU-PC>:4173 sur votre téléphone)
```

### 2. Version Android (Smartphone, Tablette, Android TV / Freebox Pop)

#### Option A : Installer l'APK compilé (recommandé)
L'APK Release (`arm64-v8a` + `armeabi-v7a`, ~6 Mo) se trouve dans `app/build/outputs/apk/release/app-release.apk` après compilation (ou dans les Releases GitHub).

- **Sur Smartphone / Tablette** : ouvrez `app-release.apk` sur le téléphone, ou mettez à jour via ADB **en conservant toutes vos données** :
  ```bash
  adb install -r app/build/outputs/apk/release/app-release.apk
  ```
- **Sur Android TV / Freebox Pop** : transférez l'APK (*Send Files to TV* / USB) ou installez-le par ADB réseau (`adb connect <IP_BOX>:5555 && adb install -r app-release.apk`).

#### Option B : Compiler depuis les sources

**Prérequis** : JDK 21 + Android SDK (`compileSdk 36`, `build-tools 35+`).

```bash
git clone https://github.com/jerome-meyer/gemia.git
cd gemia

# Indiquer le chemin de votre SDK Android
echo "sdk.dir=/chemin/vers/Android/Sdk" > local.properties

# Lancer les tests unitaires + compiler l'APK Release optimisé R8
./gradlew testReleaseUnitTest assembleRelease
```

---

## Configuration des clés API

Toutes les clés sont stockées **localement uniquement** (chiffrées **AES-256-GCM via Android Keystore** sur Android, ou dans le `localStorage` du navigateur sur Web).

| Service | Statut | Où récupérer la clé | Rôle |
| :--- | :---: | :--- | :--- |
| **TMDB** | **Obligatoire** | [themoviedb.org/settings/api](https://www.themoviedb.org/settings/api) | Catalogue rotatif, Top 10, assistant « Propose-moi », recherche, fiches et saisons (clé v3 ou Read Access Token v4). |
| **TorBox** | **TorBox ou AllDebrid** | [torbox.app/settings](https://torbox.app/settings) | Cache instantané (`checkcached`), débridage direct, Cloud TorBox et téléchargements hors-ligne. |
| **AllDebrid** | **TorBox ou AllDebrid** | [alldebrid.fr/apikeys](https://alldebrid.fr/apikeys/) | Débridage direct des magnets, Cloud AllDebrid et téléchargements hors-ligne. |
| **Trakt** | Facultatif | [trakt.tv/oauth/applications](https://trakt.tv/oauth/applications) | Scrobbling automatique par code court sur `trakt.tv/activate` (rafraîchissement automatique du token inclus). |
| **Addons Stremio** | Préconfiguré | URL `manifest.json` | **Torrentio** est pré-activé sans clé ; ajoutez librement Comet, MediaFusion ou d'autres addons. |

---

## Sécurité & Confidentialité

- **Aucune clé API envoyée aux scrapers** : vos clés TorBox / AllDebrid ne transitent jamais vers Torrentio ou les addons Stremio.
- **Stockage local strict** : chiffrement matériel **Android Keystore (AES-256-GCM)** sur Android (`android:allowBackup="false"`), `localStorage` + proxy anti-SSRF sans logs sur Web.
- **Liens CDN éphémères** : jamais stockés durablement en base ; seule votre progression de lecture est sauvegardée.

---

## Stack technique

- **Android** : Kotlin · Jetpack Compose · Material 3 · Navigation Compose · AndroidX Media3 1.9.0 + Jellyfin FFmpeg · OkHttp 4 · Coil 3 · Room · DataStore · WorkManager
- **Web / PWA** : React 19 · TypeScript · Vite 6 · Tailwind CSS 4 · Node.js 22 (`server.mjs` + proxy CORS sécurisé)
