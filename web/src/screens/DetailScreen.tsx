import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Bookmark,
  CalendarClock,
  Check,
  ChevronDown,
  ExternalLink,
  Info,
  Loader2,
  Play,
  RefreshCw,
  Star,
} from 'lucide-react';
import {
  resolvePlaybackSource,
  searchAllSources,
  type SourceSearchResult,
} from '../api/orchestrator.ts';
import { getMediaDetail, getSeasonEpisodes, getTrailerVideo } from '../api/tmdb.ts';
import { StreamSourceCard } from '../components/MediaCards.tsx';
import { YoutubeTrailerCard } from '../components/YoutubeTrailerCard.tsx';
import { DEMO_DETAIL, DEMO_PLAYBACK, DEMO_SOURCES } from '../data/demoData.ts';
import { launchIosExternalPlayer } from '../engine/iosPlayers.ts';
import {
  buildRecentQualityWarning,
  evaluateEpisodeRelease,
  evaluateTitleRelease,
  formatIsoDateFr,
  isFutureIsoDate,
} from '../engine/releaseStatus.ts';
import { MAX_DISPLAYED_SOURCES, rankAndFilterStreams } from '../engine/streamRanker.ts';
import { resolveActiveDebridProvider } from '../store/useGemioStore.ts';
import {
  debridProviderLabel,
  formatEpisodeCode,
  mediaTypeLabel,
  tmdbBackdrop,
  tmdbPoster,
  tmdbStill,
  type AppSettings,
  type EpisodeItem,
  type MediaDetail,
  type MediaItem,
  type ResolvedPlayback,
  type StreamFilterMode,
  type StreamSource,
  type StremioAddonConfig,
  type TrailerVideo,
  type WatchProgressEntry,
} from '../types/models.ts';

interface DetailScreenProps {
  media: MediaItem;
  initialSeason?: number | null;
  initialEpisode?: number | null;
  progress: WatchProgressEntry[];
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
  externalNotice?: string | null;
  onClearExternalNotice?: () => void;
  demoMode: boolean;
}

