import { detectNetworkProfile, rankAndFilterStreams } from '../engine/streamRanker.ts';
import type {
  AppSettings,
  MediaDetail,
  NetworkProfile,
  ProviderFilter,
  ResolvedPlayback,
  StreamFilterMode,
  StreamSource,
  StremioAddonConfig,
} from '../types/models.ts';
import { fetchStremioStreams } from './stremio.ts';
import {
  checkTorBoxCached,
  createTorBoxFromBytes,
  createTorBoxMagnet,
  getMyTorBoxTorrents,
  resolveStreamUrlForTorBoxTorrent,
} from './torbox.ts';
import { downloadTorznabTorrentBytes, searchTorznab } from './torznab.ts';

export interface SourceSearchResult {
  allRawSources: StreamSource[];
  rankedSources: StreamSource[];
  networkProfile: NetworkProfile;
  privateTrackersQueried: boolean;
  privateTrackersAvailable: boolean;
  usedAutomaticPrivateFallback: boolean;
  torrentioCount: number;
  addonCount: number;
  c411Count: number;
  tr4kerCount: number;
}

async function markCache(sources: StreamSource[], torBoxKey: string): Promise<StreamSource[]> {
  if (!torBoxKey.trim() || sources.length === 0) return sources;
  const hashes = sources.map((s) => s.infoHash).filter((h): h is string => Boolean(h));
  const cachedSet = await checkTorBoxCached(torBoxKey, hashes);
  return sources.map((s) => ({
    ...s,
    isCachedOnTorBox: Boolean(s.infoHash && cachedSet.has(s.infoHash.toLowerCase())),
  }));
}

export async function searchAllSources(params: {
  detail: MediaDetail;
  settings: AppSettings;
  addons: StremioAddonConfig[];
  season: number | null;
  episode: number | null;
  includePrivateExplicitly?: boolean;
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
  const publicWithCache = await markCache(publicNested.flat(), params.settings.torBoxApiKey);

  const hasCachedPublicFrench = publicWithCache.some(
    (s) => s.audio.isFrenchAudio && s.isCachedOnTorBox,
  );

  const privateAvailable =
    (params.settings.c411Enabled && Boolean(params.settings.c411ApiKey.trim())) ||
    (params.settings.tr4kerEnabled && Boolean(params.settings.tr4kerApiKey.trim()));

  const shouldQueryPrivate =
    privateAvailable &&
    (Boolean(params.includePrivateExplicitly) ||
      !params.settings.privateTrackersFallbackOnly ||
      !hasCachedPublicFrench);

  let privateWithCache: StreamSource[] = [];
  if (shouldQueryPrivate) {
    const jobs: Promise<StreamSource[]>[] = [];
    if (params.settings.c411Enabled && params.settings.c411ApiKey.trim()) {
      jobs.push(
        searchTorznab({
          baseUrl: params.settings.c411BaseUrl,
          apiKey: params.settings.c411ApiKey,
          provider: 'C411_PRIVATE',
          providerBadge: 'C411 (Privé)',
          title: params.detail.item.title,
          originalTitle: params.detail.item.originalTitle,
          tmdbId: params.detail.item.id,
          imdbId: params.detail.imdbId,
          mediaType: params.detail.item.mediaType,
          season: params.season,
          episode: params.episode,
        }),
      );
    }
    if (params.settings.tr4kerEnabled && params.settings.tr4kerApiKey.trim()) {
      jobs.push(
        searchTorznab({
          baseUrl: params.settings.tr4kerBaseUrl,
          apiKey: params.settings.tr4kerApiKey,
          provider: 'TR4KER_PRIVATE',
          providerBadge: 'Tr4ker (Privé)',
          title: params.detail.item.title,
          originalTitle: params.detail.item.originalTitle,
          tmdbId: params.detail.item.id,
          imdbId: params.detail.imdbId,
          mediaType: params.detail.item.mediaType,
          season: params.season,
          episode: params.episode,
        }),
      );
    }
    privateWithCache = await markCache((await Promise.all(jobs)).flat(), params.settings.torBoxApiKey);
  }

  const combined = [...publicWithCache, ...privateWithCache];
  const ranked = rankAndFilterStreams(
    combined,
    params.detail.runtimeMinutes,
    networkProfile,
    params.settings,
    params.filterMode,
    params.selectedProviders,
  );

  return {
    allRawSources: combined,
    rankedSources: ranked,
    networkProfile,
    privateTrackersQueried: shouldQueryPrivate,
    privateTrackersAvailable: privateAvailable,
    usedAutomaticPrivateFallback:
      shouldQueryPrivate &&
      !params.includePrivateExplicitly &&
      params.settings.privateTrackersFallbackOnly,
    torrentioCount: combined.filter((s) => s.provider === 'TORRENTIO').length,
    addonCount: combined.filter((s) => s.provider === 'STREMIO_ADDON').length,
    c411Count: combined.filter((s) => s.provider === 'C411_PRIVATE').length,
    tr4kerCount: combined.filter((s) => s.provider === 'TR4KER_PRIVATE').length,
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

  const apiKey = params.settings.torBoxApiKey.trim();
  if (!apiKey) {
    throw new Error('Configurez votre clé API TorBox dans Réglages pour lancer la lecture.');
  }

  const seedMode: 1 | 2 = params.source.isPrivateTracker ? 2 : 1;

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

  let torrentId: number;
  if (existingId != null) {
    torrentId = existingId;
  } else if (
    params.source.isPrivateTracker &&
    params.source.torrentFileUrl &&
    !params.source.isCachedOnTorBox
  ) {
    const trackerKey =
      params.source.provider === 'C411_PRIVATE'
        ? params.settings.c411ApiKey
        : params.settings.tr4kerApiKey;
    const bytes = await downloadTorznabTorrentBytes(params.source.torrentFileUrl, trackerKey);
    torrentId = await createTorBoxFromBytes(
      apiKey,
      bytes,
      `${params.source.fileName || 'release'}.torrent`,
      2,
    );
  } else {
    const magnet =
      params.source.magnetUrl ||
      (params.source.infoHash ? `magnet:?xt=urn:btih:${params.source.infoHash}` : null);
    if (!magnet) throw new Error('Source invalide : aucun magnet ou hash disponible.');
    torrentId = await createTorBoxMagnet(apiKey, magnet, seedMode);
  }

  const resolved = await resolveStreamUrlForTorBoxTorrent(
    apiKey,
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
    source: params.source,
  };
}
