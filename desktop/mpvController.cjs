/**
 * Contrôleur natif MPV (avec IPC JSON temps réel) + lanceur direct VLC 1-clic pour Gemio Desktop.
 * - Mode embarqué (--wid=<HWND>) : surface vidéo pure dans la fenêtre principale Gemio,
 *   zéro uosc/OSD/barre externe, pilotée à 100 % par l'overlay HUD React Liquid Glass.
 * - Mode autonome (fallback si pas de wid) : fenêtre MPV classique avec OSD minimal.
 * - Lit MKV, 4K HDR, HEVC, AC3/EAC3/DTS/TrueHD, audio FR/EN/JP et sous-titres ASS/SRT/PGS.
 * - Remonte position, durée, buffer, état, pistes audio/sous-titres et erreurs en temps réel.
 * - Permet « Épisode suivant » dans la même surface MPV sans recréer le process.
 */
const { spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');

const VOICE_BOOST_FILTER = '@gemio_voice:lavfi=[dynaudnorm=f=150:g=15:p=0.9:m=10:s=12]';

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
      return {
        path: candidate,
        bundled: candidate.includes('mpv') && !candidate.startsWith('C:\\Program Files'),
      };
    }
  }

  const fromPath = findInPath(exe);
  if (fromPath) return { path: fromPath, bundled: false };
  return { path: null, bundled: false };
}

