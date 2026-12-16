import { proxyFetch } from './proxyFetch.ts';

export interface CinemetaEpisode {
  season: number;
  episode: number;
  cumulativeEpisode: number;
  name: string;
  overview: string;
  thumbnail: string | null;
  airDate: string | null;
}

export interface CinemetaSeason {
  seasonNumber: number;
  episodes: CinemetaEpisode[];
}

export interface SeasonEpisodeTarget {
  season: number;
  episode: number;
  cumulativeEpisode: number;
}

export interface KitsuStreamTarget {
  streamId: string;
  resolvedSeason: number;
  resolvedEpisode: number;
}

export interface CinemetaSeriesMeta {
  imdbId: string;
  seasons: CinemetaSeason[];
  allEpisodes: CinemetaEpisode[];
}

interface KitsuVideoEntry {
  id: string;
  episode: number;
  imdbSeason: number | null;
  imdbEpisode: number | null;
  absoluteEpisode: number | null;
}

const cinemetaCache = new Map<string, CinemetaSeriesMeta | null>();
const tmdbSeasonCountsCache = new Map<string, Record<number, number>>();
const armKitsuIdsCache = new Map<string, number[]>();
const kitsuVideosCache = new Map<number, KitsuVideoEntry[]>();

export function registerTmdbSeasonCounts(
  imdbId: string,
  seasonCounts: Record<number, number>,
): void {
  const clean = imdbId.trim();
  if (clean && Object.keys(seasonCounts).length > 0) {
    tmdbSeasonCountsCache.set(clean, seasonCounts);
  }
}

export function trimCinemetaUnreleasedBeyond(
  meta: CinemetaSeriesMeta,
  totalTmdbEpisodes: number,
): CinemetaSeriesMeta {
  if (totalTmdbEpisodes <= 0) return meta;
  const seasons = meta.seasons
    .map((s) => ({
      ...s,
      episodes: s.episodes.filter(
        (ep) => ep.airDate !== null || ep.cumulativeEpisode <= totalTmdbEpisodes,
      ),
    }))
    .filter((s) => s.episodes.length > 0);
  return {
    imdbId: meta.imdbId,
    seasons,
    allEpisodes: seasons.flatMap((s) => s.episodes),
  };
}

export function resolveCinemetaOffset(
  meta: CinemetaSeriesMeta,
  requestedSeason: number,
  requestedEpisode: number,
  tmdbSeasonCounts: Record<number, number> = {},
): SeasonEpisodeTarget | null {
  if (requestedSeason <= 0 || requestedEpisode <= 0 || meta.seasons.length === 0) {
    return null;
  }

  const tmdbSeasonKeys = Object.keys(tmdbSeasonCounts);
  if (tmdbSeasonKeys.length > 0 && tmdbSeasonKeys.length < meta.seasons.length) {
    let allPrevPresent = true;
    let priorEps = 0;
    for (let s = 1; s < requestedSeason; s++) {
      if (!(s in tmdbSeasonCounts)) {
        allPrevPresent = false;
        break;
      }
      priorEps += tmdbSeasonCounts[s];
    }
    if (allPrevPresent) {
      const cumulative = priorEps + requestedEpisode;
      const hit = meta.allEpisodes.find((e) => e.cumulativeEpisode === cumulative);
      if (hit && (hit.season !== requestedSeason || hit.episode !== requestedEpisode)) {
        return {
          season: hit.season,
          episode: hit.episode,
          cumulativeEpisode: hit.cumulativeEpisode,
        };
      }
    }
  }

  const cmSeason = meta.seasons.find((s) => s.seasonNumber === requestedSeason);
  const maxEpInSeason = cmSeason
    ? Math.max(0, ...cmSeason.episodes.map((e) => e.episode))
    : 0;
  if (!cmSeason || requestedEpisode > maxEpInSeason) {
    const priorCinemetaEps = meta.seasons
      .filter((s) => s.seasonNumber < requestedSeason)
      .reduce((acc, s) => acc + s.episodes.length, 0);
    const cumulative = priorCinemetaEps + requestedEpisode;
    const hit = meta.allEpisodes.find((e) => e.cumulativeEpisode === cumulative);
    if (hit && (hit.season !== requestedSeason || hit.episode !== requestedEpisode)) {
      return {
        season: hit.season,
        episode: hit.episode,
        cumulativeEpisode: hit.cumulativeEpisode,
      };
    }
  }

  return null;
}

