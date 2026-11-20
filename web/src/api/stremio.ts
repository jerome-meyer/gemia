import { extractInfoHashFromMagnet, parseStream } from '../engine/streamParser.ts';
import type { MediaType, StreamSource, StremioAddonConfig } from '../types/models.ts';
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

export async function fetchStremioStreams(
  addon: StremioAddonConfig,
  mediaType: MediaType,
  imdbId: string,
  season: number | null = null,
  episode: number | null = null,
): Promise<StreamSource[]> {
  if (!imdbId) return [];
  const isTorrentio = addon.baseUrl.toLowerCase().includes('torrentio');
  const stremioType = mediaType === 'MOVIE' ? 'movie' : 'series';
  const streamId =
    mediaType === 'MOVIE' ? imdbId : `${imdbId}:${season ?? 1}:${episode ?? 1}`;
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
          id: `${addon.baseUrl}:${idx}:${hash ?? directUrl}`,
          rawTitle: description,
          addonName: dto.name ?? '',
          fileName: dto.behaviorHints?.filename ?? null,
          provider: isTorrentio ? 'TORRENTIO' : 'STREMIO_ADDON',
          providerBadge: isTorrentio ? 'Torrentio' : addon.name,
          infoHash: hash,
          magnetUrl: hash ? `magnet:?xt=urn:btih:${hash}` : null,
          directStreamUrl: directUrl,
          fileIdx: dto.fileIdx ?? null,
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
