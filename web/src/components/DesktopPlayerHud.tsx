import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  AudioLines,
  Check,
  ExternalLink,
  Loader2,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  SkipForward,
  Subtitles,
  Volume1,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  getDesktopBridge,
  type DesktopHudSession,
  type DesktopMediaTrack,
  type DesktopMpvCommand,
} from '../engine/desktopBridge.ts';
import {
  formatPlayerClock,
  formatRemainingClock,
  formatTrackDisplayTitle,
  isNearEpisodeEnd,
} from '../engine/desktopPlayerHelpers.ts';

const SPEED_OPTIONS = [0.75, 1, 1.25, 1.5, 2];
const SUB_SCALE_OPTIONS = [
  { label: 'Petit', value: 0.85 },
  { label: 'Normal', value: 1 },
  { label: 'Grand', value: 1.25 },
];
const HUD_HIDE_DELAY_MS = 3200;

export function DesktopPlayerHud() {
  const bridge = useMemo(() => getDesktopBridge(), []);

  const [session, setSession] = useState<DesktopHudSession | null>(null);
  const [positionSec, setPositionSec] = useState(0);
  const [durationSec, setDurationSec] = useState(0);
  const [bufferedAheadSec, setBufferedAheadSec] = useState(0);
  const [paused, setPaused] = useState(false);
  const [buffering, setBuffering] = useState(true);
  const [volume, setVolume] = useState(100);
  const [muted, setMuted] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [voiceBoost, setVoiceBoost] = useState(true);
  const [eofReached, setEofReached] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [audioTracks, setAudioTracks] = useState<DesktopMediaTrack[]>([]);
  const [subtitleTracks, setSubtitleTracks] = useState<DesktopMediaTrack[]>([]);
  const [activeAudioId, setActiveAudioId] = useState<number | null>(null);
  const [activeSubtitleId, setActiveSubtitleId] = useState<number | null>(null);
  const [subDelay, setSubDelay] = useState(0);
  const [subScale, setSubScale] = useState(1);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [controlsVisible, setControlsVisible] = useState(true);
  const [tracksOpen, setTracksOpen] = useState(false);
  const [speedOpen, setSpeedOpen] = useState(false);
  const [toastText, setToastText] = useState<string | null>(null);

  const [scrubbing, setScrubbing] = useState(false);
  const [scrubValue, setScrubValue] = useState(0);
  const [hoverRatio, setHoverRatio] = useState<number | null>(null);

  const hoveringChromeRef = useRef(false);
  const lastInteractionRef = useRef(Date.now());
  const toastTimerRef = useRef<number | null>(null);
  const clickTimerRef = useRef<number | null>(null);
  const progressBarRef = useRef<HTMLDivElement | null>(null);
  const stateRef = useRef({
    positionSec: 0,
    durationSec: 0,
    volume: 100,
    muted: false,
    voiceBoost: true,
    paused: false,
    fullscreen: false,
    tracksOpen: false,
    speedOpen: false,
    nextEpisodeLabel: null as string | null,
    resolvingNext: false,
  });

  stateRef.current = {
    positionSec,
    durationSec,
    volume,
    muted,
    voiceBoost,
    paused,
    fullscreen,
    tracksOpen,
    speedOpen,
    nextEpisodeLabel: session?.nextEpisodeLabel ?? null,
    resolvingNext: Boolean(session?.resolvingNextEpisode),
  };

  const showToast = useCallback((text: string) => {
    setToastText(text);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastText(null);
      toastTimerRef.current = null;
    }, 1450);
  }, []);

  const touchControls = useCallback(() => {
    lastInteractionRef.current = Date.now();
    setControlsVisible(true);
  }, []);

  const sendCommand = useCallback(
    (cmd: DesktopMpvCommand) => {
      void bridge?.sendMpvCommand?.(cmd);
    },
    [bridge],
  );

  // Hydratation initiale + écoute session & événements MPV
  useEffect(() => {
    if (!bridge) return;
    let cancelled = false;

    void bridge.getHudSession?.().then((boot) => {
      if (cancelled || !boot) return;
      setSession(boot.session);
      setFullscreen(Boolean(boot.fullscreen || boot.session?.fullscreen));
      const s = boot.state || {};
      if (typeof s.positionSec === 'number') setPositionSec(s.positionSec);
      if (typeof s.durationSec === 'number') setDurationSec(s.durationSec);
      if (typeof s.bufferedAheadSec === 'number') setBufferedAheadSec(s.bufferedAheadSec);
      if (typeof s.paused === 'boolean') setPaused(s.paused);
      if (typeof s.buffering === 'boolean') setBuffering(s.buffering);
      if (typeof s.volume === 'number') setVolume(s.volume);
      if (typeof s.muted === 'boolean') setMuted(s.muted);
      if (typeof s.speed === 'number') setSpeed(s.speed);
      if (typeof s.voiceBoost === 'boolean') {
        setVoiceBoost(s.voiceBoost);
      } else if (typeof boot.session?.voiceBoost === 'boolean') {
        setVoiceBoost(boot.session.voiceBoost);
      }
      if (typeof s.eofReached === 'boolean') setEofReached(s.eofReached);
      if (s.activeAudioId !== undefined) setActiveAudioId(s.activeAudioId);
      if (s.activeSubtitleId !== undefined) setActiveSubtitleId(s.activeSubtitleId);
      if (typeof s.subDelay === 'number') setSubDelay(s.subDelay);
      if (typeof s.subScale === 'number') setSubScale(s.subScale);
      if (Array.isArray(s.audioTracks)) setAudioTracks(s.audioTracks);
      if (Array.isArray(s.subtitleTracks)) setSubtitleTracks(s.subtitleTracks);
    });

    const unsubSession = bridge.onHudSession?.((nextSession) => {
      setSession(nextSession);
      if (!nextSession) {
        setTracksOpen(false);
        setSpeedOpen(false);
        setErrorMessage(null);
        return;
      }
      if (typeof nextSession.voiceBoost === 'boolean') {
        setVoiceBoost(nextSession.voiceBoost);
      }
      if (typeof nextSession.fullscreen === 'boolean') {
        setFullscreen(nextSession.fullscreen);
      }
      if (nextSession.errorMessage) {
        setErrorMessage(nextSession.errorMessage);
      } else if (nextSession.errorMessage === null) {
        setErrorMessage(null);
      }
      touchControls();
    });

    const unsubMpv = bridge.onMpvEvent((ev) => {
      if (ev.type === 'started') {
        setErrorMessage(null);
        setEofReached(false);
        setBuffering(true);
        setPaused(false);
        setPositionSec(0);
        setDurationSec(0);
        setBufferedAheadSec(0);
        if (typeof ev.voiceBoost === 'boolean') setVoiceBoost(ev.voiceBoost);
        touchControls();
      } else if (ev.type === 'progress') {
        setPositionSec(ev.positionSec);
        setDurationSec(ev.durationSec);
        if (typeof ev.bufferedAheadSec === 'number') {
          setBufferedAheadSec(ev.bufferedAheadSec);
        }
      } else if (ev.type === 'state') {
        if (typeof ev.paused === 'boolean') setPaused(ev.paused);
        if (typeof ev.buffering === 'boolean') setBuffering(ev.buffering);
        if (typeof ev.volume === 'number') setVolume(ev.volume);
        if (typeof ev.muted === 'boolean') setMuted(ev.muted);
        if (typeof ev.speed === 'number') setSpeed(ev.speed);
        if (typeof ev.voiceBoost === 'boolean') setVoiceBoost(ev.voiceBoost);
        if (typeof ev.eofReached === 'boolean') setEofReached(ev.eofReached);
        if (ev.activeAudioId !== undefined) setActiveAudioId(ev.activeAudioId);
        if (ev.activeSubtitleId !== undefined) setActiveSubtitleId(ev.activeSubtitleId);
        if (typeof ev.subDelay === 'number') setSubDelay(ev.subDelay);
        if (typeof ev.subScale === 'number') setSubScale(ev.subScale);
      } else if (ev.type === 'tracks') {
        setAudioTracks(ev.audioTracks);
        setSubtitleTracks(ev.subtitleTracks);
      } else if (ev.type === 'fullscreen-change') {
        setFullscreen(ev.fullscreen);
      } else if (ev.type === 'ended') {
        setEofReached(true);
        touchControls();
      } else if (ev.type === 'error') {
        setErrorMessage(ev.message);
        setBuffering(false);
        touchControls();
      } else if (ev.type === 'closed') {
        setSession(null);
        setTracksOpen(false);
        setSpeedOpen(false);
        setErrorMessage(null);
      }
    });

    return () => {
      cancelled = true;
      unsubSession?.();
      unsubMpv();
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
      if (clickTimerRef.current !== null) window.clearTimeout(clickTimerRef.current);
    };
  }, [bridge, touchControls]);

  // Auto-masquage du HUD après inactivité pendant la lecture
  useEffect(() => {
    const id = window.setInterval(() => {
      if (
        !controlsVisible ||
        paused ||
        buffering ||
        Boolean(errorMessage) ||
        tracksOpen ||
        speedOpen ||
        scrubbing ||
        hoveringChromeRef.current
      ) {
        return;
      }
      if (Date.now() - lastInteractionRef.current >= HUD_HIDE_DELAY_MS) {
        setControlsVisible(false);
      }
    }, 300);
    return () => window.clearInterval(id);
  }, [buffering, controlsVisible, errorMessage, paused, scrubbing, speedOpen, tracksOpen]);

  const handleTogglePause = useCallback(() => {
    touchControls();
    const nextPaused = !stateRef.current.paused;
    sendCommand({ type: 'toggle-pause' });
    showToast(nextPaused ? 'Pause' : 'Lecture');
  }, [sendCommand, showToast, touchControls]);

  const handleSeekRelative = useCallback(
    (delta: number) => {
      touchControls();
      sendCommand({ type: 'seek', seconds: delta, mode: 'relative' });
      showToast(delta > 0 ? `+${delta}s` : `${delta}s`);
    },
    [sendCommand, showToast, touchControls],
  );

  const handleToggleVoice = useCallback(() => {
    touchControls();
    const next = !stateRef.current.voiceBoost;
    setVoiceBoost(next);
    sendCommand({ type: 'set-voice-boost', enabled: next });
    showToast(next ? 'Voix claires : ON (5.1 → Stéréo)' : 'Voix claires : OFF (Son original)');
  }, [sendCommand, showToast, touchControls]);

  const handleVolumeChange = useCallback(
    (nextVol: number, showFeedback = false) => {
      const clamped = Math.max(0, Math.min(150, Math.round(nextVol)));
      setVolume(clamped);
      if (clamped > 0 && muted) setMuted(false);
      sendCommand({ type: 'set-volume', volume: clamped });
      if (showFeedback) showToast(`Volume ${clamped}%`);
    },
    [muted, sendCommand, showToast],
  );

  const handleToggleMute = useCallback(() => {
    touchControls();
    const nextMuted = !stateRef.current.muted;
    sendCommand({ type: 'toggle-mute' });
    showToast(nextMuted ? 'Son coupé' : `Volume ${Math.round(stateRef.current.volume)}%`);
  }, [sendCommand, showToast, touchControls]);

  const handleToggleFullscreen = useCallback(() => {
    touchControls();
    void bridge?.togglePlayerFullscreen?.().then((res) => {
      if (res && typeof res.fullscreen === 'boolean') {
        setFullscreen(res.fullscreen);
      }
    });
  }, [bridge, touchControls]);

  const handleClosePlayer = useCallback(() => {
    void bridge?.stopMpv();
  }, [bridge]);

  const handleNextEpisode = useCallback(() => {
    if (!stateRef.current.nextEpisodeLabel || stateRef.current.resolvingNext) return;
    touchControls();
    void bridge?.requestNextEpisode?.();
  }, [bridge, touchControls]);

  const handleSwitchToVlc = useCallback(() => {
    void bridge?.requestSwitchToVlc?.();
  }, [bridge]);

  // Raccourcis clavier complets
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' && (e.target as HTMLInputElement).type === 'text') return;

      const key = e.key;
      if (key === 'Escape') {
        e.preventDefault();
        if (stateRef.current.tracksOpen) {
          setTracksOpen(false);
        } else if (stateRef.current.speedOpen) {
          setSpeedOpen(false);
        } else if (stateRef.current.fullscreen) {
          void bridge?.setPlayerFullscreen?.(false);
        } else {
          handleClosePlayer();
        }
        return;
      }
      if (key === ' ' || key === 'k' || key === 'K') {
        e.preventDefault();
        handleTogglePause();
      } else if (key === 'ArrowLeft' || key === 'j' || key === 'J') {
        e.preventDefault();
        handleSeekRelative(-10);
      } else if (key === 'ArrowRight' || key === 'l' || key === 'L') {
        e.preventDefault();
        handleSeekRelative(10);
      } else if (key === 'ArrowUp') {
        e.preventDefault();
        touchControls();
        handleVolumeChange(stateRef.current.volume + 5, true);
      } else if (key === 'ArrowDown') {
        e.preventDefault();
        touchControls();
        handleVolumeChange(stateRef.current.volume - 5, true);
      } else if (key === 'm' || key === 'M') {
        e.preventDefault();
        handleToggleMute();
      } else if (key === 'v' || key === 'V') {
        e.preventDefault();
        handleToggleVoice();
      } else if (key === 'f' || key === 'F') {
        e.preventDefault();
        handleToggleFullscreen();
      } else if (key === 'n' || key === 'N') {
        e.preventDefault();
        handleNextEpisode();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    bridge,
    handleClosePlayer,
    handleNextEpisode,
    handleSeekRelative,
    handleToggleFullscreen,
    handleToggleMute,
    handleTogglePause,
    handleToggleVoice,
    handleVolumeChange,
    touchControls,
  ]);

  // Gestion drag timeline
  const computeRatioFromClientX = useCallback((clientX: number): number => {
    const el = progressBarRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return 0;
    return Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
  }, []);

  useEffect(() => {
    if (!scrubbing) return;
    const onMove = (e: MouseEvent) => {
      const ratio = computeRatioFromClientX(e.clientX);
      setScrubValue(ratio * stateRef.current.durationSec);
      touchControls();
    };
    const onUp = (e: MouseEvent) => {
      const ratio = computeRatioFromClientX(e.clientX);
      const targetSec = ratio * stateRef.current.durationSec;
      setScrubbing(false);
      setPositionSec(targetSec);
      sendCommand({ type: 'seek', seconds: targetSec, mode: 'absolute' });
      touchControls();
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [computeRatioFromClientX, scrubbing, sendCommand, touchControls]);

  const handleBackgroundClick = () => {
    if (tracksOpen) {
      setTracksOpen(false);
      return;
    }
    if (speedOpen) {
      setSpeedOpen(false);
      return;
    }
    if (errorMessage) return;

    if (clickTimerRef.current !== null) {
      window.clearTimeout(clickTimerRef.current);
      clickTimerRef.current = null;
      handleToggleFullscreen();
      return;
    }
    clickTimerRef.current = window.setTimeout(() => {
      clickTimerRef.current = null;
      handleTogglePause();
    }, 210);
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (tracksOpen) return;
    touchControls();
    const step = e.deltaY < 0 ? 5 : -5;
    handleVolumeChange(volume + step, true);
  };

  const displayedPos = scrubbing ? scrubValue : positionSec;
  const progressRatio =
    durationSec > 0 ? Math.max(0, Math.min(1, displayedPos / durationSec)) : 0;
  const bufferedRatio =
    durationSec > 0
      ? Math.max(progressRatio, Math.min(1, (positionSec + bufferedAheadSec) / durationSec))
      : 0;
  const remainingLabel = formatRemainingClock(displayedPos, durationSec);
  const nearEnd = isNearEpisodeEnd(positionSec, durationSec, eofReached);
  const effectiveError = errorMessage ?? session?.errorMessage ?? null;
  const resolvingNext = Boolean(session?.resolvingNextEpisode);
  const nextEpisodeLabel = session?.nextEpisodeLabel ?? null;

  const VolumeIcon = muted || volume <= 0 ? VolumeX : volume < 50 ? Volume1 : Volume2;

  return (
    <div
      className={`fixed inset-0 h-screen w-screen overflow-hidden select-none text-white ${
        !controlsVisible && !paused && !tracksOpen && !speedOpen && !effectiveError
          ? 'cursor-none'
          : 'cursor-default'
      }`}
      style={{ backgroundColor: 'rgba(0, 0, 0, 0.004)' }}
      onMouseMove={touchControls}
      onWheel={handleWheel}
      onClick={handleBackgroundClick}
    >
      {/* Toast d'action éphémère en haut au centre */}
      {toastText && (
        <div className="pointer-events-none fixed left-1/2 top-20 z-50 -translate-x-1/2">
          <div className="rounded-full border border-white/20 bg-black/75 px-4 py-1.5 text-[0.82rem] font-bold tracking-wide text-white shadow-2xl backdrop-blur-xl">
            {toastText}
          </div>
        </div>
      )}

      {/* Spinner de buffering discret au centre */}
      {buffering && !effectiveError && (
        <div className="pointer-events-none fixed inset-0 z-10 flex items-center justify-center">
          <div className="flex h-16 w-16 items-center justify-center rounded-full border border-white/15 bg-black/45 backdrop-blur-md">
            <Loader2 className="h-8 w-8 animate-spin text-white" />
          </div>
        </div>
      )}

      {/* Carte d'erreur centrée */}
      {effectiveError && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-black/55 p-6 backdrop-blur-sm"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="w-full max-w-lg rounded-3xl border border-[#E50914]/45 bg-[#14141b]/95 p-6 text-center shadow-2xl backdrop-blur-xl">
            <AlertTriangle className="mx-auto h-10 w-10 text-[#ff6b73]" />
            <h2 className="mt-3 text-[1.1rem] font-extrabold text-white">
              Impossible de lire ce flux dans le lecteur intégré
            </h2>
            <p className="mt-2 text-[0.84rem] leading-relaxed text-white/70">{effectiveError}</p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={handleSwitchToVlc}
                className="fluid-press inline-flex items-center gap-2 rounded-xl bg-white px-5 py-2.5 text-[0.86rem] font-extrabold text-black hover:bg-white/90"
              >
                <ExternalLink className="h-4 w-4" />
                <span>Ouvrir dans VLC</span>
              </button>
              <button
                type="button"
                onClick={handleClosePlayer}
                className="fluid-press rounded-xl border border-white/18 bg-white/10 px-5 py-2.5 text-[0.86rem] font-semibold text-white hover:bg-white/18"
              >
                Retour
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bouton flottant style Netflix en fin d'épisode (visible même HUD masqué) */}
      {nearEnd && nextEpisodeLabel && !effectiveError && !controlsVisible && !tracksOpen && (
        <button
          type="button"
          disabled={resolvingNext}
          onClick={(e) => {
            e.stopPropagation();
            handleNextEpisode();
          }}
          className="fluid-press fixed bottom-8 right-8 z-30 inline-flex items-center gap-2.5 rounded-xl bg-white px-5 py-3.5 text-[0.94rem] font-extrabold text-black shadow-[0_14px_40px_rgba(0,0,0,0.85)] hover:bg-white/90 disabled:opacity-65"
        >
          {resolvingNext ? (
            <Loader2 className="h-4.5 w-4.5 animate-spin" />
          ) : (
            <SkipForward className="h-4.5 w-4.5 fill-current" />
          )}
          <span>
            {resolvingNext
              ? 'Recherche même fournisseur…'
              : `Épisode suivant · ${nextEpisodeLabel}`}
          </span>
        </button>
      )}

      {/* Overlay HUD Liquid Glass */}
      {!effectiveError && (
        <div
          className={`fixed inset-0 z-20 flex flex-col justify-between transition-opacity duration-200 ${
            controlsVisible || paused || tracksOpen || speedOpen
              ? 'opacity-100'
              : 'pointer-events-none opacity-0'
          }`}
        >
          {/* Dégradés cinéma haut & bas */}
          <div className="pointer-events-none fixed inset-x-0 top-0 h-36 bg-gradient-to-b from-black/85 via-black/45 to-transparent" />
          <div className="pointer-events-none fixed inset-x-0 bottom-0 h-44 bg-gradient-to-t from-black/88 via-black/45 to-transparent" />

          {/* Barre supérieure */}
          <header
            className="relative z-30 flex items-center justify-between gap-4 px-6 pt-5 pb-3"
            onMouseEnter={() => {
              hoveringChromeRef.current = true;
            }}
            onMouseLeave={() => {
              hoveringChromeRef.current = false;
              touchControls();
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex min-w-0 flex-1 items-center gap-3.5">
              <button
                type="button"
                onClick={handleClosePlayer}
                aria-label="Quitter la lecture"
                title="Retour (Échap)"
                className="fluid-press flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/18 bg-white/12 text-white backdrop-blur-xl transition-colors hover:bg-white/24"
              >
                <ArrowLeft className="h-5 w-5" />
              </button>

              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="truncate text-[1.08rem] font-extrabold tracking-tight text-white drop-shadow">
                    {session?.title || 'Gemio'}
                  </h1>
                  {session?.sourceBadge && (
                    <span className="shrink-0 rounded-full border border-white/18 bg-white/12 px-2.5 py-0.5 text-[0.68rem] font-bold tracking-wide text-white/90 backdrop-blur-md">
                      {session.sourceBadge}
                    </span>
                  )}
                </div>
                {session?.subtitle && (
                  <p className="truncate text-[0.78rem] font-medium text-white/70">
                    {session.subtitle}
                  </p>
                )}
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {nextEpisodeLabel && (
                <button
                  type="button"
                  disabled={resolvingNext}
                  onClick={handleNextEpisode}
                  title={`Épisode suivant (${nextEpisodeLabel}) · Touche N`}
                  className="fluid-press inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-2 text-[0.8rem] font-extrabold text-black shadow-lg hover:bg-white/90 disabled:opacity-65"
                >
                  {resolvingNext ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <SkipForward className="h-3.5 w-3.5 fill-current" />
                  )}
                  <span>{resolvingNext ? 'Chargement…' : `Ép. suivant · ${nextEpisodeLabel}`}</span>
                </button>
              )}

              {/* Bouton Voix / Voix ON identique à Android */}
              <button
                type="button"
                onClick={handleToggleVoice}
                title="Voix claires 5.1 → Stéréo (Touche V)"
                className={`fluid-press inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-[0.8rem] backdrop-blur-xl transition-all ${
                  voiceBoost
                    ? 'border-[#30D158]/60 bg-[#30D158]/20 font-bold text-[#30D158] shadow-[0_0_20px_-6px_rgba(48,209,88,0.65)]'
                    : 'border-white/18 bg-white/12 font-semibold text-white hover:bg-white/22'
                }`}
              >
                <AudioLines className="h-4 w-4" />
                <span>{voiceBoost ? 'Voix ON' : 'Voix'}</span>
              </button>

              {/* Sélecteur Audio & Sous-titres */}
              <button
                type="button"
                onClick={() => {
                  touchControls();
                  setSpeedOpen(false);
                  setTracksOpen((v) => !v);
                }}
                title="Audio & Sous-titres"
                className={`fluid-press inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-[0.8rem] font-semibold backdrop-blur-xl transition-colors ${
                  tracksOpen
                    ? 'border-white bg-white text-black'
                    : 'border-white/18 bg-white/12 text-white hover:bg-white/22'
                }`}
              >
                <Subtitles className="h-4 w-4" />
                <span>Audio / ST</span>
              </button>

              {/* Menu Vitesse */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    touchControls();
                    setTracksOpen(false);
                    setSpeedOpen((v) => !v);
                  }}
                  title="Vitesse de lecture"
                  className={`fluid-press inline-flex h-[38px] items-center rounded-full border px-3 text-[0.78rem] font-bold tabular-nums backdrop-blur-xl transition-colors ${
                    speed !== 1 || speedOpen
                      ? 'border-white/45 bg-white/24 text-white'
                      : 'border-white/18 bg-white/12 text-white hover:bg-white/22'
                  }`}
                >
                  {speed}x
                </button>
                {speedOpen && (
                  <div className="absolute right-0 top-12 z-50 w-28 overflow-hidden rounded-2xl border border-white/16 bg-[#14141c]/95 p-1.5 shadow-2xl backdrop-blur-2xl">
                    {SPEED_OPTIONS.map((opt) => (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => {
                          setSpeed(opt);
                          sendCommand({ type: 'set-speed', speed: opt });
                          setSpeedOpen(false);
                          showToast(`Vitesse ${opt}x`);
                        }}
                        className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-[0.8rem] font-semibold tabular-nums transition-colors ${
                          Math.abs(speed - opt) < 0.01
                            ? 'bg-white text-black'
                            : 'text-white/85 hover:bg-white/12'
                        }`}
                      >
                        <span>{opt}x</span>
                        {Math.abs(speed - opt) < 0.01 && <Check className="h-3.5 w-3.5" />}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Secours VLC */}
              <button
                type="button"
                onClick={handleSwitchToVlc}
                title="Ça ne marche pas ? Ouvrir dans VLC"
                className="fluid-press inline-flex items-center gap-1.5 rounded-full border border-white/18 bg-white/12 px-3.5 py-2 text-[0.8rem] font-semibold text-white backdrop-blur-xl hover:bg-white/22"
              >
                <ExternalLink className="h-3.5 w-3.5 text-[#ff9f0a]" />
                <span>VLC</span>
              </button>
            </div>
          </header>

          {/* Contrôles centraux : -10s / Play-Pause / +10s */}
          <div className="pointer-events-none relative z-20 flex items-center justify-center gap-8">
            {!buffering && (
              <>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleSeekRelative(-10);
                  }}
                  aria-label="Reculer de 10 secondes"
                  title="-10s (← ou J)"
                  className="pointer-events-auto fluid-press relative flex h-14 w-14 items-center justify-center rounded-full border border-white/22 bg-black/45 text-white backdrop-blur-xl transition-colors hover:bg-white/22"
                >
                  <RotateCcw className="h-6 w-6" />
                  <span className="absolute mt-0.5 text-[0.6rem] font-black">10</span>
                </button>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleTogglePause();
                  }}
                  aria-label={paused ? 'Lecture' : 'Pause'}
                  title={paused ? 'Lecture (Espace)' : 'Pause (Espace)'}
                  className="pointer-events-auto fluid-press flex h-[76px] w-[76px] items-center justify-center rounded-full bg-white text-black shadow-[0_14px_40px_rgba(0,0,0,0.65)] hover:bg-white/92"
                >
                  {paused ? (
                    <Play className="ml-1 h-9 w-9 fill-current" />
                  ) : (
                    <Pause className="h-9 w-9 fill-current" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleSeekRelative(10);
                  }}
                  aria-label="Avancer de 10 secondes"
                  title="+10s (→ ou L)"
                  className="pointer-events-auto fluid-press relative flex h-14 w-14 items-center justify-center rounded-full border border-white/22 bg-black/45 text-white backdrop-blur-xl transition-colors hover:bg-white/22"
                >
                  <RotateCw className="h-6 w-6" />
                  <span className="absolute mt-0.5 text-[0.6rem] font-black">10</span>
                </button>
              </>
            )}
          </div>

          {/* Barre inférieure Clear Liquid Glass */}
          <footer
            className="relative z-30 mx-6 mb-5 rounded-2xl border border-white/15 bg-black/55 px-5 py-3.5 shadow-[0_16px_44px_rgba(0,0,0,0.65)] backdrop-blur-2xl"
            onMouseEnter={() => {
              hoveringChromeRef.current = true;
            }}
            onMouseLeave={() => {
              hoveringChromeRef.current = false;
              touchControls();
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Barre de progression interactive */}
            <div
              ref={progressBarRef}
              role="slider"
              aria-label="Progression de la lecture"
              aria-valuemin={0}
              aria-valuemax={Math.round(durationSec)}
              aria-valuenow={Math.round(displayedPos)}
              className="group relative flex h-6 cursor-pointer items-center"
              onMouseMove={(e) => {
                setHoverRatio(computeRatioFromClientX(e.clientX));
              }}
              onMouseLeave={() => setHoverRatio(null)}
              onMouseDown={(e) => {
                if (durationSec <= 0) return;
                const ratio = computeRatioFromClientX(e.clientX);
                setScrubbing(true);
                setScrubValue(ratio * durationSec);
                touchControls();
              }}
            >
              {hoverRatio !== null && durationSec > 0 && (
                <div
                  className="pointer-events-none absolute -top-8 -translate-x-1/2 rounded-lg border border-white/18 bg-black/90 px-2 py-0.5 text-[0.72rem] font-bold tabular-nums text-white shadow-xl"
                  style={{ left: `${Math.max(4, Math.min(96, hoverRatio * 100))}%` }}
                >
                  {formatPlayerClock(hoverRatio * durationSec)}
                </div>
              )}

              <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-white/22 transition-all group-hover:h-2">
                <div
                  className="absolute inset-y-0 left-0 bg-white/32"
                  style={{ width: `${bufferedRatio * 100}%` }}
                />
                <div
                  className="absolute inset-y-0 left-0 bg-[#E50914]"
                  style={{ width: `${progressRatio * 100}%` }}
                />
              </div>

              <div
                className="pointer-events-none absolute h-3.5 w-3.5 -translate-x-1/2 rounded-full bg-white shadow-[0_0_12px_rgba(255,255,255,0.85)] transition-transform group-hover:scale-125"
                style={{ left: `${progressRatio * 100}%` }}
              />
            </div>

            {/* Horloge, volume et plein écran */}
            <div className="mt-1 flex items-center justify-between gap-4">
              <div className="flex items-center gap-2.5 text-[0.8rem] font-semibold tabular-nums">
                <span className="text-white">{formatPlayerClock(displayedPos)}</span>
                <span className="text-white/40">/</span>
                <span className="text-white/70">{formatPlayerClock(durationSec)}</span>
                {remainingLabel && (
                  <span className="ml-1 rounded-full bg-white/10 px-2 py-0.5 text-[0.7rem] font-semibold text-white/75">
                    {remainingLabel}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-3">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleToggleMute}
                    aria-label={muted ? 'Activer le son' : 'Couper le son'}
                    title="Muet (M)"
                    className="fluid-press flex h-8 w-8 items-center justify-center rounded-full text-white/90 hover:bg-white/15"
                  >
                    <VolumeIcon className="h-4.5 w-4.5" />
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={150}
                    value={muted ? 0 : Math.round(volume)}
                    onChange={(e) => handleVolumeChange(Number(e.target.value), false)}
                    aria-label="Volume"
                    className="h-1 w-24 cursor-pointer accent-white"
                  />
                  <span className="w-9 text-right text-[0.72rem] font-semibold tabular-nums text-white/70">
                    {muted ? '0%' : `${Math.round(volume)}%`}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={handleToggleFullscreen}
                  aria-label={fullscreen ? 'Quitter le plein écran' : 'Plein écran'}
                  title="Plein écran (F)"
                  className="fluid-press flex h-9 w-9 items-center justify-center rounded-full border border-white/14 bg-white/10 text-white hover:bg-white/20"
                >
                  {fullscreen ? (
                    <Minimize2 className="h-4 w-4" />
                  ) : (
                    <Maximize2 className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>
          </footer>
        </div>
      )}

      {/* Panneau Liquid Glass « Audio & Sous-titres » */}
      {tracksOpen && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-black/50 p-6 backdrop-blur-sm"
          onClick={(e) => {
            e.stopPropagation();
            setTracksOpen(false);
          }}
        >
          <div
            className="flex max-h-[82vh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border border-white/16 bg-[#13131b]/95 shadow-[0_30px_90px_rgba(0,0,0,0.9)] backdrop-blur-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/10 px-6 py-4">
              <div>
                <h2 className="text-[1.1rem] font-extrabold text-white">Audio &amp; Sous-titres</h2>
                <p className="text-[0.76rem] text-white/55">
                  Changement instantané sur le flux MPV en cours
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTracksOpen(false)}
                aria-label="Fermer"
                className="fluid-press flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"
              >
                <X className="h-4.5 w-4.5" />
              </button>
            </div>

            <div className="grid flex-1 grid-cols-1 gap-6 overflow-y-auto p-6 md:grid-cols-2">
              {/* Colonne Audio */}
              <div className="space-y-2.5">
                <h3 className="text-[0.72rem] font-bold uppercase tracking-wider text-white/50">
                  Pistes Audio ({audioTracks.length})
                </h3>
                {audioTracks.length === 0 ? (
                  <p className="rounded-xl border border-white/10 bg-white/[0.04] px-4 py-3 text-[0.82rem] text-white/55">
                    Aucune piste audio détectée pour l’instant.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {audioTracks.map((track, idx) => {
                      const info = formatTrackDisplayTitle(track, idx);
                      const isActive =
                        activeAudioId !== null ? activeAudioId === track.id : track.selected;
                      return (
                        <button
                          key={`a-${track.id}`}
                          type="button"
                          onClick={() => {
                            setActiveAudioId(track.id);
                            sendCommand({ type: 'set-audio-track', id: track.id });
                            showToast(`Audio : ${info.primary}`);
                          }}
                          className={`fluid-press flex w-full items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-left transition-colors ${
                            isActive
                              ? 'border-white bg-white text-black'
                              : 'border-white/10 bg-white/[0.05] text-white hover:bg-white/12'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="truncate text-[0.86rem] font-bold">{info.primary}</div>
                            {info.secondary && (
                              <div
                                className={`truncate text-[0.72rem] ${
                                  isActive ? 'text-black/65' : 'text-white/55'
                                }`}
                              >
                                {info.secondary}
                              </div>
                            )}
                          </div>
                          {isActive && <Check className="h-4 w-4 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Colonne Sous-titres */}
              <div className="space-y-2.5">
                <h3 className="text-[0.72rem] font-bold uppercase tracking-wider text-white/50">
                  Sous-titres ({subtitleTracks.length})
                </h3>
                <div className="space-y-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveSubtitleId(null);
                      sendCommand({ type: 'set-subtitle-track', id: 'no' });
                      showToast('Sous-titres désactivés');
                    }}
                    className={`fluid-press flex w-full items-center justify-between rounded-xl border px-4 py-2.5 text-left text-[0.86rem] font-bold transition-colors ${
                      activeSubtitleId === null
                        ? 'border-white bg-white text-black'
                        : 'border-white/10 bg-white/[0.05] text-white hover:bg-white/12'
                    }`}
                  >
                    <span>Désactivés</span>
                    {activeSubtitleId === null && <Check className="h-4 w-4 shrink-0" />}
                  </button>

                  {subtitleTracks.map((track, idx) => {
                    const info = formatTrackDisplayTitle(track, idx);
                    const isActive = activeSubtitleId === track.id;
                    return (
                      <button
                        key={`s-${track.id}`}
                        type="button"
                        onClick={() => {
                          setActiveSubtitleId(track.id);
                          sendCommand({ type: 'set-subtitle-track', id: track.id });
                          showToast(`ST : ${info.primary}`);
                        }}
                        className={`fluid-press flex w-full items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-left transition-colors ${
                          isActive
                            ? 'border-white bg-white text-black'
                            : 'border-white/10 bg-white/[0.05] text-white hover:bg-white/12'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="truncate text-[0.86rem] font-bold">{info.primary}</div>
                          {info.secondary && (
                            <div
                              className={`truncate text-[0.72rem] ${
                                isActive ? 'text-black/65' : 'text-white/55'
                              }`}
                            >
                              {info.secondary}
                            </div>
                          )}
                        </div>
                        {isActive && <Check className="h-4 w-4 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Réglages rapides sous-titres */}
            <div className="flex flex-wrap items-center justify-between gap-4 border-t border-white/10 bg-black/25 px-6 py-3.5">
              <div className="flex items-center gap-2">
                <span className="text-[0.75rem] font-semibold text-white/60">Taille ST :</span>
                {SUB_SCALE_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => {
                      setSubScale(opt.value);
                      sendCommand({ type: 'set-subtitle-scale', scale: opt.value });
                    }}
                    className={`rounded-full px-3 py-1 text-[0.75rem] font-bold transition-colors ${
                      Math.abs(subScale - opt.value) < 0.08
                        ? 'bg-white text-black'
                        : 'bg-white/10 text-white/80 hover:bg-white/18'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <span className="text-[0.75rem] font-semibold text-white/60">Synchro ST :</span>
                <button
                  type="button"
                  onClick={() => sendCommand({ type: 'set-subtitle-delay', delta: -0.2 })}
                  className="rounded-full bg-white/10 px-2.5 py-1 text-[0.75rem] font-bold text-white hover:bg-white/20"
                >
                  -0.2s
                </button>
                <button
                  type="button"
                  onClick={() => sendCommand({ type: 'set-subtitle-delay', value: 0 })}
                  className="min-w-[54px] rounded-full bg-white/10 px-2.5 py-1 text-center text-[0.75rem] font-bold tabular-nums text-white/90 hover:bg-white/20"
                >
                  {subDelay > 0 ? `+${subDelay.toFixed(1)}s` : `${subDelay.toFixed(1)}s`}
                </button>
                <button
                  type="button"
                  onClick={() => sendCommand({ type: 'set-subtitle-delay', delta: 0.2 })}
                  className="rounded-full bg-white/10 px-2.5 py-1 text-[0.75rem] font-bold text-white hover:bg-white/20"
                >
                  +0.2s
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
