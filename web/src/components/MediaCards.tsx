import {
  Download,
  Film,
  Music,
  Play,
  ShieldAlert,
  Sparkles,
  Star,
  Subtitles,
  Zap,
} from 'lucide-react';
import {
  formatAudio,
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
  widthClass = 'w-[128px] sm:w-[146px]',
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
      <div className="relative aspect-[2/3] w-full overflow-hidden rounded-[18px] bg-[#151720] ring-1 ring-white/10 transition-transform duration-200 group-hover:scale-[1.02]">
        {posterUrl ? (
          <img
            src={posterUrl}
            alt={item.title}
            loading="lazy"
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-gradient-to-b from-[#1e212e] to-[#11131b] p-3 text-center">
            <Film className="h-6 w-6 text-white/35" />
            <span className="line-clamp-3 text-[0.72rem] font-medium text-white/60">
              {item.title}
            </span>
          </div>
        )}

        {item.voteAverage > 0 && (
          <div className="absolute right-2 top-2 flex items-center gap-1 rounded-full bg-black/65 px-2 py-0.5 text-[0.68rem] font-semibold text-white backdrop-blur-md">
            <Star className="h-2.5 w-2.5 fill-[#ffd60a] text-[#ffd60a]" />
            <span>{item.voteAverage.toFixed(1)}</span>
          </div>
        )}
      </div>

      <div className="mt-2 truncate text-[0.83rem] font-semibold tracking-[-0.01em] text-white/95">
        {item.title}
      </div>
      <div className="mt-0.5 text-[0.72rem] text-white/50">
        {mediaTypeLabel(item.mediaType)}
        {item.releaseYear ? ` · ${item.releaseYear}` : ''}
      </div>
    </button>
  );
}

