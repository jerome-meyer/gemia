import { detectNetworkProfile, rankAndFilterStreams } from '../engine/streamRanker.ts';
import { resolveActiveDebridProvider } from '../store/useGemioStore.ts';
import type {
  AppSettings,
  DebridProvider,
  MediaDetail,
  NetworkProfile,
  ResolvedPlayback,
  StreamFilterMode,
  StreamSource,
  StremioAddonConfig,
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

  const tbKey = params.settings.torBoxApiKey.trim();
  const adKey = params.settings.allDebridApiKey.trim();
  if (!tbKey && !adKey) {
    throw new Error(
      'Configurez votre clé API TorBox ou AllDebrid dans Réglages pour lancer la lecture.',
    );
  }

  const magnet =
    params.source.magnetUrl ||
    (params.source.infoHash ? `magnet:?xt=urn:btih:${params.source.infoHash}` : null);
  if (!magnet) throw new Error('Source invalide : aucun magnet ou hash disponible.');

  const effectiveSeason = params.source.resolvedSeason ?? params.season;
  const effectiveEpisode = params.source.resolvedEpisode ?? params.episode;

  // Ordre intelligent identique à Android : priorise le débrideur où la source est déjà en cache
  const providerOrder: DebridProvider[] = [];
  if (params.source.isCachedOnTorBox && !params.source.isCachedOnAllDebrid && tbKey) {
    providerOrder.push('torbox');
    if (adKey) providerOrder.push('alldebrid');
  } else if (params.source.isCachedOnAllDebrid && !params.source.isCachedOnTorBox && adKey) {
    providerOrder.push('alldebrid');
    if (tbKey) providerOrder.push('torbox');
  } else if (resolveActiveDebridProvider(params.settings) === 'alldebrid') {
    if (adKey) providerOrder.push('alldebrid');
    if (tbKey) providerOrder.push('torbox');
  } else {
    if (tbKey) providerOrder.push('torbox');
    if (adKey) providerOrder.push('alldebrid');
  }

  let lastError: unknown = null;
  for (const provider of providerOrder) {
    try {
      if (provider === 'alldebrid') {
        let existingId: number | null = null;
        if (params.source.infoHash) {
          try {
            const mine = await getMyAllDebridMagnets(adKey);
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
          const uploaded = await uploadAllDebridMagnet(adKey, magnet);
          magnetId = uploaded.id;
          isReady = uploaded.ready;
        }

        const resolved = await resolveStreamUrlForAllDebridMagnet(
          adKey,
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
          isFromCache: isReady || Boolean(params.source.isCachedOnAllDebrid),
          source: params.source,
        };
      }

      // Résolution TorBox
      let existingId: number | null = null;
      if (params.source.infoHash) {
        try {
          const mine = await getMyTorBoxTorrents(tbKey);
          const found = mine.find(
            (t) =>
              t.hash.toLowerCase() === params.source.infoHash?.toLowerCase() && t.files.length > 0,
          );
          if (found) existingId = found.id;
        } catch {
          existingId = null;
        }
      }

      const torrentId = existingId != null ? existingId : await createTorBoxMagnet(tbKey, magnet, 1);

      const resolved = await resolveStreamUrlForTorBoxTorrent(
        tbKey,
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
        isFromCache: Boolean(params.source.isCachedOnTorBox) || existingId != null,
        source: params.source,
      };
    } catch (err) {
      lastError = err;
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error('Impossible de résoudre le flux via TorBox / AllDebrid.');
}
