/**
 * Contrôleur natif MPV (avec IPC JSON temps réel) + lanceur direct VLC 1-clic pour Gemio Desktop.
 * - Utilise en priorité le mpv.exe embarqué dans l'app Windows (resources/mpv/mpv.exe)
 * - Lit MKV, 4K HDR, HEVC, AC3/EAC3/DTS/TrueHD, audio FR/EN/JP et sous-titres ASS/SRT/PGS
 * - Remonte time-pos & duration en temps réel via Named Pipe Windows (ou socket Unix) pour la reprise auto
 * - Permet « Épisode suivant » dans la même fenêtre MPV (bouton UI ou touche Shift+N dans MPV)
 * - Secours VLC en 1 clic direct sans jamais télécharger de fichier .m3u.
 */
const { spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');

function isHttpStreamUrl(raw) {
  try {
    const u = new URL(String(raw || ''));
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

function findInPath(exeName) {
  const cmd = process.platform === 'win32' ? 'where' : 'which';
  try {
    const res = spawnSync(cmd, [exeName], { encoding: 'utf8', windowsHide: true });
    if (res.status === 0 && res.stdout) {
      const first = res.stdout.split(/\r?\n/).map((s) => s.trim()).find(Boolean);
      if (first && fs.existsSync(first)) return first;
    }
  } catch {
    // Ignorer
  }
  return null;
}

function resolveMpvBinary(resourcesPath) {
  const isWin = process.platform === 'win32';
  const exe = isWin ? 'mpv.exe' : 'mpv';
  const candidates = [
    resourcesPath ? path.join(resourcesPath, 'mpv', exe) : null,
    path.join(__dirname, 'resources', 'mpv', exe),
    ...(isWin
      ? [
          path.join(process.env.ProgramFiles || 'C:\\Program Files', 'mpv', 'mpv.exe'),
          path.join(process.env.LOCALAPPDATA || '', 'Programs', 'mpv', 'mpv.exe'),
        ]
      : []),
  ].filter(Boolean);

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return { path: candidate, bundled: candidate.includes('mpv') && !candidate.startsWith('C:\\Program Files') };
    }
  }

  const fromPath = findInPath(exe);
  if (fromPath) return { path: fromPath, bundled: false };
  return { path: null, bundled: false };
}

function resolveMpvConfigDir(resourcesPath) {
  const candidates = [
    resourcesPath ? path.join(resourcesPath, 'mpv-config') : null,
    path.join(__dirname, 'mpv-config'),
  ].filter(Boolean);

  for (const dir of candidates) {
    if (fs.existsSync(dir)) {
      return dir;
    }
  }
  return null;
}

function resolveVlcBinary() {
  if (process.platform === 'win32') {
    const candidates = [
      path.join(process.env.ProgramFiles || 'C:\\Program Files', 'VideoLAN', 'VLC', 'vlc.exe'),
      path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'VideoLAN', 'VLC', 'vlc.exe'),
    ];
    for (const c of candidates) {
      if (fs.existsSync(c)) return c;
    }
    return findInPath('vlc.exe');
  }
  if (process.platform === 'darwin') {
    const macVlc = '/Applications/VLC.app/Contents/MacOS/VLC';
    if (fs.existsSync(macVlc)) return macVlc;
  }
  return findInPath('vlc');
}

class MpvController {
  constructor(resourcesPath, emitEvent) {
    this.resourcesPath = resourcesPath;
    this.emitEvent = emitEvent;
    this.proc = null;
    this.ipcSocket = null;
    this.ipcPath = null;
    this.inputConfPath = null;
    this.seq = 0;
    this.positionSec = 0;
    this.durationSec = 0;
    this.connectTimer = null;
    this.ipcBuffer = '';
  }

  getCapabilities() {
    const mpv = resolveMpvBinary(this.resourcesPath);
    const vlc = resolveVlcBinary();
    return {
      hasBundledMpv: Boolean(mpv.path),
      hasVlc: Boolean(vlc),
      mpvPath: mpv.path,
      vlcPath: vlc,
      platform: process.platform,
    };
  }

