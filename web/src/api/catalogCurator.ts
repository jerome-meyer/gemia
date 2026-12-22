import { DEMO_ANIME, DEMO_MOVIES, DEMO_SERIES } from '../data/demoData.ts';
import { isFutureIsoDate } from '../engine/releaseStatus.ts';
import {
  buildTmdbWithoutGenres,
  DEFAULT_TASTE_PREFERENCES,
  getActiveCategories,
  isItemAllowedByTaste,
  normalizeTastePreferences,
  resolveActiveCatalogCategory,
} from '../engine/tastePreferences.ts';
import type { MediaItem, MediaType, TasteGenre, TastePreferences } from '../types/models.ts';
import { isAnimeHeuristic, mapMedia, tmdbFetch, type TmdbDto } from './tmdb.ts';

export type CatalogCategory = 'ALL' | 'MOVIE' | 'TV' | 'ANIME';

export interface CuratedShelf {
  id: string;
  title: string;
  subtitle?: string;
  items: MediaItem[];
}

export interface DynamicCatalogPayload {
  heroPool: MediaItem[];
  topTenToday: MediaItem[];
  shelves: CuratedShelf[];
  rotationLabel: string;
  seedUsed: number;
}

export type MoodGenreFilter =
  | 'ANY'
  | 'ACTION'
  | 'THRILLER'
  | 'SCIFI'
  | 'COMEDY'
  | 'DRAMA'
  | 'FANTASY'
  | 'CRIME'
  | 'HORROR'
  | 'ROMANCE';

export type EraFilter =
  | 'ANY'
  | 'RECENT'
  | 'Y2020_2022'
  | 'Y2017_2019'
  | 'Y2013_2016'
  | 'Y2010_2012'
  | 'Y2000S'
  | 'Y1990S'
  | 'Y1980S'
  | 'OLDER';

export type DiscoveryStyleFilter = 'BALANCED' | 'CROWD_PLEASER' | 'HIDDEN_GEM' | 'SHORT';

/** Filtres multi-sélection : un tableau vide signifie « peu importe ». */
export interface RecommendationFilters {
  formats: CatalogCategory[]; // MOVIE | TV | ANIME
  moods: MoodGenreFilter[];
  eras: EraFilter[];
  styles: DiscoveryStyleFilter[];
}

export const DEFAULT_RECOMMEND_FILTERS: RecommendationFilters = {
  formats: [],
  moods: [],
  eras: [],
  styles: [],
};

export const MOOD_OPTIONS: { id: MoodGenreFilter; label: string }[] = [
  { id: 'ANY', label: 'Peu importe' },
  { id: 'ACTION', label: 'Action & Adrénaline' },
  { id: 'THRILLER', label: 'Thriller & Suspense' },
  { id: 'SCIFI', label: 'Science-Fiction' },
  { id: 'COMEDY', label: 'Comédie & Détente' },
  { id: 'DRAMA', label: 'Drame & Émotion' },
  { id: 'FANTASY', label: 'Fantastique & Aventure' },
  { id: 'CRIME', label: 'Enquête & Polar' },
  { id: 'HORROR', label: 'Horreur & Frissons' },
  { id: 'ROMANCE', label: 'Romance' },
];

export const ERA_OPTIONS: { id: EraFilter; label: string; from?: number; to?: number }[] = [
  { id: 'ANY', label: 'Toutes époques' },
  { id: 'RECENT', label: 'Récent (2023+)', from: 2023 },
  { id: 'Y2020_2022', label: '2020–2022', from: 2020, to: 2022 },
  { id: 'Y2017_2019', label: '2017–2019', from: 2017, to: 2019 },
  { id: 'Y2013_2016', label: '2013–2016', from: 2013, to: 2016 },
  { id: 'Y2010_2012', label: '2010–2012', from: 2010, to: 2012 },
  { id: 'Y2000S', label: 'Années 2000', from: 2000, to: 2009 },
  { id: 'Y1990S', label: 'Années 90', from: 1990, to: 1999 },
  { id: 'Y1980S', label: 'Années 80', from: 1980, to: 1989 },
  { id: 'OLDER', label: 'Avant 1980', to: 1979 },
];

function pickRandom<T>(arr: T[]): T | undefined {
  return arr.length ? arr[Math.floor(Math.random() * arr.length)] : undefined;
}

export const STYLE_OPTIONS: { id: DiscoveryStyleFilter; label: string; hint: string }[] = [
  { id: 'BALANCED', label: 'Bien notés', hint: 'Note ≥ 7.0' },
  { id: 'CROWD_PLEASER', label: 'Valeurs sûres', hint: 'Incontournables ≥ 7.8' },
  { id: 'HIDDEN_GEM', label: 'Pépites cachées', hint: 'Moins connus ≥ 7.5' },
  { id: 'SHORT', label: 'Format court', hint: 'Film < 1h40 / Série rapide' },
];

