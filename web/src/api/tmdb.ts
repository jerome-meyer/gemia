import type {
  EpisodeItem,
  MediaDetail,
  MediaItem,
  MediaType,
  SeasonSummary,
} from '../types/models.ts';

interface TmdbDto {
  id: number;
  media_type?: string;
  title?: string;
  name?: string;
  original_title?: string;
  original_name?: string;
  overview?: string;
  poster_path?: string | null;
  backdrop_path?: string | null;
  release_date?: string;
  first_air_date?: string;
  vote_average?: number;
  genre_ids?: number[];
  original_language?: string | null;
}

function isAnimeHeuristic(dto: TmdbDto): boolean {
  return dto.original_language === 'ja' && (dto.genre_ids ?? []).includes(16);
}

function mapMedia(dto: TmdbDto, type: MediaType): MediaItem | null {
  if (!dto.id) return null;
  const title = dto.title || dto.name;
  if (!title) return null;
  return {
    id: dto.id,
    mediaType: type,
    title,
    originalTitle: dto.original_title || dto.original_name || title,
    overview: dto.overview ?? '',
    posterPath: dto.poster_path ?? null,
    backdropPath: dto.backdrop_path ?? null,
    releaseYear: (dto.release_date || dto.first_air_date || '').slice(0, 4) || null,
    voteAverage: dto.vote_average ?? 0,
    genreIds: dto.genre_ids ?? [],
    originalLanguage: dto.original_language ?? null,
  };
}

async function tmdbFetch<T>(
  apiKey: string,
  path: string,
  params: Record<string, string> = {},
): Promise<T> {
  const trimmed = apiKey.trim();
  if (!trimmed) throw new Error('Clé API TMDB vide');
  const isBearer = trimmed.length > 45 || trimmed.includes('.');
  const url = new URL(`https://api.themoviedb.org/3/${path}`);
  url.searchParams.set('language', 'fr-FR');
  for (const [k, v] of Object.entries(params)) {
    url.searchParams.set(k, v);
  }
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (isBearer) {
    headers.Authorization = `Bearer ${trimmed}`;
  } else {
    url.searchParams.set('api_key', trimmed);
  }
  const resp = await fetch(url.toString(), { headers });
  if (!resp.ok) throw new Error(`TMDB HTTP ${resp.status}`);
  return (await resp.json()) as T;
}

export async function testTmdbConnection(apiKey: string): Promise<string> {
  await tmdbFetch(apiKey, 'configuration');
  return 'Connexion TMDB validée ✓';
}

export async function getTrendingMovies(apiKey: string): Promise<MediaItem[]> {
  const data = await tmdbFetch<{ results: TmdbDto[] }>(apiKey, 'trending/movie/week');
  return data.results.map((d) => mapMedia(d, 'MOVIE')).filter((x): x is MediaItem => x !== null);
}

export async function getTrendingTv(apiKey: string): Promise<MediaItem[]> {
  const data = await tmdbFetch<{ results: TmdbDto[] }>(apiKey, 'trending/tv/week');
  return data.results
    .filter((d) => !isAnimeHeuristic(d))
    .map((d) => mapMedia(d, 'TV'))
    .filter((x): x is MediaItem => x !== null);
}

export async function getPopularAnime(apiKey: string): Promise<MediaItem[]> {
  const data = await tmdbFetch<{ results: TmdbDto[] }>(apiKey, 'discover/tv', {
    with_genres: '16',
    with_original_language: 'ja',
    sort_by: 'popularity.desc',
  });
  return data.results.map((d) => mapMedia(d, 'ANIME')).filter((x): x is MediaItem => x !== null);
}

export async function getTopRatedMovies(apiKey: string): Promise<MediaItem[]> {
  const data = await tmdbFetch<{ results: TmdbDto[] }>(apiKey, 'movie/top_rated');
  return data.results.map((d) => mapMedia(d, 'MOVIE')).filter((x): x is MediaItem => x !== null);
}

export async function getTrendingAll(apiKey: string): Promise<MediaItem[]> {
  const data = await tmdbFetch<{ results: TmdbDto[] }>(apiKey, 'trending/all/week');
  return data.results
    .map((d) => {
      if (d.media_type === 'movie') return mapMedia(d, 'MOVIE');
      if (d.media_type === 'tv') return mapMedia(d, isAnimeHeuristic(d) ? 'ANIME' : 'TV');
      return null;
    })
    .filter((x): x is MediaItem => x !== null);
}

export async function getNowPlayingMovies(apiKey: string): Promise<MediaItem[]> {
  const data = await tmdbFetch<{ results: TmdbDto[] }>(apiKey, 'movie/now_playing');
  return data.results.map((d) => mapMedia(d, 'MOVIE')).filter((x): x is MediaItem => x !== null);
}