  async play(req) {
    if (!isHttpStreamUrl(req && req.url)) {
      return { ok: false, error: 'URL de flux invalide' };
    }

    const mpv = resolveMpvBinary(this.resourcesPath);
    if (!mpv.path) {
      return {
        ok: false,
        error: 'MPV introuvable. Utilisez la version complète Gemio Windows ou cliquez sur VLC.',
      };
    }

    this.stop(false);

    const runId = ++this.seq;
    this.positionSec = Math.max(0, Number(req.startSeconds || 0));
    this.durationSec = 0;
    this.ipcPath =
      process.platform === 'win32'
        ? `\\\\.\\pipe\\gemio-mpv-${process.pid}-${runId}`
        : path.join(os.tmpdir(), `gemio-mpv-${process.pid}-${runId}.sock`);

    // Crée un input.conf temporaire pour les raccourcis Gemio (Épisode suivant, Voix claires, menus Audio/Sous-titres)
    this.inputConfPath = path.join(os.tmpdir(), `gemio-mpv-input-${process.pid}-${runId}.conf`);
    try {
      fs.writeFileSync(
        this.inputConfPath,
        [
          'N script-message gemio-next-episode',
          'Shift+n script-message gemio-next-episode',
          'v script-message gemio-toggle-voice',
          'V script-message gemio-toggle-voice',
          'a script-binding uosc/audio',
          's script-binding uosc/subtitles',
          'mbtn_right script-binding uosc/menu',
          '',
        ].join('\n'),
        'utf8',
      );
    } catch {
      this.inputConfPath = null;
    }

    const configDir = resolveMpvConfigDir(this.resourcesPath);
    const hasUosc = Boolean(
      configDir && fs.existsSync(path.join(configDir, 'scripts', 'uosc', 'main.lua')),
    );
    const voiceBoostEnabled = req.voiceBoost !== false;

    const cleanTitle = [req.title, req.subtitle].filter(Boolean).join(' · ') || 'Gemio';
    const args = [
      '--force-window=immediate',
      '--keep-open=no',
      '--hwdec=auto-safe',
      '--alang=fra,fre,fr,jpn,ja,eng,en',
      '--slang=fra,fre,fr,eng,en',
      '--volume-max=200',
      '--sub-auto=fuzzy',
      '--sub-font-size=44',
      '--osd-level=1',
      '--osd-duration=2600',
      `--force-media-title=${cleanTitle}`,
      `--title=Gemio — ${cleanTitle}`,
      `--input-ipc-server=${this.ipcPath}`,
    ];

    if (configDir) {
      args.push(`--config-dir=${configDir}`);
    }
    if (hasUosc) {
      args.push('--osc=no', '--osd-bar=no');
    }
    if (voiceBoostEnabled) {
      args.push(
        '--audio-channels=stereo',
        '--audio-normalize-downmix=yes',
        '--af=@gemio_voice:lavfi=[dynaudnorm=f=150:g=15:p=0.9:m=10:s=12]',
      );
    }

    if (this.inputConfPath) {
      args.push(`--input-conf=${this.inputConfPath}`);
    }
    if (this.positionSec >= 5) {
      args.push(`--start=${Math.floor(this.positionSec)}`);
    }
    args.push(req.url);

    try {
      const child = spawn(mpv.path, args, {
        detached: false,
        stdio: 'ignore',
        windowsHide: false,
      });
      this.proc = child;

      child.on('error', (err) => {
        if (this.proc !== child) return;
        this.emitEvent({ type: 'error', message: `Erreur MPV : ${err.message}` });
        this.cleanupProcessResources();
      });

      child.on('exit', () => {
        if (this.proc !== child) return;
        this.cleanupProcessResources();
        this.emitEvent({ type: 'closed' });
      });

      this.connectIpcWithRetry(runId, 0, req.nextEpisodeLabel || null);
      this.emitEvent({ type: 'started', title: cleanTitle });
      return { ok: true };
    } catch (err) {
      this.cleanupProcessResources();
      return { ok: false, error: err && err.message ? err.message : 'Échec lancement MPV' };
    }
  }

  async loadNext(req) {
    if (!isHttpStreamUrl(req && req.url)) {
      return { ok: false, error: 'URL de flux invalide' };
    }
    if (!this.proc || !this.ipcSocket || this.ipcSocket.destroyed) {
      return this.play(req);
    }

    const cleanTitle = [req.title, req.subtitle].filter(Boolean).join(' · ') || 'Gemio';
    this.positionSec = 0;
    this.durationSec = 0;

    this.sendIpcCommand(['set_property', 'force-media-title', cleanTitle]);
    this.sendIpcCommand(['set_property', 'title', `Gemio — ${cleanTitle}`]);
    this.sendIpcCommand(['loadfile', req.url, 'replace']);
    this.sendIpcCommand(['show-text', `Lecture : ${cleanTitle}`, 3200]);
    this.emitEvent({ type: 'started', title: cleanTitle });
    return { ok: true };
  }