function resolveVlcBinary() {
  if (process.platform === 'win32') {
    const candidates = [
      path.join(process.env.ProgramFiles || 'C:\\Program Files', 'VideoLAN', 'VLC', 'vlc.exe'),
      path.join(
        process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)',
        'VideoLAN',
        'VLC',
        'vlc.exe',
      ),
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

function buildCleanTitle(req) {
  return [req && req.title, req && req.subtitle].filter(Boolean).join(' · ') || 'Gemio';
}

function buildMpvArgs(req, ipcPath) {
  const safeReq = req || {};
  const wid = safeReq.wid !== undefined && safeReq.wid !== null ? String(safeReq.wid).trim() : '';
  const embedded = Boolean(wid);
  const voiceBoostEnabled = safeReq.voiceBoost !== false;
  const startSeconds = Math.max(0, Number(safeReq.startSeconds || 0));
  const cleanTitle = buildCleanTitle(safeReq);

  const args = [];
  if (embedded) {
    args.push(
      `--wid=${wid}`,
      '--force-window=immediate',
      '--keep-open=yes',
      '--no-auto-window-resize',
      '--no-border',
      '--no-window-dragging',
      '--osc=no',
      '--osd-bar=no',
      '--osd-level=0',
      '--input-default-bindings=no',
      '--input-vo-keyboard=no',
      '--cursor-autohide=no',
    );
  } else {
    args.push(
      '--force-window=immediate',
      '--keep-open=no',
      '--osd-level=1',
      '--osd-duration=2600',
      `--title=Gemio — ${cleanTitle}`,
    );
  }

  args.push(
    '--hwdec=auto-safe',
    '--alang=fra,fre,fr,jpn,ja,eng,en',
    '--slang=fra,fre,fr,eng,en',
    '--volume-max=150',
    '--sub-auto=fuzzy',
    '--sub-font-size=44',
    '--cache=yes',
    '--demuxer-max-bytes=150MiB',
    '--demuxer-max-back-bytes=50MiB',
    `--force-media-title=${cleanTitle}`,
    `--input-ipc-server=${ipcPath}`,
  );

  if (voiceBoostEnabled) {
    args.push(
      '--audio-channels=stereo',
      '--audio-normalize-downmix=yes',
      `--af=${VOICE_BOOST_FILTER}`,
    );
  }

  if (startSeconds >= 5) {
    args.push(`--start=${Math.floor(startSeconds)}`);
  }

  if (safeReq.url) {
    args.push(safeReq.url);
  }

  return args;
}

function normalizeTrackList(rawTracks) {
  const audioTracks = [];
  const subtitleTracks = [];
  if (!Array.isArray(rawTracks)) {
    return { audioTracks, subtitleTracks };
  }

  for (const track of rawTracks) {
    if (!track || typeof track !== 'object') continue;
    const type = String(track.type || '');
    if (type !== 'audio' && type !== 'sub') continue;
    const id = Number(track.id);
    if (!Number.isFinite(id)) continue;

    const normalized = {
      id,
      type,
      title: typeof track.title === 'string' && track.title.trim() ? track.title.trim() : null,
      lang: typeof track.lang === 'string' && track.lang.trim() ? track.lang.trim() : null,
      codec: typeof track.codec === 'string' && track.codec.trim() ? track.codec.trim() : null,
      channels:
        typeof track['demux-channel-count'] === 'number' && Number.isFinite(track['demux-channel-count'])
          ? track['demux-channel-count']
          : typeof track['audio-channels'] === 'number' && Number.isFinite(track['audio-channels'])
            ? track['audio-channels']
            : null,
      selected: Boolean(track.selected),
      isDefault: Boolean(track.default),
      forced: Boolean(track.forced),
      external: Boolean(track.external),
    };

    if (type === 'audio') {
      audioTracks.push(normalized);
    } else {
      subtitleTracks.push(normalized);
    }
  }

  return { audioTracks, subtitleTracks };
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

class MpvController {
  constructor(resourcesPath, emitEvent) {
    this.resourcesPath = resourcesPath;
    this.emitEvent = emitEvent;
    this.proc = null;
    this.ipcSocket = null;
    this.ipcPath = null;
    this.seq = 0;
    this.connectTimer = null;
    this.ipcBuffer = '';
    this.resetPlaybackState({ voiceBoostEnabled: true, embedded: false });
  }

  resetPlaybackState({ voiceBoostEnabled = true, embedded = false } = {}) {
    this.embedded = Boolean(embedded);
    this.voiceBoostEnabled = Boolean(voiceBoostEnabled);
    this.positionSec = 0;
    this.durationSec = 0;
    this.bufferedAheadSec = 0;
    this.paused = false;
    this.buffering = true;
    this.volume = 100;
    this.muted = false;
    this.speed = 1;
    this.eofReached = false;
    this.audioTracks = [];
    this.subtitleTracks = [];
    this.activeAudioId = null;
    this.activeSubtitleId = null;
    this.subDelay = 0;
    this.subScale = 1;
  }

  getStateSnapshot() {
    return {
      embedded: this.embedded,
      voiceBoost: this.voiceBoostEnabled,
      positionSec: this.positionSec,
      durationSec: this.durationSec,
      bufferedAheadSec: this.bufferedAheadSec,
      paused: this.paused,
      buffering: this.buffering,
      volume: this.volume,
      muted: this.muted,
      speed: this.speed,
      eofReached: this.eofReached,
      activeAudioId: this.activeAudioId,
      activeSubtitleId: this.activeSubtitleId,
      subDelay: this.subDelay,
      subScale: this.subScale,
      audioTracks: this.audioTracks,
      subtitleTracks: this.subtitleTracks,
    };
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
    const embedded = Boolean(req && req.wid !== undefined && req.wid !== null && String(req.wid).trim());
    const voiceBoostEnabled = req.voiceBoost !== false;
    this.resetPlaybackState({ voiceBoostEnabled, embedded });
    this.positionSec = Math.max(0, Number(req.startSeconds || 0));

    this.ipcPath =
      process.platform === 'win32'
        ? `\\\\.\\pipe\\gemio-mpv-${process.pid}-${runId}`
        : path.join(os.tmpdir(), `gemio-mpv-${process.pid}-${runId}.sock`);

    const cleanTitle = buildCleanTitle(req);
    const args = buildMpvArgs(req, this.ipcPath);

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

      this.connectIpcWithRetry(runId, 0);
      this.emitEvent({
        type: 'started',
        title: cleanTitle,
        embedded: this.embedded,
        voiceBoost: this.voiceBoostEnabled,
      });
      return { ok: true, embedded: this.embedded };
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

    const cleanTitle = buildCleanTitle(req);
    this.positionSec = 0;
    this.durationSec = 0;
    this.bufferedAheadSec = 0;
    this.eofReached = false;
    this.buffering = true;
    this.paused = false;

    this.sendIpcCommand(['set_property', 'force-media-title', cleanTitle]);
    if (!this.embedded) {
      this.sendIpcCommand(['set_property', 'title', `Gemio — ${cleanTitle}`]);
    }
    this.sendIpcCommand(['loadfile', req.url, 'replace']);
    // Indispensable avec --keep-open=yes sinon le nouvel épisode reste en pause après EOF
    this.sendIpcCommand(['set_property', 'pause', false]);
    this.emitEvent({
      type: 'started',
      title: cleanTitle,
      embedded: this.embedded,
      voiceBoost: this.voiceBoostEnabled,
    });
    return { ok: true, embedded: this.embedded };
  }

  connectIpcWithRetry(runId, attempt) {
    if (runId !== this.seq || !this.proc || !this.ipcPath) return;
    if (attempt > 40) return;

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

      const observations = [
        [1, 'time-pos'],
        [2, 'duration'],
        [3, 'pause'],
        [4, 'paused-for-cache'],
        [5, 'volume'],
        [6, 'mute'],
        [7, 'speed'],
        [8, 'track-list'],
        [9, 'eof-reached'],
        [10, 'demuxer-cache-duration'],
        [11, 'aid'],
        [12, 'sid'],
        [13, 'sub-delay'],
        [14, 'sub-scale'],
      ];
      for (const [id, prop] of observations) {
        this.sendIpcCommand(['observe_property', id, prop]);
      }

      this.emitEvent({ type: 'state', ...this.getStateSnapshot() });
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
          this.connectIpcWithRetry(runId, attempt + 1);
        }, 120);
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
      const name = msg.name;
      const data = msg.data;

      if (name === 'time-pos' && typeof data === 'number' && Number.isFinite(data)) {
        this.positionSec = Math.max(0, data);
        this.emitEvent({
          type: 'progress',
          positionSec: this.positionSec,
          durationSec: this.durationSec,
          bufferedAheadSec: this.bufferedAheadSec,
        });
      } else if (name === 'duration' && typeof data === 'number' && Number.isFinite(data)) {
        this.durationSec = Math.max(0, data);
        this.buffering = false;
        this.emitEvent({
          type: 'progress',
          positionSec: this.positionSec,
          durationSec: this.durationSec,
          bufferedAheadSec: this.bufferedAheadSec,
        });
      } else if (
        name === 'demuxer-cache-duration' &&
        typeof data === 'number' &&
        Number.isFinite(data)
      ) {
        this.bufferedAheadSec = Math.max(0, data);
        this.emitEvent({
          type: 'progress',
          positionSec: this.positionSec,
          durationSec: this.durationSec,
          bufferedAheadSec: this.bufferedAheadSec,
        });
      } else if (name === 'pause' && typeof data === 'boolean') {
        this.paused = data;
        this.emitEvent({ type: 'state', paused: this.paused });
      } else if (name === 'paused-for-cache' && typeof data === 'boolean') {
        this.buffering = data;
        this.emitEvent({ type: 'state', buffering: this.buffering });
      } else if (name === 'volume' && typeof data === 'number' && Number.isFinite(data)) {
        this.volume = data;
        this.emitEvent({ type: 'state', volume: this.volume });
      } else if (name === 'mute' && typeof data === 'boolean') {
        this.muted = data;
        this.emitEvent({ type: 'state', muted: this.muted });
      } else if (name === 'speed' && typeof data === 'number' && Number.isFinite(data)) {
        this.speed = data;
        this.emitEvent({ type: 'state', speed: this.speed });
      } else if (name === 'eof-reached' && typeof data === 'boolean') {
        this.eofReached = data;
        this.emitEvent({ type: 'state', eofReached: this.eofReached });
      } else if (name === 'aid') {
        this.activeAudioId =
          data === false || data === 'no' || data === null || data === undefined
            ? null
            : Number.isFinite(Number(data))
              ? Number(data)
              : null;
        this.emitEvent({ type: 'state', activeAudioId: this.activeAudioId });
      } else if (name === 'sid') {
        this.activeSubtitleId =
          data === false || data === 'no' || data === null || data === undefined
            ? null
            : Number.isFinite(Number(data))
              ? Number(data)
              : null;
        this.emitEvent({ type: 'state', activeSubtitleId: this.activeSubtitleId });
      } else if (name === 'sub-delay' && typeof data === 'number' && Number.isFinite(data)) {
        this.subDelay = Number(data.toFixed(2));
        this.emitEvent({ type: 'state', subDelay: this.subDelay });
      } else if (name === 'sub-scale' && typeof data === 'number' && Number.isFinite(data)) {
        this.subScale = Number(data.toFixed(2));
        this.emitEvent({ type: 'state', subScale: this.subScale });
      } else if (name === 'track-list') {
        const { audioTracks, subtitleTracks } = normalizeTrackList(data);
        this.audioTracks = audioTracks;
        this.subtitleTracks = subtitleTracks;
        this.emitEvent({
          type: 'tracks',
          audioTracks,
          subtitleTracks,
        });
      }
    } else if (msg.event === 'file-loaded') {
      this.buffering = false;
      this.eofReached = false;
      this.emitEvent({ type: 'state', buffering: false, eofReached: false });
    } else if (msg.event === 'end-file') {
      const reason = String(msg.reason || 'eof');
      if (reason === 'error') {
        const detail = msg.file_error ? ` (${msg.file_error})` : '';
        this.emitEvent({
          type: 'error',
          message: `Impossible de lire ce flux dans MPV${detail}. Essayez VLC en un clic.`,
        });
      } else if (reason === 'eof') {
        this.eofReached = true;
        this.emitEvent({ type: 'ended', reason: 'eof' });
      }
    } else if (msg.event === 'client-message' && Array.isArray(msg.args)) {
      if (msg.args[0] === 'gemio-next-episode') {
        this.emitEvent({ type: 'next-requested' });
      }
    }
  }

  executeCommand(cmd) {
    if (!cmd || typeof cmd !== 'object') {
      return { ok: false, error: 'Commande invalide' };
    }
    switch (cmd.type) {
      case 'toggle-pause':
        this.sendIpcCommand(['cycle', 'pause']);
        return { ok: true };
      case 'set-pause':
        this.sendIpcCommand(['set_property', 'pause', Boolean(cmd.paused)]);
        return { ok: true };
      case 'seek': {
        const seconds = Number(cmd.seconds);
        if (!Number.isFinite(seconds)) return { ok: false, error: 'Temps invalide' };
        const mode = cmd.mode === 'relative' ? 'relative' : 'absolute';
        this.sendIpcCommand(['seek', seconds, mode]);
        return { ok: true };
      }
      case 'set-volume': {
        const vol = Number(cmd.volume);
        if (!Number.isFinite(vol)) return { ok: false, error: 'Volume invalide' };
        const clamped = clamp(Math.round(vol), 0, 150);
        this.volume = clamped;
        this.sendIpcCommand(['set_property', 'volume', clamped]);
        if (clamped > 0 && this.muted) {
          this.muted = false;
          this.sendIpcCommand(['set_property', 'mute', false]);
        }
        return { ok: true };
      }
      case 'toggle-mute':
        this.sendIpcCommand(['cycle', 'mute']);
        return { ok: true };
      case 'set-speed': {
        const speed = Number(cmd.speed);
        if (!Number.isFinite(speed)) return { ok: false, error: 'Vitesse invalide' };
        const clamped = clamp(Number(speed.toFixed(2)), 0.5, 2.0);
        this.speed = clamped;
        this.sendIpcCommand(['set_property', 'speed', clamped]);
        return { ok: true };
      }
      case 'set-audio-track': {
        if (cmd.id === 'no') {
          this.sendIpcCommand(['set_property', 'aid', 'no']);
        } else {
          const id = Number(cmd.id);
          if (!Number.isFinite(id)) return { ok: false, error: 'Piste audio invalide' };
          this.sendIpcCommand(['set_property', 'aid', id]);
        }
        return { ok: true };
      }
      case 'set-subtitle-track': {
        if (cmd.id === 'no') {
          this.sendIpcCommand(['set_property', 'sid', 'no']);
        } else {
          const id = Number(cmd.id);
          if (!Number.isFinite(id)) return { ok: false, error: 'Piste sous-titres invalide' };
          this.sendIpcCommand(['set_property', 'sid', id]);
        }
        return { ok: true };
      }
      case 'set-subtitle-delay': {
        if (typeof cmd.delta === 'number' && Number.isFinite(cmd.delta)) {
          this.sendIpcCommand(['add', 'sub-delay', cmd.delta]);
          return { ok: true };
        }
        if (typeof cmd.value === 'number' && Number.isFinite(cmd.value)) {
          this.sendIpcCommand(['set_property', 'sub-delay', cmd.value]);
          return { ok: true };
        }
        return { ok: false, error: 'Décalage sous-titres invalide' };
      }
      case 'set-subtitle-scale': {
        const scale = Number(cmd.scale);
        if (!Number.isFinite(scale)) return { ok: false, error: 'Taille sous-titres invalide' };
        const clamped = clamp(Number(scale.toFixed(2)), 0.6, 1.8);
        this.subScale = clamped;
        this.sendIpcCommand(['set_property', 'sub-scale', clamped]);
        return { ok: true };
      }
      case 'set-voice-boost': {
        const enabled = Boolean(cmd.enabled);
        this.voiceBoostEnabled = enabled;
        if (enabled) {
          this.sendIpcCommand(['set_property', 'audio-channels', 'stereo']);
          this.sendIpcCommand(['set_property', 'audio-normalize-downmix', true]);
          this.sendIpcCommand(['af', 'set', VOICE_BOOST_FILTER]);
        } else {
          this.sendIpcCommand(['af', 'clr', '']);
          this.sendIpcCommand(['set_property', 'audio-channels', 'auto-safe']);
        }
        this.emitEvent({ type: 'state', voiceBoost: this.voiceBoostEnabled });
        return { ok: true };
      }
      default:
        return { ok: false, error: `Commande MPV inconnue : ${String(cmd.type)}` };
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

module.exports = {
  MpvController,
  VOICE_BOOST_FILTER,
  buildMpvArgs,
  normalizeTrackList,
  resolveMpvBinary,
  resolveVlcBinary,
};
