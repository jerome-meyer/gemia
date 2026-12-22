import type { CatalogCategory } from '../api/catalogCurator.ts';
import type { MediaItem, MediaType, TasteGenre, TastePreferences } from '../types/models.ts';

export interface TasteGenreMeta {
  id: TasteGenre;
  label: string;
  movieTmdbIds: number[];
  tvTmdbIds: number[];
}

export const ALL_MEDIA_TYPES: MediaType[] = ['MOVIE', 'TV', 'ANIME'];

export const TASTE_GENRES: TasteGenreMeta[] = [
  { id: 'ACTION', label: 'Action & Aventure', movieTmdbIds: [28, 12], tvTmdbIds: [10759] },
  { id: 'THRILLER', label: 'Thriller & Suspense', movieTmdbIds: [53], tvTmdbIds: [] },
  { id: 'SCIFI', label: 'Science-Fiction', movieTmdbIds: [878], tvTmdbIds: [10765] },
  { id: 'COMEDY', label: 'Comédie', movieTmdbIds: [35], tvTmdbIds: [35] },
  { id: 'DRAMA', label: 'Drame', movieTmdbIds: [18], tvTmdbIds: [18] },
  { id: 'FANTASY', label: 'Fantastique', movieTmdbIds: [14], tvTmdbIds: [10765] },
  { id: 'CRIME', label: 'Crime & Polar', movieTmdbIds: [80], tvTmdbIds: [80] },
  { id: 'HORROR', label: 'Horreur', movieTmdbIds: [27], tvTmdbIds: [27] },
  { id: 'ROMANCE', label: 'Romance', movieTmdbIds: [10749], tvTmdbIds: [10749] },
  { id: 'DOCUMENTARY', label: 'Documentaire', movieTmdbIds: [99], tvTmdbIds: [99] },
  {
    id: 'ANIMATION_FAMILY',
    label: 'Animation & Famille',
    movieTmdbIds: [16, 10751],
    tvTmdbIds: [16, 10751, 10762],
  },
  { id: 'MYSTERY', label: 'Mystère', movieTmdbIds: [9648], tvTmdbIds: [9648] },
  { id: 'WAR_HISTORY', label: 'Guerre & Histoire', movieTmdbIds: [10752, 36], tvTmdbIds: [10768] },
];

const GENRE_BY_ID = new Map<TasteGenre, TasteGenreMeta>(TASTE_GENRES.map((g) => [g.id, g]));

export const DEFAULT_TASTE_PREFERENCES: TastePreferences = {
  hiddenCategories: [],
  preferredCategories: [],
  hiddenGenres: [],
  preferredGenres: [],
};

function unique<T>(items: T[]): T[] {
  return Array.from(new Set(items));
}

export function normalizeTastePreferences(prefs?: Partial<TastePreferences> | null): TastePreferences {
  const rawHiddenCats = unique(
    (prefs?.hiddenCategories ?? []).filter((c): c is MediaType => ALL_MEDIA_TYPES.includes(c)),
  );
  const safeHiddenCats =
    rawHiddenCats.length >= ALL_MEDIA_TYPES.length
      ? rawHiddenCats.filter((c) => c !== 'MOVIE')
      : rawHiddenCats;

  const hiddenCatSet = new Set(safeHiddenCats);
  const safePreferredCats = unique(
    (prefs?.preferredCategories ?? []).filter(
      (c): c is MediaType => ALL_MEDIA_TYPES.includes(c) && !hiddenCatSet.has(c),
    ),
  );

  const safeHiddenGenres = unique(
    (prefs?.hiddenGenres ?? []).filter((g): g is TasteGenre => GENRE_BY_ID.has(g)),
  );
  const hiddenGenreSet = new Set(safeHiddenGenres);
  const safePreferredGenres = unique(
    (prefs?.preferredGenres ?? []).filter(
      (g): g is TasteGenre => GENRE_BY_ID.has(g) && !hiddenGenreSet.has(g),
    ),
  );

  return {
    hiddenCategories: safeHiddenCats,
    preferredCategories: safePreferredCats,
    hiddenGenres: safeHiddenGenres,
    preferredGenres: safePreferredGenres,
  };
}

export function getActiveCategories(prefs: TastePreferences): MediaType[] {
  const safe = normalizeTastePreferences(prefs);
  const active = ALL_MEDIA_TYPES.filter((t) => !safe.hiddenCategories.includes(t));
  return active.length > 0 ? active : ['MOVIE'];
}

export function getVisibleCatalogCategories(prefs: TastePreferences): CatalogCategory[] {
  const active = getActiveCategories(prefs);
  if (active.length <= 1) return [active[0]];
  return ['ALL', ...active];
}

export function resolveActiveCatalogCategory(
  current: CatalogCategory,
  prefs: TastePreferences,
): CatalogCategory {
  const visible = getVisibleCatalogCategories(prefs);
  return visible.includes(current) ? current : visible[0];
}

export function hasAnyTasteCustomization(prefs: TastePreferences): boolean {
  const safe = normalizeTastePreferences(prefs);
  return (
    safe.hiddenCategories.length > 0 ||
    safe.preferredCategories.length > 0 ||
    safe.hiddenGenres.length > 0 ||
    safe.preferredGenres.length > 0
  );
}

