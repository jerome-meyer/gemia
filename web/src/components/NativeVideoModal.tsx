import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, ArrowLeft, ExternalLink, Maximize2 } from 'lucide-react';
import { scrobbleTrakt } from '../api/trakt.ts';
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
  onClose: () => void;
  onSaveProgress: (entry: WatchProgressEntry) => void;
  onOpenFallbackPlayers: () => void;
}

export function NativeVideoModal({
  playback,
  detail,
  season,
  episode,
  initialPositionSec,
  settings,
  onClose,
  onSaveProgress,
  onOpenFallbackPlayers,
}: NativeVideoModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const lastSavedRef = useRef(0);
  const [playbackError, setPlaybackError] = useState<string | null>(null);

  useEffect(() => {
    setPlaybackError(null);
  }, [playback?.streamUrl]);

  if (!playback) return null;

  const progressKey = detail
    ? `${detail.item.mediaType}:${detail.item.id}:${season ?? 0}:${episode ?? 0}`
    : `stream:${playback.infoHash ?? playback.title}`;

  const persistProgress = (force = false) => {
    const vid = videoRef.current;
    if (!vid || !detail) return;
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
  };

  const triggerTrakt = (action: 'start' | 'pause' | 'stop') => {
    const vid = videoRef.current;
    if (!detail || !settings.traktClientId || !settings.traktAccessToken) return;
    const pct =
      vid && Number.isFinite(vid.duration) && vid.duration > 0
        ? (vid.currentTime / vid.duration) * 100
        : 0;
    void scrobbleTrakt({
      clientId: settings.traktClientId,
      accessToken: settings.traktAccessToken,
      action,
      mediaType: detail.item.mediaType,
      tmdbId: detail.item.id,
      season,
      episode,
      progressPercent: pct,
    });
  };

  const requestNativeIosFullscreen = () => {
    const vid = videoRef.current as
      | (HTMLVideoElement & { webkitEnterFullscreen?: () => void })
      | null;
    if (!vid) return;
    if (typeof vid.webkitEnterFullscreen === 'function') {
      vid.webkitEnterFullscreen();
    } else if (vid.requestFullscreen) {
      void vid.requestFullscreen();
    }
  };

  const handleClose = () => {
    persistProgress(true);
    triggerTrakt('stop');
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black">
      {/* Top Clear Liquid Glass HUD */}
      <div className="safe-top flex items-center justify-between gap-2 px-4 pb-3 pt-3 bg-gradient-to-b from-black/85 to-transparent">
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
          <button
            type="button"
            onClick={requestNativeIosFullscreen}
            title="Plein écran natif (QuickTime / AirPlay)"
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
            <span>Ça ne marche pas ?</span>
          </button>
        </div>
      </div>

      {/* Lecteur natif du téléphone (HTML5 / iOS Safari QuickTime + AirPlay + PiP) */}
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
            if (videoRef.current && initialPositionSec > 10) {
              videoRef.current.currentTime = initialPositionSec;
            }
          }}
          onPlay={() => triggerTrakt('start')}
          onPause={() => {
            persistProgress(true);
            triggerTrakt('pause');
          }}
          onTimeUpdate={() => persistProgress(false)}
          onError={() =>
            setPlaybackError(
              'Le navigateur ne prend pas en charge le conteneur ou la piste audio de ce fichier (ex. MKV / AC3 / DTS sur Safari iOS). Ouvrez-le dans VLC, Outplayer ou Infuse en un geste.',
            )
          }
        />

        {playbackError && (
          <div className="absolute inset-x-4 bottom-10 mx-auto max-w-lg rounded-3xl ios26-glass-regular p-4">
            <div className="flex items-start gap-3">
              <AlertTriangle className="h-5 w-5 shrink-0 text-[#ffd60a] mt-0.5" />
              <div className="flex-1">
                <div className="text-[0.9rem] font-bold text-white">
                  Format non décodé par le lecteur natif
                </div>
                <p className="mt-1 text-[0.78rem] leading-relaxed text-white/75">{playbackError}</p>
                <button
                  type="button"
                  onClick={onOpenFallbackPlayers}
                  className="fluid-press mt-3 inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-2 text-[0.8rem] font-bold text-[#06070b]"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Ouvrir dans VLC / Outplayer / Infuse
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
