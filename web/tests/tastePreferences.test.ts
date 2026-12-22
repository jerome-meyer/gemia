import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildDemoCatalog,
  DEFAULT_RECOMMEND_FILTERS,
  fetchRecommendationPool,
  selectRecipesForTaste,
  type ShelfRecipe,
} from '../src/api/catalogCurator.ts';
import {
  getActiveCategories,
  getVisibleCatalogCategories,
  isItemAllowedByTaste,
  normalizeTastePreferences,
  resolveActiveCatalogCategory,
} from '../src/engine/tastePreferences.ts';
import type { MediaItem, TastePreferences } from '../src/types/models.ts';

test('normalizeTastePreferences empêche de masquer les 3 catégories et assure l’exclusion mutuelle', () => {
  const norm = normalizeTastePreferences({
    hiddenCategories: ['MOVIE', 'TV', 'ANIME'],
    preferredCategories: ['TV', 'MOVIE'],
    hiddenGenres: ['HORROR'],
    preferredGenres: ['HORROR', 'SCIFI'],
  });

  assert.ok(getActiveCategories(norm).length > 0);
  assert.ok(!norm.hiddenCategories.includes('MOVIE'));
  assert.deepEqual(norm.preferredCategories, ['MOVIE']);
  assert.deepEqual(norm.preferredGenres, ['SCIFI']);
});

test('masquer ANIME bloque les séries et films animés japonais mais garde Pixar/Disney', () => {
  const prefs: TastePreferences = {
    hiddenCategories: ['ANIME'],
    preferredCategories: [],
    hiddenGenres: [],
    preferredGenres: [],
  };

  const animeSeries: Pick<MediaItem, 'mediaType' | 'genreIds' | 'originalLanguage'> = {
    mediaType: 'ANIME',
    genreIds: [16, 10759],
    originalLanguage: 'ja',
  };
  const animeMovie: Pick<MediaItem, 'mediaType' | 'genreIds' | 'originalLanguage'> = {
    mediaType: 'MOVIE',
    genreIds: [16, 10749],
    originalLanguage: 'ja',
  };
  const pixarMovie: Pick<MediaItem, 'mediaType' | 'genreIds' | 'originalLanguage'> = {
    mediaType: 'MOVIE',
    genreIds: [16, 10751, 35],
    originalLanguage: 'en',
  };

  assert.equal(isItemAllowedByTaste(animeSeries, prefs), false);
  assert.equal(isItemAllowedByTaste(animeMovie, prefs), false);
  assert.equal(isItemAllowedByTaste(pixarMovie, prefs), true);
});

test('masquer ANIMATION_FAMILY bloque Pixar mais garde les animés japonais matures', () => {
  const prefs: TastePreferences = {
    hiddenCategories: [],
    preferredCategories: [],
    hiddenGenres: ['ANIMATION_FAMILY'],
    preferredGenres: [],
  };

  assert.equal(
    isItemAllowedByTaste(
      { mediaType: 'ANIME', genreIds: [16, 18, 9648], originalLanguage: 'ja' },
      prefs,
    ),
    true,
  );
  assert.equal(
    isItemAllowedByTaste(
      { mediaType: 'MOVIE', genreIds: [16, 10751, 35], originalLanguage: 'en' },
      prefs,
    ),
    false,
  );
});

test('les catégories visibles et le fallback s’adaptent aux catégories masquées', () => {
  const noAnime: TastePreferences = {
    hiddenCategories: ['ANIME'],
    preferredCategories: [],
    hiddenGenres: [],
    preferredGenres: [],
  };
  assert.deepEqual(getVisibleCatalogCategories(noAnime), ['ALL', 'MOVIE', 'TV']);
  assert.equal(resolveActiveCatalogCategory('ANIME', noAnime), 'ALL');

  const moviesOnly: TastePreferences = {
    hiddenCategories: ['ANIME', 'TV'],
    preferredCategories: [],
    hiddenGenres: [],
    preferredGenres: [],
  };
  assert.deepEqual(getVisibleCatalogCategories(moviesOnly), ['MOVIE']);
  assert.equal(resolveActiveCatalogCategory('ALL', moviesOnly), 'MOVIE');
});

test('selectRecipesForTaste exclut les rayons masqués et priorise les rayons préférés', () => {
  const recipes: ShelfRecipe[] = [
    {
      id: 'horror_night',
      title: 'Horreur',
      categories: ['ALL', 'MOVIE'],
      endpoint: 'discover/movie',
      mediaType: 'MOVIE',
      genres: ['HORROR'],
      maxPage: 2,
      params: () => ({}),
    },
    {
      id: 'anime_movies',
      title: 'Films d’animation japonais',
      categories: ['ALL', 'ANIME', 'MOVIE'],
      endpoint: 'discover/movie',
      mediaType: 'MOVIE',
      isAnimeShelf: true,
      maxPage: 2,
      params: () => ({}),
    },
    {
      id: 'feel_good_comedy',
      title: 'Comédies',
      categories: ['ALL', 'MOVIE'],
      endpoint: 'discover/movie',
      mediaType: 'MOVIE',
      genres: ['COMEDY'],
      maxPage: 2,
      params: () => ({}),
    },
    {
      id: 'scifi_worlds',
      title: 'Sci-Fi',
      categories: ['ALL', 'MOVIE'],
      endpoint: 'discover/movie',
      mediaType: 'MOVIE',
      genres: ['SCIFI'],
      maxPage: 2,
      params: () => ({}),
    },
  ];

  const taste: TastePreferences = {
    hiddenCategories: ['ANIME'],
    preferredCategories: [],
    hiddenGenres: ['HORROR'],
    preferredGenres: ['SCIFI'],
  };

  const picked = selectRecipesForTaste(recipes, 'ALL', taste, 42);
  const ids = picked.map((r) => r.id);
  assert.ok(!ids.includes('horror_night'));
  assert.ok(!ids.includes('anime_movies'));
  assert.equal(ids[0], 'scifi_worlds');
});

test('buildDemoCatalog et Surprise excluent strictement les catégories masquées', async () => {
  const noAnime: TastePreferences = {
    hiddenCategories: ['ANIME'],
    preferredCategories: ['TV'],
    hiddenGenres: [],
    preferredGenres: [],
  };

  const catalog = buildDemoCatalog('ALL', 0, noAnime);
  assert.ok(catalog.heroPool.every((i) => i.mediaType !== 'ANIME'));
  assert.ok(catalog.topTenToday.every((i) => i.mediaType !== 'ANIME'));
  assert.equal(catalog.shelves.some((s) => s.id === 'demo_anime'), false);
  assert.equal(catalog.shelves[0]?.id, 'demo_series');

  const surprisePool = await fetchRecommendationPool(
    '',
    DEFAULT_RECOMMEND_FILTERS,
    true,
    true,
    noAnime,
  );
  assert.ok(surprisePool.length > 0);
  assert.ok(surprisePool.every((i) => i.mediaType !== 'ANIME'));
});
