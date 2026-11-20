import type {
  AppSettings,
  NetworkProfile,
  ProviderFilter,
  SourceProvider,
  StreamFilterMode,
  StreamSource,
} from '../types/models.ts';

export function detectNetworkProfile(): NetworkProfile {
  const nav = typeof navigator !== 'undefined' ? (navigator as Navigator & { connection?: { downlink?: number; effectiveType?: string } }) : undefined;
  const downlink = nav?.connection?.downlink;
  const eff = nav?.connection?.effectiveType;
  const estimatedMbps =
    typeof downlink === 'number' && downlink > 0
      ? Math.max(2, downlink * 4) // Chrome caps downlink at 10 Mbps
      : eff === '3g'
        ? 6
        : 55;
  const safeBitrate = Math.max(1.8, estimatedMbps * 0.65);
  const recommendedMaxRes =
    safeBitrate >= 22 ? 2160 : safeBitrate >= 7.5 ? 1080 : safeBitrate >= 3.2 ? 720 : 480;
  const resText = recommendedMaxRes >= 2160 ? '4K' : `${recommendedMaxRes}p`;
  return {
    label: `Connexion (~${Math.round(estimatedMbps)} Mbps · idéal ${resText})`,
    estimatedMbps,
    recommendedMaxRes,
    recommendedMaxBitrateMbps: safeBitrate,
  };
}

export function maxResultsForProviders(selected: ProviderFilter[]): number {
  return selected.length === 1 ? 10 : 15;
}

function matchesProviderFilter(filter: ProviderFilter, provider: SourceProvider): boolean {
  if (filter === 'TORRENTIO') return provider === 'TORRENTIO' || provider === 'STREMIO_ADDON';
  if (filter === 'C411') return provider === 'C411_PRIVATE';
  return provider === 'TR4KER_PRIVATE';
}

function estimateBitrate(res: number): number {
  if (res >= 2160) return 28;
  if (res >= 1080) return 10;
  if (res >= 720) return 4.5;
  if (res >= 480) return 2.0;
  return 3.0;
}

function matchesMinimumLanguage(source: StreamSource): boolean {
  return (
    source.audio.isFrenchAudio ||
    source.subtitles.hasFrench ||
    source.subtitles.hasEnglish ||
    (source.isPrivateTracker && source.audio.variant === 'UNKNOWN')
  );
}

export function rankAndFilterStreams(
  rawSources: StreamSource[],
  runtimeMinutes: number | null,
  networkProfile: NetworkProfile,
  settings: AppSettings,
  filterMode: StreamFilterMode = 'ALL_ELIGIBLE',
  selectedProviders: ProviderFilter[] = [],
): StreamSource[] {
  const durationSec = Math.max(15, runtimeMinutes ?? 105) * 60;

  // 1. Dédoublonnage par infoHash
  const byHash = new Map<string, StreamSource[]>();
  for (const s of rawSources) {
    const key = s.infoHash ?? s.id;
    const list = byHash.get(key) ?? [];
    list.push(s);
    byHash.set(key, list);
  }

  const deduped: StreamSource[] = [];
  for (const group of byHash.values()) {
    group.sort((a, b) => {
      if (a.isPrivateTracker !== b.isPrivateTracker) return a.isPrivateTracker ? 1 : -1;
      if (a.isCachedOnTorBox !== b.isCachedOnTorBox) return a.isCachedOnTorBox ? -1 : 1;
      if (a.audio.priority !== b.audio.priority) return b.audio.priority - a.audio.priority;
      return (b.subtitles.isKnown ? 1 : 0) - (a.subtitles.isKnown ? 1 : 0);
    });
    deduped.push(group[0]);
  }

  // 2. Calcul bitrate & score
  const scored = deduped.map((src) => {
    const bitrate =
      src.sizeBytes > 0 ? (src.sizeBytes * 8) / durationSec / 1_000_000 : estimateBitrate(src.resolution);
    const fitsNetwork = bitrate <= networkProfile.recommendedMaxBitrateMbps;

    let score = 0;
    score += !src.isPrivateTracker ? 250 : src.isCachedOnTorBox ? 210 : 50;
    if (src.isCachedOnTorBox) score += 300;

    if (src.audio.variant === 'VFF') score += 260;
    else if (src.audio.variant === 'VF_MULTI') score += 240;
    else if (src.audio.variant === 'VF') score += 230;
    else if (src.audio.variant === 'VFQ') score += 205;
    else if (src.subtitles.hasFrench) score += 175;
    else if (src.subtitles.hasEnglish) score += 130;
    else score += 20;

    if (src.resolution >= 2160) score += 140;
    else if (src.resolution >= 1080) score += 115;
    else if (src.resolution >= 720) score += 80;
    else if (src.resolution >= 480) score += 45;
    else score += 10;

    if (src.hdrTag) score += 12;
    if (src.videoCodec === 'HEVC' || src.videoCodec === 'AV1') score += 8;

    if (settings.autoQualityByNetwork) {
      score += fitsNetwork ? 95 : -70;
    }

    score += Math.floor(Math.min(100, src.seeders) / 5);

    return {
      ...src,
      estimatedBitrateMbps: bitrate,
      score,
    };
  });

  // 3. Filtrage provenance + langue/cache
  const filtered = scored.filter((src) => {
    const providerOk =
      selectedProviders.length === 0 ||
      selectedProviders.some((f) => matchesProviderFilter(f, src.provider));
    if (!providerOk) return false;

    const meetsMinRes = src.resolution === 0 || src.resolution >= settings.minResolution;
    switch (filterMode) {
      case 'SHOW_EVERYTHING':
        return true;
      case 'CACHED_ONLY':
        return src.isCachedOnTorBox && meetsMinRes;
      case 'FRENCH_AUDIO_ONLY':
        return src.audio.isFrenchAudio && meetsMinRes;
      case 'VOSTFR_ONLY':
        return src.subtitles.hasFrench && meetsMinRes;
      case 'ALL_ELIGIBLE':
        return meetsMinRes && (settings.requireFrOrEnSub ? matchesMinimumLanguage(src) : true);
    }
  });

  // 4. Tri décroissant + plafond strict (10 si 1 source, 15 sinon)
  const cap = maxResultsForProviders(selectedProviders);
  const top = filtered.sort((a, b) => b.score - a.score).slice(0, cap);

  if (!settings.autoQualityByNetwork || top.length === 0) return top;

  const bestRec =
    top.find(
      (s) =>
        (s.estimatedBitrateMbps ?? 10) <= networkProfile.recommendedMaxBitrateMbps &&
        s.resolution <= networkProfile.recommendedMaxRes &&
        (!s.isPrivateTracker || s.isCachedOnTorBox),
    )?.id ?? top[0].id;

  return top.map((s) => ({
    ...s,
    isRecommendedForNetwork: s.id === bestRec,
  }));
}
