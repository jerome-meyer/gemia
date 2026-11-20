import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  Check,
  ExternalLink,
  Loader2,
  RefreshCw,
  Shield,
  Star,
} from 'lucide-react';
import {
  resolvePlaybackSource,
  searchAllSources,
  type SourceSearchResult,
} from '../api/orchestrator.ts';
import { getMediaDetail, getSeasonEpisodes } from '../api/tmdb.ts';
import { PrivateTrackerConfirmSheet, StreamSourceCard } from '../components/MediaCards.tsx';
import { DEMO_DETAIL, DEMO_PLAYBACK, DEMO_SOURCES } from '../data/demoData.ts';
import { launchIosExternalPlayer } from '../engine/iosPlayers.ts';
import { maxResultsForProviders, rankAndFilterStreams } from '../engine/streamRanker.ts';
import {
  mediaTypeLabel,
  tmdbBackdrop,
  tmdbPoster,
  type AppSettings,
  type EpisodeItem,
  type MediaDetail,
  type MediaItem,
  type ProviderFilter,
  type ResolvedPlayback,
  type StreamFilterMode,
  type StreamSource,
  type StremioAddonConfig,
} from '../types/models.ts';

interface DetailScreenProps {
  media: MediaItem;
  settings: AppSettings;
  addons: StremioAddonConfig[];
  isFavorite: boolean;
  onToggleFavorite: (item: MediaItem) => void;
  onBack: () => void;
  onStartNativePlayback: (
    playback: ResolvedPlayback,
    detail: MediaDetail,
    season: number | null,
    episode: number | null,
  ) => void;
  onOpenFallbackSheet: (
    playback: ResolvedPlayback,
    detail: MediaDetail,
    season: number | null,
    episode: number | null,
  ) => void;
  demoMode: boolean;
}

