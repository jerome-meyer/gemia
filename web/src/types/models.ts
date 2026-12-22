export type MediaType = 'MOVIE' | 'TV' | 'ANIME';

export type TasteGenre =
  | 'ACTION'
  | 'THRILLER'
  | 'SCIFI'
  | 'COMEDY'
  | 'DRAMA'
  | 'FANTASY'
  | 'CRIME'
  | 'HORROR'
  | 'ROMANCE'
  | 'DOCUMENTARY'
  | 'ANIMATION_FAMILY'
  | 'MYSTERY'
  | 'WAR_HISTORY';

export interface TastePreferences {
  hiddenCategories: MediaType[];
  preferredCategories: MediaType[];
  hiddenGenres: TasteGenre[];
  preferredGenres: TasteGenre[];
}

export type DebridProvider = 'torbox' | 'alldebrid';

export interface MediaItem {
  id: number;
  mediaType: MediaType;
  title: string;
  originalTitle: string;
  overview: string;
  posterPath: string | null;
  backdropPath: string | null;
  releaseYear: string | null;
  releaseDate?: string | null;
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

export interface TrailerVideo {
  youtubeKey: string;
  name: string;
  language: string | null;
  official: boolean;
  isSeasonSpecific: boolean;
  seasonNumber: number | null;
}

export interface EpisodeItem {
  seasonNumber: number;
  episodeNumber: number;
  name: string;
  overview: string;
  stillPath: string | null;
  airDate: string | null;
  runtimeMinutes: number | null;
  absoluteEpisodeNumber?: number | null;
  tmdbSeasonNumber?: number;
  tmdbEpisodeNumber?: number;
}

export function formatEpisodeCode(ep: Pick<EpisodeItem, 'seasonNumber' | 'episodeNumber' | 'absoluteEpisodeNumber'>): string {
  const base = `S${String(ep.seasonNumber).padStart(2, '0')}E${String(ep.episodeNumber).padStart(2, '0')}`;
  if (ep.absoluteEpisodeNumber != null && ep.absoluteEpisodeNumber !== ep.episodeNumber) {
    return `${base} · Ép. ${ep.absoluteEpisodeNumber}`;
  }
  return base;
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
  directStreamUrl: string | null;
  fileIdx: number | null;
  resolvedSeason?: number | null;
  resolvedEpisode?: number | null;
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
  isCachedOnDebrid: boolean;
  isCachedOnTorBox?: boolean;
  isCachedOnAllDebrid?: boolean;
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
  debridProvider: DebridProvider;
  torBoxApiKey: string;
  allDebridApiKey: string;
  tmdbApiKey: string;
  traktClientId: string;
  traktClientSecret: string;
  traktAccessToken: string;
  traktRefreshToken: string;
  traktUsername: string;
  playerChoice: WebPlayerChoice;
  voiceBoostEnabled: boolean;
  autoQualityByNetwork: boolean;
  requireFrOrEnSub: boolean;
  minResolution: number;
  corsProxyUrl: string;
  tastePreferences: TastePreferences;
  hasCompletedTasteOnboarding: boolean;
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
  isPremium: boolean;
  isTrial: boolean;
  premiumUntil: number | null;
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
}

export interface DebridTorrent {
  id: number;
  hash: string;
  name: string;
  sizeBytes: number;
  progress: number;
  downloadState: string;
  ready: boolean;
  provider: DebridProvider;
}

export interface ResolvedPlayback {
  streamUrl: string;
  title: string;
  subtitle: string | null;
  torrentId?: number;
  fileId?: number;
  infoHash?: string | null;
  isFromCache: boolean;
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

export function tmdbStill(path: string | null): string | null {
  if (!path) return null;
  if (path.startsWith('http') || path.startsWith('data:')) return path;
  return `https://image.tmdb.org/t/p/w500${path}`;
}

export function formatRemainingTime(positionSec: number, durationSec: number): string | null {
  if (!Number.isFinite(durationSec) || durationSec <= 0) return null;
  const remainingSec = Math.max(0, Math.round(durationSec - positionSec));
  if (remainingSec < 60) return 'Moins d’1 min restante';
  const totalMin = Math.round(remainingSec / 60);
  if (totalMin < 60) return `${totalMin} min restantes`;
  const hours = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  return mins > 0 ? `${hours}h${String(mins).padStart(2, '0')} restantes` : `${hours}h restantes`;
}

export function mediaTypeLabel(type: MediaType): string {
  if (type === 'MOVIE') return 'Film';
  if (type === 'ANIME') return 'Animé';
  return 'Série';
}

export function debridProviderLabel(provider: DebridProvider): string {
  return provider === 'alldebrid' ? 'AllDebrid' : 'TorBox';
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
