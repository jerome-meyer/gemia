# Gemio Web & Mobile (PWA)

Version **Web / PWA** de **Gemio** pour **PC (Windows, macOS, Linux)**, **iPhone / iPad** et **Android**, avec une interface cinéma sombre inspirée de **Netflix**, un **catalogue dynamique rotatif** qui se renouvelle régulièrement et un assistant **« Propose-moi un titre »** (au hasard ou filtré).

> Cette version vit dans le dossier [`web/`](./) en parité complète avec l'[application Android APK (`app/`)](../README.md).

---

## Aperçu de l'interface (`v1.2.0`)

| Accueil Desktop (Netflix + Hero) | Assistant « Propose-moi » (Filtré) |
| :---: | :---: |
| ![Accueil Desktop](docs/screenshots/01_home_desktop.png) | ![Propose-moi](docs/screenshots/02_recommend.png) |

| Fiche & Sources débridées | Réglages API & Lecteurs | Vue Mobile (iPhone / Android) |
| :---: | :---: | :---: |
| ![Fiche détail](docs/screenshots/03_detail.png) | ![Réglages](docs/screenshots/04_settings.png) | ![Mobile](docs/screenshots/05_mobile_home.png) |

---

## Démarrage rapide sur PC (Windows, macOS, Linux)

