import { useEffect, useState } from 'react';
import { Dices, Loader2 } from 'lucide-react';
import {
  getClassicMovies,
  getMasterpieceMovies,
  getMoviesByGenre,
  getNowPlayingMovies,
  getPopularAnime,
  getTrendingAll,
  getTrendingMovies,
  getTrendingTv,
  searchMulti,
} from '../api/tmdb.ts';
import { HorizontalShelf } from '../components/HorizontalShelf.tsx';
import { PosterCard } from '../components/MediaCards.tsx';
import { DEMO_ANIME, DEMO_MOVIES, DEMO_SERIES } from '../data/demoData.ts';
import { isItemAllowedByTaste } from '../engine/tastePreferences.ts';
import type { AppSettings, MediaItem, MediaType } from '../types/models.ts';

export interface DiscoveryShelf {
  id: string;
  title: string;
  items: MediaItem[];
}

interface SearchScreenProps {
  query: string;
  onQueryChange: (q: string) => void;
  settings: AppSettings;
  shelvesCache: DiscoveryShelf[] | null;
  onSaveShelvesCache: (shelves: DiscoveryShelf[]) => void;
  onSelectMedia: (item: MediaItem) => void;
  onOpenRecommender: () => void;
  demoMode: boolean;
}

type TypeFilter = 'ALL' | MediaType;