export function ContinueWatchingCard({
  entry,
  onClick,
}: {
  entry: WatchProgressEntry;
  onClick: () => void;
}) {
  const imgUrl = tmdbBackdrop(entry.backdropPath) || tmdbPoster(entry.posterPath);
  const ratio =
    entry.durationSec > 0 ? Math.max(0.03, Math.min(1, entry.positionSec / entry.durationSec)) : 0.1;

  return (
    <button
      type="button"
      onClick={onClick}
      className="fluid-press group w-[236px] sm:w-[264px] shrink-0 text-left"
    >
      <div className="relative aspect-video w-full overflow-hidden rounded-[20px] bg-[#151720] ring-1 ring-white/12">
        {imgUrl ? (
          <img
            src={imgUrl}
            alt={entry.title}
            loading="lazy"
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="h-full w-full bg-gradient-to-br from-[#1d2233] to-[#0e1017]" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/15 to-transparent" />

        <div className="ios26-glass-clear absolute left-1/2 top-1/2 flex h-11 w-11 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full text-white">
          <Play className="h-5 w-5 fill-white ml-0.5" />
        </div>

        <div className="absolute inset-x-3 bottom-2.5">
          <div className="truncate text-[0.85rem] font-semibold text-white">{entry.title}</div>
          {entry.subtitle && (
            <div className="truncate text-[0.72rem] text-white/70">{entry.subtitle}</div>
          )}
          <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-white/25">
            <div
              className="h-full rounded-full bg-white"
              style={{ width: `${Math.round(ratio * 100)}%` }}
            />
          </div>
        </div>
      </div>
    </button>
  );
}

export function StreamSourceCard({
  source,
  busy,
  onPlay,
  onDownload,
}: {
  source: StreamSource;
  busy: boolean;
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
    <div className="ios26-surface-card rounded-[22px] p-4 transition-colors">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[0.72rem] font-semibold text-white/90">
            {source.providerBadge}
          </span>

          {source.isRecommendedForNetwork && (
            <span className="inline-flex items-center gap-1 rounded-full bg-[#0a84ff]/20 px-2.5 py-0.5 text-[0.72rem] font-semibold text-[#64d2ff]">
              <Sparkles className="h-3 w-3" />
              Recommandé
            </span>
          )}

          {source.isCachedOnTorBox ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-[#30d158]/18 px-2.5 py-0.5 text-[0.72rem] font-semibold text-[#30d158]">
              <Zap className="h-3 w-3" />
              En cache TorBox
            </span>
          ) : source.isPrivateTracker ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-[#ffd60a]/16 px-2.5 py-0.5 text-[0.72rem] font-semibold text-[#ffd60a]">
              <ShieldAlert className="h-3 w-3" />
              Privé · Non caché (ratio)
            </span>
          ) : null}
        </div>

        {source.seeders > 0 && (
          <span className="text-[0.72rem] font-medium text-white/45">
            {source.seeders} sources
          </span>
        )}
      </div>

      {/* Résumé technique épuré */}
      <div className="mt-2.5 text-[0.95rem] font-bold tracking-[-0.015em] text-white">
        {techParts.join(' · ')}
      </div>

      {/* Lignes séparées Bande son & Sous-titres (drapeaux uniquement, aucun autre emoji) */}
      <div className="mt-2.5 space-y-1.5 rounded-2xl bg-black/25 px-3 py-2.5 border border-white/[0.06]">
        <div className="flex items-center gap-2 text-[0.8rem]">
          <Music className="h-3.5 w-3.5 shrink-0 text-[#64d2ff]" />
          <span className="font-medium text-white/55">Audio :</span>
          <span className="font-semibold text-white/92">{formatAudio(source.audio)}</span>
        </div>
        <div className="flex items-center gap-2 text-[0.8rem]">
          <Subtitles className="h-3.5 w-3.5 shrink-0 text-white/60" />
          <span className="font-medium text-white/55">Sous-titres :</span>
          <span className="font-medium text-white/85">{formatSubtitles(source.subtitles)}</span>
        </div>
      </div>

      <div className="mt-2 truncate text-[0.72rem] text-white/40" title={source.fileName ?? source.rawTitle}>
        {source.fileName ?? source.rawTitle.split('\n')[0]}
      </div>

      <div className="mt-3.5 flex items-center gap-2.5">
        <button
          type="button"
          disabled={busy}
          onClick={onPlay}
          className="fluid-press flex flex-1 items-center justify-center gap-2 rounded-full bg-white px-4 py-2.5 text-[0.88rem] font-bold text-[#06070b] disabled:opacity-50"
        >
          <Play className="h-4 w-4 fill-current" />
          {busy ? 'Résolution TorBox...' : 'Lire'}
        </button>

        {/* Téléchargement strictement réservé à Torrentio */}
        {source.canDownloadOffline && onDownload && (
          <button
            type="button"
            disabled={busy}
            onClick={onDownload}
            aria-label="Télécharger le fichier depuis TorBox"
            title="Télécharger (Torrentio uniquement)"
            className="fluid-press flex items-center justify-center gap-1.5 rounded-full bg-white/10 px-4 py-2.5 text-[0.84rem] font-semibold text-white hover:bg-white/15 disabled:opacity-50"
          >
            <Download className="h-4 w-4" />
            <span className="hidden sm:inline">Télécharger</span>
          </button>
        )}
      </div>
    </div>
  );
}

export function PrivateTrackerConfirmSheet({
  source,
  onCancel,
  onConfirm,
}: {
  source: StreamSource | null;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <FluidGlassSheet
      open={Boolean(source)}
      onClose={onCancel}
      title="Tracker privé non caché"
      subtitle="Protection anti-ratio activée"
    >
      <div className="space-y-4">
        <div className="rounded-2xl bg-[#ffd60a]/10 border border-[#ffd60a]/25 p-3.5 text-[0.84rem] leading-relaxed text-white/85">
          Cette release provient de <strong>{source?.providerBadge}</strong> et n’est pas encore en
          cache sur TorBox. Si vous la lancez, TorBox téléchargera le fichier avec le{' '}
          <strong>seed activé (mode seed=2)</strong> pour protéger votre ratio, mais cela comptera
          dans votre téléchargement sur le tracker.
        </div>

        {source && (
          <div className="rounded-2xl bg-white/[0.05] p-3 text-[0.8rem] text-white/75">
            <div className="font-semibold text-white">
              {source.resolutionLabel} · {source.formattedSize}
            </div>
            <div className="mt-1 truncate text-white/55">{source.fileName ?? source.rawTitle}</div>
          </div>
        )}

        <div className="flex gap-2.5 pt-1">
          <button
            type="button"
            onClick={onCancel}
            className="fluid-press flex-1 rounded-full bg-white/10 py-3 text-[0.88rem] font-semibold text-white"
          >
            Annuler
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="fluid-press flex-1 rounded-full bg-[#0a84ff] py-3 text-[0.88rem] font-bold text-white"
          >
            Lancer (seed=2)
          </button>
        </div>
      </div>
    </FluidGlassSheet>
  );
}
