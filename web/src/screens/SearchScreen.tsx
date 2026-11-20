import { useEffect, useState } from 'react';
import { Loader2, Search, X } from 'lucide-react';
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
import { PosterCard } from '../components/MediaCards.tsx';
import { DEMO_ANIME, DEMO_MOVIES, DEMO_SERIES } from '../data/demoData.ts';
import type { AppSettings, MediaItem, MediaType } from '../types/models.ts';

export interface DiscoveryShelf {
  id: string;
  title: string;
  items: MediaItem[];
}

interface SearchScreenProps {
  settings: AppSettings;
  shelvesCache: DiscoveryShelf[] | null;
  onSaveShelvesCache: (shelves: DiscoveryShelf[]) => void;
  onSelectMedia: (item: MediaItem) => void;
  demoMode: boolean;
}

type TypeFilter = 'ALL' | MediaType;

export function SearchScreen({
  settings,
  shelvesCache,
  onSaveShelvesCache,
  onSelectMedia,
  demoMode,
}: SearchScreenProps) {
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('ALL');
  const [results, setResults] = useState<MediaItem[]>([]);
  const [searching, setSearching] = useState(false);
  const [loadingShelves, setLoadingShelves] = useState(false);

  // Chargement des 10 bandes découverte façon Netflix (mise en cache mémoire)
  useEffect(() => {
    if (shelvesCache && shelvesCache.length > 0) return;

    if (demoMode) {
      onSaveShelvesCache([
        { id: 'trending', title: 'Populaires cette semaine', items: [...DEMO_MOVIES, ...DEMO_SERIES] },
        { id: 'new', title: 'Nouveautés', items: DEMO_MOVIES },
        { id: 'movies', title: 'Films populaires', items: [...DEMO_MOVIES].reverse() },
        { id: 'series', title: 'Séries du moment', items: DEMO_SERIES },
        { id: 'anime', title: 'Animés incontournables', items: DEMO_ANIME },
        { id: 'masterpieces', title: 'Les 10/10 & Chefs-d’œuvre', items: DEMO_MOVIES },
        { id: 'classics', title: 'Grands classiques', items: DEMO_SERIES },
        { id: 'action-scifi', title: 'Action & Science-Fiction', items: DEMO_MOVIES },
        { id: 'thriller', title: 'Thrillers & Mystère', items: DEMO_SERIES },
        { id: 'comedy', title: 'Comédies', items: DEMO_ANIME },
      ]);
      return;
    }

    const apiKey = settings.tmdbApiKey.trim();
    if (!apiKey) return;

    let cancelled = false;
    setLoadingShelves(true);
    void Promise.allSettled([
      getTrendingAll(apiKey),
      getNowPlayingMovies(apiKey),
      getTrendingMovies(apiKey),
      getTrendingTv(apiKey),
      getPopularAnime(apiKey),
      getMasterpieceMovies(apiKey),
      getClassicMovies(apiKey),
      getMoviesByGenre(apiKey, '28,878'),
      getMoviesByGenre(apiKey, '53,9648'),
      getMoviesByGenre(apiKey, '35'),
    ]).then((settled) => {
      if (cancelled) return;
      const titles = [
        ['trending', 'Populaires cette semaine'],
        ['new', 'Nouveautés'],
        ['movies', 'Films populaires'],
        ['series', 'Séries du moment'],
        ['anime', 'Animés incontournables'],
        ['masterpieces', 'Les 10/10 & Chefs-d’œuvre'],
        ['classics', 'Grands classiques'],
        ['action-scifi', 'Action & Science-Fiction'],
        ['thriller', 'Thrillers & Mystère'],
        ['comedy', 'Comédies'],
      ] as const;

      const built: DiscoveryShelf[] = [];
      settled.forEach((res, idx) => {
        if (res.status === 'fulfilled' && res.value.length > 0) {
          built.push({ id: titles[idx][0], title: titles[idx][1], items: res.value });
        }
      });
      onSaveShelvesCache(built);
      setLoadingShelves(false);
    });

    return () => {
      cancelled = true;
    };
  }, [demoMode, onSaveShelvesCache, settings.tmdbApiKey, shelvesCache]);

  // Recherche TMDB instantanée avec debounce 320 ms
  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults([]);
      setSearching(false);
      return;
    }

    if (demoMode) {
      const pool = [...DEMO_MOVIES, ...DEMO_SERIES, ...DEMO_ANIME];
      const q = trimmed.toLowerCase();
      setResults(
        pool.filter(
          (i) =>
            i.title.toLowerCase().includes(q) || i.originalTitle.toLowerCase().includes(q),
        ),
      );
      return;
    }

    if (!settings.tmdbApiKey.trim()) return;
    setSearching(true);
    const timer = window.setTimeout(() => {
      void searchMulti(settings.tmdbApiKey, trimmed)
        .then((res) => setResults(res))
        .catch(() => setResults([]))
        .finally(() => setSearching(false));
    }, 320);

    return () => window.clearTimeout(timer);
  }, [demoMode, query, settings.tmdbApiKey]);

  const filteredResults =
    typeFilter === 'ALL' ? results : results.filter((r) => r.mediaType === typeFilter);

  const isSearchingMode = query.trim().length >= 2;

  return (
    <div className="min-h-dvh pb-32 md:pb-12">
      <div className="safe-top sticky top-0 z-30 px-4 pb-3 pt-3 md:px-8 bg-[#06070b]/90 backdrop-blur-xl">
        <h1 className="type-display text-white">Recherche</h1>

        <div className="mt-3 flex items-center gap-2.5 rounded-full ios26-glass-regular px-4 py-2.5">
          <Search className="h-4.5 w-4.5 shrink-0 text-white/60" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Films, séries, animés..."
            className="w-full bg-transparent text-[0.95rem] text-white placeholder-white/45 focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Effacer la recherche"
              className="fluid-press flex h-6 w-6 items-center justify-center rounded-full bg-white/15 text-white/80"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div className="no-scrollbar mt-3 flex gap-2 overflow-x-auto">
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
              className={`fluid-press shrink-0 rounded-full px-3.5 py-1.5 text-[0.8rem] font-semibold transition-colors ${
                typeFilter === id
                  ? 'bg-white text-[#06070b]'
                  : 'bg-white/10 text-white/75 hover:bg-white/15'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {isSearchingMode ? (
        <section className="px-4 pt-3 md:px-8">
          {searching ? (
            <div className="flex items-center justify-center py-16 text-white/60">
              <Loader2 className="h-5 w-5 animate-spin mr-2" />
              Recherche TMDB...
            </div>
          ) : filteredResults.length === 0 ? (
            <div className="py-16 text-center text-[0.9rem] text-white/55">
              Aucun résultat pour « {query} ».
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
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
        </section>
      ) : (
        <div className="mt-4 space-y-7">
          {!settings.tmdbApiKey.trim() && !demoMode && (
            <div className="mx-4 md:mx-8 rounded-3xl ios26-surface-card p-5 text-[0.88rem] text-white/70">
              Ajoutez votre clé API TMDB dans <strong>Réglages</strong> pour afficher les bandes
              découverte (Populaires, Nouveautés, 10/10, Classiques, Animés...).
            </div>
          )}

          {loadingShelves && (
            <div className="flex items-center justify-center py-12 text-white/60">
              <Loader2 className="h-5 w-5 animate-spin mr-2" />
              Chargement des sélections découverte...
            </div>
          )}

          {(shelvesCache ?? []).map((shelf) => {
            const visibleItems =
              typeFilter === 'ALL'
                ? shelf.items
                : shelf.items.filter((i) => i.mediaType === typeFilter);
            if (visibleItems.length === 0) return null;
            return (
              <section key={shelf.id}>
                <h2 className="type-section px-4 md:px-8 text-white">{shelf.title}</h2>
                <div className="no-scrollbar mt-3 flex gap-3.5 overflow-x-auto px-4 md:px-8 pb-2">
                  {visibleItems.map((item) => (
                    <PosterCard
                      key={`${shelf.id}:${item.mediaType}:${item.id}`}
                      item={item}
                      onClick={() => onSelectMedia(item)}
                    />
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