export function DetailScreen({
  media,
  initialSeason = null,
  initialEpisode = null,
  progress,
  settings,
  addons,
  isFavorite,
  onToggleFavorite,
  onBack,
  onStartNativePlayback,
  onOpenFallbackSheet,
  externalNotice = null,
  onClearExternalNotice,
  demoMode,
}: DetailScreenProps) {
  const activeDebrid = resolveActiveDebridProvider(settings);
  const debridLabel = debridProviderLabel(activeDebrid);

  // Retrouve le dernier épisode regardé pour cette série si non précisé à l'ouverture
  const latestShowProgress = useMemo(() => {
    if (media.mediaType === 'MOVIE') return null;
    return (
      progress
        .filter((p) => p.tmdbId === media.id && p.mediaType === media.mediaType && p.season != null)
        .sort((a, b) => b.updatedAt - a.updatedAt)[0] ?? null
    );
  }, [media.id, media.mediaType, progress]);

  const [detail, setDetail] = useState<MediaDetail | null>(demoMode ? DEMO_DETAIL : null);
  const [loadingDetail, setLoadingDetail] = useState(!demoMode);
  const [selectedSeason, setSelectedSeason] = useState<number>(
    initialSeason ?? latestShowProgress?.season ?? 1,
  );
  const [episodes, setEpisodes] = useState<EpisodeItem[]>([]);
  const [loadingEpisodes, setLoadingEpisodes] = useState(false);
  const [trailer, setTrailer] = useState<TrailerVideo | null>(null);
  const [selectedEpisode, setSelectedEpisode] = useState<number>(
    initialEpisode ?? latestShowProgress?.episode ?? 1,
  );

  // Vue 2 dédiée « Sources » : ne s'ouvre qu'au clic sur un épisode ou sur « Voir les sources » d'un film
  const [showSourcesPage, setShowSourcesPage] = useState<boolean>(
    () => Boolean(externalNotice),
  );
  const [seasonMenuOpen, setSeasonMenuOpen] = useState(false);

  const [filterMode, setFilterMode] = useState<StreamFilterMode>('ALL_ELIGIBLE');
  const [sourceResult, setSourceResult] = useState<SourceSearchResult | null>(null);
  const [loadingSources, setLoadingSources] = useState(false);

  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [lastResolved, setLastResolved] = useState<ResolvedPlayback | null>(
    demoMode ? DEMO_PLAYBACK : null,
  );

  const fetchSeqRef = useRef(0);
  const initialSelectionAppliedRef = useRef(false);

  // Si on revient du lecteur après un fallback « Épisode suivant », ouvre directement la page Sources de l'épisode suivant
  useEffect(() => {
    if (initialSeason != null) setSelectedSeason(initialSeason);
    if (initialEpisode != null) setSelectedEpisode(initialEpisode);
    if (externalNotice) {
      setShowSourcesPage(true);
    }
  }, [externalNotice, initialEpisode, initialSeason]);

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
    const controller = new AbortController();
    setLoadingDetail(true);
    setErrorBanner(null);

    void getMediaDetail(settings.tmdbApiKey, media.id, media.mediaType, controller.signal)
      .then((d) => {
        if (controller.signal.aborted) return;
        setDetail(d);
        if (d.seasons.length > 0 && !initialSelectionAppliedRef.current) {
          initialSelectionAppliedRef.current = true;
          const desiredSeason = initialSeason ?? latestShowProgress?.season ?? null;
          const hasDesiredSeason =
            desiredSeason != null && d.seasons.some((s) => s.seasonNumber === desiredSeason);
          setSelectedSeason(hasDesiredSeason ? desiredSeason : d.seasons[0].seasonNumber);
          setSelectedEpisode(
            hasDesiredSeason ? (initialEpisode ?? latestShowProgress?.episode ?? 1) : 1,
          );
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setErrorBanner(err instanceof Error ? err.message : 'Erreur fiche TMDB');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingDetail(false);
      });

    return () => controller.abort();
  }, [
    demoMode,
    initialEpisode,
    initialSeason,
    latestShowProgress?.episode,
    latestShowProgress?.season,
    media.id,
    media.mediaType,
    settings.tmdbApiKey,
  ]);

  // Chargement épisodes de la saison active
  useEffect(() => {
    if (demoMode || !detail || detail.item.mediaType === 'MOVIE') return;
    if (!settings.tmdbApiKey.trim()) return;
    const controller = new AbortController();
    setLoadingEpisodes(true);

    void getSeasonEpisodes(
      settings.tmdbApiKey,
      detail.item.id,
      selectedSeason,
      controller.signal,
    )
      .then((eps) => {
        if (controller.signal.aborted) return;
        setEpisodes(eps);
        setSelectedEpisode((cur) =>
          eps.length > 0 && !eps.some((e) => e.episodeNumber === cur) ? eps[0].episodeNumber : cur,
        );
      })
      .catch(() => {
        if (!controller.signal.aborted) setEpisodes([]);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingEpisodes(false);
      });

    return () => controller.abort();
  }, [demoMode, detail, selectedSeason, settings.tmdbApiKey]);

  // Chargement de la bande-annonce YouTube (film ou par saison pour séries/animés)
  useEffect(() => {
    if (!detail) return;
    if (demoMode) {
      setTrailer({
        youtubeKey: 'Way9Dexny3w',
        name:
          detail.item.mediaType === 'MOVIE'
            ? `Bande-annonce officielle — ${detail.item.title}`
            : `Bande-annonce Saison ${selectedSeason} — ${detail.item.title}`,
        language: 'fr',
        official: true,
        isSeasonSpecific: detail.item.mediaType !== 'MOVIE',
        seasonNumber: detail.item.mediaType === 'MOVIE' ? null : selectedSeason,
      });
      return;
    }
    if (!settings.tmdbApiKey.trim()) {
      setTrailer(null);
      return;
    }

    const controller = new AbortController();
    setTrailer(null);
    getTrailerVideo(
      settings.tmdbApiKey,
      detail.item.id,
      detail.item.mediaType,
      detail.item.mediaType === 'MOVIE' ? null : selectedSeason,
      controller.signal,
    )
      .then((vid) => {
        if (!controller.signal.aborted) setTrailer(vid);
      })
      .catch(() => {
        if (!controller.signal.aborted) setTrailer(null);
      });

    return () => controller.abort();
  }, [demoMode, detail, selectedSeason, settings.tmdbApiKey]);

  // Recherche des sources UNIQUEMENT lorsque la vue Sources est ouverte
  const fetchSources = useCallback(
    async (seasonOverride?: number | null, episodeOverride?: number | null) => {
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
          debridProvider: activeDebrid,
          torrentioCount: DEMO_SOURCES.length,
          addonCount: 0,
        });
        return;
      }

      const seq = ++fetchSeqRef.current;
      setLoadingSources(true);
      setErrorBanner(null);
      setSourceResult(null);
      setLastResolved(null);
      const effectiveSeason =
        detail.item.mediaType === 'MOVIE' ? null : (seasonOverride ?? selectedSeason);
      const effectiveEpisode =
        detail.item.mediaType === 'MOVIE' ? null : (episodeOverride ?? selectedEpisode);

      try {
        const res = await searchAllSources({
          detail,
          settings,
          addons,
          season: effectiveSeason,
          episode: effectiveEpisode,
          filterMode,
        });
        if (seq !== fetchSeqRef.current) return;
        setSourceResult(res);
      } catch (err) {
        if (seq !== fetchSeqRef.current) return;
        setErrorBanner(err instanceof Error ? err.message : 'Erreur recherche sources');
      } finally {
        if (seq === fetchSeqRef.current) setLoadingSources(false);
      }
    },
    [activeDebrid, addons, demoMode, detail, filterMode, selectedEpisode, selectedSeason, settings],
  );

  // Déclenche la recherche dès qu'on ouvre la page Sources (sauf si le titre/épisode n'est pas encore sorti)
  useEffect(() => {
    if (!showSourcesPage || !detail) return;
    const rel =
      detail.item.mediaType === 'MOVIE'
        ? evaluateTitleRelease(detail)
        : evaluateEpisodeRelease(
            episodes.find((e) => e.episodeNumber === selectedEpisode) ?? null,
            detail,
          );
    if (rel.state === 'NOT_YET_RELEASED') {
      setSourceResult(null);
      setLoadingSources(false);
      return;
    }
    void fetchSources();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showSourcesPage, detail, selectedSeason, selectedEpisode]);

  const openSourcesForEpisode = (epNum: number) => {
    setSelectedEpisode(epNum);
    onClearExternalNotice?.();
    setShowSourcesPage(true);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  };

  const openSourcesForMovie = () => {
    onClearExternalNotice?.();
    setShowSourcesPage(true);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  };

  // Re-classement local instantané au changement de filtre
  const displayedSources = useMemo(() => {
    if (!sourceResult || !detail) return [];
    return rankAndFilterStreams(
      sourceResult.allRawSources,
      detail.runtimeMinutes,
      sourceResult.networkProfile,
      settings,
      filterMode,
    );
  }, [detail, filterMode, settings, sourceResult]);

  // Progression par épisode pour les vignettes
  const episodeProgressMap = useMemo(() => {
    const map = new Map<string, WatchProgressEntry>();
    for (const p of progress) {
      if (
        p.tmdbId === media.id &&
        p.mediaType === media.mediaType &&
        p.season != null &&
        p.episode != null
      ) {
        map.set(`${p.season}:${p.episode}`, p);
      }
    }
    return map;
  }, [media.id, media.mediaType, progress]);

  const executePlay = async (source: StreamSource) => {
    if (!detail) return;
    const season = detail.item.mediaType === 'MOVIE' ? null : selectedSeason;
    const episode = detail.item.mediaType === 'MOVIE' ? null : selectedEpisode;
    const activeEpObj = episodes.find((e) => e.episodeNumber === selectedEpisode);
    const subtitle =
      season != null && episode != null
        ? `${activeEpObj ? formatEpisodeCode(activeEpObj) : `S${String(season).padStart(2, '0')}E${String(episode).padStart(2, '0')}`} · ${source.resolutionLabel}`
        : `${source.resolutionLabel} · ${source.formattedSize}`;

    if (demoMode) {
      const pb: ResolvedPlayback = {
        streamUrl: source.directStreamUrl ?? DEMO_PLAYBACK.streamUrl,
        title: detail.item.title,
        subtitle,
        isFromCache: source.isCachedOnDebrid,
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
      setErrorBanner(
        err instanceof Error ? err.message : `Impossible de résoudre la source ${debridLabel}`,
      );
    } finally {
      setResolvingId(null);
    }
  };

  const handleDownload = async (source: StreamSource) => {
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
  const isSeries = detail != null && detail.item.mediaType !== 'MOVIE';
  const epTag = isSeries
    ? `S${String(selectedSeason).padStart(2, '0')}E${String(selectedEpisode).padStart(2, '0')}`
    : null;
  const activeEpisodeObj = useMemo(
    () => episodes.find((e) => e.episodeNumber === selectedEpisode) ?? null,
    [episodes, selectedEpisode],
  );
  const titleRelease = useMemo(
    () => (detail ? evaluateTitleRelease(detail) : null),
    [detail],
  );
  const activeRelease = useMemo(() => {
    if (!detail) return null;
    return isSeries ? evaluateEpisodeRelease(activeEpisodeObj, detail) : titleRelease;
  }, [activeEpisodeObj, detail, isSeries, titleRelease]);
  const recentQualityWarning = useMemo(() => {
    if (!detail || !activeRelease) return null;
    return buildRecentQualityWarning(activeRelease, detail.item.mediaType, displayedSources);
  }, [activeRelease, detail, displayedSources]);

  // =========================================================================
  // VUE 2 : PAGE DÉDIÉE « SOURCES » (s'ouvre uniquement au clic sur un épisode ou un film)
  // =========================================================================
  if (showSourcesPage && detail) {
    return (
      <div className="min-h-dvh pb-20">
        {/* En-tête fixe propre de la page Sources */}
        <div className="sticky top-0 z-30 border-b border-white/[0.08] bg-[#0b0b0e]/95 backdrop-blur-xl">
          <div className="safe-top mx-auto flex max-w-4xl items-center justify-between gap-3 px-4 py-3 md:px-8">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  if (demoMode) {
                    onBack();
                  } else {
                    setShowSourcesPage(false);
                    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
                  }
                }}
                aria-label={isSeries ? 'Retour aux épisodes' : 'Retour à la fiche'}
                className="fluid-press inline-flex h-10 items-center gap-1.5 rounded-full bg-white/10 px-3.5 text-[0.82rem] font-semibold text-white hover:bg-white/18"
              >
                <ArrowLeft className="h-4 w-4" />
                <span>{isSeries ? 'Épisodes' : 'Fiche'}</span>
              </button>

              <div className="min-w-0">
                <h1 className="truncate text-[1rem] sm:text-[1.1rem] font-extrabold text-white">
                  {currentItem.title}
                </h1>
                <div className="truncate text-[0.76rem] text-white/60">
                  {isSeries
                    ? activeEpisodeObj
                      ? `${formatEpisodeCode(activeEpisodeObj)} · ${activeEpisodeObj.name}`
                      : `${epTag}`
                    : ['Sources disponibles', currentItem.releaseYear].filter(Boolean).join(' · ')}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => void fetchSources()}
              disabled={loadingSources}
              aria-label="Actualiser les sources"
              className="fluid-press flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/16 disabled:opacity-50"
            >
              <RefreshCw className={`h-4 w-4 ${loadingSources ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        <div className="mx-auto max-w-4xl space-y-5 px-4 pt-5 md:px-8">
          {/* Notification contextuelle (retour depuis « Épisode suivant » si même fournisseur indisponible) */}
          {externalNotice && (
            <div className="flex items-start justify-between gap-3 rounded-2xl bg-[#E50914]/15 border border-[#E50914]/35 px-4 py-3 text-[0.84rem] text-white/90">
              <div className="flex items-start gap-2.5">
                <Info className="h-4.5 w-4.5 shrink-0 text-[#ff4d57] mt-0.5" />
                <span>{externalNotice}</span>
              </div>
              {onClearExternalNotice && (
                <button
                  type="button"
                  onClick={onClearExternalNotice}
                  className="shrink-0 text-[0.76rem] font-semibold text-white/65 hover:text-white"
                >
                  OK
                </button>
              )}
            </div>
          )}

          {errorBanner && (
            <div className="rounded-2xl bg-[#ff453a]/15 border border-[#ff453a]/30 px-4 py-3 text-[0.84rem] text-[#ff938c]">
              {errorBanner}
            </div>
          )}

          {lastResolved && (
            <div className="rounded-2xl ios26-glass-regular p-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[0.84rem] font-bold text-white">
                  Lien {debridLabel} prêt · Changer de lecteur
                </div>
                <div className="truncate text-[0.74rem] text-white/60">
                  Lecteur intégré, VLC / MPV (.m3u), Outplayer, Infuse ou copie directe.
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
                className="fluid-press inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-2 text-[0.8rem] font-bold text-black hover:bg-white/92"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Autre lecteur
              </button>
            </div>
          )}

          {/* Compteurs + Filtres */}
          <div>
            {sourceResult && (
              <p className="text-[0.76rem] text-white/55">
                {displayedSources.length} affichées (max {MAX_DISPLAYED_SOURCES}) · Débrideur :{' '}
                {debridLabel} · Torrentio : {sourceResult.torrentioCount}
                {sourceResult.addonCount > 0 ? ` · Addons : ${sourceResult.addonCount}` : ''}
              </p>
            )}

            <div className="no-scrollbar mt-3 flex gap-2 overflow-x-auto pb-1">
              {(
                [
                  ['ALL_ELIGIBLE', 'Recommandés'],
                  ['FRENCH_AUDIO_ONLY', 'VF / VFF / MULTI'],
                  ['VOSTFR_ONLY', 'VOSTFR'],
                  ['CACHED_ONLY', `En cache ${debridLabel}`],
                  ['SHOW_EVERYTHING', 'Tout afficher'],
                ] as const
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setFilterMode(mode)}
                  className={`fluid-press shrink-0 rounded-full px-3.5 py-1.5 text-[0.76rem] font-semibold border transition-colors ${
                    filterMode === mode
                      ? 'border-[#E50914] bg-[#E50914] text-white'
                      : 'border-white/12 bg-white/[0.05] text-white/75 hover:bg-white/[0.12]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Liste des sources (ou message dédié si non sorti / sorti récemment) */}
          <div className="space-y-3">
            {activeRelease?.state === 'NOT_YET_RELEASED' ? (
              <div className="rounded-3xl bg-[#16161f] border border-white/12 p-6 text-center space-y-2.5">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-white/10 text-white/85">
                  <CalendarClock className="h-6 w-6" />
                </div>
                <div className="text-[1rem] font-bold text-white">
                  {activeRelease.emptySourcesTitle}
                </div>
                <p className="mx-auto max-w-md text-[0.84rem] leading-relaxed text-white/65">
                  {activeRelease.emptySourcesBody}
                </p>
              </div>
            ) : loadingSources ? (
              <div className="space-y-2.5">
                <div className="flex items-center gap-2 text-[0.82rem] text-white/60 pb-1">
                  <Loader2 className="h-4 w-4 animate-spin text-[#E50914]" />
                  Recherche des sources &amp; vérification du cache ({debridLabel})…
                </div>
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="skeleton-box h-[112px] w-full rounded-[18px]" />
                ))}
              </div>
            ) : displayedSources.length === 0 ? (
              activeRelease?.state === 'RECENTLY_RELEASED' ? (
                <div className="rounded-3xl bg-[#16161f] border border-[#f5c518]/25 p-6 text-center space-y-3">
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#f5c518]/14 text-[#f5c518]">
                    <CalendarClock className="h-6 w-6" />
                  </div>
                  <div className="text-[0.98rem] font-bold text-white">
                    {activeRelease.emptySourcesTitle}
                  </div>
                  <p className="mx-auto max-w-lg text-[0.84rem] leading-relaxed text-white/70">
                    {activeRelease.emptySourcesBody}
                  </p>
                  {sourceResult &&
                    sourceResult.allRawSources.length > 0 &&
                    filterMode !== 'SHOW_EVERYTHING' && (
                      <button
                        type="button"
                        onClick={() => setFilterMode('SHOW_EVERYTHING')}
                        className="fluid-press rounded-full bg-white/12 px-4 py-2 text-[0.8rem] font-semibold text-white hover:bg-white/20"
                      >
                        Voir toutes les pistes ({sourceResult.allRawSources.length})
                      </button>
                    )}
                </div>
              ) : (
                <div className="ios26-surface-card rounded-3xl p-6 text-center space-y-3">
                  <div className="text-[0.9rem] font-semibold text-white">
                    Aucune source ne correspond aux filtres sélectionnés.
                  </div>
                  <p className="text-[0.8rem] text-white/55">
                    Essayez « Tout afficher » pour voir toutes les pistes disponibles.
                  </p>
                  <button
                    type="button"
                    onClick={() => setFilterMode('SHOW_EVERYTHING')}
                    className="fluid-press rounded-full bg-white/12 px-4 py-2 text-[0.8rem] font-semibold text-white hover:bg-white/20"
                  >
                    Tout afficher
                  </button>
                </div>
              )
            ) : (
              <>
                {recentQualityWarning && (
                  <div className="flex items-start gap-3 rounded-2xl bg-[#f5c518]/10 border border-[#f5c518]/30 px-4 py-3.5 text-left">
                    <AlertTriangle className="h-5 w-5 shrink-0 text-[#f5c518] mt-0.5" />
                    <div className="space-y-1">
                      <div className="text-[0.86rem] font-bold text-[#ffe07d]">
                        {recentQualityWarning.title}
                      </div>
                      <p className="text-[0.8rem] leading-relaxed text-white/78">
                        {recentQualityWarning.body}
                      </p>
                    </div>
                  </div>
                )}
                {displayedSources.map((src) => (
                  <StreamSourceCard
                    key={src.id}
                    source={src}
                    busy={resolvingId === src.id}
                    debridLabel={debridLabel}
                    onPlay={() => void executePlay(src)}
                    onDownload={src.canDownloadOffline ? () => void handleDownload(src) : undefined}
                  />
                ))}
              </>
            )}
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // VUE 1 : FICHE NETFLIX PURE (Titre, Image, Description, Épisodes — sans sources)
  // =========================================================================
  return (
    <div className="min-h-dvh pb-20">
      <div className="mx-auto max-w-[1160px]">
        {/* Backdrop cinéma */}
        <div className="relative h-[260px] sm:h-[340px] md:h-[420px] md:mx-8 md:mt-5 md:rounded-[24px] overflow-hidden bg-[#101015] md:ring-1 md:ring-white/10">
          {backdrop && (
            <img
              src={backdrop}
              alt={currentItem.title}
              className="h-full w-full object-cover object-center"
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-[#0b0b0e] via-[#0b0b0e]/45 to-[#0b0b0e]/30" />

          <div className="safe-top absolute inset-x-4 top-3 z-20 flex items-center justify-between md:inset-x-6 md:top-5">
            <button
              type="button"
              onClick={onBack}
              aria-label="Retour"
              className="fluid-press inline-flex h-10 w-10 sm:w-auto items-center justify-center gap-1.5 rounded-full bg-black/65 border border-white/15 backdrop-blur-md sm:px-4 text-[0.84rem] font-semibold text-white hover:bg-black/85"
            >
              <ArrowLeft className="h-4.5 w-4.5" />
              <span className="hidden sm:inline">Retour</span>
            </button>

            <button
              type="button"
              onClick={() => onToggleFavorite(currentItem)}
              aria-label={isFavorite ? 'Retirer de ma liste' : 'Ajouter à ma liste'}
              className="fluid-press flex h-10 w-10 items-center justify-center rounded-full bg-black/65 border border-white/15 backdrop-blur-md text-white hover:bg-black/85"
            >
              {isFavorite ? (
                <Check className="h-5 w-5 text-[#2ecc71]" />
              ) : (
                <Bookmark className="h-5 w-5" />
              )}
            </button>
          </div>
        </div>

        {/* En-tête fiche façon Netflix */}
        <div className="-mt-16 sm:-mt-20 relative z-10 px-4 md:px-8">
          <div className="flex flex-col sm:flex-row sm:items-end gap-4 sm:gap-6">
            {poster && (
              <img
                src={poster}
                alt={currentItem.title}
                className="hidden sm:block h-44 w-30 shrink-0 rounded-[14px] object-cover ring-1 ring-white/15 shadow-2xl"
              />
            )}

            <div className="min-w-0 flex-1 space-y-2.5">
              <div className="flex flex-wrap items-center gap-2 text-[0.76rem] font-bold">
                <span className="rounded bg-[#E50914] px-2 py-0.5 text-[0.68rem] uppercase tracking-wide text-white">
                  {mediaTypeLabel(currentItem.mediaType)}
                </span>
                {currentItem.releaseYear && (
                  <span className="text-white/80">{currentItem.releaseYear}</span>
                )}
                {detail && detail.seasons.length > 0 ? (
                  <span className="text-white/75">
                    {detail.seasons.length} saison{detail.seasons.length > 1 ? 's' : ''}
                  </span>
                ) : detail?.runtimeMinutes ? (
                  <span className="text-white/75">{detail.runtimeMinutes} min</span>
                ) : null}
                {currentItem.voteAverage > 0 && (
                  <span className="inline-flex items-center gap-1 text-white">
                    <Star className="h-3.5 w-3.5 fill-[#f5c518] text-[#f5c518]" />
                    {currentItem.voteAverage.toFixed(1)}
                  </span>
                )}
              </div>

              <h1 className="type-display text-white">{currentItem.title}</h1>
              {detail?.genres && detail.genres.length > 0 && (
                <div className="text-[0.8rem] text-white/55">{detail.genres.join(' · ')}</div>
              )}

              {/* Actions principales Netflix */}
              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                {titleRelease?.state === 'NOT_YET_RELEASED' ? (
                  <div className="inline-flex flex-1 sm:flex-initial items-center justify-center gap-2 rounded-lg bg-white/12 border border-white/15 px-5 py-3 text-[0.88rem] font-bold text-white/85">
                    <CalendarClock className="h-4.5 w-4.5 text-[#f5c518]" />
                    <span>
                      {titleRelease.formattedDateFr
                        ? `Sortie le ${titleRelease.formattedDateFr}`
                        : 'Pas encore sorti'}
                    </span>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={loadingDetail || !detail}
                    onClick={() => {
                      if (!detail) return;
                      if (isSeries) {
                        openSourcesForEpisode(selectedEpisode);
                      } else {
                        openSourcesForMovie();
                      }
                    }}
                    className="fluid-press inline-flex flex-1 sm:flex-initial items-center justify-center gap-2 rounded-lg bg-white px-6 py-3 text-[0.92rem] font-extrabold text-black hover:bg-white/90 disabled:opacity-45"
                  >
                    <Play className="h-4.5 w-4.5 fill-current" />
                    <span>
                      {loadingDetail
                        ? 'Chargement…'
                        : isSeries
                          ? latestShowProgress
                            ? `Reprendre ${epTag}`
                            : `Regarder ${epTag}`
                          : 'Voir les sources · Lecture'}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => onToggleFavorite(currentItem)}
                  className="fluid-press inline-flex items-center justify-center gap-2 rounded-lg bg-white/12 border border-white/14 px-4 py-3 text-[0.86rem] font-semibold text-white hover:bg-white/18"
                >
                  {isFavorite ? (
                    <>
                      <Check className="h-4 w-4 text-[#2ecc71]" />
                      <span>Ma Liste</span>
                    </>
                  ) : (
                    <>
                      <Bookmark className="h-4 w-4" />
                      <span>+ Ma Liste</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>

          {/* Bandeau dédié si le film / la série / l'animé n'est pas encore sorti */}
          {titleRelease?.state === 'NOT_YET_RELEASED' && (
            <div className="mt-5 flex items-start gap-3 rounded-2xl bg-[#16161f] border border-white/14 px-4 py-3.5">
              <CalendarClock className="h-5 w-5 shrink-0 text-[#f5c518] mt-0.5" />
              <div className="space-y-0.5">
                <div className="text-[0.9rem] font-bold text-white">
                  {titleRelease.bannerTitle}
                </div>
                <p className="text-[0.82rem] leading-relaxed text-white/68">
                  {titleRelease.bannerSubtitle}
                </p>
              </div>
            </div>
          )}

          {currentItem.overview && (
            <p className="mt-5 max-w-3xl text-[0.94rem] leading-relaxed text-white/78">
              {currentItem.overview}
            </p>
          )}

          {/* Bande-annonce YouTube intégrée pour les films */}
          {detail && !isSeries && trailer && (
            <section className="mt-7 border-t border-white/[0.1] pt-6">
              <YoutubeTrailerCard
                trailer={trailer}
                sectionLabel="Bande-annonce"
                fallbackBackdrop={backdrop}
              />
            </section>
          )}

          {errorBanner && (
            <div className="mt-5 rounded-2xl bg-[#ff453a]/15 border border-[#ff453a]/30 px-4 py-3 text-[0.84rem] text-[#ff938c]">
              {errorBanner}
            </div>
          )}

          {/* Section Épisodes pure façon Netflix (cliquez un épisode → ouvre la page Sources dédiée) */}
          {detail && isSeries && detail.seasons.length > 0 && (
            <section className="mt-8 border-t border-white/[0.1] pt-6">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                {detail.seasons.length > 1 ? (
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setSeasonMenuOpen((v) => !v)}
                      aria-haspopup="listbox"
                      aria-expanded={seasonMenuOpen}
                      className="fluid-press inline-flex items-center gap-2 rounded-lg bg-[#1c1c24] border border-white/16 px-4 py-2 text-[0.88rem] font-bold text-white hover:border-white/30"
                    >
                      <span>Saison {selectedSeason}</span>
                      <ChevronDown
                        className={`h-4 w-4 text-white/70 transition-transform ${
                          seasonMenuOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </button>

                    {seasonMenuOpen && (
                      <>
                        <div
                          className="fixed inset-0 z-20"
                          onClick={() => setSeasonMenuOpen(false)}
                        />
                        <div
                          role="listbox"
                          className="absolute left-0 top-full z-30 mt-2 max-h-72 w-56 overflow-y-auto rounded-xl bg-[#181820] border border-white/16 p-1.5 shadow-[0_20px_50px_rgba(0,0,0,0.85)]"
                        >
                          {detail.seasons.map((s) => {
                            const activeSeason = s.seasonNumber === selectedSeason;
                            return (
                              <button
                                key={s.seasonNumber}
                                type="button"
                                role="option"
                                aria-selected={activeSeason}
                                onClick={() => {
                                  setSelectedSeason(s.seasonNumber);
                                  setSelectedEpisode(1);
                                  setSeasonMenuOpen(false);
                                }}
                                className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-[0.84rem] transition-colors ${
                                  activeSeason
                                    ? 'bg-[#E50914] font-bold text-white'
                                    : 'text-white/80 hover:bg-white/10 hover:text-white'
                                }`}
                              >
                                <span>Saison {s.seasonNumber}</span>
                                <span
                                  className={`text-[0.72rem] ${
                                    activeSeason ? 'text-white/90' : 'text-white/45'
                                  }`}
                                >
                                  {s.episodeCount} ép.
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </>
                    )}
                  </div>
                ) : (
                  <h2 className="type-section text-white">Épisodes</h2>
                )}

                <span className="text-[0.78rem] text-white/50">
                  {episodes.length} épisode{episodes.length > 1 ? 's' : ''} · Cliquez sur un épisode
                  pour voir ses sources
                </span>
              </div>

              {/* Bande-annonce YouTube intégrée de la saison sélectionnée (visible avant d'aller sur les sources) */}
              {trailer && (
                <div className="mb-6">
                  <YoutubeTrailerCard
                    trailer={trailer}
                    sectionLabel={
                      detail.seasons.length > 1 && trailer.isSeasonSpecific
                        ? `Bande-annonce · Saison ${selectedSeason}`
                        : 'Bande-annonce'
                    }
                    fallbackBackdrop={backdrop}
                  />
                </div>
              )}

              {loadingEpisodes ? (
                <div className="flex items-center justify-center py-14">
                  <Loader2 className="h-7 w-7 animate-spin text-[#E50914]" />
                </div>
              ) : (
                <div className="divide-y divide-white/[0.08]">
                  {episodes.map((ep) => {
                    const still = tmdbStill(ep.stillPath);
                    const epProg = episodeProgressMap.get(`${ep.seasonNumber}:${ep.episodeNumber}`);
                    const epRatio =
                      epProg && epProg.durationSec > 0
                        ? Math.max(0.03, Math.min(1, epProg.positionSec / epProg.durationSec))
                        : 0;
                    const isWatched = epRatio >= 0.9;

                    return (
                      <button
                        key={ep.episodeNumber}
                        type="button"
                        onClick={() => openSourcesForEpisode(ep.episodeNumber)}
                        className="group w-full py-4 px-2 sm:px-3 text-left rounded-xl transition-colors hover:bg-white/[0.04]"
                      >
                        <div className="flex items-center gap-3.5 sm:gap-5">
                          <span className="hidden sm:flex w-7 shrink-0 items-center justify-center text-[1.1rem] font-extrabold tabular-nums text-white/40 group-hover:text-white">
                            {ep.episodeNumber}
                          </span>

                          {/* Vignette 16:9 (utilise le backdrop de la série atténué si l'épisode n'a pas d'image dédiée) */}
                          <div className="relative aspect-video w-[132px] sm:w-[168px] shrink-0 overflow-hidden rounded-lg bg-gradient-to-br from-[#20212d] to-[#13131a] ring-1 ring-white/10">
                            {still || backdrop ? (
                              <img
                                src={still ?? backdrop ?? ''}
                                alt={ep.name}
                                loading="lazy"
                                className={`h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.04] ${
                                  still ? '' : 'opacity-40'
                                }`}
                              />
                            ) : null}

                            <div className="absolute inset-0 flex items-center justify-center bg-black/20 opacity-90 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-black/75 text-white ring-1 ring-white/60">
                                <Play className="h-4 w-4 fill-current ml-0.5" />
                              </span>
                            </div>

                            {isWatched && (
                              <span className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-[#2ecc71] text-black shadow">
                                <Check className="h-3 w-3 stroke-[3]" />
                              </span>
                            )}

                            {epRatio > 0 && !isWatched && (
                              <div className="absolute inset-x-0 bottom-0 h-1 bg-white/25">
                                <div
                                  className="h-full bg-[#E50914]"
                                  style={{ width: `${Math.round(epRatio * 100)}%` }}
                                />
                              </div>
                            )}
                          </div>

                          {/* Titre & métadonnées (synopsis sur desktop ici, pleine largeur dessous sur mobile) */}
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex items-start justify-between gap-2">
                              <div className="text-[0.92rem] sm:text-[0.98rem] font-bold text-white leading-snug line-clamp-2">
                                {!new RegExp(`^[ÉéEe]pisode\\s*0?${ep.episodeNumber}\\b`).test(
                                  ep.name.trim(),
                                ) && (
                                  <span className="sm:hidden text-white/60 mr-1.5">
                                    {ep.episodeNumber}.
                                  </span>
                                )}
                                {ep.name}
                              </div>
                              {isFutureIsoDate(ep.airDate) ? (
                                <span className="shrink-0 rounded bg-white/10 px-2 py-0.5 text-[0.7rem] font-semibold text-[#ffe07d]">
                                  {formatIsoDateFr(ep.airDate, true)
                                    ? `Sort le ${formatIsoDateFr(ep.airDate, true)}`
                                    : 'À venir'}
                                </span>
                              ) : ep.runtimeMinutes ? (
                                <span className="shrink-0 text-[0.76rem] font-medium text-white/50">
                                  {ep.runtimeMinutes} min
                                </span>
                              ) : null}
                            </div>
                            {ep.absoluteEpisodeNumber != null &&
                              ep.absoluteEpisodeNumber !== ep.episodeNumber && (
                                <div className="text-[0.72rem] font-semibold text-[#ff5a63]">
                                  {formatEpisodeCode(ep)}
                                </div>
                              )}
                            {ep.overview && (
                              <p className="hidden sm:block line-clamp-2 text-[0.82rem] leading-relaxed text-white/62">
                                {ep.overview}
                              </p>
                            )}
                          </div>
                        </div>

                        {/* Synopsis pleine largeur sur mobile (exactement comme Netflix mobile) */}
                        {ep.overview && (
                          <p className="mt-2.5 sm:hidden line-clamp-3 text-[0.8rem] leading-relaxed text-white/65">
                            {ep.overview}
                          </p>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
