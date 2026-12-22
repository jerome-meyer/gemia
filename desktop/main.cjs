const { app, BrowserWindow, ipcMain, shell } = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { startEmbeddedServer } = require('./proxyServer.cjs');
const { MpvController } = require('./mpvController.cjs');

let mainWindow = null;
let hudWindow = null;
let embeddedServer = null;
let mpvController = null;
let playerActive = false;
let appIsQuitting = false;
let currentHudSession = null;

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

function getNativeWid(win) {
  if (!win || win.isDestroyed()) return null;
  try {
    const buf = win.getNativeWindowHandle();
    if (!buf || buf.length === 0) return null;
    if (process.platform === 'win32') {
      return buf.length >= 8 ? buf.readBigUInt64LE(0).toString() : buf.readUInt32LE(0).toString();
    }
    if (process.platform === 'linux') {
      return buf.readUInt32LE(0).toString();
    }
  } catch {
    // Fallback autonome sur plateformes non supportées
  }
  return null;
}

function broadcastToWindows(channel, payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, payload);
  }
  if (hudWindow && !hudWindow.isDestroyed()) {
    hudWindow.webContents.send(channel, payload);
  }
}

function syncHudBounds() {
  if (
    !playerActive ||
    !mainWindow ||
    mainWindow.isDestroyed() ||
    !hudWindow ||
    hudWindow.isDestroyed() ||
    mainWindow.isMinimized()
  ) {
    return;
  }
  try {
    const bounds = mainWindow.getContentBounds();
    if (bounds.width > 0 && bounds.height > 0) {
      hudWindow.setBounds(bounds, false);
    }
  } catch {
    // Ignorer lors d'une fermeture/transition rapide
  }
}

function isFullscreenActive() {
  return Boolean(mainWindow && !mainWindow.isDestroyed() && mainWindow.isFullScreen());
}

function buildHudSessionFromReq(req) {
  return {
    title: String((req && req.title) || 'Gemio'),
    subtitle: req && req.subtitle ? String(req.subtitle) : null,
    sourceBadge: req && req.sourceBadge ? String(req.sourceBadge) : null,
    nextEpisodeLabel: req && req.nextEpisodeLabel ? String(req.nextEpisodeLabel) : null,
    voiceBoost: req ? req.voiceBoost !== false : true,
    resolvingNextEpisode: false,
    statusMessage: null,
    errorMessage: null,
    fullscreen: isFullscreenActive(),
  };
}

function exitPlayerSession(emitClosed = true) {
  playerActive = false;
  currentHudSession = null;

  if (mainWindow && !mainWindow.isDestroyed() && mainWindow.isFullScreen()) {
    mainWindow.setFullScreen(false);
  }
  if (hudWindow && !hudWindow.isDestroyed()) {
    hudWindow.hide();
    hudWindow.webContents.send('gemio:hud-session', null);
  }
  if (mpvController) {
    mpvController.stop(emitClosed);
  }
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.focus();
  }
}