### Prérequis
- **Node.js 22 ou supérieur** — téléchargeable sur [nodejs.org](https://nodejs.org/).
- Un compte gratuit **TMDB** (pour le catalogue) + un compte **TorBox** et/ou **AllDebrid** (pour les flux streaming).

### Étapes d'installation et de lancement

Ouvrez un terminal (PowerShell sur Windows, Terminal sur macOS/Linux) et exécutez :

```bash
# 1. Récupérer le projet
git clone https://github.com/jerome-meyer/gemia.git
cd gemia/web

# 2. Installer les dépendances
npm install

# 3. Compiler l'application Web (obligatoire la première fois et après chaque mise à jour)
npm run build

# 4. Lancer le serveur local (interface + proxy CORS sécurisé)
npm run start
```

Ouvrez ensuite votre navigateur à l'adresse :
- **`http://localhost:4173`**

> **Mode développement** (rechargement automatique si vous modifiez le code) : `npm run dev`  
> **Tests unitaires** : `npm test`

### Alternative Docker (NAS, Raspberry Pi, VPS, serveur maison)

```bash
cd gemia/web
docker build -t gemio-web .
docker run -d --name gemio-web -p 4173:4173 --restart unless-stopped gemio-web
```

---

## Utiliser Gemio Web sur Téléphone (iPhone / iPad & Android)

Gemio Web tourne sur votre PC (ou NAS/Raspberry Pi) qui joue le rôle de serveur local + proxy HTTPS. Vous y accédez ensuite depuis votre téléphone **sans rien installer depuis l'App Store**.

### Étape 1 : Trouver l'adresse IP locale de votre PC (même réseau Wi-Fi)

Assurez-vous que votre PC et votre téléphone sont sur le **même Wi-Fi**, puis récupérez l'IP locale du PC :

- **Windows** : ouvrez PowerShell / Invite de commandes et tapez `ipconfig` → cherchez la ligne **Adresse IPv4** (ex. `192.168.1.42`).
- **macOS** : *Réglages Système → Wi-Fi → Détails* (ou `ipconfig getifaddr en0` dans le Terminal).
- **Linux** : tapez `hostname -I` (prenez la première adresse, ex. `192.168.1.42`).

> **Note pare-feu** : si le téléphone ne charge pas la page, autorisez le port **TCP `4173`** dans le pare-feu de votre PC (Windows Defender, `ufw allow 4173/tcp` ou `firewall-cmd --add-port=4173/tcp --permanent && firewall-cmd --reload`).

### Étape 2 : Ouvrir Gemio sur le téléphone

Ouvrez le navigateur du téléphone et allez sur :
- **`http://<IP-DE-VOTRE-PC>:4173`** *(exemple : `http://192.168.1.42:4173`)*

### Étape 3 : L'installer comme une vraie application plein écran (PWA)

#### Sur iPhone / iPad (Safari)
1. Ouvrez `http://<IP-DE-VOTRE-PC>:4173` dans **Safari**.
2. Touchez le bouton **Partager** (carré avec flèche vers le haut en bas de l'écran).
3. Sélectionnez **Sur l'écran d'accueil**, puis **Ajouter**.
4. Lancez l'icône **Gemio** depuis votre écran d'accueil : elle s'ouvre en plein écran natif, sans barre d'adresse Safari.

#### Sur Android (Chrome / Brave)
> **Conseil Android** : pour une expérience 100 % autonome (sans laisser le PC allumé, avec lecteur intégré Media3 + FFmpeg et téléchargement hors-ligne), utilisez de préférence l'[**APK Android natif**](../README.md#installation).

Si vous souhaitez tout de même utiliser la version Web sur Android :
1. Ouvrez `http://<IP-DE-VOTRE-PC>:4173` dans **Chrome**.
2. Touchez le menu **`⋮`** en haut à droite → **Ajouter à l'écran d'accueil** (ou **Installer l'application**).

### Accéder à Gemio en 4G/5G hors de chez soi

Pour ouvrir votre instance depuis n'importe où (sans ouvrir de port sur votre box) :
- **Méthode la plus simple (recommandée)** : installez [**Tailscale**](https://tailscale.com/) (gratuit) sur votre PC et votre téléphone, puis ouvrez `http://<IP-TAILSCALE-DU-PC>:4173` en 4G/5G.
- **Alternative domaine HTTPS** : exposez le port `4173` derrière **Cloudflare Tunnel**, **Caddy**, **Nginx** ou **Tailscale Serve**.

---

## Premier démarrage : configurer vos clés API

Au premier lancement, Gemio affiche un **mode aperçu** pour tester l'interface. Pour débloquer le vrai catalogue TMDB et les sources streaming, ouvrez l'onglet **Réglages** (icône engrenage en haut à droite sur PC, ou en bas à droite sur mobile) :

| Clé / Réglage | Obligatoire ? | Où la récupérer | À quoi ça sert |
| :--- | :---: | :--- | :--- |
| **Clé API TMDB** | **Oui** | [themoviedb.org/settings/api](https://www.themoviedb.org/settings/api) *(gratuit)* | Charge le vrai catalogue, le Top 10 quotidien, les 19 collections rotatives, les recherches et les fiches. Accepte la **clé v3** ou le **Read Access Token v4**. |
| **Clé API TorBox** | **TorBox ou AllDebrid** | [torbox.app/settings](https://torbox.app/settings) | Vérification du cache instantané (`checkcached`), débridage direct des flux HTTPS et gestion de votre **Cloud TorBox**. |
| **Clé API AllDebrid** | **TorBox ou AllDebrid** | [alldebrid.fr/apikeys](https://alldebrid.fr/apikeys/) | Débridage direct des magnets, liens HTTPS instantanés et gestion de votre **Cloud AllDebrid**. |
| **Trakt** *(Client ID & Secret)* | Optionnel | [trakt.tv/oauth/applications](https://trakt.tv/oauth/applications) | Scrobbling automatique de vos lectures (connexion par code court sur `trakt.tv/activate`). |
| **Addons Stremio** | Préconfiguré | URL `https://.../manifest.json` | **Torrentio** est actif par défaut sans clé ; ajoutez d'autres addons compatibles Stremio (Comet, MediaFusion…) si besoin. |

> **Confidentialité** : toutes vos clés restent stockées **uniquement dans le navigateur de votre appareil** (`localStorage`). Le serveur local (`server.mjs`) ne stocke et ne journalise jamais aucune clé, et son proxy `/api/proxy` bloque toute requête vers des adresses privées/LAN (protection anti-SSRF). **Chaque appareil (PC, iPhone) garde sa propre configuration locale.**

---

## Guide d'utilisation : toutes les fonctionnalités

### 1. Navigation & Design cinéma façon Netflix
- **Barre supérieure fixe** : logo **GEMIO**, onglets **Accueil / Films / Séries / Animés / Ma Liste & Cloud**, **barre de recherche intégrée** (raccourci clavier **`/`** sur PC) et bouton rouge **Propose-moi**.
- **Hero plein écran** : carrousel des titres phares du jour avec badge `TOP 10`, note, synopsis et boutons **Lecture**, **Sources & Infos** et **+ Ma Liste**.
- **Top 10 numéroté** : classement quotidien façon Netflix, filtré selon l'onglet actif (*Tout*, *Films*, *Séries*, *Animés*).

### 2. Catalogue dynamique qui change régulièrement
Fini l'accueil figé toujours identique :
- Gemio puise dans **19 collections éditoriales** (Sorties récentes, Pépites cachées, Thrillers sous haute tension, Films < 1h40 parfaits pour ce soir, Cinéma coréen, Cinéma français, Cultes 90/2000, Séries ≥ 8.2, Animés de la saison, Panthéon de l'animation…).
- Les rangées et les pages TMDB **tournent automatiquement toutes les 6 heures** (*Sélection du matin / après-midi / soir / nocturne*).
- Besoin d'inspiration immédiate ? Cliquez sur **Nouvelle sélection** sur l'accueil pour générer instantanément un nouveau tirage.

### 3. Assistant « Propose-moi un titre » (quand vous ne savez pas quoi regarder)
Accessible depuis le bouton rouge **Propose-moi** (en haut sur PC, ou l'onglet **Idée soir** au centre de la barre mobile) :
- **Mode « Sans idée · Surprends-moi »** : pioche immédiatement un très bon Film, une Série ou un Animé (note ≥ 7.4), en mélangeant les formats et en **excluant les titres déjà vus** ou déjà proposés dans la session. Un clic sur **Autre proposition** enchaîne instantanément.
- **Mode « Filtrer mon envie »** : affinez votre envie en combinant :
  - **Format** : *Tout*, *Film*, *Série*, *Animé*
  - **Ambiance & Genre** : *Action, Thriller, Sci-Fi, Comédie, Drame, Fantastique, Polar, Horreur, Romance*
  - **Époque** : *Toutes*, *Récent (2023–2026)*, *Années 2010–2022*, *Classiques (< 2010)*
  - **Type** : *Bien notés*, *Valeurs sûres*, *Pépites cachées*, *Format court (< 1h40 / série rapide)*

### 4. Fiches, Animés multi-saisons & Choix des sources
- **Découpage saisonnier automatique des animés** : grâce à Cinemeta + fallback Torrentio/Kitsu, les animés regroupés en une seule saison sur TMDB (ex. *Kaiju No. 8*) sont automatiquement découpés par saison (`S02E01 · Ép. 13`) tout en gardant les titres et résumés français.
- **Sources classées et lisibles** : Audio (`🇫🇷 VFF`, `MULTI`, `VO`) et Sous-titres (`🇫🇷 FR`, `🇬🇧 EN`) séparés sur deux lignes, badge **En cache TorBox / AllDebrid**, recommandation adaptée au débit, plafond propre de **15 sources max** (10 si un seul fournisseur est filtré).
- **Bibliothèque** : retrouvez *Ma Liste*, votre *Historique (Reprendre la lecture)* et votre *Cloud TorBox / AllDebrid* (lecture et suppression directe).

---

## Lecteurs vidéo supportés (PC & iOS)

Configurez votre lecteur préféré dans **Réglages → Lecteur vidéo**, ou changez à la volée via **« Autre lecteur »** / **« Ça ne marche pas ? »** :

| Plateforme | Lecteur | Recommandé pour |
| :--- | :--- | :--- |
| **PC (Windows / Mac / Linux)** | **Lecteur intégré navigateur** | Flux MP4/H.264 rapides, reprise automatique et scrobble Trakt. |
| **PC (Windows / Mac / Linux)** | **VLC / MPV / IINA (playlist `.m3u`)** | **Recommandé pour les gros fichiers MKV, 4K HDR, pistes AC3 / EAC3 / DTS / TrueHD et sous-titres ASS.** |
| **iPhone / iPad** | **Lecteur intégré Safari** | AirPlay, Picture-in-Picture, reprise automatique. |
| **iPhone / iPad** | **VLC for Mobile** *(gratuit)* / **Outplayer** *(gratuit)* / **Infuse** | Lecture fluide des MKV 4K HDR et pistes audio non supportées nativement par Safari. |

---

## Architecture technique

```mermaid
flowchart LR
    PWA["Gemio Web / PWA<br/>React 19 · Design Netflix<br/>Clés stockées en localStorage"]
    PROXY["Serveur Node (server.mjs)<br/>Statique dist/ + /api/proxy (HTTPS anti-SSRF)"]
    API["TMDB · Cinemeta · Kitsu<br/>Torrentio · Addons Stremio<br/>TorBox v1 · AllDebrid v4 · Trakt"]
    PLAY["Lecteur choisi<br/>Navigateur (HTML5) · VLC / MPV (.m3u)<br/>iOS : Safari / VLC / Outplayer / Infuse"]

    PWA --> PROXY
    PROXY --> API
    API --> PLAY
```

---

## Dépannage rapide

- **Page blanche ou erreur fichier introuvable au lancement de `npm run start`** : assurez-vous d'avoir bien exécuté `npm run build` avant `npm run start`.
- **Le téléphone ne parvient pas à ouvrir `http://<IP>:4173`** : vérifiez que le PC et le téléphone sont sur le même réseau Wi-Fi et que le port TCP `4173` est autorisé dans le pare-feu du PC.
- **Une vidéo n'a pas de son ou ne démarre pas dans le navigateur** : les navigateurs web ne décodent pas toujours l'audio `AC3/DTS` ou les conteneurs `.mkv`. Cliquez sur **Autre lecteur** (ou choisissez **VLC / MPV (.m3u)** sur PC, **Outplayer / VLC / Infuse** sur iPhone).
- **Le catalogue reste en mode aperçu** : renseignez votre **clé API TMDB** dans **Réglages** puis cliquez sur **Tester** pour valider la connexion.
