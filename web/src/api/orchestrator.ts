import { detectNetworkProfile, rankAndFilterStreams } from '../engine/streamRanker.ts';
import type {
  AppSettings,
  DebridProvider,
  MediaDetail,
  NetworkProfile,
  ProviderFilter,
  ResolvedPlayback,
  StreamFilterMode,
  StreamSource,
  StremioAddonConfig,
} from '../types/models.ts';
import {
  checkAllDebridCached,
  getMyAllDebridMagnets,
  resolveStreamUrlForAllDebridMagnet,
  uploadAllDebridMagnet,
} from './alldebrid.ts';
import { fetchStremioStreams } from './stremio.ts';
import {
  checkTorBoxCached,
  createTorBoxMagnet,
  getMyTorBoxTorrents,
  resolveStreamUrlForTorBoxTorrent,
} from './torbox.ts';

export interface SourceSearchResult {
  allRawSources: StreamSource[];
  rankedSources: StreamSource[];
  networkProfile: NetworkProfile;
  torrentioCount: number;
  addonCount: number;
}

async function markCache(
  sources: StreamSource[],
  torBoxKey: string,
  allDebridKey: string,
): Promise<StreamSource[]> {
  if (sources.length === 0) return sources;
  const hashes = sources.map((s) => s.infoHash).filter((h): h is string => Boolean(h));
  if (hashes.length === 0) return sources;

  const [torBoxSet, allDebridSet] = await Promise.all([
    torBoxKey.trim() ? checkTorBoxCached(torBoxKey, hashes) : Promise.resolve(new Set<string>()),
    allDebridKey.trim()
      ? checkAllDebridCached(allDebridKey, hashes)
      : Promise.resolve(new Set<string>()),
  ]);

  return sources.map((s) => {
    const h = s.infoHash?.toLowerCase();
    return {
      ...s,
      isCachedOnTorBox: Boolean(h && torBoxSet.has(h)),
      isCachedOnAllDebrid: Boolean(h && allDebridSet.has(h)),
    };
  });
}

export async function searchAllSources(params: {
  detail: MediaDetail;
  settings: AppSettings;
  addons: StremioAddonConfig[];
  season: number | null;
  episode: number | null;
  filterMode: StreamFilterMode;
  selectedProviders: ProviderFilter[];
}): Promise<SourceSearchResult> {
  const networkProfile = detectNetworkProfile();
  const enabledAddons = params.addons.filter((a) => a.enabled);
  const imdbId = params.detail.imdbId;

  const publicNested = imdbId
    ? await Promise.all(
        enabledAddons.map((addon) =>
          fetchStremioStreams(
            addon,
            params.detail.item.mediaType,
            imdbId,
            params.season,
            params.episode,
          ),
        ),
      )
    : [];

  const streamsWithCache = await markCache(
    publicNested.flat(),
    params.settings.torBoxApiKey,
    params.settings.allDebridApiKey,
  );

  const ranked = rankAndFilterStreams(
    streamsWithCache,
    params.detail.runtimeMinutes,
    networkProfile,
    params.settings,
    params.filterMode,
    params.selectedProviders,
  );

  return {
    allRawSources: streamsWithCache,
    rankedSources: ranked,
    networkProfile,
    torrentioCount: streamsWithCache.filter((s) => s.provider === 'TORRENTIO').length,
    addonCount: streamsWithCache.filter((s) => s.provider === 'STREMIO_ADDON').length,
  };
}

async function resolveWithTorBox(params: {
  source: StreamSource;
  title: string;
  subtitle: string | null;
  apiKey: string;
  season: number | null;
  episode: number | null;
}): Promise<ResolvedPlayback> {
  let existingId: number | null = null;
  if (params.source.infoHash) {
    try {
      const mine = await getMyTorBoxTorrents(params.apiKey);
      const found = mine.find(
        (t) => t.hash.toLowerCase() === params.source.infoHash?.toLowerCase() && t.files.length > 0,
      );
      if (found) existingId = found.id;
    } catch {
      existingId = null;
    }
  }

  let torrentId: number;
  if (existingId != null) {
    torrentId = existingId;
  } else {
    const magnet =
      params.source.magnetUrl ||
      (params.source.infoHash ? `magnet:?xt=urn:btih:${params.source.infoHash}` : null);
    if (!magnet) throw new Error('Source invalide : aucun magnet ou hash disponible.');
    torrentId = await createTorBoxMagnet(params.apiKey, magnet, 1);
  }

  const resolved = await resolveStreamUrlForTorBoxTorrent(
    params.apiKey,
    torrentId,
    params.source.fileIdx,
    params.source.fileName,
    params.season,
    params.episode,
  );

  return {
    streamUrl: resolved.streamUrl,
    title: params.title,
    subtitle: params.subtitle,
    torrentId: resolved.torrentId,
    fileId: resolved.fileId,
    infoHash: params.source.infoHash,
    isFromCache: params.source.isCachedOnTorBox || existingId != null,
    debridProvider: 'TORBOX',
    source: params.source,
  };
}

