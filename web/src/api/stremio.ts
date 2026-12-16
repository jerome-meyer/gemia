import { extractInfoHashFromMagnet, parseStream } from '../engine/streamParser.ts';
import type { MediaType, StreamSource, StremioAddonConfig } from '../types/models.ts';
import { resolveKitsuTargets, resolveSeasonEpisodeOffset } from './animeMetadata.ts';
import { proxyFetch } from './proxyFetch.ts';

export const DEFAULT_TORRENTIO_URL = 'https://torrentio.strem.fun';

export function normalizeAddonBaseUrl(raw: string): string {
  return raw
    .trim()
    .replace(/^stremio:\/\//i, 'https://')
    .replace(/\/+$/, '')
    .replace(/\/manifest\.json$/i, '')
    .replace(/\/+$/, '');
}

export async function fetchStremioManifest(rawUrl: string): Promise<StremioAddonConfig> {
  const baseUrl = normalizeAddonBaseUrl(rawUrl);
  if (!baseUrl.startsWith('https://')) {
    throw new Error("L'URL de l'addon doit utiliser HTTPS");
  }
  const resp = await proxyFetch(`${baseUrl}/manifest.json`);
  if (!resp.ok) throw new Error(`Addon inaccessible (HTTP ${resp.status})`);
  const dto = (await resp.json()) as { name?: string; description?: string };
  return {
    baseUrl,
    name: dto.name || 'Addon Stremio',
    description: dto.description || baseUrl,
    enabled: true,
    isBuiltIn: baseUrl === DEFAULT_TORRENTIO_URL,
  };
}

function matchesMinimumLanguage(s: StreamSource): boolean {
  return s.audio.isFrenchAudio || s.subtitles.hasFrench || s.subtitles.hasEnglish;
}

function isResultSufficient(
  streams: StreamSource[],
  mediaType: MediaType,
  requestedSeason: number,
  requestedEpisode: number,
): boolean {
  if (streams.length === 0) return false;
  const mayHaveAnimeOffsetMismatch =
    mediaType === 'ANIME' || (requestedSeason === 1 && requestedEpisode > 12);
  if (mayHaveAnimeOffsetMismatch && requestedEpisode > 12) {
    return streams.length >= 3 && streams.some(matchesMinimumLanguage);
  }
  return streams.length >= 3 || (mediaType !== 'ANIME' && streams.length > 0);
}

function buildCourFallbackCandidates(episode: number): [number, number][] {
  if (episode >= 13 && episode <= 24) {
    return (
      [
        [2, episode - 12],
        [2, episode - 13],
      ] as [number, number][]
    ).filter(([, e]) => e >= 1);
  }
  if (episode >= 25 && episode <= 37) {
    return (
      [
        [2, episode - 24],
        [2, episode - 25],
        [3, episode - 24],
      ] as [number, number][]
    ).filter(([, e]) => e >= 1);
  }
  return [];
}

async function executeStreamQuery(
  addon: StremioAddonConfig,
  mediaType: MediaType,
  stremioType: string,
  streamId: string,
  resolvedSeason: number | null,
  resolvedEpisode: number | null,
): Promise<StreamSource[]> {
  const isTorrentio = addon.baseUrl.toLowerCase().includes('torrentio');
  const url = `${addon.baseUrl}/stream/${stremioType}/${streamId}.json`;

  try {
    const resp = await proxyFetch(url);
    if (!resp.ok) return [];
    const data = (await resp.json()) as {
      streams?: {
        name?: string;
        title?: string;
        description?: string;
        url?: string;
        infoHash?: string;
        fileIdx?: number;
        behaviorHints?: { filename?: string; videoSize?: number };
      }[];
    };
    const streams = data.streams ?? [];
    const results: StreamSource[] = [];
    streams.forEach((dto, idx) => {
      const description = dto.title || dto.description || dto.name;
      if (!description) return;
      const hash = dto.infoHash?.toLowerCase().trim() || extractInfoHashFromMagnet(dto.url);
      const directUrl = dto.url?.startsWith('http') ? dto.url : null;
      if (!hash && !directUrl) return;
      results.push(
        parseStream({
          id: `${addon.baseUrl}:${streamId}:${idx}:${hash ?? directUrl}`,
          rawTitle: description,
          addonName: dto.name ?? '',
          fileName: dto.behaviorHints?.filename ?? null,
          provider: isTorrentio ? 'TORRENTIO' : 'STREMIO_ADDON',
          providerBadge: isTorrentio ? 'Torrentio' : addon.name,
          infoHash: hash,
          magnetUrl: hash ? `magnet:?xt=urn:btih:${hash}` : null,
          directStreamUrl: directUrl,
          fileIdx: dto.fileIdx ?? null,
          resolvedSeason,
          resolvedEpisode,
          explicitSizeBytes: dto.behaviorHints?.videoSize ?? 0,
          isAnime: mediaType === 'ANIME',
        }),
      );
    });
    return results;
  } catch {
    return [];
  }
}

export async function fetchStremioStreams(
  addon: StremioAddonConfig,
  mediaType: MediaType,
  imdbId: string,
  season: number | null = null,
  episode: number | null = null,
): Promise<StreamSource[]> {
  if (!imdbId) return [];
  if (mediaType === 'MOVIE') {
    return executeStreamQuery(addon, mediaType, 'movie', imdbId, null, null);
  }

  const reqSeason = season ?? 1;
  const reqEpisode = episode ?? 1;
  const primary = await executeStreamQuery(
    addon,
    mediaType,
    'series',
    `${imdbId}:${reqSeason}:${reqEpisode}`,
    reqSeason,
    reqEpisode,
  );

  if (isResultSufficient(primary, mediaType, reqSeason, reqEpisode)) {
    return primary;
  }

  const merged = new Map<string, StreamSource>();
  const appendStreams = (candidates: StreamSource[]) => {
    for (const src of candidates) {
      const key = src.infoHash
        ? `hash:${src.infoHash}:${src.fileIdx ?? -1}:${src.fileName ?? ''}`
        : src.directStreamUrl
          ? `url:${src.directStreamUrl}`
          : src.id;
      if (!merged.has(key)) merged.set(key, src);
    }
  };
  appendStreams(primary);

  // Fallback 1 : découpage saisonnier Cinemeta / TVDB (ex: Kaiju No. 8 1:13 -> 2:1)
  const offsetTarget = await resolveSeasonEpisodeOffset(imdbId, reqSeason, reqEpisode);
  if (
    offsetTarget &&
    (offsetTarget.season !== reqSeason || offsetTarget.episode !== reqEpisode)
  ) {
    const offsetStreams = await executeStreamQuery(
      addon,
      mediaType,
      'series',
      `${imdbId}:${offsetTarget.season}:${offsetTarget.episode}`,
      offsetTarget.season,
      offsetTarget.episode,
    );
    appendStreams(offsetStreams);
  }

  // Fallback 2 : résolution Kitsu directe (kitsu:{id}:{ep})
  const isAnimeOrContinuous = mediaType === 'ANIME' || (reqSeason === 1 && reqEpisode > 12);
  if (
    isAnimeOrContinuous &&
    !isResultSufficient([...merged.values()], mediaType, reqSeason, reqEpisode)
  ) {
    const targetS = offsetTarget?.season ?? reqSeason;
    const targetE = offsetTarget?.episode ?? reqEpisode;
    const cumulativeEp =
      offsetTarget?.cumulativeEpisode ?? (reqSeason === 1 ? reqEpisode : null);
    const kitsuTargets = await resolveKitsuTargets(imdbId, targetS, targetE, cumulativeEp);
    for (const kt of kitsuTargets) {
      const kitsuStreams = await executeStreamQuery(
        addon,
        mediaType,
        'series',
        kt.streamId,
        kt.resolvedSeason,
        kt.resolvedEpisode,
      );
      appendStreams(kitsuStreams);
      if (isResultSufficient([...merged.values()], mediaType, reqSeason, reqEpisode)) break;
    }
  }

  // Fallback 3 : secours hors-ligne par offset de cour standard (12 / 13 / 24 ép.)
  if (
    merged.size === 0 &&
    !offsetTarget &&
    isAnimeOrContinuous &&
    reqSeason === 1 &&
    reqEpisode > 12
  ) {
    for (const [candS, candE] of buildCourFallbackCandidates(reqEpisode)) {
      const seasonConfirm = new RegExp(
        `\\b(?:S0?${candS}(?:E0?${candE}|\\b|[ ._\\-])|Season\\s*0?${candS}\\b|${candS}(?:nd|rd|th)\\s+Season)\\b`,
        'i',
      );
      const heuristic = (
        await executeStreamQuery(
          addon,
          mediaType,
          'series',
          `${imdbId}:${candS}:${candE}`,
          candS,
          candE,
        )
      ).filter(
        (s) => seasonConfirm.test(s.rawTitle) || (s.fileName !== null && seasonConfirm.test(s.fileName)),
      );
      if (heuristic.length > 0) {
        appendStreams(heuristic);
        break;
      }
    }
  }

  return [...merged.values()];
}
