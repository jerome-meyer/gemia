export type MediaType = 'MOVIE' | 'TV' | 'ANIME';

export type DebridProvider = 'TORBOX' | 'ALLDEBRID';

export interface MediaItem {
  id: number;
  mediaType: MediaType;
  title: string;
  originalTitle: string;
  overview: string;
  posterPath: string | null;
  backdropPath: string | null;
  releaseYear: string | null;
  voteAverage: number;
  genreIds: number[];
  originalLanguage: string | null;
}

export interface SeasonSummary {
  seasonNumber: number;
  name: string;
  episodeCount: number;
  posterPath: string | null;
}

export interface EpisodeItem {
  seasonNumber: number;
  episodeNumber: number;
  name: string;
  overview: string;
  stillPath: string | null;
  airDate: string | null;
  runtimeMinutes: number | null;
}

export interface MediaDetail {
  item: MediaItem;
  imdbId: string | null;
  runtimeMinutes: number | null;
  genres: string[];
  tagline: string | null;
  status: string | null;
  seasons: SeasonSummary[];
}

export type SourceProvider = 'TORRENTIO' | 'STREMIO_ADDON';

export type ProviderFilter = 'TORRENTIO' | 'STREMIO_ADDON';

export type StreamFilterMode =
  | 'ALL_ELIGIBLE'
  | 'FRENCH_AUDIO_ONLY'
  | 'VOSTFR_ONLY'
  | 'CACHED_ONLY'
  | 'SHOW_EVERYTHING';

export type AudioVariant =
  | 'VFF'
  | 'VF_MULTI'
  | 'VF'
  | 'VFQ'
  | 'VO_JP'
  | 'VO_EN'
  | 'VO_OTHER'
  | 'UNKNOWN';

export interface AudioTrackInfo {
  variant: AudioVariant;
  priority: number;
  flags: string[];
  label: string;
  codec: string | null;
  isFrenchAudio: boolean;
}

export interface SubtitleTrackInfo {
  flags: string[];
  label: string;
  hasFrench: boolean;
  hasEnglish: boolean;
  isKnown: boolean;
}

export interface StreamSource {
  id: string;
  rawTitle: string;
  fileName: string | null;
  provider: SourceProvider;
  providerBadge: string;
  canDownloadOffline: boolean;
  infoHash: string | null;
  magnetUrl: string | null;
  torrentFileUrl: string | null;
  directStreamUrl: string | null;
  fileIdx: number | null;
  resolution: number;
  resolutionLabel: string;
  hdrTag: string | null;
  videoCodec: string | null;
  sourceReleaseType: string | null;
  sizeBytes: number;
  formattedSize: string;
  seeders: number;
  audio: AudioTrackInfo;
  subtitles: SubtitleTrackInfo;
  isCachedOnTorBox: boolean;
  isCachedOnAllDebrid: boolean;
  isRecommendedForNetwork: boolean;
  estimatedBitrateMbps: number | null;
  score: number;
}

export type WebPlayerChoice = 'default' | 'vlc' | 'outplayer' | 'infuse' | 'ask';

export interface StremioAddonConfig {
  baseUrl: string;
  name: string;
  description: string;
  enabled: boolean;
  isBuiltIn: boolean;
}

export interface AppSettings {
  torBoxApiKey: string;
  allDebridApiKey: string;
  preferredDebrid: DebridProvider;
  tmdbApiKey: string;
  traktClientId: string;
  traktClientSecret: string;
  traktAccessToken: string;
  traktRefreshToken: string;
  traktUsername: string;
  playerChoice: WebPlayerChoice;
  autoQualityByNetwork: boolean;
  requireFrOrEnSub: boolean;
  minResolution: number;
}

export interface WatchProgressEntry {
  key: string;
  tmdbId: number;
  imdbId: string | null;
  mediaType: MediaType;
  title: string;
  subtitle: string | null;
  posterPath: string | null;
  backdropPath: string | null;
  season: number | null;
  episode: number | null;
  positionSec: number;
  durationSec: number;
  updatedAt: number;
}

export interface TorBoxUser {
  email: string;
  planName: string;
  totalDownloadedBytes: number;
  isSubscribed: boolean;
}

export interface AllDebridUser {
  username: string;
  email: string;
  planName: string;
  isPremium: boolean;
  fidelityPoints: number;
}

export interface TorBoxFile {
  id: number;
  name: string;
  shortName: string;
  sizeBytes: number;
}

export interface TorBoxTorrent {
  id: number;
  hash: string;
  name: string;
  sizeBytes: number;
  progress: number;
  downloadState: string;
  cached: boolean;
  active: boolean;
  files: TorBoxFile[];
  debridProvider?: DebridProvider;
}

export interface ResolvedPlayback {
  streamUrl: string;
  title: string;
  subtitle: string | null;
  torrentId?: number;
  fileId?: number;
  infoHash?: string | null;
  isFromCache: boolean;
  debridProvider?: DebridProvider;
  source: StreamSource;
}

export interface NetworkProfile {
  label: string;
  estimatedMbps: number;
  recommendedMaxRes: number;
  recommendedMaxBitrateMbps: number;
}

export function tmdbPoster(path: string | null): string | null {
  if (!path) return null;
  if (path.startsWith('http') || path.startsWith('data:')) return path;
  return `https://image.tmdb.org/t/p/w500${path}`;
}

export function tmdbBackdrop(path: string | null): string | null {
  if (!path) return null;
  if (path.startsWith('http') || path.startsWith('data:')) return path;
  return `https://image.tmdb.org/t/p/w1280${path}`;
}

export function mediaTypeLabel(type: MediaType): string {
  if (type === 'MOVIE') return 'Film';
  if (type === 'ANIME') return 'Animé';
  return 'Série';
}

export function formatAudio(audio: AudioTrackInfo): string {
  if (audio.variant === 'UNKNOWN' && audio.flags.length === 0) {
    return audio.codec ? `Non précisé (${audio.codec})` : 'Non précisé';
  }
  const flagPart = audio.flags.length > 0 ? `${audio.flags.join(' ')} ` : '';
  const codecPart = audio.codec ? ` · ${audio.codec}` : '';
  return `${flagPart}${audio.label}${codecPart}`;
}

export function formatSubtitles(sub: SubtitleTrackInfo): string {
  if (!sub.isKnown && sub.flags.length === 0) return 'Non précisé';
  const flagPart = sub.flags.length > 0 ? `${sub.flags.join(' ')} ` : '';
  return `${flagPart}${sub.label}`.trim();
}
