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
  resolveNextEpisodeInSameAllDebridPack,
  resolveStreamUrlForAllDebridMagnet,
  uploadAllDebridMagnet,
} from './alldebrid.ts';
import { fetchStremioStreams } from './stremio.ts';
import {
  checkTorBoxCached,
  createTorBoxMagnet,
  getMyTorBoxTorrents,
  resolveNextEpisodeInSameTorBoxPack,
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

export interface NextEpisodeTarget {
  season: number;
  episode: number;
  code: string;
}

export function computeNextEpisodeTarget(
  detail: MediaDetail | null,
  currentSeason: number | null,
  currentEpisode: number | null,
): NextEpisodeTarget | null {
  if (!detail || detail.item.mediaType === 'MOVIE' || currentSeason == null || currentEpisode == null) {
    return null;
  }
  const seasons = detail.seasons.filter((s) => s.seasonNumber > 0 && s.episodeCount > 0);
  if (seasons.length === 0) return null;

  const curSeasonObj = seasons.find((s) => s.seasonNumber === currentSeason);
  if (curSeasonObj && currentEpisode < curSeasonObj.episodeCount) {
    const ep = currentEpisode + 1;
    return {
      season: currentSeason,
      episode: ep,
      code: `S${String(currentSeason).padStart(2, '0')}E${String(ep).padStart(2, '0')}`,
    };
  }

  const nextSeasonObj = seasons
    .filter((s) => s.seasonNumber > currentSeason)
    .sort((a, b) => a.seasonNumber - b.seasonNumber)[0];
  if (nextSeasonObj) {
    return {
      season: nextSeasonObj.seasonNumber,
      episode: 1,
      code: `S${String(nextSeasonObj.seasonNumber).padStart(2, '0')}E01`,
    };
  }
  return null;
}

function extractReleaseSignature(source: StreamSource): string | null {
  const sample = (source.fileName || source.rawTitle.split('\n')[0] || '').trim();
  const bracketGroup = /^\[([^\]]{2,24})\]/.exec(sample)?.[1]?.trim().toLowerCase();
  if (bracketGroup) return bracketGroup;
  const dashGroup = /-([A-Za-z0-9]{2,18})(?:\.[a-z0-9]{2,4})?$/.exec(sample)?.[1]?.toLowerCase();
  if (dashGroup) return dashGroup;
  return null;
}

export function pickBestSameProviderSource(
  candidates: StreamSource[],
  currentSource: StreamSource,
): StreamSource | null {
  const targetBadge = currentSource.providerBadge.trim().toLowerCase();
  const sameProvider = candidates.filter(
    (c) =>
      c.provider === currentSource.provider &&
      (!targetBadge || c.providerBadge.trim().toLowerCase() === targetBadge),
  );
  if (sameProvider.length === 0) return null;

  const currentSig = extractReleaseSignature(currentSource);
  const scored = sameProvider.map((cand) => {
    let score = cand.score;
    if (cand.isCachedOnDebrid) score += 900;
    const candSig = extractReleaseSignature(cand);
    if (currentSig && candSig && currentSig === candSig) score += 700;
    if (cand.audio.isFrenchAudio === currentSource.audio.isFrenchAudio) score += 320;
    if (cand.audio.variant === currentSource.audio.variant) score += 180;
    if (cand.resolution === currentSource.resolution) score += 160;
    if (cand.subtitles.hasFrench === currentSource.subtitles.hasFrench) score += 100;
    return { cand, score };
  });
  scored.sort((a, b) => b.score - a.score);
  return scored[0]?.cand ?? null;
}

/**
 * Résout automatiquement l'épisode suivant en conservant le même fournisseur :
 * 1) Vérifie d'abord si le torrent/pack déjà ouvert sur TorBox ou AllDebrid contient l'épisode suivant (instantané).
 * 2) Sinon cherche les sources de l'épisode suivant et prend la meilleure du même fournisseur / même team.
 * 3) Retourne null si aucun flux du même fournisseur n'est disponible (l'utilisateur choisit alors manuellement).
 */
export async function resolveNextEpisodeSameProvider(params: {
  detail: MediaDetail;
  currentPlayback: ResolvedPlayback;
  nextSeason: number;
  nextEpisode: number;
  settings: AppSettings;
  addons: StremioAddonConfig[];
}): Promise<ResolvedPlayback | null> {
  const { detail, currentPlayback, nextSeason, nextEpisode, settings, addons } = params;
  const epCode = `S${String(nextSeason).padStart(2, '0')}E${String(nextEpisode).padStart(2, '0')}`;
  const subtitle = `${epCode} · ${currentPlayback.source.resolutionLabel}`;
  const tbKey = settings.torBoxApiKey.trim();
  const adKey = settings.allDebridApiKey.trim();

  // 1. Même pack / torrent déjà présent dans le cloud (TorBox ou AllDebrid)
  if (currentPlayback.torrentId != null) {
    if (currentPlayback.fileId != null && tbKey) {
      try {
        const packHit = await resolveNextEpisodeInSameTorBoxPack(
          tbKey,
          currentPlayback.torrentId,
          currentPlayback.fileId,
          nextSeason,
          nextEpisode,
        );
        if (packHit) {
          return {
            streamUrl: packHit.streamUrl,
            title: detail.item.title,
            subtitle,
            torrentId: packHit.torrentId,
            fileId: packHit.fileId,
            infoHash: currentPlayback.infoHash,
            isFromCache: true,
            source: currentPlayback.source,
          };
        }
      } catch {
        // Poursuit vers la recherche du même fournisseur
      }
    } else if (adKey) {
      try {
        const packHit = await resolveNextEpisodeInSameAllDebridPack(
          adKey,
          currentPlayback.torrentId,
          nextSeason,
          nextEpisode,
        );
        if (packHit) {
          return {
            streamUrl: packHit.streamUrl,
            title: detail.item.title,
            subtitle,
            torrentId: packHit.magnetId,
            infoHash: currentPlayback.infoHash,
            isFromCache: true,
            source: currentPlayback.source,
          };
        }
      } catch {
        // Poursuit vers la recherche du même fournisseur
      }
    }
  }

  // 2. Recherche sur l'épisode suivant en restreignant au même fournisseur
  const searchRes = await searchAllSources({
    detail,
    settings,
    addons,
    season: nextSeason,
    episode: nextEpisode,
    filterMode: 'ALL_ELIGIBLE',
  });

  const bestSame = pickBestSameProviderSource(
    searchRes.rankedSources.length > 0 ? searchRes.rankedSources : searchRes.allRawSources,
    currentPlayback.source,
  );
  if (!bestSame) return null;

  try {
    return await resolvePlaybackSource({
      source: bestSame,
      title: detail.item.title,
      subtitle: `${epCode} · ${bestSame.resolutionLabel}`,
      settings,
      season: nextSeason,
      episode: nextEpisode,
    });
  } catch {
    return null;
  }
}