export interface ShelfRecipe {
  id: string;
  title: string;
  subtitle?: string;
  categories: CatalogCategory[];
  endpoint: 'discover/movie' | 'discover/tv' | 'movie/now_playing' | 'tv/on_the_air';
  mediaType: MediaType;
  isAnimeShelf?: boolean;
  genres?: TasteGenre[];
  excludeAnime?: boolean;
  maxPage: number;
  params: (isoOneYearAgo: string, isoNinetyDaysAgo: string) => Record<string, string>;
}

/**
 * Graine temporelle automatique qui change toutes les 6h (Matin / Après-midi / Soirée / Nuit)
 * + décalage manuel lorsque l'utilisateur clique sur « Nouvelle sélection ».
 */
export function computeTimeSeed(manualOffset = 0): { seed: number; label: string } {
  const now = new Date();
  const sixHourSlot = Math.floor(now.getTime() / (1000 * 60 * 60 * 6));
  const hour = now.getHours();
  const period =
    hour < 6
      ? 'Sélection nocturne'
      : hour < 12
        ? 'Sélection du matin'
        : hour < 18
          ? 'Sélection de l’après-midi'
          : 'Sélection du soir';
  const label = manualOffset > 0 ? `${period} · Tirage #${manualOffset + 1}` : period;
  return { seed: sixHourSlot + manualOffset * 7, label };
}