export async function getMasterpieceMovies(apiKey: string): Promise<MediaItem[]> {
  const data = await tmdbFetch<{ results: TmdbDto[] }>(apiKey, 'discover/movie', {
    sort_by: 'vote_average.desc',
    'vote_count.gte': '2500',
    include_adult: 'false',
  });
  return data.results.map((d) => mapMedia(d, 'MOVIE')).filter((x): x is MediaItem => x !== null);
}

export async function getClassicMovies(apiKey: string): Promise<MediaItem[]> {
  const data = await tmdbFetch<{ results: TmdbDto[] }>(apiKey, 'discover/movie', {
    'primary_release_date.lte': '1999-12-31',
    sort_by: 'vote_average.desc',
    'vote_count.gte': '1500',
    include_adult: 'false',
  });
  return data.results.map((d) => mapMedia(d, 'MOVIE')).filter((x): x is MediaItem => x !== null);
}

export async function getMoviesByGenre(apiKey: string, genreIds: string): Promise<MediaItem[]> {
  const data = await tmdbFetch<{ results: TmdbDto[] }>(apiKey, 'discover/movie', {
    with_genres: genreIds,
    sort_by: 'popularity.desc',
    include_adult: 'false',
  });
  return data.results.map((d) => mapMedia(d, 'MOVIE')).filter((x): x is MediaItem => x !== null);
}

export async function searchMulti(apiKey: string, query: string): Promise<MediaItem[]> {
  if (!query.trim()) return [];
  const data = await tmdbFetch<{ results: TmdbDto[] }>(apiKey, 'search/multi', {
    query: query.trim(),
    include_adult: 'false',
  });
  return data.results
    .map((d) => {
      if (d.media_type === 'movie') return mapMedia(d, 'MOVIE');
      if (d.media_type === 'tv') return mapMedia(d, isAnimeHeuristic(d) ? 'ANIME' : 'TV');
      return null;
    })
    .filter((x): x is MediaItem => x !== null);
}

export async function getMediaDetail(
  apiKey: string,
  id: number,
  mediaType: MediaType,
): Promise<MediaDetail> {
  const path = mediaType === 'MOVIE' ? `movie/${id}` : `tv/${id}`;
  interface DetailDto extends TmdbDto {
    runtime?: number | null;
    episode_run_time?: number[];
    tagline?: string;
    status?: string;
    genres?: { id: number; name: string }[];
    seasons?: { season_number: number; name: string; episode_count: number; poster_path?: string | null }[];
    external_ids?: { imdb_id?: string | null };
  }
  const dto = await tmdbFetch<DetailDto>(apiKey, path, { append_to_response: 'external_ids' });
  const genres = dto.genres ?? [];
  const detectedType: MediaType =
    mediaType === 'TV' && dto.original_language === 'ja' && genres.some((g) => g.id === 16)
      ? 'ANIME'
      : mediaType;

  const item: MediaItem = {
    id: dto.id,
    mediaType: detectedType,
    title: dto.title || dto.name || 'Sans titre',
    originalTitle: dto.original_title || dto.original_name || dto.title || dto.name || '',
    overview: dto.overview ?? '',
    posterPath: dto.poster_path ?? null,
    backdropPath: dto.backdrop_path ?? null,
    releaseYear: (dto.release_date || dto.first_air_date || '').slice(0, 4) || null,
    voteAverage: dto.vote_average ?? 0,
    genreIds: genres.map((g) => g.id),
    originalLanguage: dto.original_language ?? null,
  };

  const seasons: SeasonSummary[] = (dto.seasons ?? [])
    .filter((s) => s.season_number > 0)
    .map((s) => ({
      seasonNumber: s.season_number,
      name: s.name || `Saison ${s.season_number}`,
      episodeCount: s.episode_count,
      posterPath: s.poster_path ?? null,
    }));

  return {
    item,
    imdbId: dto.external_ids?.imdb_id ?? null,
    runtimeMinutes: dto.runtime ?? dto.episode_run_time?.[0] ?? null,
    genres: genres.map((g) => g.name),
    tagline: dto.tagline || null,
    status: dto.status || null,
    seasons,
  };
}

export async function getSeasonEpisodes(
  apiKey: string,
  tvId: number,
  seasonNumber: number,
): Promise<EpisodeItem[]> {
  interface SeasonResp {
    episodes?: {
      season_number: number;
      episode_number: number;
      name: string;
      overview: string;
      still_path?: string | null;
      air_date?: string | null;
      runtime?: number | null;
    }[];
  }
  const data = await tmdbFetch<SeasonResp>(apiKey, `tv/${tvId}/season/${seasonNumber}`);
  return (data.episodes ?? []).map((ep) => ({
    seasonNumber: ep.season_number,
    episodeNumber: ep.episode_number,
    name: ep.name || `Épisode ${ep.episode_number}`,
    overview: ep.overview ?? '',
    stillPath: ep.still_path ?? null,
    airDate: ep.air_date ?? null,
    runtimeMinutes: ep.runtime ?? null,
  }));
}
