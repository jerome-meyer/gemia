import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, ArrowLeft, ExternalLink, Loader2, Maximize2, SkipForward } from 'lucide-react';
import { scrobbleTrakt, type TraktTokenResult } from '../api/trakt.ts';
import type {
  AppSettings,
  MediaDetail,
  ResolvedPlayback,
  WatchProgressEntry,
} from '../types/models.ts';

interface NativeVideoModalProps {
  playback: ResolvedPlayback | null;
  detail: MediaDetail | null;
  season: number | null;
  episode: number | null;
  initialPositionSec: number;
  settings: AppSettings;
  pausedByOverlay?: boolean;
  onClose: () => void;
  onSaveProgress: (entry: WatchProgressEntry) => void;
  onTraktTokensRefreshed?: (tokens: TraktTokenResult) => void;
  onOpenFallbackPlayers: () => void;
  nextEpisodeLabel?: string | null;
  resolvingNextEpisode?: boolean;
  onPlayNextEpisode?: () => void;
}

export function NativeVideoModal({
  playback,
  detail,
  season,
  episode,
  initialPositionSec,
  settings,
  pausedByOverlay = false,
  onClose,
  onSaveProgress,
  onTraktTokensRefreshed,
  onOpenFallbackPlayers,
  nextEpisodeLabel = null,
  resolvingNextEpisode = false,
  onPlayNextEpisode,
}: NativeVideoModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const lastSavedRef = useRef(0);
  const [playbackError, setPlaybackError] = useState<string | null>(null);
  const [nearEnd, setNearEnd] = useState(false);

  useEffect(() => {
    setPlaybackError(null);
    setNearEnd(false);
  }, [playback?.streamUrl]);

  // Met en pause automatiquement si la feuille « Choisir un lecteur » s'ouvre par-dessus
  useEffect(() => {
    if (pausedByOverlay && videoRef.current && !videoRef.current.paused) {
      videoRef.current.pause();
    }
  }, [pausedByOverlay]);

  const progressKey = detail
    ? `${detail.item.mediaType}:${detail.item.id}:${season ?? 0}:${episode ?? 0}`
    : `stream:${playback?.infoHash ?? playback?.title ?? ''}`;

  const persistProgress = useCallback(
    (force = false) => {
      const vid = videoRef.current;
      if (!vid || !detail || !playback) return;
      const now = Date.now();
      if (!force && now - lastSavedRef.current < 4000) return;
      lastSavedRef.current = now;
      if (!Number.isFinite(vid.duration) || vid.duration <= 0) return;
      onSaveProgress({
        key: progressKey,
        tmdbId: detail.item.id,
        imdbId: detail.imdbId,
        mediaType: detail.item.mediaType,
        title: detail.item.title,
        subtitle: playback.subtitle,
        posterPath: detail.item.posterPath,
        backdropPath: detail.item.backdropPath,
        season,
        episode,
        positionSec: vid.currentTime,
        durationSec: vid.duration,
        updatedAt: now,
      });
    },
    [detail, episode, onSaveProgress, playback, progressKey, season],
  );

  const triggerTrakt = useCallback(
    (action: 'start' | 'pause' | 'stop') => {
      const vid = videoRef.current;
      if (!detail || !settings.traktClientId || !settings.traktAccessToken) return;
      const pct =
        vid && Number.isFinite(vid.duration) && vid.duration > 0
          ? (vid.currentTime / vid.duration) * 100
          : 0;
      void scrobbleTrakt({
        clientId: settings.traktClientId,
        clientSecret: settings.traktClientSecret,
        accessToken: settings.traktAccessToken,
        refreshToken: settings.traktRefreshToken,
        onTokensRefreshed: onTraktTokensRefreshed,
        action,
        mediaType: detail.item.mediaType,
        tmdbId: detail.item.id,
        season,
        episode,
        progressPercent: pct,
      });
    },
    [
      detail,
      episode,
      onTraktTokensRefreshed,
      season,
      settings.traktAccessToken,
      settings.traktClientId,
      settings.traktClientSecret,
      settings.traktRefreshToken,
    ],
  );

  const requestNativeFullscreen = useCallback(() => {
    const vid = videoRef.current as
      | (HTMLVideoElement & { webkitEnterFullscreen?: () => void })
      | null;
    if (!vid) return;
    if (typeof vid.webkitEnterFullscreen === 'function') {
      vid.webkitEnterFullscreen();
    } else if (document.fullscreenElement) {
      void document.exitFullscreen();
    } else if (vid.requestFullscreen) {
      void vid.requestFullscreen();
    }
  }, []);

  const handleClose = useCallback(() => {
    persistProgress(true);
    triggerTrakt('stop');
    onClose();
  }, [onClose, persistProgress, triggerTrakt]);

  const handleTriggerNext = useCallback(() => {
    if (!onPlayNextEpisode || resolvingNextEpisode) return;
    persistProgress(true);
    triggerTrakt('stop');
    onPlayNextEpisode();
  }, [onPlayNextEpisode, persistProgress, resolvingNextEpisode, triggerTrakt]);

  // Verrouillage du scroll + raccourcis clavier Desktop (Échap, Espace, Flèches, F, N)
  useEffect(() => {
    if (!playback) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (pausedByOverlay) return;
      const vid = videoRef.current;
      if (e.key === 'Escape') {
        handleClose();
      } else if (e.key === ' ' && vid && document.activeElement?.tagName !== 'BUTTON') {
        e.preventDefault();
        if (vid.paused) void vid.play();
        else vid.pause();
      } else if (e.key === 'ArrowRight' && vid) {
        vid.currentTime = Math.min(vid.duration || vid.currentTime + 10, vid.currentTime + 10);
      } else if (e.key === 'ArrowLeft' && vid) {
        vid.currentTime = Math.max(0, vid.currentTime - 10);
      } else if ((e.key === 'f' || e.key === 'F') && vid) {
        requestNativeFullscreen();
      } else if ((e.key === 'n' || e.key === 'N') && nextEpisodeLabel && onPlayNextEpisode) {
        handleTriggerNext();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [
    handleClose,
    handleTriggerNext,
    nextEpisodeLabel,
    onPlayNextEpisode,
    pausedByOverlay,
    playback,
    requestNativeFullscreen,
  ]);

  if (!playback) return null;

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black">
      {/* Top Clear Liquid Glass HUD */}
      <div className="safe-top flex items-center justify-between gap-2 px-4 pb-3 pt-3 bg-gradient-to-b from-black/90 to-transparent">
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={handleClose}
            aria-label="Quitter la lecture"
            className="fluid-press ios26-glass-clear flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-white"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div className="min-w-0">
            <div className="truncate text-[0.95rem] font-bold text-white">{playback.title}</div>
            {playback.subtitle && (
              <div className="truncate text-[0.74rem] text-white/65">{playback.subtitle}</div>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {nextEpisodeLabel && onPlayNextEpisode && (
            <button
              type="button"
              disabled={resolvingNextEpisode}
              onClick={handleTriggerNext}
              title={`Épisode suivant (${nextEpisodeLabel}) · Raccourci N`}
              className="fluid-press inline-flex items-center gap-1.5 rounded-full bg-white px-3.5 py-2 text-[0.78rem] font-extrabold text-black hover:bg-white/90 disabled:opacity-65"
            >
              {resolvingNextEpisode ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <SkipForward className="h-3.5 w-3.5 fill-current" />
              )}
              <span className="hidden sm:inline">
                {resolvingNextEpisode ? 'Chargement…' : `Ép. suivant · ${nextEpisodeLabel}`}
              </span>
              <span className="sm:hidden">{resolvingNextEpisode ? '…' : nextEpisodeLabel}</span>
            </button>
          )}
          <button
            type="button"
            onClick={requestNativeFullscreen}
            title="Plein écran (F)"
            aria-label="Plein écran"
            className="fluid-press ios26-glass-clear hidden sm:flex h-10 w-10 items-center justify-center rounded-full text-white"
          >
            <Maximize2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onOpenFallbackPlayers}
            className="fluid-press ios26-glass-clear inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-[0.78rem] font-semibold text-white"
          >
            <ExternalLink className="h-3.5 w-3.5 text-[#64d2ff]" />
            <span className="hidden sm:inline">Autre lecteur</span>
            <span className="sm:hidden">Lecteur</span>
          </button>
        </div>
      </div>

      {/* Lecteur intégré HTML5 */}
      <div className="relative flex flex-1 items-center justify-center px-2 pb-6">
        <video
          ref={videoRef}
          src={playback.streamUrl}
          controls
          playsInline
          autoPlay
          x-webkit-airplay="allow"
          className="max-h-full w-full max-w-6xl rounded-2xl bg-black shadow-2xl"
          onLoadedMetadata={() => {
            const vid = videoRef.current;
            if (!vid || initialPositionSec <= 10) return;
            if (
              Number.isFinite(vid.duration) &&
              vid.duration > 0 &&
              initialPositionSec < vid.duration - 30
            ) {
              vid.currentTime = initialPositionSec;
            }
          }}
          onPlay={() => triggerTrakt('start')}
          onPause={() => {
            persistProgress(true);
            triggerTrakt('pause');
          }}
          onTimeUpdate={() => {
            persistProgress(false);
            const vid = videoRef.current;
            if (vid && Number.isFinite(vid.duration) && vid.duration > 120) {
              const remaining = vid.duration - vid.currentTime;
              const isNear = remaining <= 65 || vid.currentTime / vid.duration >= 0.92;
              if (isNear !== nearEnd) setNearEnd(isNear);
            }
          }}
          onEnded={() => {
            persistProgress(true);
            triggerTrakt('stop');
            if (nextEpisodeLabel) setNearEnd(true);
          }}
          onError={() =>
            setPlaybackError(
              'Le navigateur ne décode pas ce conteneur ou cette piste audio (ex. MKV, AC3, DTS). Ouvrez le flux dans VLC / MPV / Outplayer / Infuse en un clic.',
            )
          }
        />

        {/* Bouton flottant style Netflix en fin d'épisode */}
        {nearEnd && nextEpisodeLabel && onPlayNextEpisode && !playbackError && (
          <button
            type="button"
            disabled={resolvingNextEpisode}
            onClick={handleTriggerNext}
            className="fluid-press absolute bottom-20 right-6 z-20 inline-flex items-center gap-2 rounded-xl bg-white px-5 py-3 text-[0.9rem] font-extrabold text-black shadow-[0_14px_40px_rgba(0,0,0,0.85)] hover:bg-white/90 disabled:opacity-65"
          >
            {resolvingNextEpisode ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <SkipForward className="h-4 w-4 fill-current" />
            )}
            <span>
              {resolvingNextEpisode
                ? 'Recherche sur le même fournisseur…'
                : `Épisode suivant · ${nextEpisodeLabel}`}
            </span>
          </button>
        )}

        {playbackError && (
          <div className="absolute inset-x-4 bottom-10 mx-auto max-w-lg rounded-3xl ios26-glass-regular p-4">
            <div className="flex items-start gap-3">
              <AlertTriangle className="h-5 w-5 shrink-0 text-[#ff9f0a] mt-0.5" />
              <div className="flex-1">
                <div className="text-[0.9rem] font-bold text-white">
                  Format non décodé par le navigateur
                </div>
                <p className="mt-1 text-[0.78rem] leading-relaxed text-white/75">{playbackError}</p>
                <button
                  type="button"
                  onClick={onOpenFallbackPlayers}
                  className="fluid-press mt-3 inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-2 text-[0.8rem] font-bold text-black"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Ouvrir dans VLC / Autre lecteur
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
