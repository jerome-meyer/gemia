# Gemio Desktop (Windows `.exe`)

Application bureau Windows autonome pour **Gemio**, sans fenêtre `cmd` ni Node.js à installer :

- **Lecteur MPV embarqué** : lit nativement MKV, 4K HDR, HEVC, AC3/EAC3/DTS, pistes audio FR/EN/JP et sous-titres ASS/SRT/PGS, sans jamais télécharger de fichier `.m3u`.
- **Reprise de lecture automatique** et **Épisode suivant** (bouton dédié dans Gemio ou touche `Shift+N` dans la fenêtre MPV).
- **Secours VLC en 1 clic** direct (sans `.m3u`) si VLC est installé sur le PC.

## Téléchargement (recommandé)
Téléchargez directement **`Gemio-Setup-*.exe`** (installateur Windows avec raccourci Bureau) ou **`Gemio-Portable-*.exe`** (version portable 1 fichier) depuis la page **Releases** GitHub (`desktop-latest`).

## Développement local
```bash
cd ../web && npm install && npm run build
cd ../desktop && npm install && npm run icon && npm start
```
