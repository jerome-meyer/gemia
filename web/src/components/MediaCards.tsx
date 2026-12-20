import {
  Download,
  Film,
  Loader2,
  Music,
  Play,
  Sparkles,
  Star,
  Subtitles,
  X,
  Zap,
} from 'lucide-react';
import {
  formatAudio,
  formatRemainingTime,
  formatSubtitles,
  mediaTypeLabel,
  tmdbBackdrop,
  tmdbPoster,
  type MediaItem,
  type StreamSource,
  type WatchProgressEntry,
} from '../types/models.ts';
import { FluidGlassSheet } from './FluidGlassSheet.tsx';

export function PosterCard({
  item,
  onClick,
  widthClass = 'w-[142px] sm:w-[168px] md:w-[184px] lg:w-[206px] xl:w-[220px]',
}: {
  item: MediaItem;
  onClick: () => void;
  widthClass?: string;
}) {
  const posterUrl = tmdbPoster(item.posterPath);
  return (
    <button
      type="button"
      onClick={onClick}
      className={`fluid-press group shrink-0 text-left ${widthClass}`}
    >
      <div className="relative aspect-[2/3] w-full overflow-hidden rounded-[12px] bg-[#18181e] ring-1 ring-white/10 transition-all duration-200 group-hover:scale-[1.035] group-hover:ring-white/30 group-hover:shadow-[0_14px_30px_rgba(0,0,0,0.75)]">
        {posterUrl ? (
          <img
            src={posterUrl}
            alt={item.title}
            loading="lazy"
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-gradient-to-b from-[#2c2c2e] to-[#141416] p-3 text-center">
            <Film className="h-6 w-6 text-white/35" />
            <span className="line-clamp-3 text-[0.76rem] font-medium text-white/60">
              {item.title}
            </span>
          </div>
        )}

        {item.voteAverage > 0 && (
          <div className="absolute right-2.5 top-2.5 flex items-center gap-1 rounded-full bg-black/70 px-2 py-0.5 text-[0.72rem] font-semibold text-white backdrop-blur-md">
            <Star className="h-2.5 w-2.5 fill-[#ffd60a] text-[#ffd60a]" />
            <span>{item.voteAverage.toFixed(1)}</span>
          </div>
        )}
      </div>

      <div className="mt-2.5 truncate text-[0.88rem] lg:text-[0.94rem] font-semibold tracking-[-0.01em] text-white/95">
        {item.title}
      </div>
      <div className="mt-0.5 text-[0.74rem] lg:text-[0.78rem] text-white/50">
        {mediaTypeLabel(item.mediaType)}
        {item.releaseYear ? ` · ${item.releaseYear}` : ''}
      </div>
    </button>
  );
}

/**
 * Carte « Reprendre la lecture » façon Apple TV / Android v1.1.0 :
 * vignette 16:9 propre avec orbe Play centré + barre de progression,
 * titre + épisode + temps restant placés SOUS la vignette (aucun chevauchement).
 */
export function ContinueWatchingCard({
  entry,
  onClick,
  onRemove,
  widthClass = 'w-[256px] sm:w-[292px] lg:w-[328px]',
}: {
  entry: WatchProgressEntry;
  onClick: () => void;
  onRemove?: () => void;
  widthClass?: string;
}) {
  const imgUrl = tmdbBackdrop(entry.backdropPath) || tmdbPoster(entry.posterPath);
  const ratio =
    entry.durationSec > 0
      ? Math.max(0.03, Math.min(1, entry.positionSec / entry.durationSec))
      : 0.1;
  const remaining = formatRemainingTime(entry.positionSec, entry.durationSec);
  const episodeTag =
    entry.season != null && entry.episode != null
      ? `S${String(entry.season).padStart(2, '0')}E${String(entry.episode).padStart(2, '0')}`
      : null;

  return (
    <div className={`group relative shrink-0 ${widthClass}`}>
      <button type="button" onClick={onClick} className="fluid-press block w-full text-left">
        <div className="relative aspect-video w-full overflow-hidden rounded-[16px] bg-[#1c1c1e] ring-1 ring-white/12 transition-transform duration-200 group-hover:scale-[1.02] group-hover:ring-white/25">
          {imgUrl ? (
            <img
              src={imgUrl}
              alt={entry.title}
              loading="lazy"
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="h-full w-full bg-gradient-to-br from-[#2c2c2e] to-[#121214]" />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent" />

          {episodeTag && (
            <span className="absolute left-2.5 top-2.5 rounded-full bg-black/70 px-2.5 py-0.5 text-[0.68rem] font-bold text-white backdrop-blur-md">
              {episodeTag}
            </span>
          )}

          <div className="ios26-glass-clear absolute left-1/2 top-1/2 flex h-11 w-11 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full text-white transition-transform duration-200 group-hover:scale-105">
            <Play className="h-5 w-5 fill-white ml-0.5" />
          </div>

          {/* Barre de progression propre en bas de la vignette */}
          <div className="absolute inset-x-3 bottom-2.5 h-1 overflow-hidden rounded-full bg-white/28">
            <div
              className="h-full rounded-full bg-white"
              style={{ width: `${Math.round(ratio * 100)}%` }}
            />
          </div>
        </div>

        <div className="mt-2 truncate text-[0.86rem] font-semibold tracking-[-0.01em] text-white">
          {entry.title}
        </div>
        <div className="mt-0.5 truncate text-[0.74rem] text-white/55">
          {[episodeTag && !entry.subtitle?.startsWith(episodeTag) ? episodeTag : null, entry.subtitle, remaining]
            .filter(Boolean)
            .join(' · ')}
        </div>
      </button>

      {onRemove && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onRemove();
          }}
          aria-label={`Retirer ${entry.title} de l’historique`}
          title="Retirer de l’historique"
          className="fluid-press absolute right-2 top-2 z-10 flex h-7 w-7 items-center justify-center rounded-full bg-black/75 text-white/85 opacity-80 backdrop-blur-md transition-opacity hover:bg-black/95 hover:text-white md:opacity-0 md:group-hover:opacity-100 focus:opacity-100"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}

/**
 * Carte source compacte (inspirée de Gemio Android v1.1.0) :
 * lisible sur mobile et alignée en ligne horizontale sur desktop.
 */
export function StreamSourceCard({
  source,
  busy,
  debridLabel = 'Débrideur',
  onPlay,
  onDownload,
}: {
  source: StreamSource;
  busy: boolean;
  debridLabel?: string;
  onPlay: () => void;
  onDownload?: () => void;
}) {
  const techParts = [
    source.resolutionLabel,
    source.hdrTag,
    source.videoCodec,
    source.sourceReleaseType,
    source.formattedSize,
  ].filter(Boolean);

  return (
    <div className="ios26-surface-card rounded-[18px] px-4 py-3.5 transition-colors hover:border-white/16">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 flex-1 space-y-2">
          {/* Badges & méta haut */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[0.7rem] font-semibold text-white/90">
              {source.providerBadge}
            </span>

            {source.isRecommendedForNetwork && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#0a84ff]/20 px-2.5 py-0.5 text-[0.7rem] font-semibold text-[#64d2ff]">
                <Sparkles className="h-3 w-3" />
                Recommandé
              </span>
            )}

            {source.isCachedOnTorBox && source.isCachedOnAllDebrid ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#2ecc71]/18 px-2.5 py-0.5 text-[0.7rem] font-semibold text-[#2ecc71]">
                <Zap className="h-3 w-3" />
                En cache TorBox &amp; AllDebrid
              </span>
            ) : source.isCachedOnTorBox ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#2ecc71]/18 px-2.5 py-0.5 text-[0.7rem] font-semibold text-[#2ecc71]">
                <Zap className="h-3 w-3" />
                En cache TorBox
              </span>
            ) : source.isCachedOnAllDebrid ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#2ecc71]/18 px-2.5 py-0.5 text-[0.7rem] font-semibold text-[#2ecc71]">
                <Zap className="h-3 w-3" />
                En cache AllDebrid
              </span>
            ) : source.isCachedOnDebrid ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#2ecc71]/18 px-2.5 py-0.5 text-[0.7rem] font-semibold text-[#2ecc71]">
                <Zap className="h-3 w-3" />
                En cache
              </span>
            ) : null}

            {source.seeders > 0 && (
              <span className="ml-auto sm:ml-1 text-[0.7rem] font-medium text-white/45">
                {source.seeders} sources
              </span>
            )}
          </div>

          {/* Ligne technique */}
          <div className="text-[0.94rem] font-bold tracking-[-0.015em] text-white">
            {techParts.join(' · ')}
          </div>

          {/* Audio & Sous-titres séparés, compacts */}
          <div className="flex flex-wrap gap-x-5 gap-y-1 text-[0.78rem]">
            <div className="inline-flex items-center gap-1.5 min-w-0">
              <Music className="h-3.5 w-3.5 shrink-0 text-[#64d2ff]" />
              <span className="text-white/50">Audio :</span>
              <span className="font-semibold text-white/92 truncate">
                {formatAudio(source.audio)}
              </span>
            </div>
            <div className="inline-flex items-center gap-1.5 min-w-0">
              <Subtitles className="h-3.5 w-3.5 shrink-0 text-white/55" />
              <span className="text-white/50">ST :</span>
              <span className="font-medium text-white/85 truncate">
                {formatSubtitles(source.subtitles)}
              </span>
            </div>
          </div>

          <div
            className="truncate text-[0.7rem] text-white/38"
            title={source.fileName ?? source.rawTitle}
          >
            {source.fileName ?? source.rawTitle.split('\n')[0]}
          </div>
        </div>

        {/* Actions */}
        <div className="flex shrink-0 items-center gap-2 sm:flex-col sm:items-stretch sm:w-[138px]">
          <button
            type="button"
            disabled={busy}
            onClick={onPlay}
            className="fluid-press flex flex-1 sm:flex-initial items-center justify-center gap-1.5 rounded-full bg-white px-4 py-2 text-[0.84rem] font-bold text-black hover:bg-white/92 disabled:opacity-50"
          >
            {busy ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Play className="h-3.5 w-3.5 fill-current" />
            )}
            <span>{busy ? `${debridLabel}…` : 'Lire'}</span>
          </button>

          {source.canDownloadOffline && onDownload && (
            <button
              type="button"
              disabled={busy}
              onClick={onDownload}
              aria-label={`Télécharger le fichier depuis ${debridLabel}`}
              title={`Télécharger via ${debridLabel}`}
              className="fluid-press flex items-center justify-center gap-1.5 rounded-full bg-white/10 px-3.5 py-2 text-[0.78rem] font-semibold text-white hover:bg-white/16 disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Télécharger</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export function ConfirmSheet({
  open,
  title,
  subtitle,
  message,
  confirmLabel,
  destructive = false,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  message: string;
  confirmLabel: string;
  destructive?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <FluidGlassSheet open={open} onClose={onCancel} title={title} subtitle={subtitle}>
      <div className="space-y-4">
        <p className="text-[0.86rem] leading-relaxed text-white/80">{message}</p>
        <div className="flex gap-2.5 pt-1">
          <button
            type="button"
            onClick={onCancel}
            className="fluid-press flex-1 rounded-full bg-white/10 py-2.5 text-[0.86rem] font-semibold text-white hover:bg-white/16"
          >
            Annuler
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`fluid-press flex-1 rounded-full py-2.5 text-[0.86rem] font-bold text-white ${
              destructive ? 'bg-[#ff453a] hover:bg-[#ff564c]' : 'bg-[#0a84ff] hover:bg-[#1e90ff]'
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </FluidGlassSheet>
  );
}