function seededShuffle<T>(items: T[], seed: number): T[] {
  const copy = [...items];
  let s = (seed >>> 0) + 0x9e3779b9;
  for (let i = copy.length - 1; i > 0; i--) {
    s = (s ^ (s << 13)) >>> 0;
    s = (s ^ (s >>> 17)) >>> 0;
    s = (s ^ (s << 5)) >>> 0;
    const j = s % (i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function isoDateDaysAgo(days: number): string {
  const d = new Date(Date.now() - days * 86_400_000);
  return d.toISOString().slice(0, 10);
}

const SHELF_RECIPES: ShelfRecipe[] = [
  {
    id: 'now_playing',
    title: 'Sorties récentes & à l’affiche',
    subtitle: 'Les nouveautés cinéma et sorties numériques du moment',
    categories: ['ALL', 'MOVIE'],
    endpoint: 'movie/now_playing',
    mediaType: 'MOVIE',
    maxPage: 2,
    params: () => ({}),
  },
  {
    id: 'hidden_gems_movies',
    title: 'Pépites cachées très bien notées',
    subtitle: 'Des films salués par la critique que vous avez peut-être manqués',
    categories: ['ALL', 'MOVIE'],
    endpoint: 'discover/movie',
    mediaType: 'MOVIE',
    maxPage: 4,
    params: () => ({
      sort_by: 'vote_average.desc',
      'vote_average.gte': '7.6',
      'vote_count.gte': '280',
      'vote_count.lte': '3800',
      include_adult: 'false',
    }),
  },
  {
    id: 'mind_bending_thrillers',
    title: 'Thrillers sous haute tension',
    subtitle: 'Suspense, rebondissements et enquêtes haletantes',
    categories: ['ALL', 'MOVIE'],
    endpoint: 'discover/movie',
    mediaType: 'MOVIE',
    genres: ['THRILLER', 'MYSTERY'],
    maxPage: 3,
    params: () => ({
      with_genres: '53,9648',
      'vote_average.gte': '7.1',
      'vote_count.gte': '600',
      sort_by: 'popularity.desc',
      include_adult: 'false',
    }),
  },
  {
    id: 'short_evening_movies',
    title: 'Parfait pour ce soir (moins d’1h40)',
    subtitle: 'Intenses, efficaces et sans longueur',
    categories: ['ALL', 'MOVIE'],
    endpoint: 'discover/movie',
    mediaType: 'MOVIE',
    maxPage: 3,
    params: () => ({
      'with_runtime.gte': '75',
      'with_runtime.lte': '100',
      'vote_average.gte': '7.1',
      'vote_count.gte': '500',
      sort_by: 'popularity.desc',
      include_adult: 'false',
    }),
  },
  {
    id: 'scifi_worlds',
    title: 'Science-Fiction & Mondes futurs',
    subtitle: 'Voyages spatiaux, dystopies et anticipations',
    categories: ['ALL', 'MOVIE'],
    endpoint: 'discover/movie',
    mediaType: 'MOVIE',
    genres: ['SCIFI'],
    maxPage: 3,
    params: () => ({
      with_genres: '878',
      'vote_average.gte': '7.0',
      'vote_count.gte': '800',
      sort_by: 'popularity.desc',
      include_adult: 'false',
    }),
  },
  {
    id: 'pure_action',
    title: 'Action & Adrénaline pure',
    categories: ['ALL', 'MOVIE'],
    endpoint: 'discover/movie',
    mediaType: 'MOVIE',
    genres: ['ACTION'],
    maxPage: 3,
    params: (oneYearAgo) => ({
      with_genres: '28',
      'primary_release_date.gte': oneYearAgo.slice(0, 4) === '2026' ? '2021-01-01' : '2020-01-01',
      'vote_average.gte': '6.9',
      'vote_count.gte': '500',
      sort_by: 'popularity.desc',
      include_adult: 'false',
    }),
  },
  {
    id: 'korean_cinema',
    title: 'Cinéma coréen acclamé',
    subtitle: 'Maîtres du polar, du thriller et du drame',
    categories: ['ALL', 'MOVIE'],
    endpoint: 'discover/movie',
    mediaType: 'MOVIE',
    genres: ['THRILLER', 'DRAMA', 'CRIME'],
    maxPage: 2,
    params: () => ({
      with_original_language: 'ko',
      'vote_average.gte': '7.3',
      'vote_count.gte': '300',
      sort_by: 'popularity.desc',
      include_adult: 'false',
    }),
  },
  {
    id: 'feel_good_comedy',
    title: 'Comédies pour décompresser',
    categories: ['ALL', 'MOVIE'],
    endpoint: 'discover/movie',
    mediaType: 'MOVIE',
    genres: ['COMEDY'],
    maxPage: 3,
    params: () => ({
      with_genres: '35',
      without_genres: '27,53',
      'vote_average.gte': '7.0',
      'vote_count.gte': '600',
      sort_by: 'popularity.desc',
      include_adult: 'false',
    }),
  },
  {
    id: 'french_european_picks',
    title: 'Cinéma français remarqué',
    categories: ['ALL', 'MOVIE'],
    endpoint: 'discover/movie',
    mediaType: 'MOVIE',
    maxPage: 3,
    params: () => ({
      with_original_language: 'fr',
      'vote_average.gte': '7.1',
      'vote_count.gte': '350',
      sort_by: 'popularity.desc',
      include_adult: 'false',
    }),
  },
  {
    id: 'horror_night',
    title: 'Frissons & Horreur nocturne',
    categories: ['ALL', 'MOVIE'],
    endpoint: 'discover/movie',
    mediaType: 'MOVIE',
    genres: ['HORROR'],
    maxPage: 3,
    params: () => ({
      with_genres: '27',
      'vote_average.gte': '6.8',
      'vote_count.gte': '600',
      sort_by: 'popularity.desc',
      include_adult: 'false',
    }),
  },
  {
    id: 'cult_90s_00s',
    title: 'Cultes des années 90 & 2000',
    categories: ['ALL', 'MOVIE'],
    endpoint: 'discover/movie',
    mediaType: 'MOVIE',
    maxPage: 3,
    params: () => ({
      'primary_release_date.gte': '1990-01-01',
      'primary_release_date.lte': '2009-12-31',
      'vote_average.gte': '7.7',
      'vote_count.gte': '2000',
      sort_by: 'popularity.desc',
      include_adult: 'false',
    }),
  },
  {
    id: 'acclaimed_series',
    title: 'Séries au sommet (note ≥ 8.2)',
    subtitle: 'Les séries les mieux notées à dévorer',
    categories: ['ALL', 'TV'],
    endpoint: 'discover/tv',
    mediaType: 'TV',
    excludeAnime: true,
    maxPage: 3,
    params: () => ({
      without_genres: '16',
      'vote_average.gte': '8.2',
      'vote_count.gte': '600',
      sort_by: 'popularity.desc',
    }),
  },
  {
    id: 'crime_mystery_series',
    title: 'Polars, Enquêtes & Mystères en série',
    categories: ['ALL', 'TV'],
    endpoint: 'discover/tv',
    mediaType: 'TV',
    genres: ['CRIME', 'MYSTERY'],
    excludeAnime: true,
    maxPage: 3,
    params: () => ({
      with_genres: '80,9648',
      without_genres: '16',
      'vote_average.gte': '7.5',
      'vote_count.gte': '300',
      sort_by: 'popularity.desc',
    }),
  },
  {
    id: 'scifi_fantasy_series',
    title: 'Séries Sci-Fi & Mondes parallèles',
    categories: ['ALL', 'TV'],
    endpoint: 'discover/tv',
    mediaType: 'TV',
    genres: ['SCIFI', 'FANTASY'],
    excludeAnime: true,
    maxPage: 2,
    params: () => ({
      with_genres: '10765',
      without_genres: '16',
      'vote_average.gte': '7.4',
      'vote_count.gte': '350',
      sort_by: 'popularity.desc',
    }),
  },
  {
    id: 'recent_hit_series',
    title: 'Nouvelles séries de l’année',
    categories: ['ALL', 'TV'],
    endpoint: 'discover/tv',
    mediaType: 'TV',
    excludeAnime: true,
    maxPage: 2,
    params: (oneYearAgo) => ({
      'first_air_date.gte': oneYearAgo,
      without_genres: '16',
      'vote_average.gte': '7.2',
      'vote_count.gte': '80',
      sort_by: 'popularity.desc',
    }),
  },
  {
    id: 'seasonal_anime',
    title: 'Animés récents & Saison en cours',
    subtitle: 'Les sorties japonaises récentes qui marquent la saison',
    categories: ['ALL', 'ANIME'],
    endpoint: 'discover/tv',
    mediaType: 'ANIME',
    isAnimeShelf: true,
    maxPage: 2,
    params: (oneYearAgo) => ({
      with_genres: '16',
      with_original_language: 'ja',
      'first_air_date.gte': oneYearAgo,
      'vote_count.gte': '35',
      sort_by: 'popularity.desc',
    }),
  },
  {
    id: 'action_shonen_seinen',
    title: 'Animés Action, Shōnen & Seinen',
    categories: ['ALL', 'ANIME'],
    endpoint: 'discover/tv',
    mediaType: 'ANIME',
    isAnimeShelf: true,
    genres: ['ACTION'],
    maxPage: 3,
    params: () => ({
      with_genres: '16,10759',
      with_original_language: 'ja',
      'vote_average.gte': '7.8',
      'vote_count.gte': '200',
      sort_by: 'popularity.desc',
    }),
  },
  {
    id: 'masterpiece_anime',
    title: 'Panthéon de l’animation japonaise',
    subtitle: 'Les séries animées les mieux notées',
    categories: ['ALL', 'ANIME'],
    endpoint: 'discover/tv',
    mediaType: 'ANIME',
    isAnimeShelf: true,
    maxPage: 3,
    params: () => ({
      with_genres: '16',
      with_original_language: 'ja',
      'vote_average.gte': '8.3',
      'vote_count.gte': '300',
      sort_by: 'vote_average.desc',
    }),
  },
  {
    id: 'anime_movies',
    title: 'Grands films d’animation japonais',
    categories: ['ALL', 'ANIME', 'MOVIE'],
    endpoint: 'discover/movie',
    // IMPORTANT : endpoint discover/movie renvoie des IDs de FILMS TMDB (/movie/{id}),
    // jamais des IDs de séries (/tv/{id}) qui provoqueraient des 404 ou un mauvais titre.
    mediaType: 'MOVIE',
    isAnimeShelf: true,
    maxPage: 2,
    params: () => ({
      with_genres: '16',
      with_original_language: 'ja',
      'vote_average.gte': '7.6',
      'vote_count.gte': '250',
      sort_by: 'popularity.desc',
      include_adult: 'false',
    }),
  },
];

export function selectRecipesForTaste(
  allRecipes: ShelfRecipe[],
  category: CatalogCategory,
  taste: TastePreferences,
  seed: number,
  limit = 7,
): ShelfRecipe[] {
  const safe = normalizeTastePreferences(taste);
  const eligible = allRecipes.filter((r) => {
    if (!r.categories.includes(category)) return false;
    const effectiveCategory: MediaType = r.isAnimeShelf ? 'ANIME' : r.mediaType;
    if (safe.hiddenCategories.includes(effectiveCategory)) return false;
    if (r.genres && r.genres.length > 0 && r.genres.every((g) => safe.hiddenGenres.includes(g))) {
      return false;
    }
    return true;
  });
  if (eligible.length === 0) return [];

  const shuffled = seededShuffle(eligible, seed);
  return shuffled
    .map((recipe, index) => {
      const effectiveCategory: MediaType = recipe.isAnimeShelf ? 'ANIME' : recipe.mediaType;
      let score = 0;
      if (safe.preferredCategories.includes(effectiveCategory)) score += 2;
      if (recipe.genres) {
        score += recipe.genres.filter((g) => safe.preferredGenres.includes(g)).length * 3;
      }
      return { recipe, score, index };
    })
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, limit)
    .map((entry) => entry.recipe);
}

async function executeRecipe(
  apiKey: string,
  recipe: ShelfRecipe,
  seed: number,
  oneYearAgo: string,
  ninetyDaysAgo: string,
  taste: TastePreferences,
): Promise<CuratedShelf | null> {
  const page = (Math.abs(seed + recipe.id.length * 13) % recipe.maxPage) + 1;
  const params: Record<string, string> = {
    ...recipe.params(oneYearAgo, ninetyDaysAgo),
    page: String(page),
  };

  if (recipe.endpoint.startsWith('discover/')) {
    const effectiveCategory: MediaType = recipe.isAnimeShelf ? 'ANIME' : recipe.mediaType;
    const extraWithout = buildTmdbWithoutGenres(effectiveCategory, taste, true);
    if (extraWithout.length > 0) {
      const existing = (params.without_genres ?? '')
        .split(',')
        .map((x) => Number(x.trim()))
        .filter((n) => Number.isFinite(n) && n > 0);
      params.without_genres = Array.from(new Set([...existing, ...extraWithout])).join(',');
    }
  }

  try {
    const res = await tmdbFetch<{ results: TmdbDto[] }>(apiKey, recipe.endpoint, params);
    const items = (res.results ?? [])
      .filter((dto) => (recipe.excludeAnime ? !isAnimeHeuristic(dto) : true))
      .map((dto) => mapMedia(dto, recipe.mediaType))
      .filter(
        (x): x is MediaItem =>
          x !== null &&
          Boolean(x.posterPath) &&
          !isFutureIsoDate(x.releaseDate) &&
          isItemAllowedByTaste(x, taste),
      );

    if (items.length < 4) return null;
    // Légère permutation déterministe des 12 premiers pour renouveler la tête de gondole
    const head = seededShuffle(items.slice(0, 12), seed + recipe.id.charCodeAt(0));
    const tail = items.slice(12);
    return {
      id: recipe.id,
      title: recipe.title,
      subtitle: recipe.subtitle,
      items: [...head, ...tail],
    };
  } catch {
    return null;
  }
}

export function buildDemoCatalog(
  category: CatalogCategory,
  manualOffset = 0,
  taste: TastePreferences = DEFAULT_TASTE_PREFERENCES,
): DynamicCatalogPayload {
  const safeTaste = normalizeTastePreferences(taste);
  const effectiveCategory = resolveActiveCatalogCategory(category, safeTaste);
  const { seed, label } = computeTimeSeed(manualOffset);
  const allPool = [...DEMO_MOVIES, ...DEMO_SERIES, ...DEMO_ANIME].filter((i) =>
    isItemAllowedByTaste(i, safeTaste),
  );
  const filteredPool =
    effectiveCategory === 'ALL'
      ? allPool
      : allPool.filter((i) => i.mediaType === effectiveCategory);
  const rotated = seededShuffle(filteredPool, seed);

  const shelves: { shelf: CuratedShelf; cat: MediaType }[] = [];
  if (
    (effectiveCategory === 'ALL' || effectiveCategory === 'MOVIE') &&
    !safeTaste.hiddenCategories.includes('MOVIE')
  ) {
    const items = DEMO_MOVIES.filter((i) => isItemAllowedByTaste(i, safeTaste));
    if (items.length > 0) {
      shelves.push({
        cat: 'MOVIE',
        shelf: {
          id: 'demo_movies',
          title: 'Sorties récentes & Blockbusters',
          subtitle: 'Sélection cinéma renouvelée automatiquement',
          items: seededShuffle(items, seed + 1),
        },
      });
    }
  }
  if (
    (effectiveCategory === 'ALL' || effectiveCategory === 'TV') &&
    !safeTaste.hiddenCategories.includes('TV')
  ) {
    const items = DEMO_SERIES.filter((i) => isItemAllowedByTaste(i, safeTaste));
    if (items.length > 0) {
      shelves.push({
        cat: 'TV',
        shelf: {
          id: 'demo_series',
          title: 'Séries sous haute tension',
          subtitle: 'Enquêtes, thrillers et mondes futurs',
          items: seededShuffle(items, seed + 2),
        },
      });
    }
  }
  if (
    (effectiveCategory === 'ALL' || effectiveCategory === 'ANIME') &&
    !safeTaste.hiddenCategories.includes('ANIME')
  ) {
    const items = DEMO_ANIME.filter((i) => isItemAllowedByTaste(i, safeTaste));
    if (items.length > 0) {
      shelves.push({
        cat: 'ANIME',
        shelf: {
          id: 'demo_anime',
          title: 'Animés de la saison & Incontournables',
          subtitle: 'Découpage saisonnier Cinemeta & Torrentio prêt',
          items: seededShuffle(items, seed + 3),
        },
      });
    }
  }

  const orderedShelves = shelves
    .sort((a, b) => {
      const aPref = safeTaste.preferredCategories.includes(a.cat) ? 1 : 0;
      const bPref = safeTaste.preferredCategories.includes(b.cat) ? 1 : 0;
      return bPref - aPref;
    })
    .map((x) => x.shelf);

  const gemItems = filteredPool.filter((i) => i.voteAverage >= 8.2);
  if (gemItems.length > 0) {
    orderedShelves.push({
      id: 'demo_gems',
      title: 'Pépites cachées très bien notées',
      subtitle: 'Note supérieure à 8.0',
      items: seededShuffle(gemItems, seed + 5),
    });
  }

  return {
    heroPool: rotated.slice(0, 5),
    topTenToday: rotated.slice(0, 10),
    shelves: orderedShelves.filter((s) => s.items.length > 0),
    rotationLabel: label,
    seedUsed: seed,
  };
}

export async function loadDynamicCatalog(
  apiKey: string,
  category: CatalogCategory,
  manualOffset = 0,
  taste: TastePreferences = DEFAULT_TASTE_PREFERENCES,
): Promise<DynamicCatalogPayload> {
  const safeTaste = normalizeTastePreferences(taste);
  const effectiveCategory = resolveActiveCatalogCategory(category, safeTaste);
  const { seed, label } = computeTimeSeed(manualOffset);
  const oneYearAgo = isoDateDaysAgo(365);
  const ninetyDaysAgo = isoDateDaysAgo(90);

  // 1. Top 10 du jour (change toutes les 24h) adapté à l'onglet actif
  let dailyTrending: MediaItem[] = [];
  if (effectiveCategory === 'MOVIE') {
    const res = await tmdbFetch<{ results: TmdbDto[] }>(apiKey, 'trending/movie/day');
    dailyTrending = res.results
      .map((d) => mapMedia(d, 'MOVIE'))
      .filter((x): x is MediaItem => x !== null);
  } else if (effectiveCategory === 'TV') {
    const res = await tmdbFetch<{ results: TmdbDto[] }>(apiKey, 'trending/tv/day');
    dailyTrending = res.results
      .filter((d) => !isAnimeHeuristic(d))
      .map((d) => mapMedia(d, 'TV'))
      .filter((x): x is MediaItem => x !== null);
  } else if (effectiveCategory === 'ANIME') {
    const res = await tmdbFetch<{ results: TmdbDto[] }>(apiKey, 'discover/tv', {
      with_genres: '16',
      with_original_language: 'ja',
      sort_by: 'popularity.desc',
      page: String((Math.abs(seed) % 2) + 1),
    });
    dailyTrending = res.results
      .map((d) => mapMedia(d, 'ANIME'))
      .filter((x): x is MediaItem => x !== null);
  } else {
    const res = await tmdbFetch<{ results: TmdbDto[] }>(apiKey, 'trending/all/day');
    dailyTrending = res.results
      .map((d) => {
        if (d.media_type === 'movie') return mapMedia(d, 'MOVIE');
        if (d.media_type === 'tv') return mapMedia(d, isAnimeHeuristic(d) ? 'ANIME' : 'TV');
        return null;
      })
      .filter((x): x is MediaItem => x !== null);
  }

  dailyTrending = dailyTrending.filter((i) => isItemAllowedByTaste(i, safeTaste));

  // 2. Sélection rotative de 7 collections éditoriales adaptées à la catégorie et aux goûts
  const pickedRecipes = selectRecipesForTaste(SHELF_RECIPES, effectiveCategory, safeTaste, seed, 7);

  const rawShelves = await Promise.all(
    pickedRecipes.map((recipe, idx) =>
      executeRecipe(apiKey, recipe, seed + idx * 17, oneYearAgo, ninetyDaysAgo, safeTaste),
    ),
  );
  const shelves = rawShelves.filter((s): s is CuratedShelf => s !== null);

  const seenKeys = new Set<string>();
  const dedupe = (list: MediaItem[]) =>
    list.filter((item) => {
      const k = `${item.mediaType}:${item.id}`;
      if (seenKeys.has(k)) return false;
      seenKeys.add(k);
      return true;
    });

  const releasedDaily = dailyTrending.filter((i) => !isFutureIsoDate(i.releaseDate));
  const dailyBase = releasedDaily.length >= 4 ? releasedDaily : dailyTrending;
  const combinedPool = dedupe([...dailyBase, ...shelves.flatMap((s) => s.items)]);

  const withBackdrop = dailyBase.filter((i) => Boolean(i.backdropPath));
  const fallbackBackdrop = combinedPool.filter((i) => Boolean(i.backdropPath));
  const heroPool = seededShuffle(
    (withBackdrop.length > 0 ? withBackdrop : fallbackBackdrop).slice(0, 10),
    seed,
  ).slice(0, 6);
  const topTenToday = combinedPool.filter((i) => Boolean(i.posterPath)).slice(0, 10);

  return {
    heroPool: heroPool.length > 0 ? heroPool : topTenToday.slice(0, 5),
    topTenToday,
    shelves,
    rotationLabel: label,
    seedUsed: seed,
  };
}

function mapMoodToTmdbGenres(mood: MoodGenreFilter, targetType: MediaType): string | null {
  const isTv = targetType === 'TV' || targetType === 'ANIME';
  switch (mood) {
    case 'ACTION':
      return isTv ? '10759' : '28';
    case 'THRILLER':
      return isTv ? '9648,80' : '53';
    case 'SCIFI':
      return isTv ? '10765' : '878';
    case 'COMEDY':
      return '35';
    case 'DRAMA':
      return '18';
    case 'FANTASY':
      return isTv ? '10765' : '14,12';
    case 'CRIME':
      return '80,9648';
    case 'HORROR':
      return isTv ? '9648' : '27';
    case 'ROMANCE':
      return '10749';
    default:
      return null;
  }
}

function matchesDemoMood(item: MediaItem, mood: MoodGenreFilter): boolean {
  if (mood === 'ANY') return true;
  const g = item.genreIds;
  switch (mood) {
    case 'ACTION':
      return g.includes(28) || g.includes(10759);
    case 'THRILLER':
      return g.includes(53) || g.includes(9648);
    case 'SCIFI':
      return g.includes(878) || g.includes(10765);
    case 'COMEDY':
      return g.includes(35);
    case 'DRAMA':
      return g.includes(18);
    case 'FANTASY':
      return g.includes(14) || g.includes(12) || g.includes(10765);
    case 'CRIME':
      return g.includes(80) || g.includes(9648);
    case 'HORROR':
      return g.includes(27);
    case 'ROMANCE':
      return g.includes(10749);
    default:
      return true;
  }
}

const DISCOVERY_SORTS = ['popularity.desc', 'vote_average.desc', 'vote_count.desc'];
const totalPagesCache = new Map<string, number>();

async function fetchSingleTypeRecommendations(
  apiKey: string,
  chosenType: MediaType,
  filters: RecommendationFilters,
  surpriseMe: boolean,
  taste: TastePreferences,
  ignoreHiddenCategories: boolean,
  ignoreHiddenGenres: boolean,
): Promise<MediaItem[]> {
  const isMovie = chosenType === 'MOVIE';
  const endpoint = isMovie ? 'discover/movie' : 'discover/tv';

  const todayIso = new Date().toISOString().slice(0, 10);
  const dateLteKey = isMovie ? 'primary_release_date.lte' : 'first_air_date.lte';
  const params: Record<string, string> = {
    include_adult: 'false',
    sort_by: DISCOVERY_SORTS[Math.floor(Math.random() * DISCOVERY_SORTS.length)],
    [dateLteKey]: todayIso,
  };

  // Filtrage type (Film / Série / Animé)
  const genreParts: string[] = [];
  if (chosenType === 'ANIME') {
    genreParts.push('16');
    params.with_original_language = 'ja';
  }

  const withoutIds = buildTmdbWithoutGenres(chosenType, taste, !ignoreHiddenGenres);
  if (withoutIds.length > 0) {
    params.without_genres = withoutIds.join(',');
  }

  if (!surpriseMe) {
    // Plusieurs ambiances = OU logique TMDB ('|'), combiné en ET (',') avec Animation si Animé
    const moodIds = Array.from(
      new Set(
        filters.moods
          .map((m) => mapMoodToTmdbGenres(m, chosenType))
          .filter((g): g is string => !!g)
          .flatMap((g) => g.split(',')),
      ),
    );
    if (moodIds.length) genreParts.push(moodIds.join('|'));

    // Plusieurs époques : TMDB ne gère pas les plages disjointes, on en tire une par requête
    const dateGteKey = isMovie ? 'primary_release_date.gte' : 'first_air_date.gte';
    const era = ERA_OPTIONS.find((o) => o.id === pickRandom(filters.eras.filter((e) => e !== 'ANY')));
    if (era?.from) params[dateGteKey] = `${era.from}-01-01`;
    if (era?.to) params[dateLteKey] = `${era.to}-12-31`;

    const style = pickRandom(filters.styles) ?? 'BALANCED';
    if (style === 'CROWD_PLEASER') {
      params['vote_average.gte'] = '7.7';
      params['vote_count.gte'] = chosenType === 'ANIME' ? '150' : '900';
    } else if (style === 'HIDDEN_GEM') {
      params['vote_average.gte'] = '7.4';
      params['vote_count.gte'] = '90';
      params['vote_count.lte'] = '2500';
      params.sort_by = 'vote_average.desc';
    } else if (style === 'SHORT') {
      params['with_runtime.lte'] = isMovie ? '102' : '32';
      params['vote_average.gte'] = '6.9';
      params['vote_count.gte'] = '120';
    } else {
      params['vote_average.gte'] = '7.0';
      params['vote_count.gte'] = chosenType === 'ANIME' ? '60' : '220';
    }
  } else {
    // Mode "Sans idée" : exige une vraie qualité pour ne jamais décevoir
    // Mode Surprise : tout le catalogue correctement noté, pas seulement les tendances
    params['vote_average.gte'] = '6.8';
    params['vote_count.gte'] = chosenType === 'ANIME' ? '50' : '150';
  }

  if (genreParts.length > 0) {
    params.with_genres = genreParts.join(',');
  }

  // Tirage d'une page au hasard sur TOUT le catalogue correspondant (TMDB plafonne à 500 pages)
  type Paged = { results: TmdbDto[]; total_pages?: number };
  const signature = endpoint + JSON.stringify(Object.entries(params).sort());
  let total = totalPagesCache.get(signature);
  let data: Paged;
  if (total === undefined) {
    const first = await tmdbFetch<Paged>(apiKey, endpoint, { ...params, page: '1' });
    total = Math.min(Math.max(first.total_pages ?? 1, 1), 500);
    totalPagesCache.set(signature, total);
    const page = Math.floor(Math.random() * total) + 1;
    data = page === 1 ? first : await tmdbFetch<Paged>(apiKey, endpoint, { ...params, page: String(page) });
    if (!data.results?.length) data = first;
  } else {
    const page = Math.floor(Math.random() * total) + 1;
    data = await tmdbFetch<Paged>(apiKey, endpoint, { ...params, page: String(page) });
    if (!data.results?.length) {
      totalPagesCache.delete(signature);
      data = await tmdbFetch<Paged>(apiKey, endpoint, { ...params, page: '1' });
    }
  }

  return (data.results ?? [])
    .filter((d) => (chosenType === 'TV' ? !isAnimeHeuristic(d) : true))
    .map((d) => mapMedia(d, chosenType))
    .filter(
      (x): x is MediaItem =>
        x !== null &&
        Boolean(x.posterPath || x.backdropPath) &&
        !isFutureIsoDate(x.releaseDate) &&
        isItemAllowedByTaste(x, taste, {
          ignoreHiddenCategories,
          ignoreHiddenGenres,
        }),
    );
}

/**
 * Moteur « Propose-moi un film / série / animé » :
 * - Mode surpriseMe = true (« Sans idée ») : pioche aléatoirement un excellent titre
 *   parmi les catégories et genres non masqués, jamais proposé dans la session ni déjà vu.
 * - Mode filtré : combine Format + Ambiance/Genre + Époque + Profil (Valeur sûre, Pépite cachée, Court...).
 */
export async function fetchRecommendationPool(
  apiKey: string,
  filters: RecommendationFilters,
  surpriseMe: boolean,
  demoMode: boolean,
  taste: TastePreferences = DEFAULT_TASTE_PREFERENCES,
): Promise<MediaItem[]> {
  const safeTaste = normalizeTastePreferences(taste);
  const chosenFormats = filters.formats.filter((f): f is MediaType => f !== 'ALL') as MediaType[];
  const hasExplicitFormats = !surpriseMe && chosenFormats.length > 0;
  const hasExplicitMoods = !surpriseMe && filters.moods.some((m) => m !== 'ANY');

  if (demoMode || !apiKey.trim()) {
    const all = [...DEMO_MOVIES, ...DEMO_SERIES, ...DEMO_ANIME].filter((item) =>
      isItemAllowedByTaste(item, safeTaste, {
        ignoreHiddenCategories: hasExplicitFormats,
        ignoreHiddenGenres: hasExplicitMoods,
      }),
    );
    const byType =
      !hasExplicitFormats
        ? all
        : all.filter((item) => chosenFormats.includes(item.mediaType));

    if (surpriseMe) {
      return seededShuffle(byType, Math.floor(Math.random() * 100_000));
    }

    const strict = byType.filter((item) => {
      if (filters.moods.length && !filters.moods.some((m) => matchesDemoMood(item, m))) return false;
      const year = Number(item.releaseYear ?? 0);
      if (filters.eras.length) {
        const ok = filters.eras.some((id) => {
          const o = ERA_OPTIONS.find((e) => e.id === id);
          return !o || ((o.from === undefined || year >= o.from) && (o.to === undefined || year <= o.to));
        });
        if (!ok) return false;
      }
      if (filters.styles.length === 1 && filters.styles[0] === 'CROWD_PLEASER' && item.voteAverage < 8.4) return false;
      return true;
    });

    const pool = strict.length > 0 ? strict : byType;
    return seededShuffle(pool, Math.floor(Math.random() * 100_000));
  }

  // Mélange réellement les formats choisis (toutes catégories actives si aucun)
  const types: MediaType[] = hasExplicitFormats ? chosenFormats : getActiveCategories(safeTaste);
  const settled = await Promise.allSettled(
    types.map((t) =>
      fetchSingleTypeRecommendations(
        apiKey,
        t,
        filters,
        surpriseMe,
        safeTaste,
        hasExplicitFormats,
        hasExplicitMoods,
      ),
    ),
  );
  const merged: MediaItem[] = [];
  for (const res of settled) {
    if (res.status === 'fulfilled') merged.push(...res.value);
  }
  return seededShuffle(merged, Math.floor(Math.random() * 1_000_000));
}