  connectIpcWithRetry(runId, attempt, nextEpisodeLabel) {
    if (runId !== this.seq || !this.proc || !this.ipcPath) return;
    if (attempt > 35) return;

    const socket = net.createConnection(this.ipcPath);
    let connected = false;

    socket.once('connect', () => {
      if (runId !== this.seq) {
        socket.destroy();
        return;
      }
      connected = true;
      this.ipcSocket = socket;
      this.ipcBuffer = '';
      this.sendIpcCommand(['observe_property', 1, 'time-pos']);
      this.sendIpcCommand(['observe_property', 2, 'duration']);
      if (nextEpisodeLabel) {
        this.sendIpcCommand([
          'show-text',
          `Astuce : Shift+N pour passer à ${nextEpisodeLabel}`,
          3200,
        ]);
      }
    });

    socket.on('data', (chunk) => {
      if (runId !== this.seq) return;
      this.ipcBuffer += chunk.toString('utf8');
      let nl = this.ipcBuffer.indexOf('\n');
      while (nl !== -1) {
        const line = this.ipcBuffer.slice(0, nl).trim();
        this.ipcBuffer = this.ipcBuffer.slice(nl + 1);
        if (line) this.handleIpcLine(line);
        nl = this.ipcBuffer.indexOf('\n');
      }
    });

    socket.on('error', () => {
      socket.destroy();
      if (!connected && runId === this.seq && this.proc) {
        this.connectTimer = setTimeout(() => {
          this.connectIpcWithRetry(runId, attempt + 1, nextEpisodeLabel);
        }, 140);
      }
    });
  }

  handleIpcLine(line) {
    let msg;
    try {
      msg = JSON.parse(line);
    } catch {
      return;
    }

    if (msg.event === 'property-change') {
      if (msg.name === 'time-pos' && typeof msg.data === 'number' && Number.isFinite(msg.data)) {
        this.positionSec = msg.data;
        this.emitEvent({
          type: 'progress',
          positionSec: this.positionSec,
          durationSec: this.durationSec,
        });
      } else if (
        msg.name === 'duration' &&
        typeof msg.data === 'number' &&
        Number.isFinite(msg.data)
      ) {
        this.durationSec = msg.data;
        this.emitEvent({
          type: 'progress',
          positionSec: this.positionSec,
          durationSec: this.durationSec,
        });
      }
    } else if (msg.event === 'end-file') {
      this.emitEvent({ type: 'ended', reason: String(msg.reason || 'eof') });
    } else if (msg.event === 'client-message' && Array.isArray(msg.args)) {
      if (msg.args[0] === 'gemio-next-episode') {
        this.emitEvent({ type: 'next-requested' });
      }
    }
  }

  sendIpcCommand(command) {
    if (!this.ipcSocket || this.ipcSocket.destroyed) return;
    try {
      this.ipcSocket.write(`${JSON.stringify({ command })}\n`);
    } catch {
      // Ignorer si la pipe se ferme
    }
  }

  stop(emitClosed = true) {
    this.seq += 1;
    if (this.connectTimer) {
      clearTimeout(this.connectTimer);
      this.connectTimer = null;
    }
    if (this.ipcSocket && !this.ipcSocket.destroyed) {
      this.sendIpcCommand(['quit']);
      this.ipcSocket.destroy();
    }
    const child = this.proc;
    this.proc = null;
    if (child && !child.killed) {
      try {
        child.kill();
      } catch {
        // Ignorer
      }
    }
    this.cleanupProcessResources();
    if (emitClosed) {
      this.emitEvent({ type: 'closed' });
    }
  }

  cleanupProcessResources() {
    if (this.connectTimer) {
      clearTimeout(this.connectTimer);
      this.connectTimer = null;
    }
    if (this.ipcSocket && !this.ipcSocket.destroyed) {
      this.ipcSocket.destroy();
    }
    this.ipcSocket = null;
    this.proc = null;

    if (this.ipcPath && process.platform !== 'win32') {
      try {
        fs.unlinkSync(this.ipcPath);
      } catch {
        // Ignorer
      }
    }
    this.ipcPath = null;

    if (this.inputConfPath) {
      try {
        fs.unlinkSync(this.inputConfPath);
      } catch {
        // Ignorer
      }
      this.inputConfPath = null;
    }
  }

  playWithVlc(req) {
    if (!isHttpStreamUrl(req && req.url)) {
      return { ok: false, error: 'URL de flux invalide' };
    }
    const vlcPath = resolveVlcBinary();
    if (!vlcPath) {
      return {
        ok: false,
        error: 'VLC introuvable sur ce PC. Installez VLC ou utilisez le lecteur MPV intégré.',
      };
    }

    try {
      const args = [req.url];
      if (req.title) {
        args.push(`--meta-title=${req.title}`);
      }
      const child = spawn(vlcPath, args, {
        detached: true,
        stdio: 'ignore',
        windowsHide: false,
      });
      child.unref();
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : 'Échec lancement VLC' };
    }
  }
}

module.exports = { MpvController, resolveMpvBinary, resolveVlcBinary };
