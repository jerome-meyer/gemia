import { detectNetworkProfile, rankAndFilterStreams } from '../engine/streamRanker.ts';
import { getActiveDebridApiKey, resolveActiveDebridProvider } from '../store/useGemioStore.ts';
import {
  debridProviderLabel,
  type AppSettings,
  type DebridProvider,
  type MediaDetail,
  type NetworkProfile,
  type ResolvedPlayback,
  type StreamFilterMode,
  type StreamSource,
  type StremioAddonConfig,
} from '../types/models.ts';
import {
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
  debridProvider: DebridProvider;
  torrentioCount: number;
  addonCount: number;
}

async function markCache(
  sources: StreamSource[],
  settings: AppSettings,
): Promise<StreamSource[]> {
  if (sources.length === 0) return sources;
  const hashes = [...new Set(sources.map((s) => s.infoHash).filter((h): h is string => Boolean(h)))];
  if (hashes.length === 0) return sources;

  const tbKey = settings.torBoxApiKey.trim();
  const adKey = settings.allDebridApiKey.trim();
  if (!tbKey && !adKey) return sources;

  const [torBoxSet, allDebridSet] = await Promise.all([
    tbKey ? checkTorBoxCached(tbKey, hashes) : Promise.resolve(new Set<string>()),
    adKey
      ? getMyAllDebridMagnets(adKey)
          .then(
            (mine) =>
              new Set(mine.filter((m) => m.ready && m.hash).map((m) => m.hash.toLowerCase())),
          )
          .catch(() => new Set<string>())
      : Promise.resolve(new Set<string>()),
  ]);

  return sources.map((s) => {
    const h = s.infoHash?.toLowerCase() ?? '';
    const onTb = Boolean(h && torBoxSet.has(h));
    const onAd = Boolean(h && allDebridSet.has(h));
    return {
      ...s,
      isCachedOnTorBox: onTb,
      isCachedOnAllDebrid: onAd,
      isCachedOnDebrid: onTb || onAd,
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
}): Promise<SourceSearchResult> {
  const networkProfile = detectNetworkProfile();
  const debridProvider = resolveActiveDebridProvider(params.settings);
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

  const withCache = await markCache(publicNested.flat(), params.settings);
  const ranked = rankAndFilterStreams(
    withCache,
    params.detail.runtimeMinutes,
    networkProfile,
    params.settings,
    params.filterMode,
  );

  return {
    allRawSources: withCache,
    rankedSources: ranked,
    networkProfile,
    debridProvider,
    torrentioCount: withCache.filter((s) => s.provider === 'TORRENTIO').length,
    addonCount: withCache.filter((s) => s.provider === 'STREMIO_ADDON').length,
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
      source: params.source,
    };
  }

  const provider = resolveActiveDebridProvider(params.settings);
  const apiKey = getActiveDebridApiKey(params.settings);
  if (!apiKey) {
    throw new Error(
      `Configurez votre clé API ${debridProviderLabel(provider)} dans Réglages pour lancer la lecture.`,
    );
  }

  const magnet =
    params.source.magnetUrl ||
    (params.source.infoHash ? `magnet:?xt=urn:btih:${params.source.infoHash}` : null);
  if (!magnet) throw new Error('Source invalide : aucun magnet ou hash disponible.');

  const effectiveSeason = params.source.resolvedSeason ?? params.season;
  const effectiveEpisode = params.source.resolvedEpisode ?? params.episode;

  // Résolution AllDebrid
  if (provider === 'alldebrid') {
    let existingId: number | null = null;
    if (params.source.infoHash) {
      try {
        const mine = await getMyAllDebridMagnets(apiKey);
        const found = mine.find(
          (m) => m.hash.toLowerCase() === params.source.infoHash?.toLowerCase() && m.ready,
        );
        if (found) existingId = found.id;
      } catch {
        existingId = null;
      }
    }

    let magnetId: number;
    let isReady = existingId != null;
    if (existingId != null) {
      magnetId = existingId;
    } else {
      const uploaded = await uploadAllDebridMagnet(apiKey, magnet);
      magnetId = uploaded.id;
      isReady = uploaded.ready;
    }

    const resolved = await resolveStreamUrlForAllDebridMagnet(
      apiKey,
      magnetId,
      params.source.fileName,
      effectiveSeason,
      effectiveEpisode,
    );

    return {
      streamUrl: resolved.streamUrl,
      title: params.title,
      subtitle: params.subtitle,
      torrentId: resolved.magnetId,
      infoHash: params.source.infoHash,
      isFromCache: isReady || params.source.isCachedOnDebrid,
      source: params.source,
    };
  }

  // Résolution TorBox
  let existingId: number | null = null;
  if (params.source.infoHash) {
    try {
      const mine = await getMyTorBoxTorrents(apiKey);
      const found = mine.find(
        (t) => t.hash.toLowerCase() === params.source.infoHash?.toLowerCase() && t.files.length > 0,
      );
      if (found) existingId = found.id;
    } catch {
      existingId = null;
    }
  }

  const torrentId = existingId != null ? existingId : await createTorBoxMagnet(apiKey, magnet, 1);

  const resolved = await resolveStreamUrlForTorBoxTorrent(
    apiKey,
    torrentId,
    params.source.fileIdx,
    params.source.fileName,
    effectiveSeason,
    effectiveEpisode,
  );

  return {
    streamUrl: resolved.streamUrl,
    title: params.title,
    subtitle: params.subtitle,
    torrentId: resolved.torrentId,
    fileId: resolved.fileId,
    infoHash: params.source.infoHash,
    isFromCache: params.source.isCachedOnDebrid || existingId != null,
    source: params.source,
  };
}
