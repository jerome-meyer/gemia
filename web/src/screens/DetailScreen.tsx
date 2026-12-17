import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  Check,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Film,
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
import { getMediaDetail, getSeasonEpisodes } from '../api/tmdb.ts';
import { StreamSourceCard } from '../components/MediaCards.tsx';
import { DEMO_DETAIL, DEMO_PLAYBACK, DEMO_SOURCES } from '../data/demoData.ts';
import { launchIosExternalPlayer } from '../engine/iosPlayers.ts';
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
  const [selectedEpisode, setSelectedEpisode] = useState<number>(
    initialEpisode ?? latestShowProgress?.episode ?? 1,
  );

  const [filterMode, setFilterMode] = useState<StreamFilterMode>('ALL_ELIGIBLE');
  const [sourceResult, setSourceResult] = useState<SourceSearchResult | null>(null);
  const [loadingSources, setLoadingSources] = useState(false);

  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [lastResolved, setLastResolved] = useState<ResolvedPlayback | null>(
    demoMode ? DEMO_PLAYBACK : null,
  );
  const [seasonMenuOpen, setSeasonMenuOpen] = useState(false);
  const [showAllMobileEpisodes, setShowAllMobileEpisodes] = useState(false);

  // Garde de version pour éviter les race conditions lors d'un changement rapide d'épisode
  const fetchSeqRef = useRef(0);
  const initialSelectionAppliedRef = useRef(false);
  const sourcesSectionRef = useRef<HTMLElement | null>(null);

  // Synchronise la sélection si le lecteur demande de basculer sur l'épisode suivant
  useEffect(() => {
    if (initialSeason != null) setSelectedSeason(initialSeason);
    if (initialEpisode != null) setSelectedEpisode(initialEpisode);
  }, [initialSeason, initialEpisode]);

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
      });

    return () => controller.abort();
  }, [demoMode, detail, selectedSeason, settings.tmdbApiKey]);

  // Recherche des sources avec garde anti-race-condition
  const fetchSources = useCallback(async () => {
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
    try {
      const res = await searchAllSources({
        detail,
        settings,
        addons,
        season: detail.item.mediaType === 'MOVIE' ? null : selectedSeason,
        episode: detail.item.mediaType === 'MOVIE' ? null : selectedEpisode,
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
  }, [activeDebrid, addons, demoMode, detail, filterMode, selectedEpisode, selectedSeason, settings]);

  // Relance la recherche lors d'un changement d'épisode/saison
  useEffect(() => {
    if (!detail) return;
    if (!demoMode) setLastResolved(null);
    void fetchSources();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detail, selectedSeason, selectedEpisode]);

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

  const bestSource = displayedSources[0] ?? null;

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
    const subtitle =
      season != null && episode != null
        ? `S${String(season).padStart(2, '0')}E${String(episode).padStart(2, '0')} · ${source.resolutionLabel}`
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

  return (
    <div className="min-h-dvh pb-16 md:pb-16">
      <div className="mx-auto max-w-[1280px]">
        {/* Backdrop immersif */}
        <div className="relative h-[280px] sm:h-[340px] md:h-[400px] md:mx-8 md:mt-5 md:rounded-[26px] overflow-hidden bg-[#121214] md:ring-1 md:ring-white/10">
          {backdrop && (
            <img
              src={backdrop}
              alt={currentItem.title}
              className="h-full w-full object-cover object-center"
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-black via-black/45 to-black/25" />

          <div className="safe-top absolute inset-x-4 top-3 z-20 flex items-center justify-between md:inset-x-6 md:top-5">
            <button
              type="button"
              onClick={onBack}
              aria-label="Retour"
              className="fluid-press ios26-glass-clear inline-flex h-10 w-10 sm:w-auto items-center justify-center gap-1.5 rounded-full sm:px-4 text-[0.84rem] font-semibold text-white"
            >
              <ArrowLeft className="h-4.5 w-4.5" />
              <span className="hidden sm:inline">Retour</span>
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

        {/* En-tête fiche + Bouton principal Lire */}
        <div className="-mt-20 sm:-mt-24 relative z-10 px-4 md:px-8">
          <div className="flex flex-col sm:flex-row sm:items-end gap-4 sm:gap-6">
            {poster && (
              <img
                src={poster}
                alt={currentItem.title}
                className="h-36 w-24 sm:h-48 sm:w-32 shrink-0 rounded-[18px] object-cover ring-1 ring-white/15 shadow-2xl"
              />
            )}

            <div className="min-w-0 flex-1 pb-1">
              <div className="flex flex-wrap items-center gap-2 text-[0.76rem] font-semibold text-white/75">
                <span className="rounded-full bg-white/14 px-2.5 py-0.5 backdrop-blur-md">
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
                <div className="mt-1 text-[0.8rem] text-white/55">{detail.genres.join(' · ')}</div>
              )}

              {/* Action principale Lire (meilleure source) */}
              <div className="mt-4 flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  disabled={!bestSource || resolvingId !== null || loadingSources}
                  onClick={() => {
                    if (bestSource) void executePlay(bestSource);
                  }}
                  className="fluid-press inline-flex items-center gap-2 rounded-full bg-white px-5 py-2.5 text-[0.9rem] font-bold text-black hover:bg-white/92 disabled:opacity-45"
                >
                  {resolvingId && bestSource && resolvingId === bestSource.id ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Play className="h-4 w-4 fill-current" />
                  )}
                  <span>
                    {loadingSources
                      ? 'Recherche des sources…'
                      : bestSource
                        ? `Lire${epTag ? ` ${epTag}` : ''} · ${bestSource.resolutionLabel}`
                        : 'Aucune source'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => onToggleFavorite(currentItem)}
                  className="fluid-press ios26-glass-clear inline-flex items-center gap-2 rounded-full px-4 py-2.5 text-[0.86rem] font-semibold text-white"
                >
                  {isFavorite ? (
                    <>
                      <Check className="h-4 w-4 text-[#30d158]" />
                      Dans ma liste
                    </>
                  ) : (
                    <>
                      <Bookmark className="h-4 w-4" />
                      Ma liste
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>

          {currentItem.overview && (
            <p className="mt-5 max-w-4xl text-[0.92rem] leading-relaxed text-white/75">
              {currentItem.overview}
            </p>
          )}

          {/* Notification contextuelle (ex. retour depuis Épisode suivant si même fournisseur indisponible) */}
          {externalNotice && (
            <div className="mt-5 flex items-start justify-between gap-3 rounded-2xl bg-[#E50914]/15 border border-[#E50914]/35 px-4 py-3 text-[0.84rem] text-white/90">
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

          {/* Bannière d’erreur */}
          {errorBanner && (
            <div className="mt-5 rounded-2xl bg-[#ff453a]/15 border border-[#ff453a]/30 px-4 py-3 text-[0.84rem] text-[#ff938c]">
              {errorBanner}
            </div>
          )}

          {/* Bouton persistant « Changer de lecteur » */}
          {lastResolved && detail && (
            <div className="mt-5 rounded-2xl ios26-glass-regular p-3.5 flex flex-wrap items-center justify-between gap-3">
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

          {/* Layout moderne façon Netflix : sur Desktop 2 colonnes (Épisodes vertical à gauche, Sources à droite) */}
          <div
            className={
              detail && detail.item.mediaType !== 'MOVIE' && detail.seasons.length > 0
                ? 'mt-8 grid gap-8 lg:grid-cols-[1.08fr_1fr] lg:items-start'
                : 'mt-8'
            }
          >
            {/* Sélecteur Saisons (menu déroulant) + Liste verticale d'épisodes façon Netflix */}
            {detail && detail.item.mediaType !== 'MOVIE' && detail.seasons.length > 0 && (
              <section className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="type-section text-white">Épisodes</h2>
                    <p className="mt-0.5 text-[0.76rem] text-white/55">
                      {episodes.length > 0
                        ? `${episodes.length} épisode${episodes.length > 1 ? 's' : ''} · Sélectionné : ${epTag}`
                        : `Saison ${selectedSeason}`}
                    </p>
                  </div>

                  {/* Sélecteur déroulant de Saison façon Netflix */}
                  {detail.seasons.length > 1 ? (
                    <div className="relative">
                      <button
                        type="button"
                        onClick={() => setSeasonMenuOpen((v) => !v)}
                        aria-haspopup="listbox"
                        aria-expanded={seasonMenuOpen}
                        className="fluid-press inline-flex items-center gap-2 rounded-xl bg-[#1b1b24] border border-white/16 px-4 py-2 text-[0.84rem] font-bold text-white hover:border-white/30"
                      >
                        <span>
                          Saison {selectedSeason}
                          {(() => {
                            const cur = detail.seasons.find(
                              (s) => s.seasonNumber === selectedSeason,
                            );
                            return cur ? ` (${cur.episodeCount} ép.)` : '';
                          })()}
                        </span>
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
                            className="absolute right-0 top-full z-30 mt-2 max-h-72 w-56 overflow-y-auto rounded-2xl bg-[#181820] border border-white/16 p-1.5 shadow-[0_20px_50px_rgba(0,0,0,0.85)]"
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
                                    setShowAllMobileEpisodes(false);
                                    setSeasonMenuOpen(false);
                                  }}
                                  className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-[0.84rem] transition-colors ${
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
                    <span className="rounded-xl bg-white/[0.08] border border-white/12 px-3.5 py-1.5 text-[0.8rem] font-semibold text-white/85">
                      Saison {detail.seasons[0].seasonNumber}
                    </span>
                  )}
                </div>

                {/* Liste verticale d'épisodes avec vignette 16:9, progression, durée et synopsis */}
                {episodes.length > 0 && (
                  <div className="space-y-2 lg:max-h-[680px] lg:overflow-y-auto lg:pr-1.5">
                    {(() => {
                      const limitMobile = 6;
                      const isLongList = episodes.length > limitMobile;
                      return episodes.map((ep, idx) => {
                        const still = tmdbStill(ep.stillPath);
                        const epProg = episodeProgressMap.get(
                          `${ep.seasonNumber}:${ep.episodeNumber}`,
                        );
                        const epRatio =
                          epProg && epProg.durationSec > 0
                            ? Math.max(0.03, Math.min(1, epProg.positionSec / epProg.durationSec))
                            : 0;
                        const isWatched = epRatio >= 0.9;
                        const active = selectedEpisode === ep.episodeNumber;
                        const hiddenOnMobile =
                          isLongList && !showAllMobileEpisodes && !active && idx >= limitMobile;

                        return (
                          <button
                            key={ep.episodeNumber}
                            type="button"
                            onClick={() => {
                              setSelectedEpisode(ep.episodeNumber);
                              onClearExternalNotice?.();
                            }}
                            className={`fluid-press group relative w-full items-center gap-3.5 rounded-2xl border p-2.5 sm:p-3 text-left transition-all ${
                              hiddenOnMobile ? 'hidden lg:flex' : 'flex'
                            } ${
                              active
                                ? 'border-[#E50914]/75 bg-[#1b151a] shadow-[0_10px_28px_rgba(229,9,20,0.14)]'
                                : 'border-white/[0.07] bg-[#14141a] hover:border-white/20 hover:bg-[#1a1a22]'
                            }`}
                          >
                            {/* Barre d'accent rouge Netflix sur l'épisode actif */}
                            {active && (
                              <span className="absolute left-0 top-3 bottom-3 w-1 rounded-r-full bg-[#E50914]" />
                            )}

                            {/* Numéro d'épisode discret sur écran >= sm */}
                            <span
                              className={`hidden sm:flex w-7 shrink-0 items-center justify-center text-[1rem] font-extrabold tabular-nums ${
                                active ? 'text-[#ff4d57]' : 'text-white/40 group-hover:text-white/75'
                              }`}
                            >
                              {ep.episodeNumber}
                            </span>

                            {/* Vignette 16:9 */}
                            <div className="relative aspect-video w-[124px] sm:w-[146px] shrink-0 overflow-hidden rounded-xl bg-[#24242c] ring-1 ring-white/10">
                              {still ? (
                                <img
                                  src={still}
                                  alt={ep.name}
                                  loading="lazy"
                                  className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.04]"
                                />
                              ) : (
                                <div className="flex h-full w-full items-center justify-center">
                                  <Film className="h-5 w-5 text-white/30" />
                                </div>
                              )}
                              <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent" />

                              <div
                                className={`absolute inset-0 flex items-center justify-center transition-opacity ${
                                  active
                                    ? 'opacity-100'
                                    : 'opacity-0 group-hover:opacity-100'
                                }`}
                              >
                                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-black/70 text-white ring-1 ring-white/35 backdrop-blur-sm">
                                  <Play className="h-3.5 w-3.5 fill-current ml-0.5" />
                                </span>
                              </div>

                              {ep.absoluteEpisodeNumber != null &&
                                ep.absoluteEpisodeNumber !== ep.episodeNumber && (
                                  <span className="absolute left-1.5 top-1.5 rounded bg-black/80 px-1.5 py-0.5 text-[0.62rem] font-bold text-white/90">
                                    Ép. {ep.absoluteEpisodeNumber}
                                  </span>
                                )}

                              {isWatched && (
                                <span className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-[#2ecc71] text-black shadow">
                                  <Check className="h-3 w-3 stroke-[3]" />
                                </span>
                              )}

                              {epRatio > 0 && !isWatched && (
                                <div className="absolute inset-x-1.5 bottom-1.5 h-1 overflow-hidden rounded-full bg-white/25">
                                  <div
                                    className="h-full rounded-full bg-[#E50914]"
                                    style={{ width: `${Math.round(epRatio * 100)}%` }}
                                  />
                                </div>
                              )}
                            </div>

                            {/* Titre, durée et résumé */}
                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0 truncate text-[0.88rem] font-bold text-white">
                                  <span className="sm:hidden text-white/55 mr-1.5">
                                    {ep.absoluteEpisodeNumber != null &&
                                    ep.absoluteEpisodeNumber !== ep.episodeNumber
                                      ? formatEpisodeCode(ep)
                                      : `${ep.episodeNumber}.`}
                                  </span>
                                  {ep.name}
                                </div>
                                {ep.runtimeMinutes && (
                                  <span className="shrink-0 text-[0.72rem] font-medium text-white/50">
                                    {ep.runtimeMinutes} min
                                  </span>
                                )}
                              </div>
                              {ep.overview && (
                                <p className="line-clamp-2 text-[0.76rem] leading-snug text-white/58">
                                  {ep.overview}
                                </p>
                              )}
                            </div>
                          </button>
                        );
                      });
                    })()}

                    {episodes.length > 6 && (
                      <button
                        type="button"
                        onClick={() => setShowAllMobileEpisodes((v) => !v)}
                        className="fluid-press lg:hidden flex w-full items-center justify-center gap-1.5 rounded-xl bg-white/[0.06] border border-white/10 py-2.5 text-[0.8rem] font-semibold text-white/85 hover:bg-white/12"
                      >
                        {showAllMobileEpisodes ? (
                          <>
                            <ChevronUp className="h-4 w-4" />
                            <span>Réduire la liste</span>
                          </>
                        ) : (
                          <>
                            <ChevronDown className="h-4 w-4" />
                            <span>Afficher les {episodes.length} épisodes</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>
                )}
              </section>
            )}

            {/* Section Sources */}
            <section ref={sourcesSectionRef} className="min-w-0">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="type-section text-white">
                  Sources disponibles{epTag ? ` · ${epTag}` : ''}
                </h2>
                {sourceResult && (
                  <p className="mt-0.5 text-[0.76rem] text-white/55">
                    {displayedSources.length} affichées (max {MAX_DISPLAYED_SOURCES}) · Débrideur :{' '}
                    {debridLabel} · Torrentio : {sourceResult.torrentioCount}
                    {sourceResult.addonCount > 0 ? ` · Addons : ${sourceResult.addonCount}` : ''}
                  </p>
                )}
              </div>

              <button
                type="button"
                onClick={() => void fetchSources()}
                disabled={loadingSources}
                aria-label="Recharger les sources"
                className="fluid-press flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/16 disabled:opacity-50"
              >
                <RefreshCw className={`h-4 w-4 ${loadingSources ? 'animate-spin' : ''}`} />
              </button>
            </div>

            {/* Filtres audio / sous-titres / cache */}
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
                      ? 'border-[#0a84ff]/80 bg-[#0a84ff]/20 text-[#64d2ff]'
                      : 'border-white/10 bg-white/[0.04] text-white/65 hover:bg-white/[0.08]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {/* Liste des sources */}
            <div className="mt-4 space-y-2.5">
              {loadingDetail || loadingSources ? (
                <div className="space-y-2.5">
                  <div className="flex items-center gap-2 text-[0.82rem] text-white/55 pb-1">
                    <Loader2 className="h-4 w-4 animate-spin text-[#0a84ff]" />
                    Analyse des sources et du débrideur ({debridLabel})…
                  </div>
                  {Array.from({ length: 4 }).map((_, i) => (
                    <div key={i} className="skeleton-box h-[112px] w-full rounded-[18px]" />
                  ))}
                </div>
              ) : displayedSources.length === 0 ? (
                <div className="ios26-surface-card rounded-3xl p-6 text-center text-[0.88rem] text-white/60">
                  Aucune source ne correspond aux filtres sélectionnés. Essayez « Tout afficher ».
                </div>
              ) : (
                displayedSources.map((src) => (
                  <StreamSourceCard
                    key={src.id}
                    source={src}
                    busy={resolvingId === src.id}
                    debridLabel={debridLabel}
                    onPlay={() => void executePlay(src)}
                    onDownload={src.canDownloadOffline ? () => void handleDownload(src) : undefined}
                  />
                ))
              )}
            </div>
          </section>
          </div>
        </div>
      </div>
    </div>
  );
}