export function SearchScreen({
  query,
  settings,
  shelvesCache,
  onSaveShelvesCache,
  onSelectMedia,
  onOpenRecommender,
  demoMode,
}: SearchScreenProps) {
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('ALL');
  const [results, setResults] = useState<MediaItem[]>([]);
  const [searching, setSearching] = useState(false);
  const [loadingShelves, setLoadingShelves] = useState(false);

  useEffect(() => {
    if (shelvesCache && shelvesCache.length > 0) return;

    if (demoMode || !settings.tmdbApiKey.trim()) {
      onSaveShelvesCache([
        {
          id: 'trending',
          title: 'Populaires cette semaine',
          items: [...DEMO_MOVIES, ...DEMO_SERIES],
        },
        { id: 'new', title: 'Nouveautés', items: DEMO_MOVIES },
        { id: 'series', title: 'Séries à suivre', items: DEMO_SERIES },
        { id: 'anime', title: 'Animés incontournables', items: DEMO_ANIME },
      ]);
      return;
    }

    let cancelled = false;
    setLoadingShelves(true);

    void Promise.all([
      getTrendingAll(settings.tmdbApiKey).catch(() => []),
      getNowPlayingMovies(settings.tmdbApiKey).catch(() => []),
      getTrendingMovies(settings.tmdbApiKey).catch(() => []),
      getTrendingTv(settings.tmdbApiKey).catch(() => []),
      getPopularAnime(settings.tmdbApiKey).catch(() => []),
      getMasterpieceMovies(settings.tmdbApiKey).catch(() => []),
      getClassicMovies(settings.tmdbApiKey).catch(() => []),
      getMoviesByGenre(settings.tmdbApiKey, '28,878').catch(() => []),
      getMoviesByGenre(settings.tmdbApiKey, '53,9648').catch(() => []),
      getMoviesByGenre(settings.tmdbApiKey, '35').catch(() => []),
    ])
      .then((lists) => {
        if (cancelled) return;
        const defs: [string, string, MediaItem[]][] = [
          ['trending', 'Populaires cette semaine', lists[0]],
          ['now', 'Nouveautés au cinéma & VOD', lists[1]],
          ['movies', 'Films les plus regardés', lists[2]],
          ['series', 'Séries du moment', lists[3]],
          ['anime', 'Animés incontournables', lists[4]],
          ['master', 'Chefs-d’œuvre les mieux notés', lists[5]],
          ['classic', 'Grands classiques', lists[6]],
          ['scifi', 'Action & Science-Fiction', lists[7]],
          ['thriller', 'Thrillers & Mystère', lists[8]],
          ['comedy', 'Comédies', lists[9]],
        ];
        onSaveShelvesCache(
          defs
            .filter(([, , items]) => items.length > 0)
            .map(([id, title, items]) => ({ id, title, items })),
        );
      })
      .finally(() => {
        if (!cancelled) setLoadingShelves(false);
      });

    return () => {
      cancelled = true;
    };
  }, [demoMode, onSaveShelvesCache, settings.tmdbApiKey, shelvesCache]);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults([]);
      setSearching(false);
      return;
    }

    if (demoMode || !settings.tmdbApiKey.trim()) {
      const pool = [...DEMO_MOVIES, ...DEMO_SERIES, ...DEMO_ANIME];
      setResults(
        pool.filter((m) => m.title.toLowerCase().includes(trimmed.toLowerCase())),
      );
      return;
    }

    setSearching(true);
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void searchMulti(settings.tmdbApiKey, trimmed, controller.signal)
        .then((res) => {
          if (!controller.signal.aborted) setResults(res);
        })
        .catch(() => {
          if (!controller.signal.aborted) setResults([]);
        })
        .finally(() => {
          if (!controller.signal.aborted) setSearching(false);
        });
    }, 240);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [demoMode, query, settings.tmdbApiKey]);

  const filteredResults =
    typeFilter === 'ALL' ? results : results.filter((r) => r.mediaType === typeFilter);
  const isSearchingMode = query.trim().length >= 2;

  return (
    <div className="min-h-dvh pt-20 md:pt-24 pb-32 md:pb-14">
      <div className="mx-auto max-w-[1600px]">
        {/* Filtres par type + rappel Propose-moi */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 pb-5 md:px-10">
          <div className="no-scrollbar flex items-center gap-2 overflow-x-auto">
            {(
              [
                ['ALL', 'Tout'],
                ['MOVIE', 'Films'],
                ['TV', 'Séries'],
                ['ANIME', 'Animés'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setTypeFilter(id)}
                className={`fluid-press shrink-0 rounded-full px-4 py-1.5 text-[0.82rem] font-semibold transition-colors ${
                  typeFilter === id
                    ? 'bg-white text-black'
                    : 'bg-white/[0.08] text-white/75 hover:bg-white/15 border border-white/10'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onOpenRecommender}
            className="fluid-press inline-flex items-center gap-1.5 rounded-full bg-white/[0.08] px-3.5 py-1.5 text-[0.8rem] font-semibold text-white hover:bg-white/15 border border-white/10"
          >
            <Dices className="h-3.5 w-3.5 text-[#ff4d57]" />
            <span>Pas d’idée ? Propose-moi un titre</span>
          </button>
        </div>

        {isSearchingMode ? (
          <div className="px-4 md:px-10">
            <h1 className="mb-4 text-[1.1rem] font-bold text-white/85">
              Résultats pour « {query.trim()} »
            </h1>
            {searching ? (
              <div className="flex items-center justify-center py-20 text-white/60">
                <Loader2 className="h-7 w-7 animate-spin text-[#E50914]" />
              </div>
            ) : filteredResults.length === 0 ? (
              <div className="rounded-2xl bg-[#14141a] border border-white/10 p-8 text-center max-w-lg mx-auto my-8 space-y-3">
                <div className="text-[1rem] font-bold text-white">
                  Aucun titre trouvé pour « {query} »
                </div>
                <p className="text-[0.84rem] text-white/60">
                  Vérifiez l’orthographe ou laissez Gemio vous suggérer un film, une série ou un
                  animé.
                </p>
                <button
                  type="button"
                  onClick={onOpenRecommender}
                  className="fluid-press inline-flex items-center gap-2 rounded-lg bg-[#E50914] px-4 py-2 text-[0.84rem] font-bold text-white"
                >
                  <Dices className="h-4 w-4" />
                  <span>Propose-moi un titre</span>
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-7 gap-4">
                {filteredResults.map((item) => (
                  <PosterCard
                    key={`${item.mediaType}:${item.id}`}
                    item={item}
                    widthClass="w-full"
                    onClick={() => onSelectMedia(item)}
                  />
                ))}
              </div>
            )}
          </div>
        ) : loadingShelves ? (
          <div className="px-4 md:px-10 space-y-8">
            {Array.from({ length: 3 }).map((_, row) => (
              <div key={row} className="space-y-3">
                <div className="skeleton-box h-6 w-52 rounded-lg" />
                <div className="flex gap-3.5 overflow-hidden">
                  {Array.from({ length: 7 }).map((__, col) => (
                    <div
                      key={col}
                      className="skeleton-box aspect-[2/3] w-[136px] sm:w-[154px] shrink-0 rounded-[10px]"
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="space-y-8">
            {(shelvesCache ?? []).map((shelf) => {
              const items = shelf.items.filter(
                (i) =>
                  isItemAllowedByTaste(i, settings.tastePreferences) &&
                  (typeFilter === 'ALL' || i.mediaType === typeFilter),
              );
              if (items.length === 0) return null;
              return (
                <HorizontalShelf
                  key={shelf.id}
                  title={shelf.title}
                  contentClassName="px-4 md:px-10"
                >
                  {items.map((item) => (
                    <PosterCard
                      key={`${shelf.id}:${item.mediaType}:${item.id}`}
                      item={item}
                      onClick={() => onSelectMedia(item)}
                    />
                  ))}
                </HorizontalShelf>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
