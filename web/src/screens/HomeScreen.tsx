import { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Bookmark,
  Check,
  ChevronLeft,
  ChevronRight,
  Dices,
  Info,
  Play,
  RefreshCw,
  Settings,
  Shuffle,
  Star,
} from 'lucide-react';
import {
  buildDemoCatalog,
  loadDynamicCatalog,
  type CatalogCategory,
  type DynamicCatalogPayload,
} from '../api/catalogCurator.ts';
import { getTasteSignature } from '../engine/tastePreferences.ts';
import { HorizontalShelf } from '../components/HorizontalShelf.tsx';
import { ContinueWatchingCard, PosterCard } from '../components/MediaCards.tsx';
import { TopTenShelf } from '../components/TopTenShelf.tsx';
import { DEMO_PROGRESS } from '../data/demoData.ts';
import {
  mediaTypeLabel,
  tmdbBackdrop,
  type AppSettings,
  type MediaItem,
  type WatchProgressEntry,
} from '../types/models.ts';

interface HomeScreenProps {
  settings: AppSettings;
  category: CatalogCategory;
  continueWatching: WatchProgressEntry[];
  onRemoveProgress?: (key: string) => void;
  isFavorite: (id: number, type: MediaItem['mediaType']) => boolean;
  onToggleFavorite: (item: MediaItem) => void;
  onSelectMedia: (
    item: MediaItem,
    initialSeason?: number | null,
    initialEpisode?: number | null,
  ) => void;
  onOpenRecommender: () => void;
  onOpenSettings: () => void;
  demoMode: boolean;
}

const CATEGORY_TITLE: Record<CatalogCategory, string> = {
  ALL: 'Top 10 aujourd’hui',
  MOVIE: 'Top 10 des films aujourd’hui',
  TV: 'Top 10 des séries aujourd’hui',
  ANIME: 'Top 10 des animés du moment',
};