async function resolveWithAllDebrid(params: {
  source: StreamSource;
  title: string;
  subtitle: string | null;
  apiKey: string;
  season: number | null;
  episode: number | null;
}): Promise<ResolvedPlayback> {
  let existingId: number | null = null;
  if (params.source.infoHash) {
    try {
      const mine = await getMyAllDebridMagnets(params.apiKey);
      const found = mine.find(
        (t) => t.hash.toLowerCase() === params.source.infoHash?.toLowerCase() && t.cached,
      );
      if (found) existingId = found.id;
    } catch {
      existingId = null;
    }
  }

  let magnetId: number;
  if (existingId != null) {
    magnetId = existingId;
  } else {
    const magnet =
      params.source.magnetUrl ||
      (params.source.infoHash ? `magnet:?xt=urn:btih:${params.source.infoHash}` : null);
    if (!magnet) throw new Error('Source invalide : aucun magnet ou hash disponible.');
    magnetId = await uploadAllDebridMagnet(params.apiKey, magnet);
  }

  const resolved = await resolveStreamUrlForAllDebridMagnet(
    params.apiKey,
    magnetId,
    params.source.fileIdx,
    params.source.fileName,
    params.season,
    params.episode,
  );

  return {
    streamUrl: resolved.streamUrl,
    title: params.title,
    subtitle: params.subtitle,
    torrentId: resolved.torrentId,
    fileId: resolved.fileId,
    infoHash: params.source.infoHash,
    isFromCache: params.source.isCachedOnAllDebrid || existingId != null,
    debridProvider: 'ALLDEBRID',
    source: params.source,
  };
}

export async function resolvePlaybackSource(params: {
  source: StreamSource;
  title: string;
  subtitle: string | null;
  settings: AppSettings;
  season: number | null;
  episode: number | null;
}): Promise<ResolvedPlayback> {
  if (params.source.directStreamUrl && !params.source.infoHash) {
    return {
      streamUrl: params.source.directStreamUrl,
      title: params.title,
      subtitle: params.subtitle,
      isFromCache: true,
      debridProvider: params.settings.preferredDebrid,
      source: params.source,
    };
  }

  const torBoxKey = params.settings.torBoxApiKey.trim();
  const allDebridKey = params.settings.allDebridApiKey.trim();
  const hasTorBox = Boolean(torBoxKey);
  const hasAllDebrid = Boolean(allDebridKey);

  if (!hasTorBox && !hasAllDebrid) {
    throw new Error('Configurez votre clé API TorBox ou AllDebrid dans Réglages pour lancer la lecture.');
  }

  const order: DebridProvider[] = [];
  if (params.source.isCachedOnTorBox && !params.source.isCachedOnAllDebrid && hasTorBox) {
    order.push('TORBOX');
    if (hasAllDebrid) order.push('ALLDEBRID');
  } else if (params.source.isCachedOnAllDebrid && !params.source.isCachedOnTorBox && hasAllDebrid) {
    order.push('ALLDEBRID');
    if (hasTorBox) order.push('TORBOX');
  } else if (params.settings.preferredDebrid === 'ALLDEBRID') {
    if (hasAllDebrid) order.push('ALLDEBRID');
    if (hasTorBox) order.push('TORBOX');
  } else {
    if (hasTorBox) order.push('TORBOX');
    if (hasAllDebrid) order.push('ALLDEBRID');
  }

  let lastErr: unknown = null;
  for (const provider of order) {
    try {
      if (provider === 'ALLDEBRID') {
        return await resolveWithAllDebrid({
          source: params.source,
          title: params.title,
          subtitle: params.subtitle,
          apiKey: allDebridKey,
          season: params.season,
          episode: params.episode,
        });
      }
      return await resolveWithTorBox({
        source: params.source,
        title: params.title,
        subtitle: params.subtitle,
        apiKey: torBoxKey,
        season: params.season,
        episode: params.episode,
      });
    } catch (err) {
      lastErr = err;
    }
  }

  throw lastErr instanceof Error
    ? lastErr
    : new Error('Impossible de résoudre le flux via TorBox / AllDebrid.');
}