export function categoryPluralLabel(type: MediaType): string {
  if (type === 'MOVIE') return 'Films';
  if (type === 'ANIME') return 'Animés';
  return 'Séries';
}

export function getTasteSummary(prefs: TastePreferences): string {
  const safe = normalizeTastePreferences(prefs);
  if (!hasAnyTasteCustomization(safe)) return 'Tout le catalogue actif';
  const parts: string[] = [];
  if (safe.hiddenCategories.length > 0) {
    const labels = safe.hiddenCategories.map(categoryPluralLabel).join(', ');
    parts.push(`${labels} masqué${safe.hiddenCategories.length > 1 ? 's' : ''}`);
  }
  if (safe.hiddenGenres.length > 0) {
    parts.push(
      `${safe.hiddenGenres.length} genre${safe.hiddenGenres.length > 1 ? 's' : ''} masqué${safe.hiddenGenres.length > 1 ? 's' : ''}`,
    );
  }
  const prefCount = safe.preferredCategories.length + safe.preferredGenres.length;
  if (prefCount > 0) {
    parts.push(`${prefCount} favori${prefCount > 1 ? 's' : ''}`);
  }
  return parts.join(' · ');
}

export function getTasteSignature(prefs: TastePreferences): string {
  const safe = normalizeTastePreferences(prefs);
  return [
    [...safe.hiddenCategories].sort().join(','),
    [...safe.preferredCategories].sort().join(','),
    [...safe.hiddenGenres].sort().join(','),
    [...safe.preferredGenres].sort().join(','),
  ].join('|');
}

/** Détecte les animés japonais (séries ANIME ou films d'animation japonais genre 16 + langue "ja"). */
export function isAnimeMediaItem(item: Pick<MediaItem, 'mediaType' | 'genreIds' | 'originalLanguage'>): boolean {
  if (item.mediaType === 'ANIME') return true;
  return (
    item.genreIds.includes(16) &&
    (item.originalLanguage ?? '').toLowerCase() === 'ja'
  );
}

export function matchesTasteGenre(
  item: Pick<MediaItem, 'mediaType' | 'genreIds' | 'originalLanguage'>,
  genre: TasteGenre,
): boolean {
  if (!item.genreIds || item.genreIds.length === 0) return false;
  const isAnime = isAnimeMediaItem(item);
  if (genre === 'ANIMATION_FAMILY') {
    if (isAnime) {
      return item.genreIds.includes(10751) || item.genreIds.includes(10762);
    }
    return item.genreIds.includes(16) || item.genreIds.includes(10751) || item.genreIds.includes(10762);
  }
  const meta = GENRE_BY_ID.get(genre);
  if (!meta) return false;
  const ids = item.mediaType === 'MOVIE' ? meta.movieTmdbIds : meta.tvTmdbIds;
  return item.genreIds.some((id) => ids.includes(id));
}

export function isItemAllowedByTaste(
  item: Pick<MediaItem, 'mediaType' | 'genreIds' | 'originalLanguage'>,
  prefs: TastePreferences,
  options?: { ignoreHiddenCategories?: boolean; ignoreHiddenGenres?: boolean },
): boolean {
  const safe = normalizeTastePreferences(prefs);
  if (!options?.ignoreHiddenCategories) {
    const effectiveType: MediaType = isAnimeMediaItem(item) ? 'ANIME' : item.mediaType;
    if (safe.hiddenCategories.includes(effectiveType)) return false;
    if (safe.hiddenCategories.includes(item.mediaType)) return false;
  }
  if (!options?.ignoreHiddenGenres && safe.hiddenGenres.length > 0) {
    if (safe.hiddenGenres.some((g) => matchesTasteGenre(item, g))) return false;
  }
  return true;
}

export function buildTmdbWithoutGenres(
  targetType: MediaType,
  prefs: TastePreferences,
  includeHiddenGenres = true,
): number[] {
  const safe = normalizeTastePreferences(prefs);
  const out = new Set<number>();
  if (targetType === 'TV') {
    out.add(16);
  }
  if (!includeHiddenGenres) return Array.from(out);

  const isMovie = targetType === 'MOVIE';
  for (const genre of safe.hiddenGenres) {
    if (genre === 'ANIMATION_FAMILY') {
      if (isMovie) {
        out.add(10751);
        if (safe.hiddenCategories.includes('ANIME')) out.add(16);
      } else {
        out.add(10751);
        out.add(10762);
      }
    } else if (genre === 'SCIFI' || genre === 'FANTASY') {
      if (isMovie) {
        const meta = GENRE_BY_ID.get(genre);
        meta?.movieTmdbIds.forEach((id) => out.add(id));
      } else {
        out.add(10765);
      }
    } else {
      const meta = GENRE_BY_ID.get(genre);
      const ids = isMovie ? meta?.movieTmdbIds : meta?.tvTmdbIds;
      ids?.forEach((id) => out.add(id));
    }
  }
  return Array.from(out);
}
