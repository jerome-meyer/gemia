# Gemio

Application Android de streaming personnelle (Films, Séries & Animés) au design **iOS 26 Liquid Glass** (flou d'arrière-plan temps réel via `Haze` / `RenderEffect`, barre flottante avec indicateur glissant à ressort, orbe Recherche détaché et feuilles interactives glissables 1:1).

Un **unique APK universel** (6,0 Mo en Release R8, décodeur FFmpeg inclus) compatible **Smartphone Android**, **Tablette** et **Android TV / Freebox Pop** (`minSdk 26` → Android 8.0 à Android 16).

> **Nouveau — Version Web & iOS (iPhone / iPad / Desktop)** : une version Web / PWA complète avec sélecteur de lecteurs iOS (**Lecteur par défaut du téléphone**, **VLC**, **Outplayer**, **Infuse**) est disponible dans le dossier [`web/`](web/README.md) sans rien modifier à la version Android APK.

---

## Aperçu de l'application

| Explorer (Accueil) | Recherche & Catégories | Fiche & Sources | Réglages |
| :---: | :---: | :---: | :---: |
| ![Explorer](docs/screenshots/01_home.png) | ![Recherche](docs/screenshots/02_search.png) | ![Fiche détail](docs/screenshots/03_detail.png) | ![Réglages](docs/screenshots/04_settings.png) |

---

## Fonctionnement & Architecture

Gemio fonctionne selon une **architecture souveraine (« Option B »)** : aucune clé API ne transite vers un serveur tiers de scraping.

```mermaid
flowchart LR
    UI["Gemio UI (iOS 26 Liquid Glass)<br/>Mobile · Tablette · Freebox Pop TV"]
    TMDB["TMDB API<br/>Catalogue, Tendances, Fiches, IDs IMDb"]
    SCRAP["Scrapers<br/>Torrentio (sans clé) · Addons Stremio<br/>Fallback : c411.org & tr4ker.net (Torznab)"]
    RANK["Parseur & Classement<br/>Audio / Sous-titres séparés · Débit réseau<br/>Plafond 10 / 15 sources"]
    TORBOX["TorBox API v1 (Direct)<br/>checkcached · createtorrent · requestdl"]
    PLAY["Lecteur hybride<br/>Media3 + FFmpeg ou Lecteur tiers (VLC, Nova...)"]

    UI --> TMDB
    UI --> SCRAP
    SCRAP --> RANK
    RANK --> TORBOX
    TORBOX --> PLAY
```

### Points clés du fonctionnement

1. **Catalogue & Découverte (TMDB)**
   - **Onglet Explorer** : mise en avant cinéma plein écran, *Reprendre la lecture* (progression locale enregistrée), *Films du moment*, *Séries tendances*, *Animés populaires* et *Grands classiques*.
   - **Onglet Recherche** : 10 bandes de découverte style Netflix mises en cache (*Populaires cette semaine*, *Nouveautés*, *Films populaires*, *Séries du moment*, *Animés incontournables*, *Les 10/10 & Chefs-d'œuvre*, *Grands classiques*, *Action & Sci-Fi*, *Thrillers & Mystère*, *Comédies*) + recherche instantanée filtrable par *Tout / Films / Séries / Animés*.
2. **Scraping & Débridage direct (Option B)**
   - **Torrentio** et vos **addons Stremio** sont interrogés **sans clé TorBox** pour récupérer uniquement les `infoHash` et métadonnées.
   - Gemio vérifie ensuite le cache en lot directement auprès de `api.torbox.app` (`checkcached`), crée le torrent si besoin (`createtorrent`) et génère un lien HTTPS CDN frais (`requestdl`) au moment de la lecture.
3. **Trackers privés (`c411.org` & `tr4ker.net`) avec protection du ratio**
   - Interrogation via le protocole **Torznab XML** (`imdbid=tt...` + `tmdbid`, avec fallback par titre FR / titre original).
   - **Cascade anti-ratio** : Torrentio reste toujours prioritaire. Par défaut (*Mode Fallback uniquement*), les trackers privés ne sont interrogés que si Torrentio n'a **aucune VF en cache TorBox** ou sur clic explicite.
   - **Zéro impact si déjà en cache** : si le hash est déjà dans le cache TorBox (`En cache TorBox (0 ratio)`), aucun téléchargement n'est comptabilisé sur le tracker.
   - **Confirmation & Seed forcé** : si un torrent privé n'est pas en cache, Gemio affiche une feuille de confirmation et envoie le `.torrent` à TorBox avec **`seed=2`** (forçage du seed côté TorBox).
   - **Téléchargement hors-ligne bloqué sur les trackers privés** : le bouton *Télécharger* n'apparaît (et n'est autorisé en code) **que** sur les sources **Torrentio (TorBox)**.
4. **Parseur Audio / Sous-titres séparés & Limitation des sources**
   - Chaque carte affiche sur deux lignes distinctes la **Bande son** (`🇫🇷 VFF (TrueFrench)`, `🇫🇷🇬🇧 MULTI`, `🇫🇷 VF`, `🇨🇦 VFQ`, `🇯🇵 VO Japonaise`, etc. + codec audio) et les **Sous-titres** (`🇫🇷 FR (VOSTFR)`, `🇬🇧 EN (VOSTA)`, etc.) — ou *Non précisé* si absent des métadonnées.
   - Hiérarchie linguistique : **VFF > MULTI > VF > VFQ > VOSTFR > VOSTA** (minimum par défaut, 480p autorisé pour les vieux films).
   - **Plafonds d'affichage intelligents** pour éviter les listes de 300+ résultats :
     - **Sans filtre de source (toutes mélangées)** : **15 sources max** (les 15 meilleures).
     - **1 seule source sélectionnée** (*Torrentio*, *C411* ou *Tr4ker*) : **10 sources max**.
     - **2 ou 3 sources sélectionnées** : **15 sources max**.
5. **Lecteur vidéo hybride & Bouton de secours**
   - **Lecteur intégré** : AndroidX **Media3 (ExoPlayer)** + **décodeurs FFmpeg Jellyfin** (AC3, EAC3, DTS, TrueHD, FLAC, MKV, HDR, sous-titres embarqués), sélection des pistes audio/sous-titres, reprise automatique et scrobble Trakt.
   - **Lecteurs tiers & Secours** : possibilité de choisir son lecteur par défaut dans les Réglages, plus un bouton **« Ça ne marche pas ? Essayer une autre application »** ouvrant une feuille listant vos apps vidéo installées et des recommandations (**VLC**, **Nova Video Player**, **Just (Video) Player**, **mpvKt**).

---

## Installation

### Option 1 : Installer directement l'APK Release (recommandé)

L'APK compilé (signé, optimisé R8, 6,0 Mo, architectures `arm64-v8a` et `armeabi-v7a`) est disponible dans les **Releases** du dépôt (ou après compilation dans `app/build/outputs/apk/release/app-release.apk`).

#### Sur Smartphone ou Tablette Android
1. Téléchargez le fichier `app-release.apk` sur votre appareil.
2. Ouvrez-le depuis le gestionnaire de fichiers et autorisez *« Installer des applications inconnues »* si Android le demande.
3. Ou depuis un PC avec USB / ADB :
   ```bash
   adb install -r app-release.apk
   ```

#### Sur Android TV / Freebox Pop
- **Méthode simple** : envoyez `app-release.apk` sur la box via **Send Files to TV** ou une clé USB, puis installez-le avec un gestionnaire de fichiers (ex. *File Manager+* ou *FX*).
- **Méthode ADB réseau** (après avoir activé le débogage réseau sur la Freebox Pop) :
  ```bash
  adb connect <IP_FREEBOX_POP>:5555
  adb install -r app-release.apk
  ```
- Gemio apparaît automatiquement dans le lanceur Android TV avec sa bannière dédiée et une navigation complète à la télécommande (**D-Pad**).

### Option 2 : Compiler depuis les sources

**Prérequis** : JDK 21 + Android SDK (`compileSdk 36`, `build-tools 35+`).

```bash
git clone https://github.com/jerome-meyer/gemio.git
cd gemio

# Indiquer le chemin de votre SDK Android dans local.properties
echo "sdk.dir=/chemin/vers/Android/Sdk" > local.properties

# Lancer les tests unitaires + compiler l'APK Release optimisé R8
./gradlew testDebugUnitTest assembleRelease
```

L'APK est généré dans `app/build/outputs/apk/release/app-release.apk`.

---

## Configuration des clés API & Guide des Paramètres

Toutes les clés saisies dans l'onglet **Réglages** sont chiffrées localement via **Android Keystore (AES-256-GCM)** et masquées par des points (`••••••••`). L'icône œil en haut à droite permet de les révéler temporairement si besoin. Chaque section inclut un **bouton direct pour ouvrir le site concerné** et récupérer votre clé.

### Tableau récapitulatif des clés

| Service | Statut | Où récupérer la clé | Ce que cela active dans Gemio |
| :--- | :---: | :--- | :--- |
| **TorBox** | **Obligatoire** | [torbox.app/settings](https://torbox.app/settings) | Vérification du cache instantané (`checkcached`), résolution directe des flux streaming (`requestdl`), gestion de votre **Cloud TorBox** et téléchargements hors-ligne. |
| **TMDB** | **Obligatoire** | [themoviedb.org/settings/api](https://www.themoviedb.org/settings/api) | Catalogue complet (Films, Séries, Animés), bandes découverte de la Recherche, fiches détaillées, saisons/épisodes et résolution des identifiants IMDb. Accepte aussi bien la **clé API v3** que le **Read Access Token (Bearer v4)**. |
| **Trakt** | Facultatif | [trakt.tv/oauth/applications](https://trakt.tv/oauth/applications) | Connexion par code court sur `trakt.tv/activate` (OAuth Device Flow, utilisable à la télécommande sur TV). Active le **scrobbling automatique** (début, pause, fin de lecture). |
| **Addons Stremio** | Facultatif *(Torrentio pré-activé)* | URL `manifest.json` d'un addon | Permet d'ajouter d'autres scrapers compatibles Stremio (ex. Comet, MediaFusion, Jackettio) en plus de **Torrentio** (déjà pré-configuré sans clé). |
| **c411.org** | Facultatif | [c411.org/user/integrations](https://c411.org/user/integrations) | Recherche Torznab (`https://c411.org/api`) en fallback ou à la demande, avec test `?t=caps`, détection du cache TorBox et affichage automatique du ratio si votre clé y a accès. |
| **tr4ker.net** | Facultatif | [tr4ker.net](https://tr4ker.net) *(paramètres API du compte)* | Recherche Torznab (`https://tr4ker.net/api/torznab`) en fallback ou à la demande, avec test `?t=caps` et détection du cache TorBox. |

### Détail de chaque réglage dans l'application

1. **TorBox · Option B souveraine**
   - *Clé API TorBox* + bouton **Sauvegarder & Tester TorBox** : vérifie la validité de votre clé et affiche votre email + votre forfait TorBox (Essential, Standard, Pro).
2. **Catalogue & Métadonnées (TMDB)**
   - *Clé API TMDB* + bouton **Sauvegarder & Tester TMDB** : valide l'accès à l'API TMDB (détection automatique v3 / v4).
3. **Synchronisation Trakt**
   - *Client ID* & *Client Secret* → **Connecter mon compte Trakt** : génère un code court d'activation et un bouton direct vers `trakt.tv/activate`, puis connecte le compte automatiquement dès validation.
4. **Addons Stremio**
   - Activez ou désactivez **Torrentio** ou n'importe quel addon personnalisé.
   - Collez l'URL `manifest.json` d'un addon pour le valider et l'ajouter (suppression libre pour les addons personnalisés).
5. **Trackers privés · Protection ratio**
   - **Mode Fallback uniquement** *(activé par défaut)* : n'interroge `c411.org` et `tr4ker.net` que si Torrentio n'a pas de VF en cache TorBox (ou lorsque vous cliquez sur leur filtre / le bouton manuel dans une fiche).
   - **Confirmer avant un torrent privé non caché** *(activé par défaut)* : ouvre une feuille d'avertissement avant tout envoi sur TorBox (`seed=2`) susceptible d'impacter votre ratio.
   - **c411.org & tr4ker.net** : switch d'activation immédiate, URL Torznab personnalisable, clé API chiffrée, lien direct vers le site et bouton **Sauvegarder & Tester** (`?t=caps`).
6. **Lecteur vidéo, Langues & Qualité**
   - **Mode de lecture** :
     - *Lecteur intégré Gemio (Media3 + FFmpeg)* — contrôles iOS 26, pistes audio/ST et reprise à la seconde près.
     - *Demander à chaque lecture* — ouvre la feuille de choix de lecteur avant de lancer.
     - *Lecteur tiers par défaut* — lance directement votre application vidéo préférée (VLC, Nova, Just Player, mpvKt…).
   - **Qualité adaptée au débit internet** : estime la bande passante disponible (Wi-Fi / 4G / 5G / Ethernet) et met en avant le meilleur flux fluide avec le badge *Recommandé*.
   - **Exiger VF / VFF / VOSTFR / VOSTA minimum** : masque par défaut les releases sans piste FR ni sous-titres FR/EN (toujours contournable sur une fiche via le filtre *Tout afficher*).
   - **Qualité minimale autorisée** : `480p` par défaut (idéal pour les films anciens ou connexions faibles), relevable à `720p` ou `1080p`.

---

## Sécurité & Confidentialité

- **Chiffrement local fort** : toutes les clés API et tokens Trakt sont chiffrés en **AES-256-GCM** avec une clé matérielle **Android Keystore** (`SecureVault.kt`).
- **Aucune fuite vers des tiers** : la clé TorBox n'est jamais envoyée à Torrentio ni aux addons Stremio ; les requêtes HTTP sont strictement en **HTTPS** (`usesCleartextTraffic="false"`).
- **Exclusions de sauvegarde** : `android:allowBackup="false"`, `data_extraction_rules.xml` et `backup_rules.xml` empêchent l'exportation des clés chiffrées et de la base locale vers Google Drive ou lors d'un transfert d'appareil.
- **Liens éphémères** : les liens CDN TorBox (valides 3h) ne sont jamais stockés en base ; seule l'identification du média et la position de lecture sont enregistrées.

---

## Stack technique

- **Kotlin 2.1** · **Jetpack Compose** · **Material 3** · **Navigation Compose**
- **Haze 1.6.10** (flou temps réel `RenderEffect` Android 12+ avec fallback API 26–30)
- **AndroidX Media3 1.9.0 (ExoPlayer)** + **Jellyfin Media3 FFmpeg Decoder 1.9.0+1**
- **OkHttp 4** · **Kotlinx Serialization** · **Coil 3** · **Room** (SQLite + migrations) · **DataStore** · **WorkManager**