export function DetailScreen({
  media,
  settings,
  addons,
  isFavorite,
  onToggleFavorite,
  onBack,
  onStartNativePlayback,
  onOpenFallbackSheet,
  demoMode,
}: DetailScreenProps) {
  const [detail, setDetail] = useState<MediaDetail | null>(demoMode ? DEMO_DETAIL : null);
  const [loadingDetail, setLoadingDetail] = useState(!demoMode);
  const [selectedSeason, setSelectedSeason] = useState<number>(1);
  const [episodes, setEpisodes] = useState<EpisodeItem[]>([]);
  const [selectedEpisode, setSelectedEpisode] = useState<number>(1);

  const [selectedProviders, setSelectedProviders] = useState<ProviderFilter[]>([]);
  const [filterMode, setFilterMode] = useState<StreamFilterMode>('ALL_ELIGIBLE');
  const [sourceResult, setSourceResult] = useState<SourceSearchResult | null>(null);
  const [loadingSources, setLoadingSources] = useState(false);

  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [pendingPrivateConfirm, setPendingPrivateConfirm] = useState<StreamSource | null>(null);
  const [lastResolved, setLastResolved] = useState<ResolvedPlayback | null>(
    demoMode ? DEMO_PLAYBACK : null,
  );

  // Chargement fiche TMDB
  useEffect(() => {
    if (demoMode) {
      setDetail(DEMO_DETAIL);
      setLoadingDetail(false);
      return;
    }
    if (!settings.tmdbApiKey.trim()) {
      setLoadingDetail(false);
      return;
    }
    let cancelled = false;
    setLoadingDetail(true);
    void getMediaDetail(settings.tmdbApiKey, media.id, media.mediaType)
      .then((d) => {
        if (cancelled) return;
        setDetail(d);
        if (d.seasons.length > 0) {
          setSelectedSeason(d.seasons[0].seasonNumber);
          setSelectedEpisode(1);
        }
      })
      .catch((err) => {
        if (!cancelled) setErrorBanner(err instanceof Error ? err.message : 'Erreur fiche TMDB');
      })
      .finally(() => {
        if (!cancelled) setLoadingDetail(false);
      });
    return () => {
      cancelled = true;
    };
  }, [demoMode, media.id, media.mediaType, settings.tmdbApiKey]);

  // Chargement épisodes si série/animé
  useEffect(() => {
    if (demoMode || !detail || detail.item.mediaType === 'MOVIE') return;
    if (!settings.tmdbApiKey.trim()) return;
    let cancelled = false;
    void getSeasonEpisodes(settings.tmdbApiKey, detail.item.id, selectedSeason).then((eps) => {
      if (cancelled) return;
      setEpisodes(eps);
      if (eps.length > 0 && !eps.some((e) => e.episodeNumber === selectedEpisode)) {
        setSelectedEpisode(eps[0].episodeNumber);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [demoMode, detail, selectedSeason, selectedEpisode, settings.tmdbApiKey]);

  // Chargement des sources
  const fetchSources = useCallback(
    async (includePrivateExplicitly = false) => {
      if (!detail) return;
      if (demoMode) {
        setSourceResult({
          allRawSources: DEMO_SOURCES,
          rankedSources: DEMO_SOURCES,
          networkProfile: {
            label: 'Fibre / Wi-Fi rapide',
            estimatedMbps: 50,
            recommendedMaxRes: 2160,
            recommendedMaxBitrateMbps: 30,
          },
          privateTrackersQueried: true,
          privateTrackersAvailable: true,
          usedAutomaticPrivateFallback: false,
          torrentioCount: 1,
          addonCount: 0,
          c411Count: 1,
          tr4kerCount: 1,
        });
        return;
      }

      setLoadingSources(true);
      setErrorBanner(null);
      try {
        const res = await searchAllSources({
          detail,
          settings,
          addons,
          season: detail.item.mediaType === 'MOVIE' ? null : selectedSeason,
          episode: detail.item.mediaType === 'MOVIE' ? null : selectedEpisode,
          includePrivateExplicitly,
          filterMode,
          selectedProviders,
        });
        setSourceResult(res);
      } catch (err) {
        setErrorBanner(err instanceof Error ? err.message : 'Erreur recherche sources');
      } finally {
        setLoadingSources(false);
      }
    },
    [addons, demoMode, detail, filterMode, selectedEpisode, selectedProviders, selectedSeason, settings],
  );

  useEffect(() => {
    if (detail) {
      void fetchSources(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detail, selectedSeason, selectedEpisode]);

  // Re-classement local instantané au changement de filtre ou fournisseur
  const displayedSources = useMemo(() => {
    if (!sourceResult || !detail) return [];
    return rankAndFilterStreams(
      sourceResult.allRawSources,
      detail.runtimeMinutes,
      sourceResult.networkProfile,
      settings,
      filterMode,
      selectedProviders,
    );
  }, [detail, filterMode, selectedProviders, settings, sourceResult]);

  const activeCap = maxResultsForProviders(selectedProviders);

  const toggleProvider = (provider: ProviderFilter) => {
    setSelectedProviders((prev) =>
      prev.includes(provider) ? prev.filter((p) => p !== provider) : [...prev, provider],
    );
  };

  const executePlay = async (source: StreamSource) => {
    if (!detail) return;
    const season = detail.item.mediaType === 'MOVIE' ? null : selectedSeason;
    const episode = detail.item.mediaType === 'MOVIE' ? null : selectedEpisode;
    const subtitle =
      season != null && episode != null
        ? `S${String(season).padStart(2, '0')}E${String(episode).padStart(2, '0')} · ${source.resolutionLabel}`
        : `${source.resolutionLabel} · ${source.formattedSize}`;

    if (demoMode) {
      const pb: ResolvedPlayback = {
        streamUrl: source.directStreamUrl ?? DEMO_PLAYBACK.streamUrl,
        title: detail.item.title,
        subtitle,
        isFromCache: source.isCachedOnTorBox,
        source,
      };
      setLastResolved(pb);
      onOpenFallbackSheet(pb, detail, season, episode);
      return;
    }

    setResolvingId(source.id);
    setErrorBanner(null);
    try {
      const playback = await resolvePlaybackSource({
        source,
        title: detail.item.title,
        subtitle,
        settings,
        season,
        episode,
      });
      setLastResolved(playback);

      if (settings.playerChoice === 'ask') {
        onOpenFallbackSheet(playback, detail, season, episode);
      } else if (settings.playerChoice === 'default') {
        onStartNativePlayback(playback, detail, season, episode);
      } else {
        launchIosExternalPlayer(settings.playerChoice, playback.streamUrl, playback.title);
      }
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Impossible de résoudre la source TorBox');
    } finally {
      setResolvingId(null);
    }
  };

  const handlePlayRequest = (source: StreamSource) => {
    if (
      source.isPrivateTracker &&
      !source.isCachedOnTorBox &&
      settings.confirmBeforePrivateUncached
    ) {
      setPendingPrivateConfirm(source);
      return;
    }
    void executePlay(source);
  };

  const handleDownloadTorrentioOnly = async (source: StreamSource) => {
    if (!source.canDownloadOffline || !detail) return;
    setResolvingId(source.id);
    setErrorBanner(null);
    try {
      const playback = await resolvePlaybackSource({
        source,
        title: detail.item.title,
        subtitle: null,
        settings,
        season: detail.item.mediaType === 'MOVIE' ? null : selectedSeason,
        episode: detail.item.mediaType === 'MOVIE' ? null : selectedEpisode,
      });
      const a = document.createElement('a');
      a.href = playback.streamUrl;
      a.target = '_blank';
      a.rel = 'noreferrer';
      a.download = source.fileName || `${detail.item.title}.mkv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Téléchargement impossible');
    } finally {
      setResolvingId(null);
    }
  };

  const backdrop = tmdbBackdrop(detail?.item.backdropPath ?? media.backdropPath);
  const poster = tmdbPoster(detail?.item.posterPath ?? media.posterPath);
  const currentItem = detail?.item ?? media;

  return (
    <div className="min-h-dvh pb-32 md:pb-14">
      {/* Immersive Backdrop + Clear Liquid Glass floating orbs */}
      <div className="relative h-[300px] sm:h-[360px] w-full overflow-hidden bg-[#0e111b]">
        {backdrop && <img src={backdrop} alt={currentItem.title} className="h-full w-full object-cover" />}
        <div className="absolute inset-0 bg-gradient-to-t from-[#06070b] via-[#06070b]/45 to-black/30" />

        <div className="safe-top absolute inset-x-4 top-3 z-20 flex items-center justify-between md:inset-x-8">
          <button
            type="button"
            onClick={onBack}
            aria-label="Retour"
            className="fluid-press ios26-glass-clear flex h-10 w-10 items-center justify-center rounded-full text-white"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>

          <button
            type="button"
            onClick={() => onToggleFavorite(currentItem)}
            aria-label={isFavorite ? 'Retirer de ma liste' : 'Ajouter à ma liste'}
            className="fluid-press ios26-glass-clear flex h-10 w-10 items-center justify-center rounded-full text-white"
          >
            {isFavorite ? (
              <Check className="h-5 w-5 text-[#30d158]" />
            ) : (
              <Bookmark className="h-5 w-5" />
            )}
          </button>
        </div>
      </div>

      {/* Header info */}
      <div className="-mt-20 relative z-10 px-4 md:px-8 max-w-5xl">
        <div className="flex gap-4 items-end">
          {poster && (
            <img
              src={poster}
              alt={currentItem.title}
              className="h-36 w-24 sm:h-44 sm:w-30 shrink-0 rounded-[18px] object-cover ring-1 ring-white/15 shadow-2xl"
            />
          )}
          <div className="min-w-0 pb-1">
            <div className="flex flex-wrap items-center gap-2 text-[0.75rem] font-semibold text-white/75">
              <span className="rounded-full bg-white/12 px-2.5 py-0.5">
                {mediaTypeLabel(currentItem.mediaType)}
              </span>
              {currentItem.releaseYear && <span>{currentItem.releaseYear}</span>}
              {detail?.runtimeMinutes && <span>{detail.runtimeMinutes} min</span>}
              {currentItem.voteAverage > 0 && (
                <span className="inline-flex items-center gap-1 text-white">
                  <Star className="h-3 w-3 fill-[#ffd60a] text-[#ffd60a]" />
                  {currentItem.voteAverage.toFixed(1)}
                </span>
              )}
            </div>
            <h1 className="type-display mt-1.5 text-white">{currentItem.title}</h1>
            {detail?.genres && detail.genres.length > 0 && (
              <div className="mt-1 text-[0.78rem] text-white/55">{detail.genres.join(' · ')}</div>
            )}
          </div>
        </div>

        {currentItem.overview && (
          <p className="mt-4 text-[0.9rem] leading-relaxed text-white/75">{currentItem.overview}</p>
        )}

        {/* Sélecteur Saisons / Épisodes */}
        {detail && detail.item.mediaType !== 'MOVIE' && detail.seasons.length > 0 && (
          <div className="mt-6 space-y-3">
            <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
              {detail.seasons.map((s) => (
                <button
                  key={s.seasonNumber}
                  type="button"
                  onClick={() => {
                    setSelectedSeason(s.seasonNumber);
                    setSelectedEpisode(1);
                  }}
                  className={`fluid-press shrink-0 rounded-full px-4 py-1.5 text-[0.82rem] font-semibold ${
                    selectedSeason === s.seasonNumber
                      ? 'bg-white text-[#06070b]'
                      : 'bg-white/10 text-white/75'
                  }`}
                >
                  Saison {s.seasonNumber}
                </button>
              ))}
            </div>

            {episodes.length > 0 && (
              <div className="no-scrollbar flex gap-2.5 overflow-x-auto pb-1">
                {episodes.map((ep) => (
                  <button
                    key={ep.episodeNumber}
                    type="button"
                    onClick={() => setSelectedEpisode(ep.episodeNumber)}
                    className={`fluid-press w-[210px] shrink-0 rounded-2xl border p-3 text-left transition-colors ${
                      selectedEpisode === ep.episodeNumber
                        ? 'border-[#0a84ff] bg-[#0a84ff]/16'
                        : 'border-white/10 bg-[#151720]'
                    }`}
                  >
                    <div className="text-[0.72rem] font-bold text-[#64d2ff]">
                      Épisode {ep.episodeNumber}
                    </div>
                    <div className="mt-0.5 truncate text-[0.84rem] font-semibold text-white">
                      {ep.name}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Bannière d’erreur */}
        {errorBanner && (
          <div className="mt-4 rounded-2xl bg-[#ff453a]/15 border border-[#ff453a]/30 px-4 py-3 text-[0.84rem] text-[#ff938c]">
            {errorBanner}
          </div>
        )}

        {/* Bouton persistant « Ça ne marche pas ? Essayer une autre application » */}
        {lastResolved && detail && (
          <div className="mt-5 rounded-3xl ios26-glass-regular p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[0.82rem] font-bold text-white">
                Lien TorBox prêt · Changer de lecteur iOS / Web
              </div>
              <div className="truncate text-[0.74rem] text-white/60">
                Lecteur par défaut, VLC, Outplayer ou Infuse en un clic.
              </div>
            </div>
            <button
              type="button"
              onClick={() =>
                onOpenFallbackSheet(
                  lastResolved,
                  detail,
                  detail.item.mediaType === 'MOVIE' ? null : selectedSeason,
                  detail.item.mediaType === 'MOVIE' ? null : selectedEpisode,
                )
              }
              className="fluid-press inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-2 text-[0.8rem] font-bold text-[#06070b]"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Ça ne marche pas ?
            </button>
          </div>
        )}

        {/* Section Sources */}
        <section className="mt-7">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="type-section text-white">Sources disponibles</h2>
              {sourceResult && (
                <p className="mt-0.5 text-[0.76rem] text-white/55">
                  {displayedSources.length} affichées (max {activeCap}) · Torrentio :{' '}
                  {sourceResult.torrentioCount} · C411 : {sourceResult.c411Count} · Tr4ker :{' '}
                  {sourceResult.tr4kerCount}
                </p>
              )}
            </div>

            <button
              type="button"
              onClick={() => void fetchSources(sourceResult?.privateTrackersQueried ?? false)}
              disabled={loadingSources}
              aria-label="Recharger les sources"
              className="fluid-press flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white"
            >
              <RefreshCw className={`h-4 w-4 ${loadingSources ? 'animate-spin' : ''}`} />
            </button>
          </div>

          {/* Filtre multi-sélection fournisseurs (1 source = max 10 ; 0/2/3 = max 15) */}
          <div className="no-scrollbar mt-3 flex gap-2 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setSelectedProviders([])}
              className={`fluid-press shrink-0 rounded-full px-3.5 py-1.5 text-[0.78rem] font-semibold ${
                selectedProviders.length === 0
                  ? 'bg-white text-[#06070b]'
                  : 'bg-white/10 text-white/75'
              }`}
            >
              Toutes sources (15)
            </button>
            {(
              [
                ['TORRENTIO', 'Torrentio'],
                ['C411', 'C411'],
                ['TR4KER', 'Tr4ker'],
              ] as const
            ).map(([id, label]) => {
              const active = selectedProviders.includes(id);
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => toggleProvider(id)}
                  className={`fluid-press shrink-0 rounded-full px-3.5 py-1.5 text-[0.78rem] font-semibold ${
                    active ? 'bg-[#0a84ff] text-white' : 'bg-white/10 text-white/75'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          {/* Filtres audio / sous-titres / cache */}
          <div className="no-scrollbar mt-2 flex gap-2 overflow-x-auto pb-1">
            {(
              [
                ['ALL_ELIGIBLE', 'Recommandés'],
                ['FRENCH_AUDIO_ONLY', 'VF / VFF / MULTI'],
                ['VOSTFR_ONLY', 'VOSTFR'],
                ['CACHED_ONLY', 'En cache TorBox'],
                ['SHOW_EVERYTHING', 'Tout afficher'],
              ] as const
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                onClick={() => setFilterMode(mode)}
                className={`fluid-press shrink-0 rounded-full px-3 py-1 text-[0.75rem] font-semibold border ${
                  filterMode === mode
                    ? 'border-[#64d2ff]/70 bg-[#0a84ff]/20 text-[#64d2ff]'
                    : 'border-white/10 bg-white/[0.04] text-white/65'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Bouton manuel trackers privés en mode anti-ratio */}
          {sourceResult &&
            sourceResult.privateTrackersAvailable &&
            !sourceResult.privateTrackersQueried && (
              <button
                type="button"
                onClick={() => void fetchSources(true)}
                className="fluid-press mt-3 inline-flex items-center gap-2 rounded-full bg-white/10 px-4 py-2 text-[0.78rem] font-semibold text-white/85 hover:bg-white/15"
              >
                <Shield className="h-3.5 w-3.5 text-[#ffd60a]" />
                Rechercher aussi sur les trackers privés (C411 / Tr4ker)
              </button>
            )}

          {/* Liste des sources */}
          <div className="mt-4 space-y-3">
            {loadingDetail || loadingSources ? (
              <div className="flex items-center justify-center py-14 text-white/60">
                <Loader2 className="h-5 w-5 animate-spin mr-2" />
                Analyse des sources et du cache TorBox...
              </div>
            ) : displayedSources.length === 0 ? (
              <div className="ios26-surface-card rounded-3xl p-6 text-center text-[0.88rem] text-white/60">
                Aucune source ne correspond aux filtres sélectionnés. Essayez « Tout afficher » ou
                élargissez les fournisseurs.
              </div>
            ) : (
              displayedSources.map((src) => (
                <StreamSourceCard
                  key={src.id}
                  source={src}
                  busy={resolvingId === src.id}
                  onPlay={() => handlePlayRequest(src)}
                  onDownload={
                    src.canDownloadOffline ? () => void handleDownloadTorrentioOnly(src) : undefined
                  }
                />
              ))
            )}
          </div>
        </section>
      </div>

      <PrivateTrackerConfirmSheet
        source={pendingPrivateConfirm}
        onCancel={() => setPendingPrivateConfirm(null)}
        onConfirm={() => {
          const target = pendingPrivateConfirm;
          setPendingPrivateConfirm(null);
          if (target) void executePlay(target);
        }}
      />
    </div>
  );
}