export function parseCinemetaSeriesPayload(
  imdbId: string,
  payload: unknown,
): CinemetaSeriesMeta | null {
  if (!payload || typeof payload !== 'object') return null;
  const meta = (payload as { meta?: { videos?: unknown[] } }).meta;
  if (!meta || !Array.isArray(meta.videos)) return null;

  interface RawVid {
    season: number;
    episode: number;
    name: string;
    overview: string;
    thumbnail: string | null;
    airDate: string | null;
  }

  const rawBySeason = new Map<number, RawVid[]>();

  for (const raw of meta.videos) {
    if (!raw || typeof raw !== 'object') continue;
    const v = raw as Record<string, unknown>;
    const season = Number(v.season ?? 0);
    const episode = Number(v.episode ?? v.number ?? 0);
    if (!Number.isInteger(season) || season <= 0 || !Number.isInteger(episode) || episode <= 0) {
      continue;
    }
    const releasedStr = String(v.released ?? v.firstAired ?? '').trim();
    const airDate =
      releasedStr.length >= 10 && releasedStr[4] === '-' ? releasedStr.slice(0, 10) : null;
    const name = String(v.name ?? v.title ?? '').trim() || `Épisode ${episode}`;
    const overview = String(v.overview ?? v.description ?? '').trim();
    const thumbRaw = String(v.thumbnail ?? '').trim();
    const thumbnail = thumbRaw.startsWith('http') ? thumbRaw : null;

    const list = rawBySeason.get(season) ?? [];
    list.push({ season, episode, name, overview, thumbnail, airDate });
    rawBySeason.set(season, list);
  }

  const sortedSeasonNums = [...rawBySeason.keys()].sort((a, b) => a - b);
  let cumulative = 0;
  const seasons: CinemetaSeason[] = [];

  for (const sNum of sortedSeasonNums) {
    const eps = rawBySeason.get(sNum) ?? [];
    if (!eps.some((e) => e.airDate !== null)) continue; // Ignore unreleased placeholder seasons
    const seenEp = new Set<number>();
    const uniqueSorted = eps
      .filter((e) => {
        if (seenEp.has(e.episode)) return false;
        seenEp.add(e.episode);
        return true;
      })
      .sort((a, b) => a.episode - b.episode);

    seasons.push({
      seasonNumber: sNum,
      episodes: uniqueSorted.map((e) => {
        cumulative += 1;
        return {
          season: sNum,
          episode: e.episode,
          cumulativeEpisode: cumulative,
          name: e.name,
          overview: e.overview,
          thumbnail: e.thumbnail,
          airDate: e.airDate,
        };
      }),
    });
  }

  if (seasons.length === 0) return null;
  return {
    imdbId,
    seasons,
    allEpisodes: seasons.flatMap((s) => s.episodes),
  };
}

export async function getCinemetaSeries(imdbId: string): Promise<CinemetaSeriesMeta | null> {
  const clean = imdbId.trim();
  if (!clean.startsWith('tt')) return null;
  if (cinemetaCache.has(clean)) {
    return cinemetaCache.get(clean) ?? null;
  }

  try {
    const resp = await proxyFetch(`https://v3-cinemeta.strem.io/meta/series/${clean}.json`, {
      signal: AbortSignal.timeout(5500),
    });
    if (!resp.ok) {
      cinemetaCache.set(clean, null);
      return null;
    }
    const parsed = parseCinemetaSeriesPayload(clean, await resp.json());
    cinemetaCache.set(clean, parsed);
    return parsed;
  } catch {
    return null;
  }
}