function createHudWindow(baseUrl) {
  hudWindow = new BrowserWindow({
    parent: mainWindow,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  hudWindow.webContents.setWindowOpenHandler(({ url: targetUrl }) => {
    if (/^https?:\/\//i.test(targetUrl)) {
      void shell.openExternal(targetUrl);
    }
    return { action: 'deny' };
  });

  hudWindow.on('close', (event) => {
    if (!appIsQuitting && mainWindow && !mainWindow.isDestroyed()) {
      event.preventDefault();
      exitPlayerSession(true);
    }
  });

  hudWindow.on('closed', () => {
    hudWindow = null;
  });

  const sep = baseUrl.includes('?') ? '&' : '?';
  void hudWindow.loadURL(`${baseUrl}${sep}playerHud=1`);
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
      if (playerActive && hudWindow && !hudWindow.isDestroyed()) {
        syncHudBounds();
        hudWindow.show();
        hudWindow.focus();
      }
    }
  });

  app.whenReady().then(async () => {
    const distDir = resolveWebDistDir();
    const { server, url } = await startEmbeddedServer(distDir);
    embeddedServer = server;

    mpvController = new MpvController(process.resourcesPath, (payload) => {
      if (payload && payload.type === 'closed') {
        playerActive = false;
        currentHudSession = null;
        if (mainWindow && !mainWindow.isDestroyed() && mainWindow.isFullScreen()) {
          mainWindow.setFullScreen(false);
        }
        if (hudWindow && !hudWindow.isDestroyed()) {
          hudWindow.hide();
          hudWindow.webContents.send('gemio:hud-session', null);
        }
      } else if (payload && payload.type === 'state' && typeof payload.voiceBoost === 'boolean') {
        if (currentHudSession) {
          currentHudSession = { ...currentHudSession, voiceBoost: payload.voiceBoost };
        }
      }
      broadcastToWindows('gemio:mpv-event', payload);
    });

    ipcMain.handle('gemio:capabilities', () => mpvController.getCapabilities());

    ipcMain.handle('gemio:mpv-play', async (_ev, req) => {
      const wid = getNativeWid(mainWindow);
      const res = await mpvController.play({ ...(req || {}), wid });
      if (res.ok && res.embedded) {
        playerActive = true;
        currentHudSession = buildHudSessionFromReq(req);
        if (hudWindow && !hudWindow.isDestroyed()) {
          syncHudBounds();
          hudWindow.webContents.send('gemio:hud-session', currentHudSession);
          hudWindow.show();
          hudWindow.focus();
        }
      }
      return res;
    });

    ipcMain.handle('gemio:mpv-next', async (_ev, req) => {
      if (playerActive) {
        currentHudSession = {
          ...(currentHudSession || buildHudSessionFromReq(req)),
          ...buildHudSessionFromReq(req),
          voiceBoost:
            req && typeof req.voiceBoost === 'boolean'
              ? req.voiceBoost
              : currentHudSession
                ? currentHudSession.voiceBoost
                : true,
        };
        if (hudWindow && !hudWindow.isDestroyed()) {
          hudWindow.webContents.send('gemio:hud-session', currentHudSession);
        }
      }
      return mpvController.loadNext(req);
    });

    ipcMain.handle('gemio:mpv-stop', () => {
      exitPlayerSession(true);
      return { ok: true };
    });

    ipcMain.handle('gemio:mpv-command', (_ev, cmd) => mpvController.executeCommand(cmd));

    ipcMain.handle('gemio:hud-get-session', () => ({
      session: currentHudSession,
      state: mpvController.getStateSnapshot(),
      fullscreen: isFullscreenActive(),
    }));

    ipcMain.handle('gemio:hud-sync-session', (_ev, patch) => {
      if (!playerActive || !currentHudSession || !patch || typeof patch !== 'object') {
        return { ok: false };
      }
      currentHudSession = {
        ...currentHudSession,
        ...patch,
        fullscreen: isFullscreenActive(),
      };
      if (hudWindow && !hudWindow.isDestroyed()) {
        hudWindow.webContents.send('gemio:hud-session', currentHudSession);
      }
      return { ok: true };
    });

    ipcMain.handle('gemio:player-toggle-fullscreen', () => {
      if (!mainWindow || mainWindow.isDestroyed()) {
        return { ok: false, fullscreen: false };
      }
      const next = !mainWindow.isFullScreen();
      mainWindow.setFullScreen(next);
      syncHudBounds();
      setTimeout(syncHudBounds, 80);
      return { ok: true, fullscreen: next };
    });

    ipcMain.handle('gemio:player-set-fullscreen', (_ev, enabled) => {
      if (!mainWindow || mainWindow.isDestroyed()) {
        return { ok: false, fullscreen: false };
      }
      const next = Boolean(enabled);
      mainWindow.setFullScreen(next);
      syncHudBounds();
      setTimeout(syncHudBounds, 80);
      return { ok: true, fullscreen: next };
    });

    ipcMain.handle('gemio:player-request-next', () => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('gemio:mpv-event', { type: 'next-requested' });
      }
      return { ok: true };
    });

    ipcMain.handle('gemio:player-switch-vlc', () => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('gemio:mpv-event', { type: 'switch-vlc-requested' });
      }
      return { ok: true };
    });

    ipcMain.handle('gemio:vlc-play', (_ev, req) => mpvController.playWithVlc(req));

    ipcMain.handle('gemio:download-update', async (_ev, req) => {
      try {
        const targetUrl = String(req && req.url ? req.url : '');
        const rawName = String(req && req.fileName ? req.fileName : 'Gemio-Setup.exe');
        if (
          !/^https:\/\/github\.com\/jerome-meyer\/gemia\//i.test(targetUrl) &&
          !/^https:\/\/objects\.githubusercontent\.com\//i.test(targetUrl)
        ) {
          return { ok: false, error: 'URL de mise à jour non autorisée' };
        }
        const safeName = path.basename(rawName).replace(/[^a-zA-Z0-9._-]/g, '_');
        const destPath = path.join(os.tmpdir(), safeName);

        const resp = await fetch(targetUrl, { redirect: 'follow' });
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

    mainWindow.webContents.setWindowOpenHandler(({ url: targetUrl }) => {
      if (/^https?:\/\//i.test(targetUrl)) {
        void shell.openExternal(targetUrl);
      }
      return { action: 'deny' };
    });

    const syncWithDelay = () => {
      syncHudBounds();
      setTimeout(syncHudBounds, 80);
    };

    mainWindow.on('move', syncHudBounds);
    mainWindow.on('moved', syncHudBounds);
    mainWindow.on('resize', syncHudBounds);
    mainWindow.on('resized', syncHudBounds);
    mainWindow.on('maximize', syncWithDelay);
    mainWindow.on('unmaximize', syncWithDelay);
    mainWindow.on('enter-full-screen', () => {
      if (currentHudSession) {
        currentHudSession = { ...currentHudSession, fullscreen: true };
      }
      syncWithDelay();
      broadcastToWindows('gemio:mpv-event', { type: 'fullscreen-change', fullscreen: true });
    });
    mainWindow.on('leave-full-screen', () => {
      if (currentHudSession) {
        currentHudSession = { ...currentHudSession, fullscreen: false };
      }
      syncWithDelay();
      broadcastToWindows('gemio:mpv-event', { type: 'fullscreen-change', fullscreen: false });
    });
    mainWindow.on('minimize', () => {
      if (playerActive && hudWindow && !hudWindow.isDestroyed()) {
        hudWindow.hide();
      }
    });
    mainWindow.on('restore', () => {
      if (playerActive && hudWindow && !hudWindow.isDestroyed()) {
        syncHudBounds();
        hudWindow.show();
      }
    });

    mainWindow.once('ready-to-show', () => {
      mainWindow.show();
    });

    mainWindow.on('closed', () => {
      appIsQuitting = true;
      mainWindow = null;
      if (hudWindow && !hudWindow.isDestroyed()) {
        hudWindow.destroy();
        hudWindow = null;
      }
    });

    await mainWindow.loadURL(url);
    createHudWindow(url);
  });

  app.on('window-all-closed', () => {
    appIsQuitting = true;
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
    appIsQuitting = true;
    if (mpvController) mpvController.stop(false);
  });
}
