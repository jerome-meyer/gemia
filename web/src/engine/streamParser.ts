import type {
  AudioTrackInfo,
  SourceProvider,
  StreamSource,
  SubtitleTrackInfo,
} from '../types/models.ts';

const sizeRegex = /(\d+(?:[.,]\d+)?)\s*(GiB|GB|Go|MiB|MB|Mo|TiB|TB|To)\b/i;
const seedersRegex = /(?:👤|👥|S:|Seeds?:?)\s*(\d+)/i;

const vffRegex = /\b(VFF|TRUEFRENCH|TRUE\.?FRENCH|VF2|VFI)\b/i;
const vfqRegex = /\b(VFQ|QUEBEC|CANADIAN\s*FRENCH)\b/i;
const multiRegex =
  /(?:^|(?<=[^A-Za-z0-9]))(?:MULTI[\s.\-_]?AUDIO|MULTIDUB|MULTI(?![\s.\-_]*SUBS?(?:$|[^A-Za-z0-9])))(?:$|(?=[^A-Za-z0-9]))/i;
const multiAudioExplicitRegex =
  /(?:^|(?<=[^A-Za-z0-9]))(?:MULTI[\s.\-_]?AUDIO|MULTIDUB)(?:$|(?=[^A-Za-z0-9]))/i;
const mixedCaseMultiRegex =
  /(?:^|(?<=[^A-Za-z0-9]))MULTi(?![\s.\-_]*Subs?)(?:$|(?=[^A-Za-z0-9]))/;
const frenchAudioRegex = /\b(FRENCH|FRANCAIS|FRANÇAIS|VF|VOF|AD\.?FR)\b/i;
const englishAudioRegex = /\b(ENGLISH|ENG|VOA|VO)\b/i;
const japaneseAudioRegex = /\b(JAPANESE|JAP|JPN)\b/i;

const multiAudioFrFlagRegex = /Multi\s*Audio[^\n]*🇫🇷/i;
const multiSubsFrFlagRegex = /(?:Multi|Multiple)\s*Subs?\s*\/[^\n]*🇫🇷/i;
const multiSubsEnFlagRegex = /(?:Multi|Multiple)\s*Subs?\s*\/[^\n]*(?:🇬🇧|🇺🇸)/i;
const dualAudioMultiFlagsWithEnRegex =
  /Dual\s*Audio\s*\/\s*(?:🇬🇧|🇺🇸)(?:\s*\/\s*[^\n/]+){2,}/i;

const vostfrRegex = /\b(VOSTFR|SUBFRENCH|SUB\.?FR|FRENCH[\s.\-_]?SUBS?|STFR|VFSTFR)\b/i;
const vostaRegex =
  /\b(VOSTA|ENG[\s.\-_]?SUBS?|EN[\s.\-_]?SUBS?|ENGLISH[\s.\-_]?SUBS?|SUBENG|MULTISUB|MULTI[\s.\-_]?SUBS?|MULTIPLE[\s.\-_]?SUBS?|MSUBS?)\b/i;
const multiSubRegex = /\b(MULTISUB|MULTI[\s.\-_]?SUBS?|MULTIPLE[\s.\-_]?SUBS?|MSUBS?|SUBS)\b/i;

const res2160Regex = /\b(2160p|4K|UHD)\b/i;
const res1080Regex = /\b(1080p|1080i|FHD)\b/i;
const res720Regex = /\b720p\b|(?<!DTS[\s.\-_])\bHD\b/i;
const res480Regex = /\b(480p|576p|DVDRip|BDRip|SD)\b/i;
const camRegex =
  /\b(CAM|CAMRIP|HDCAM|HDCAMRIP|TS|HDTS|TSRIP|TELESYNC|TC|TELECINE|WORKPRINT|SCREENER|SCR|DVDSCR|PREDVD|PRE[\s.\-_]?DVD|KORSUB|HC[\s.\-_]?HDRIP)\b/i;

const dvRegex = /\b(DoVi|DV|Dolby[\s.\-_]?Vision)\b/i;
const hdr10PlusRegex = /\bHDR10(?:\+|Plus\b)/i;
const hdrRegex = /\b(HDR10|HDR)\b/i;
const hevcRegex = /\b(HEVC|H\.?265|x265)\b/i;
const av1Regex = /\b(AV1)\b/i;
const x264Regex = /\b(AVC|H\.?264|x264)\b/i;

const audioCodecRegex =
  /\b(Atmos|TrueHD|DTS[\s.\-_]?HD[\s.\-_]?MA|DTS[\s.\-_]?X|DTS|EAC3|E-AC-3|DDP5\.1|DDP|DD\+|AC3|DD5\.1|FLAC|AAC|Opus)(?!\w)/i;
const releaseTypeRegex = /\b(REMUX|BluRay|Blu-Ray|BDRemux|WEB-DL|WEBDL|WEBRip|HDTV|DVDRip)\b/i;