export async function resolveSeasonEpisodeOffset(
  imdbId: string,
  requestedSeason: number,
  requestedEpisode: number,
): Promise<SeasonEpisodeTarget | null> {
  const meta = await getCinemetaSeries(imdbId);
  if (!meta) return null;
  const tmdbCounts = tmdbSeasonCountsCache.get(imdbId.trim()) ?? {};
  return resolveCinemetaOffset(meta, requestedSeason, requestedEpisode, tmdbCounts);
}

async function getKitsuIdsForImdb(imdbId: string): Promise<number[]> {
  if (armKitsuIdsCache.has(imdbId)) return armKitsuIdsCache.get(imdbId) ?? [];
  try {
    const resp = await proxyFetch(
      `https://arm.haglund.dev/api/v2/imdb?id=${encodeURIComponent(imdbId)}&include=kitsu`,
      { signal: AbortSignal.timeout(5000) },
    );
    if (!resp.ok) return [];
    const data = (await resp.json()) as unknown;
    if (!Array.isArray(data)) return [];
    const ids = [
      ...new Set(
        data
          .map((item) => Number((item as { kitsu?: unknown })?.kitsu ?? 0))
          .filter((n) => Number.isInteger(n) && n > 0),
      ),
    ];
    armKitsuIdsCache.set(imdbId, ids);
    return ids;
  } catch {
    return [];
  }
}

async function getKitsuVideos(kitsuId: number): Promise<KitsuVideoEntry[]> {
  if (kitsuVideosCache.has(kitsuId)) return kitsuVideosCache.get(kitsuId) ?? [];
  try {
    const resp = await proxyFetch(
      `https://anime-kitsu.strem.fun/meta/series/kitsu:${kitsuId}.json`,
      { signal: AbortSignal.timeout(5500) },
    );
    if (!resp.ok) return [];
    const json = (await resp.json()) as { meta?: { videos?: Record<string, unknown>[] } };
    const videos = (json.meta?.videos ?? [])
      .map((v): KitsuVideoEntry | null => {
        const ep = Number(v.episode ?? v.number ?? 0);
        if (!ep) return null;
        return {
          id: String(v.id ?? `kitsu:${kitsuId}:${ep}`),
          episode: ep,
          imdbSeason: v.imdbSeason != null ? Number(v.imdbSeason) || null : null,
          imdbEpisode: v.imdbEpisode != null ? Number(v.imdbEpisode) || null : null,
          absoluteEpisode: v.absoluteEpisode != null ? Number(v.absoluteEpisode) || null : null,
        };
      })
      .filter((x): x is KitsuVideoEntry => x !== null);
    if (videos.length > 0) kitsuVideosCache.set(kitsuId, videos);
    return videos;
  } catch {
    return [];
  }
}

export async function resolveKitsuTargets(
  imdbId: string,
  targetSeason: number,
  targetEpisode: number,
  cumulativeEpisode: number | null,
): Promise<KitsuStreamTarget[]> {
  const clean = imdbId.trim();
  if (!clean.startsWith('tt')) return [];
  const kitsuIds = await getKitsuIdsForImdb(clean);
  if (kitsuIds.length === 0) return [];

  const ordered =
    targetSeason >= 2 || (cumulativeEpisode ?? 0) > 12 ? [...kitsuIds].reverse() : kitsuIds;

  for (const kid of ordered) {
    const videos = await getKitsuVideos(kid);
    const hit =
      videos.find((v) => v.imdbSeason === targetSeason && v.imdbEpisode === targetEpisode) ??
      (cumulativeEpisode != null
        ? videos.find((v) => v.absoluteEpisode === cumulativeEpisode)
        : undefined);

    if (hit) {
      return [
        {
          streamId: hit.id,
          resolvedSeason: hit.imdbSeason ?? targetSeason,
          resolvedEpisode: hit.imdbEpisode ?? targetEpisode,
        },
      ];
    }
  }
  return [];
}
