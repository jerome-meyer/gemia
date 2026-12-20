const { app, BrowserWindow, ipcMain, shell } = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { startEmbeddedServer } = require('./proxyServer.cjs');
const { MpvController } = require('./mpvController.cjs');

let mainWindow = null;
let embeddedServer = null;
let mpvController = null;

function resolveWebDistDir() {
  const candidates = [
    path.join(process.resourcesPath || '', 'web-dist'),
    path.join(__dirname, 'web-dist'),
    path.join(__dirname, '..', 'web', 'dist'),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'index.html'))) {
      return dir;
    }
  }
  throw new Error('Dossier web/dist introuvable. Lancez npm run build dans web/ avant de démarrer.');
}

function resolveAppIcon() {
  const candidates = [
    path.join(__dirname, 'assets', process.platform === 'win32' ? 'icon.ico' : 'icon.png'),
    path.join(__dirname, 'assets', 'icon.png'),
  ];
  return candidates.find((p) => fs.existsSync(p));
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    const distDir = resolveWebDistDir();
    const { server, url } = await startEmbeddedServer(distDir);
    embeddedServer = server;

    mpvController = new MpvController(process.resourcesPath, (payload) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('gemio:mpv-event', payload);
      }
    });

    ipcMain.handle('gemio:capabilities', () => mpvController.getCapabilities());
    ipcMain.handle('gemio:mpv-play', (_ev, req) => mpvController.play(req));
    ipcMain.handle('gemio:mpv-next', (_ev, req) => mpvController.loadNext(req));
    ipcMain.handle('gemio:mpv-stop', () => {
      mpvController.stop(true);
      return { ok: true };
    });
    ipcMain.handle('gemio:vlc-play', (_ev, req) => mpvController.playWithVlc(req));
    ipcMain.handle('gemio:download-update', async (_ev, req) => {
      try {
        const url = String(req && req.url ? req.url : '');
        const rawName = String(req && req.fileName ? req.fileName : 'Gemio-Setup.exe');
        if (!/^https:\/\/github\.com\/jerome-meyer\/gemia\//i.test(url) &&
            !/^https:\/\/objects\.githubusercontent\.com\//i.test(url)) {
          return { ok: false, error: 'URL de mise à jour non autorisée' };
        }
        const safeName = path.basename(rawName).replace(/[^a-zA-Z0-9._-]/g, '_');
        const destPath = path.join(os.tmpdir(), safeName);

        const resp = await fetch(url, { redirect: 'follow' });
        if (!resp.ok || !resp.body) {
          return { ok: false, error: `Téléchargement échoué (HTTP ${resp.status})` };
        }

        const total = Number(resp.headers.get('content-length') || 0);
        let received = 0;
        const writer = fs.createWriteStream(destPath);
        const reader = resp.body.getReader();

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          writer.write(Buffer.from(value));
          received += value.byteLength;
          if (total > 0 && mainWindow && !mainWindow.isDestroyed()) {
            const percent = Math.min(100, Math.round((received / total) * 100));
            mainWindow.webContents.send('gemio:update-progress', { percent });
          }
        }
        await new Promise((resolve, reject) => {
          writer.on('finish', resolve);
          writer.on('error', reject);
          writer.end();
        });

        const openErr = await shell.openPath(destPath);
        if (openErr) {
          return { ok: false, error: `Impossible de lancer l’installateur : ${openErr}` };
        }
        setTimeout(() => app.quit(), 900);
        return { ok: true };
      } catch (err) {
        return { ok: false, error: err && err.message ? err.message : 'Échec du téléchargement' };
      }
    });

    mainWindow = new BrowserWindow({
      width: 1380,
      height: 860,
      minWidth: 940,
      minHeight: 620,
      title: 'Gemio',
      icon: resolveAppIcon(),
      backgroundColor: '#0b0b0e',
      autoHideMenuBar: true,
      show: false,
      webPreferences: {
        preload: path.join(__dirname, 'preload.cjs'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: false,
      },
    });

    mainWindow.setMenuBarVisibility(false);

    // Ouvre tous les liens externes (YouTube, TorBox, AllDebrid, Trakt, TMDB) dans le navigateur système
    mainWindow.webContents.setWindowOpenHandler(({ url: targetUrl }) => {
      if (/^https?:\/\//i.test(targetUrl)) {
        void shell.openExternal(targetUrl);
      }
      return { action: 'deny' };
    });

    mainWindow.once('ready-to-show', () => {
      mainWindow.show();
    });

    mainWindow.on('closed', () => {
      mainWindow = null;
    });

    await mainWindow.loadURL(url);
  });

  app.on('window-all-closed', () => {
    if (mpvController) mpvController.stop(false);
    if (embeddedServer) {
      try {
        embeddedServer.close();
      } catch {
        // Ignorer
      }
    }
    app.quit();
  });

  app.on('before-quit', () => {
    if (mpvController) mpvController.stop(false);
  });
}