export function HomeScreen({
  settings,
  category,
  continueWatching,
  onRemoveProgress,
  isFavorite,
  onToggleFavorite,
  onSelectMedia,
  onOpenRecommender,
  onOpenSettings,
  demoMode,
}: HomeScreenProps) {
  const [catalog, setCatalog] = useState<DynamicCatalogPayload | null>(null);
  const [rotationOffset, setRotationOffset] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [heroIdx, setHeroIdx] = useState(0);
  const [heroDir, setHeroDir] = useState<1 | -1>(1);
  const [heroHovered, setHeroHovered] = useState(false);

  const hasTmdb = Boolean(settings.tmdbApiKey.trim());
  const effectiveProgress = demoMode ? DEMO_PROGRESS : continueWatching;
  const tasteSignature = useMemo(
    () => getTasteSignature(settings.tastePreferences),
    [settings.tastePreferences],
  );

  const fetchCatalog = useCallback(
    async (offset: number) => {
      if (demoMode || !settings.tmdbApiKey.trim()) {
        setCatalog(buildDemoCatalog(category, offset, settings.tastePreferences));
        setHeroIdx(0);
        setError(null);
        return;
      }

      setLoading(true);
      setError(null);
      try {
        const res = await loadDynamicCatalog(
          settings.tmdbApiKey,
          category,
          offset,
          settings.tastePreferences,
        );
        setCatalog(res);
        setHeroIdx(0);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Erreur lors du chargement du catalogue TMDB');
      } finally {
        setLoading(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [category, demoMode, settings.tmdbApiKey, tasteSignature],
  );

  useEffect(() => {
    void fetchCatalog(rotationOffset);
  }, [fetchCatalog, rotationOffset]);

  const heroItems = useMemo(() => catalog?.heroPool ?? [], [catalog?.heroPool]);
  const safeHeroIdx = heroItems.length > 0 ? heroIdx % heroItems.length : 0;
  const hero = heroItems[safeHeroIdx] ?? null;
  const heroBackdrop = hero ? tmdbBackdrop(hero.backdropPath) : null;

  const heroRankInTopTen = useMemo(() => {
    if (!hero || !catalog) return null;
    const idx = catalog.topTenToday.findIndex(
      (i) => i.id === hero.id && i.mediaType === hero.mediaType,
    );
    return idx >= 0 ? idx + 1 : null;
  }, [catalog, hero]);

  useEffect(() => {
    if (heroItems.length <= 1 || heroHovered) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const id = window.setInterval(() => {
      setHeroDir(1);
      setHeroIdx((prev) => (prev + 1) % heroItems.length);
    }, 9000);
    return () => window.clearInterval(id);
  }, [heroHovered, heroItems.length]);

  // Précharge discrètement les affiches suivante et précédente pour une transition 0 latence
  useEffect(() => {
    if (heroItems.length <= 1) return;
    const nextItem = heroItems[(safeHeroIdx + 1) % heroItems.length];
    const prevItem = heroItems[(safeHeroIdx - 1 + heroItems.length) % heroItems.length];
    [nextItem, prevItem].forEach((item) => {
      const url = item ? tmdbBackdrop(item.backdropPath) : null;
      if (url) {
        const img = new Image();
        img.src = url;
      }
    });
  }, [heroItems, safeHeroIdx]);

  const stepHero = (delta: number) => {
    if (heroItems.length <= 1) return;
    setHeroDir(delta >= 0 ? 1 : -1);
    setHeroIdx((prev) => (prev + delta + heroItems.length) % heroItems.length);
  };

  const jumpToHero = (targetIdx: number) => {
    if (targetIdx === safeHeroIdx) return;
    setHeroDir(targetIdx > safeHeroIdx ? 1 : -1);
    setHeroIdx(targetIdx);
  };

  const handleShuffleCatalog = () => {
    setRotationOffset((prev) => prev + 1);
  };

  return (
    <div className="min-h-dvh pb-32 md:pb-16">
      {/* Squelette plein écran pendant le premier chargement réel */}
      {loading && !catalog && (
        <div className="space-y-10">
          <div className="skeleton-box h-[62vh] min-h-[480px] max-h-[720px] w-full" />
          <div className="mx-auto max-w-[1600px] px-4 md:px-10 space-y-4">
            <div className="skeleton-box h-7 w-64 rounded-lg" />
            <div className="flex gap-4 overflow-hidden">
              {Array.from({ length: 7 }).map((_, i) => (
                <div
                  key={i}
                  className="skeleton-box aspect-[2/3] w-[140px] sm:w-[160px] shrink-0 rounded-[10px]"
                />
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Billboard Hero Plein Écran façon Netflix */}
      {hero && (
        <section
          onMouseEnter={() => setHeroHovered(true)}
          onMouseLeave={() => setHeroHovered(false)}
          className="group/hero relative w-full overflow-hidden bg-[#0e0e13]"
        >
          <div className="relative min-h-[520px] sm:min-h-[580px] lg:h-[76vh] lg:max-h-[740px] w-full overflow-hidden">
            <AnimatePresence initial={false} mode="sync" custom={heroDir}>
              {heroBackdrop && (
                <motion.img
                  key={`${hero.mediaType}:${hero.id}`}
                  src={heroBackdrop}
                  alt={hero.title}
                  custom={heroDir}
                  initial={{ opacity: 0, x: heroDir * 42, scale: 1.045 }}
                  animate={{ opacity: 1, x: 0, scale: 1 }}
                  exit={{ opacity: 0, x: heroDir * -32, scale: 1.015 }}
                  transition={{ duration: 0.62, ease: [0.22, 1, 0.36, 1] }}
                  className="absolute inset-0 h-full w-full object-cover object-center will-change-transform"
                />
              )}
            </AnimatePresence>

            {/* Vignettes cinéma asymétriques : lisibilité parfaite à gauche et fondu naturel en bas */}
            <div className="pointer-events-none absolute inset-0 z-[1] bg-gradient-to-t from-[#0b0b0e] via-[#0b0b0e]/45 to-transparent" />
            <div className="pointer-events-none absolute inset-0 z-[1] bg-gradient-to-r from-[#0b0b0e] via-[#0b0b0e]/70 to-transparent" />

            {/* Flèches fluides Desktop */}
            {heroItems.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={() => stepHero(-1)}
                  aria-label="Affiche précédente"
                  className="fluid-press hidden md:flex absolute left-4 top-1/2 z-20 h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-black/55 text-white border border-white/15 backdrop-blur-md opacity-45 transition-all duration-200 group-hover/hero:opacity-100 focus:opacity-100 hover:scale-105 hover:bg-black/80"
                >
                  <ChevronLeft className="h-5 w-5" />
                </button>
                <button
                  type="button"
                  onClick={() => stepHero(1)}
                  aria-label="Affiche suivante"
                  className="fluid-press hidden md:flex absolute right-4 top-1/2 z-20 h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-black/55 text-white border border-white/15 backdrop-blur-md opacity-45 transition-all duration-200 group-hover/hero:opacity-100 focus:opacity-100 hover:scale-105 hover:bg-black/80"
                >
                  <ChevronRight className="h-5 w-5" />
                </button>
              </>
            )}

            {/* Contenu éditorial Hero animé en douceur */}
            <div className="relative z-10 mx-auto flex h-full min-h-[520px] sm:min-h-[580px] lg:min-h-0 max-w-[1600px] flex-col justify-end px-4 pb-10 pt-28 sm:px-8 md:px-10 md:pb-14">
              <motion.div
                key={`hero-copy:${hero.mediaType}:${hero.id}`}
                initial={{ opacity: 0, x: heroDir * 28 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.44, ease: [0.22, 1, 0.36, 1] }}
                className="max-w-2xl space-y-3.5"
              >
                <div className="flex flex-wrap items-center gap-2.5 text-[0.78rem] font-bold">
                  {heroRankInTopTen && (
                    <span className="inline-flex items-center gap-1.5 rounded bg-[#E50914] px-2 py-0.5 text-[0.7rem] font-extrabold tracking-wide text-white shadow">
                      TOP 10 · N° {heroRankInTopTen} AUJOURD’HUI
                    </span>
                  )}
                  <span className="rounded bg-white/15 px-2.5 py-0.5 text-white backdrop-blur-md">
                    {mediaTypeLabel(hero.mediaType)}
                  </span>
                  {hero.releaseYear && <span className="text-white/85">{hero.releaseYear}</span>}
                  {hero.voteAverage > 0 && (
                    <span className="inline-flex items-center gap-1 text-[#2ecc71]">
                      <Star className="h-3.5 w-3.5 fill-[#f5c518] text-[#f5c518]" />
                      <span className="text-white">{hero.voteAverage.toFixed(1)}</span>
                    </span>
                  )}
                </div>

                <h1 className="type-display text-white drop-shadow-[0_4px_24px_rgba(0,0,0,0.75)]">
                  {hero.title}
                </h1>

                {hero.overview && (
                  <p className="max-w-[58ch] line-clamp-3 text-[0.94rem] sm:text-[1rem] leading-relaxed text-white/82 drop-shadow">
                    {hero.overview}
                  </p>
                )}

                {/* Barre d'actions style Netflix */}
                <div className="flex flex-wrap items-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => onSelectMedia(hero)}
                    className="fluid-press inline-flex items-center gap-2.5 rounded-lg bg-white px-6 py-3 text-[0.95rem] font-extrabold text-black shadow-lg hover:bg-white/88"
                  >
                    <Play className="h-5 w-5 fill-current" />
                    <span>Lecture</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onSelectMedia(hero)}
                    className="fluid-press inline-flex items-center gap-2 rounded-lg bg-white/20 px-5 py-3 text-[0.92rem] font-bold text-white backdrop-blur-md hover:bg-white/28 border border-white/12"
                  >
                    <Info className="h-5 w-5" />
                    <span>Sources &amp; Infos</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onToggleFavorite(hero)}
                    className="fluid-press inline-flex items-center gap-2 rounded-lg bg-black/55 px-4 py-3 text-[0.88rem] font-semibold text-white backdrop-blur-md hover:bg-black/75 border border-white/16"
                  >
                    {isFavorite(hero.id, hero.mediaType) ? (
                      <>
                        <Check className="h-4.5 w-4.5 text-[#2ecc71]" />
                        <span>Ma Liste</span>
                      </>
                    ) : (
                      <>
                        <Bookmark className="h-4.5 w-4.5" />
                        <span>+ Ma Liste</span>
                      </>
                    )}
                  </button>
                </div>
              </motion.div>

              {/* Indicateurs de slide en bas à droite */}
              {heroItems.length > 1 && (
                <div className="mt-6 flex items-center gap-1.5 sm:self-end">
                  {heroItems.map((item, idx) => (
                    <button
                      key={`${item.mediaType}:${item.id}`}
                      type="button"
                      onClick={() => jumpToHero(idx)}
                      aria-label={`Afficher ${item.title}`}
                      className={`h-1 rounded-full transition-all duration-300 ${
                        idx === safeHeroIdx
                          ? 'w-7 bg-[#E50914]'
                          : 'w-3 bg-white/35 hover:bg-white/60'
                      }`}
                    />
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      <div className="mx-auto max-w-[1600px] space-y-9">
        {/* Bandeau d'invitation TMDB si aucune clé n'est encore renseignée */}
        {!hasTmdb && !demoMode && (
          <section className="mx-4 mt-4 md:mx-10">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between rounded-2xl bg-gradient-to-r from-[#1a1316] via-[#17171f] to-[#14141a] p-5 border border-[#E50914]/35 shadow-lg">
              <div className="space-y-1 max-w-2xl">
                <div className="text-[0.74rem] font-extrabold uppercase tracking-wider text-[#ff5a63]">
                  Mode aperçu actif · Clés API requises pour le vrai catalogue
                </div>
                <h2 className="text-[1.1rem] font-bold text-white">
                  Connectez TMDB + TorBox ou AllDebrid pour débloquer tout le catalogue temps réel
                </h2>
                <p className="text-[0.84rem] text-white/68">
                  Vos clés restent chiffrées/stockées localement dans ce navigateur. En attendant,
                  vous pouvez déjà tester l’interface et le bouton « Propose-moi ».
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenSettings}
                className="fluid-press shrink-0 inline-flex items-center justify-center gap-2 rounded-lg bg-white px-5 py-2.5 text-[0.88rem] font-extrabold text-black hover:bg-white/90"
              >
                <Settings className="h-4 w-4" />
                <span>Configurer mes clés</span>
              </button>
            </div>
          </section>
        )}

        {error && (
          <div className="mx-4 mt-3 md:mx-10 rounded-xl bg-[#E50914]/15 border border-[#E50914]/35 px-4 py-3 text-[0.86rem] text-[#ff9aa0]">
            {error}
          </div>
        )}

        {/* Bandeau « Pas d'idée ce soir ? » + Rotation dynamique du catalogue */}
        <section className="mx-4 md:mx-10 pt-1">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-2xl bg-[#14141a] px-4 py-3.5 sm:px-5 border border-white/[0.08]">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#E50914]/18 text-[#ff4d57] border border-[#E50914]/30">
                <Dices className="h-5 w-5" />
              </span>
              <div>
                <div className="text-[0.92rem] font-bold text-white">
                  Vous ne savez pas quoi regarder ?
                </div>
                <div className="text-[0.76rem] text-white/55">
                  {catalog?.rotationLabel ?? 'Catalogue dynamique'} · Les collections changent
                  automatiquement ou en un clic
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleShuffleCatalog}
                disabled={loading}
                className="fluid-press inline-flex items-center gap-1.5 rounded-lg bg-white/[0.08] px-3.5 py-2 text-[0.82rem] font-semibold text-white hover:bg-white/15 border border-white/10 disabled:opacity-50"
              >
                {loading ? (
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Shuffle className="h-3.5 w-3.5" />
                )}
                <span>Nouvelle sélection</span>
              </button>

              <button
                type="button"
                onClick={onOpenRecommender}
                className="fluid-press inline-flex items-center gap-1.5 rounded-lg bg-[#E50914] px-4 py-2 text-[0.82rem] font-bold text-white hover:bg-[#f40612]"
              >
                <Dices className="h-4 w-4" />
                <span>Propose-moi un titre</span>
              </button>
            </div>
          </div>
        </section>

        {/* Reprendre la lecture */}
        {effectiveProgress.length > 0 && (
          <HorizontalShelf
            title="Reprendre avec votre profil"
            contentClassName="px-4 md:px-10"
          >
            {effectiveProgress.map((entry) => (
              <ContinueWatchingCard
                key={entry.key}
                entry={entry}
                onRemove={
                  !demoMode && onRemoveProgress ? () => onRemoveProgress(entry.key) : undefined
                }
                onClick={() =>
                  onSelectMedia(
                    {
                      id: entry.tmdbId,
                      mediaType: entry.mediaType,
                      title: entry.title,
                      originalTitle: entry.title,
                      overview: '',
                      posterPath: entry.posterPath,
                      backdropPath: entry.backdropPath,
                      releaseYear: null,
                      voteAverage: 0,
                      genreIds: [],
                      originalLanguage: null,
                    },
                    entry.season,
                    entry.episode,
                  )
                }
              />
            ))}
          </HorizontalShelf>
        )}

        {/* Top 10 monumental façon Netflix */}
        {catalog && catalog.topTenToday.length > 0 && (
          <TopTenShelf
            title={CATEGORY_TITLE[category]}
            subtitle="Mis à jour quotidiennement selon l’audience mondiale"
            items={catalog.topTenToday}
            onSelect={onSelectMedia}
          />
        )}

        {/* Collections éditoriales dynamiques */}
        {catalog &&
          catalog.shelves.map((shelf) => (
            <HorizontalShelf
              key={`${shelf.id}:${catalog.seedUsed}`}
              title={shelf.title}
              subtitle={shelf.subtitle}
              contentClassName="px-4 md:px-10"
            >
              {shelf.items.map((item) => (
                <PosterCard
                  key={`${shelf.id}:${item.mediaType}:${item.id}`}
                  item={item}
                  onClick={() => onSelectMedia(item)}
                />
              ))}
            </HorizontalShelf>
          ))}
      </div>
    </div>
  );
}
