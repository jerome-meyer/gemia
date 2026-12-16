import type {
  EpisodeItem,
  MediaDetail,
  MediaItem,
  MediaType,
  SeasonSummary,
} from '../types/models.ts';
import {
  getCinemetaSeries,
  registerTmdbSeasonCounts,
  trimCinemetaUnreleasedBeyond,
  type CinemetaEpisode,
  type CinemetaSeason,
} from './animeMetadata.ts';

export interface TmdbDto {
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

export function isAnimeHeuristic(dto: TmdbDto): boolean {
  return dto.original_language === 'ja' && (dto.genre_ids ?? []).includes(16);
}

export function mapMedia(dto: TmdbDto, type: MediaType): MediaItem | null {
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

export async function tmdbFetch<T>(
  apiKey: string,
  path: string,
  params: Record<string, string> = {},
  signal?: AbortSignal,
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
  const resp = await fetch(url.toString(), { headers, signal });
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

export async function getTrendingDailyAll(apiKey: string): Promise<MediaItem[]> {
  const data = await tmdbFetch<{ results: TmdbDto[] }>(apiKey, 'trending/all/day');
  return data.results
    .map((d) => {
      if (d.media_type === 'movie') return mapMedia(d, 'MOVIE');
      if (d.media_type === 'tv') return mapMedia(d, isAnimeHeuristic(d) ? 'ANIME' : 'TV');
      return null;
    })
    .filter((x): x is MediaItem => x !== null);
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

export async function searchMulti(
  apiKey: string,
  query: string,
  signal?: AbortSignal,
): Promise<MediaItem[]> {
  if (!query.trim()) return [];
  const data = await tmdbFetch<{ results: TmdbDto[] }>(
    apiKey,
    'search/multi',
    {
      query: query.trim(),
      include_adult: 'false',
    },
    signal,
  );
  return data.results
    .map((d) => {
      if (d.media_type === 'movie') return mapMedia(d, 'MOVIE');
      if (d.media_type === 'tv') return mapMedia(d, isAnimeHeuristic(d) ? 'ANIME' : 'TV');
      return null;
    })
    .filter((x): x is MediaItem => x !== null);
}

interface RawTmdbEpisode {
  season_number: number;
  episode_number: number;
  name: string;
  overview: string;
  still_path?: string | null;
  air_date?: string | null;
  runtime?: number | null;
}

interface RemappedSeriesPlan {
  imdbId: string;
  tmdbSeasonNumbers: number[];
  seasonsByNumber: Map<number, CinemetaSeason>;
}

const remappedPlans = new Map<number, RemappedSeriesPlan>();
const cachedTmdbEpisodes = new Map<number, RawTmdbEpisode[]>();

function extendWithTrailingTmdbEpisodes(
  cmSeasons: CinemetaSeason[],
  totalTmdbEpisodes: number,
): CinemetaSeason[] {
  if (cmSeasons.length === 0) return cmSeasons;
  const lastSeason = cmSeasons[cmSeasons.length - 1];
  const maxCm = lastSeason.episodes[lastSeason.episodes.length - 1]?.cumulativeEpisode ?? 0;
  const missingTail = totalTmdbEpisodes - maxCm;
  if (missingTail < 1 || missingTail > 15) return cmSeasons;

  const lastEpNum = Math.max(0, ...lastSeason.episodes.map((e) => e.episode));
  const extra: CinemetaEpisode[] = [];
  for (let offset = 1; offset <= missingTail; offset++) {
    const epNum = lastEpNum + offset;
    extra.push({
      season: lastSeason.seasonNumber,
      episode: epNum,
      cumulativeEpisode: maxCm + offset,
      name: `Épisode ${epNum}`,
      overview: '',
      thumbnail: null,
      airDate: null,
    });
  }
  return [
    ...cmSeasons.slice(0, -1),
    { ...lastSeason, episodes: [...lastSeason.episodes, ...extra] },
  ];
}

function dayDiff(a: string | null | undefined, b: string | null | undefined): number | null {
  if (!a || !b || a.length < 10 || b.length < 10) return null;
  const ta = Date.parse(a.slice(0, 10));
  const tb = Date.parse(b.slice(0, 10));
  if (!Number.isFinite(ta) || !Number.isFinite(tb)) return null;
  return Math.round(Math.abs(ta - tb) / 86_400_000);
}

function matchTmdbEpisode(
  cmEp: CinemetaEpisode,
  allTmdbEps: RawTmdbEpisode[],
): RawTmdbEpisode | undefined {
  if (allTmdbEps.length === 0) return undefined;
  const directIdx = cmEp.cumulativeEpisode - 1;
  const byIndex = allTmdbEps[directIdx];

  if (cmEp.airDate) {
    const idxDiff = dayDiff(cmEp.airDate, byIndex?.air_date);
    if (byIndex && idxDiff != null && idxDiff <= 3) return byIndex;

    let best: { idx: number; diff: number; ep: RawTmdbEpisode } | null = null;
    allTmdbEps.forEach((ep, idx) => {
      const diff = dayDiff(cmEp.airDate, ep.air_date);
      if (diff != null && diff <= 1) {
        if (
          !best ||
          diff < best.diff ||
          (diff === best.diff && Math.abs(idx - directIdx) < Math.abs(best.idx - directIdx))
        ) {
          best = { idx, diff, ep };
        }
      }
    });
    if (best) return (best as { ep: RawTmdbEpisode }).ep;
  }

  return byIndex;
}

export async function getMediaDetail(
  apiKey: string,
  id: number,
  mediaType: MediaType,
  signal?: AbortSignal,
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
  const dto = await tmdbFetch<DetailDto>(
    apiKey,
    path,
    { append_to_response: 'external_ids' },
    signal,
  );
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

  const imdbId = dto.external_ids?.imdb_id?.trim() || null;
  const positiveTmdbSeasons = (dto.seasons ?? [])
    .filter((s) => s.season_number > 0)
    .sort((a, b) => a.season_number - b.season_number);
  const nonEmptyTmdbSeasons = positiveTmdbSeasons.filter((s) => s.episode_count > 0);
  const totalTmdbEpisodes = nonEmptyTmdbSeasons.reduce((acc, s) => acc + s.episode_count, 0);

  if (imdbId && nonEmptyTmdbSeasons.length > 0) {
    const counts: Record<number, number> = {};
    for (const s of nonEmptyTmdbSeasons) counts[s.season_number] = s.episode_count;
    registerTmdbSeasonCounts(imdbId, counts);
  }

  let remappedSeasons: SeasonSummary[] | null = null;
  const shouldTryCinemetaSplit =
    imdbId !== null &&
    nonEmptyTmdbSeasons.length > 0 &&
    (detectedType === 'ANIME' || (nonEmptyTmdbSeasons.length === 1 && totalTmdbEpisodes > 13));

  if (shouldTryCinemetaSplit && imdbId) {
    const cmRaw = await getCinemetaSeries(imdbId);
    const cmTrimmed = cmRaw ? trimCinemetaUnreleasedBeyond(cmRaw, totalTmdbEpisodes) : null;
    if (cmTrimmed && cmTrimmed.seasons.length > nonEmptyTmdbSeasons.length) {
      const adjusted = extendWithTrailingTmdbEpisodes(cmTrimmed.seasons, totalTmdbEpisodes);
      remappedPlans.set(dto.id, {
        imdbId,
        tmdbSeasonNumbers: nonEmptyTmdbSeasons.map((s) => s.season_number),
        seasonsByNumber: new Map(adjusted.map((s) => [s.seasonNumber, s])),
      });
      cachedTmdbEpisodes.delete(dto.id);
      const posterBySeason = new Map(
        positiveTmdbSeasons.map((s) => [s.season_number, s.poster_path ?? null]),
      );
      remappedSeasons = adjusted.map((cmS) => ({
        seasonNumber: cmS.seasonNumber,
        name: `Saison ${cmS.seasonNumber}`,
        episodeCount: cmS.episodes.length,
        posterPath: posterBySeason.get(cmS.seasonNumber) ?? dto.poster_path ?? null,
      }));
    } else {
      remappedPlans.delete(dto.id);
    }
  } else {
    remappedPlans.delete(dto.id);
  }

  const seasons: SeasonSummary[] =
    remappedSeasons ??
    positiveTmdbSeasons.map((s) => ({
      seasonNumber: s.season_number,
      name: s.name || `Saison ${s.season_number}`,
      episodeCount: s.episode_count,
      posterPath: s.poster_path ?? null,
    }));

  return {
    item,
    imdbId,
    runtimeMinutes: dto.runtime ?? dto.episode_run_time?.[0] ?? null,
    genres: genres.map((g) => g.name),
    tagline: dto.tagline || null,
    status: dto.status || null,
    seasons,
  };
}

async function fetchRawSeasonEpisodes(
  apiKey: string,
  tvId: number,
  seasonNumber: number,
  signal?: AbortSignal,
): Promise<RawTmdbEpisode[]> {
  const data = await tmdbFetch<{ episodes?: RawTmdbEpisode[] }>(
    apiKey,
    `tv/${tvId}/season/${seasonNumber}`,
    {},
    signal,
  );
  return data.episodes ?? [];
}

export async function getSeasonEpisodes(
  apiKey: string,
  tvId: number,
  seasonNumber: number,
  signal?: AbortSignal,
): Promise<EpisodeItem[]> {
  const plan = remappedPlans.get(tvId);
  if (plan) {
    const cmSeason = plan.seasonsByNumber.get(seasonNumber);
    if (!cmSeason) return [];

    let allTmdb = cachedTmdbEpisodes.get(tvId);
    if (!allTmdb) {
      const nested = await Promise.all(
        [...plan.tmdbSeasonNumbers]
          .sort((a, b) => a - b)
          .map((sNum) => fetchRawSeasonEpisodes(apiKey, tvId, sNum, signal)),
      );
      allTmdb = nested.flat();
      if (allTmdb.length > 0) cachedTmdbEpisodes.set(tvId, allTmdb);
    }

    return cmSeason.episodes.map((cmEp) => {
      const matched = matchTmdbEpisode(cmEp, allTmdb);
      return {
        seasonNumber: cmEp.season,
        episodeNumber: cmEp.episode,
        name: matched?.name?.trim() || cmEp.name || `Épisode ${cmEp.episode}`,
        overview: matched?.overview?.trim() || cmEp.overview,
        stillPath: matched?.still_path ?? cmEp.thumbnail,
        airDate: matched?.air_date ?? cmEp.airDate,
        runtimeMinutes: matched?.runtime ?? null,
        absoluteEpisodeNumber: cmEp.cumulativeEpisode,
        tmdbSeasonNumber: matched?.season_number ?? cmEp.season,
        tmdbEpisodeNumber: matched?.episode_number ?? cmEp.episode,
      };
    });
  }

  const raw = await fetchRawSeasonEpisodes(apiKey, tvId, seasonNumber, signal);
  return raw.map((ep) => ({
    seasonNumber: ep.season_number,
    episodeNumber: ep.episode_number,
    name: ep.name || `Épisode ${ep.episode_number}`,
    overview: ep.overview ?? '',
    stillPath: ep.still_path ?? null,
    airDate: ep.air_date ?? null,
    runtimeMinutes: ep.runtime ?? null,
  }));
}