export function parseResolution(text: string): number {
  if (camRegex.test(text)) return 0;
  if (res2160Regex.test(text)) return 2160;
  if (res1080Regex.test(text)) return 1080;
  if (res720Regex.test(text)) return 720;
  if (res480Regex.test(text)) return 480;
  return 0;
}

export function resolutionLabel(res: number): string {
  if (res >= 2160) return '4K';
  if (res >= 1080) return '1080p';
  if (res >= 720) return '720p';
  if (res >= 480) return '480p';
  return 'SD';
}

export function parseSizeBytes(text: string): number {
  const m = sizeRegex.exec(text);
  if (!m) return 0;
  const num = Number.parseFloat(m[1].replace(',', '.'));
  if (!Number.isFinite(num)) return 0;
  const unit = m[2].toUpperCase();
  if (unit === 'TIB' || unit === 'TB' || unit === 'TO') return Math.round(num * 1_099_511_627_776);
  if (unit === 'GB' || unit === 'GO' || unit === 'GIB') return Math.round(num * 1_073_741_824);
  if (unit === 'MB' || unit === 'MO' || unit === 'MIB') return Math.round(num * 1_048_576);
  return Math.round(num);
}

export function formatBytes(bytes: number): string {
  if (bytes <= 0) return '';
  if (bytes >= 1_073_741_824) return `${(bytes / 1_073_741_824).toFixed(2)} Go`;
  return `${Math.max(1, Math.round(bytes / 1_048_576))} Mo`;
}

export function parseAudio(text: string, isAnime = false): AudioTrackInfo {
  const codec = audioCodecRegex.exec(text)?.[1]?.toUpperCase() ?? null;
  const hasFrFlag = text.includes('🇫🇷');
  const hasEnFlag = text.includes('🇬🇧') || text.includes('🇺🇸');
  const hasJpFlag = text.includes('🇯🇵');
  const isVostfr = vostfrRegex.test(text);
  const isMulti = multiRegex.test(text);

  const isFrFlagFromSubsOnly =
    hasFrFlag &&
    !multiAudioFrFlagRegex.test(text) &&
    (multiSubsFrFlagRegex.test(text) || dualAudioMultiFlagsWithEnRegex.test(text));
  const hasFrAudioFlag = hasFrFlag && !isFrFlagFromSubsOnly;

  const isEnFlagFromSubsOnly =
    hasEnFlag && !dualAudioMultiFlagsWithEnRegex.test(text) && multiSubsEnFlagRegex.test(text);
  const hasEnAudioFlag = hasEnFlag && !isEnFlagFromSubsOnly;

  if (vffRegex.test(text)) {
    const flags = ['🇫🇷'];
    if (isMulti && isAnime) flags.push('🇯🇵');
    else if (isMulti) flags.push('🇬🇧');
    return {
      variant: 'VFF',
      priority: 100,
      flags,
      label: isMulti ? 'MULTI · VFF' : 'VFF (TrueFrench)',
      codec,
      isFrenchAudio: true,
    };
  }
  if (vfqRegex.test(text)) {
    return {
      variant: 'VFQ',
      priority: 80,
      flags: ['🇨🇦'],
      label: isMulti ? 'MULTI · VFQ' : 'VFQ',
      codec,
      isFrenchAudio: true,
    };
  }
  if (
    isMulti &&
    (hasFrAudioFlag ||
      frenchAudioRegex.test(text) ||
      !hasEnAudioFlag ||
      multiAudioExplicitRegex.test(text) ||
      mixedCaseMultiRegex.test(text))
  ) {
    return {
      variant: 'VF_MULTI',
      priority: 92,
      flags: isAnime || hasJpFlag ? ['🇫🇷', '🇯🇵'] : ['🇫🇷', '🇬🇧'],
      label: 'MULTI (VF + VO)',
      codec,
      isFrenchAudio: true,
    };
  }
  if (!isVostfr && (frenchAudioRegex.test(text) || hasFrAudioFlag)) {
    return {
      variant: 'VF',
      priority: 88,
      flags: ['🇫🇷'],
      label: 'VF',
      codec,
      isFrenchAudio: true,
    };
  }
  if (
    isAnime &&
    (hasJpFlag ||
      japaneseAudioRegex.test(text) ||
      isVostfr ||
      isFrFlagFromSubsOnly ||
      multiSubRegex.test(text))
  ) {
    return {
      variant: 'VO_JP',
      priority: 50,
      flags: ['🇯🇵'],
      label: 'VO Japonaise',
      codec,
      isFrenchAudio: false,
    };
  }
  if (hasEnAudioFlag || englishAudioRegex.test(text)) {
    return {
      variant: 'VO_EN',
      priority: 48,
      flags: ['🇬🇧'],
      label: 'VO Anglaise',
      codec,
      isFrenchAudio: false,
    };
  }
  if (isVostfr) {
    return {
      variant: 'VO_OTHER',
      priority: 40,
      flags: [],
      label: 'VO',
      codec,
      isFrenchAudio: false,
    };
  }
  return {
    variant: 'UNKNOWN',
    priority: 10,
    flags: [],
    label: 'Non précisé',
    codec,
    isFrenchAudio: false,
  };
}

