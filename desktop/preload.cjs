const { contextBridge, ipcRenderer } = require('electron');
const pkg = require('./package.json');

contextBridge.exposeInMainWorld('gemioDesktop', {
  isDesktop: true,
  platform: process.platform,
  appVersion: pkg.version,
  getCapabilities: () => ipcRenderer.invoke('gemio:capabilities'),
  playWithMpv: (req) => ipcRenderer.invoke('gemio:mpv-play', req),
  loadNextInMpv: (req) => ipcRenderer.invoke('gemio:mpv-next', req),
  stopMpv: () => ipcRenderer.invoke('gemio:mpv-stop'),
  sendMpvCommand: (cmd) => ipcRenderer.invoke('gemio:mpv-command', cmd),
  getHudSession: () => ipcRenderer.invoke('gemio:hud-get-session'),
  syncHudSession: (patch) => ipcRenderer.invoke('gemio:hud-sync-session', patch),
  togglePlayerFullscreen: () => ipcRenderer.invoke('gemio:player-toggle-fullscreen'),
  setPlayerFullscreen: (enabled) => ipcRenderer.invoke('gemio:player-set-fullscreen', enabled),
  requestNextEpisode: () => ipcRenderer.invoke('gemio:player-request-next'),
  requestSwitchToVlc: () => ipcRenderer.invoke('gemio:player-switch-vlc'),
  playWithVlc: (req) => ipcRenderer.invoke('gemio:vlc-play', req),
  downloadAndInstallUpdate: (req) => ipcRenderer.invoke('gemio:download-update', req),
  onUpdateProgress: (listener) => {
    const wrapped = (_event, payload) => {
      try {
        listener(payload);
      } catch {
        // Ignorer
      }
    };
    ipcRenderer.on('gemio:update-progress', wrapped);
    return () => ipcRenderer.removeListener('gemio:update-progress', wrapped);
  },
  onMpvEvent: (listener) => {
    const wrapped = (_event, payload) => {
      try {
        listener(payload);
      } catch {
        // Ignorer les erreurs du listener UI
      }
    };
    ipcRenderer.on('gemio:mpv-event', wrapped);
    return () => ipcRenderer.removeListener('gemio:mpv-event', wrapped);
  },
  onHudSession: (listener) => {
    const wrapped = (_event, payload) => {
      try {
        listener(payload);
      } catch {
        // Ignorer les erreurs du listener HUD
      }
    };
    ipcRenderer.on('gemio:hud-session', wrapped);
    return () => ipcRenderer.removeListener('gemio:hud-session', wrapped);
  },
});