export function parseSubtitles(text: string, audio: AudioTrackInfo): SubtitleTrackInfo {
  const hasVostfr = vostfrRegex.test(text);
  const hasVosta = vostaRegex.test(text);
  const hasMultiSub = multiSubRegex.test(text);
  const hasMultiAudio = multiRegex.test(text);
  const hasFrFlag = text.includes('🇫🇷');
  const hasEnFlag = text.includes('🇬🇧') || text.includes('🇺🇸');

  const hasFrench =
    hasVostfr ||
    hasMultiSub ||
    (hasMultiAudio && audio.isFrenchAudio) ||
    (audio.variant === 'VO_JP' && hasFrFlag);
  const hasEnglish =
    hasVosta ||
    hasMultiSub ||
    (hasMultiAudio && hasEnFlag) ||
    (audio.variant === 'VO_EN' && /sub/i.test(text));

  const flags: string[] = [];
  if (hasFrench) flags.push('🇫🇷');
  if (hasEnglish) flags.push('🇬🇧');

  let label = 'Non précisé';
  if (hasFrench && hasEnglish) label = 'FR + EN';
  else if (hasVostfr) label = 'FR (VOSTFR)';
  else if (hasFrench) label = 'FR';
  else if (hasVosta && hasMultiSub) label = 'MULTI (EN)';
  else if (hasEnglish) label = 'EN (VOSTA)';
  else if (audio.isFrenchAudio) label = 'Non précisé (Audio FR)';

  return {
    flags,
    label,
    hasFrench,
    hasEnglish,
    isKnown: hasFrench || hasEnglish,
  };
}

export function extractInfoHashFromMagnet(magnet: string | null | undefined): string | null {
  if (!magnet) return null;
  const m = /btih:([a-fA-F0-9]{40}|[A-Z2-7]{32})/i.exec(magnet);
  return m ? m[1].toLowerCase() : null;
}

export interface ParseStreamParams {
  id: string;
  rawTitle: string;
  addonName?: string;
  fileName?: string | null;
  provider: SourceProvider;
  providerBadge: string;
  infoHash?: string | null;
  magnetUrl?: string | null;
  directStreamUrl?: string | null;
  fileIdx?: number | null;
  resolvedSeason?: number | null;
  resolvedEpisode?: number | null;
  explicitSizeBytes?: number;
  explicitSeeders?: number;
  isAnime?: boolean;
}

export function parseStream(params: ParseStreamParams): StreamSource {
  const combined = [params.addonName ?? '', params.rawTitle, params.fileName ?? ''].join(' ');
  const resolution = parseResolution(combined);
  const sizeBytes =
    params.explicitSizeBytes && params.explicitSizeBytes > 0
      ? params.explicitSizeBytes
      : parseSizeBytes(combined);
  const seeders =
    params.explicitSeeders && params.explicitSeeders > 0
      ? params.explicitSeeders
      : Number.parseInt(seedersRegex.exec(combined)?.[1] ?? '0', 10) || 0;

  const audio = parseAudio(combined, params.isAnime ?? false);
  const subtitles = parseSubtitles(combined, audio);

  let hdrTag: string | null = null;
  if (dvRegex.test(combined) && hdrRegex.test(combined)) hdrTag = 'DV / HDR';
  else if (dvRegex.test(combined)) hdrTag = 'Dolby Vision';
  else if (hdr10PlusRegex.test(combined)) hdrTag = 'HDR10+';
  else if (hdrRegex.test(combined)) hdrTag = 'HDR10';

  let videoCodec: string | null = null;
  if (av1Regex.test(combined)) videoCodec = 'AV1';
  else if (hevcRegex.test(combined)) videoCodec = 'HEVC';
  else if (x264Regex.test(combined)) videoCodec = 'x264';

  const sourceReleaseType =
    releaseTypeRegex.exec(combined)?.[1]?.toUpperCase().replace('BLU-RAY', 'BLURAY') ?? null;

  return {
    id: params.id,
    rawTitle: params.rawTitle.trim(),
    fileName: params.fileName?.trim() ?? null,
    provider: params.provider,
    providerBadge: params.providerBadge,
    canDownloadOffline: true,
    infoHash: params.infoHash?.toLowerCase().trim() ?? null,
    magnetUrl: params.magnetUrl ?? null,
    directStreamUrl: params.directStreamUrl ?? null,
    fileIdx: params.fileIdx ?? null,
    resolvedSeason: params.resolvedSeason ?? null,
    resolvedEpisode: params.resolvedEpisode ?? null,
    resolution,
    resolutionLabel: resolutionLabel(resolution),
    hdrTag,
    videoCodec,
    sourceReleaseType,
    sizeBytes,
    formattedSize: formatBytes(sizeBytes),
    seeders,
    audio,
    subtitles,
    isCachedOnDebrid: false,
    isRecommendedForNetwork: false,
    estimatedBitrateMbps: null,
    score: 0,
  };
}
