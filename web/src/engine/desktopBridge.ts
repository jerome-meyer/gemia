export interface DesktopCapabilities {
  hasBundledMpv: boolean;
  hasVlc: boolean;
  mpvPath: string | null;
  vlcPath: string | null;
  platform: string;
}

export interface DesktopMediaTrack {
  id: number;
  type: 'audio' | 'sub';
  title: string | null;
  lang: string | null;
  codec: string | null;
  channels: number | null;
  selected: boolean;
  isDefault: boolean;
  forced: boolean;
  external: boolean;
}

export interface DesktopHudSession {
  title: string;
  subtitle: string | null;
  sourceBadge: string | null;
  nextEpisodeLabel: string | null;
  voiceBoost: boolean;
  resolvingNextEpisode?: boolean;
  statusMessage?: string | null;
  errorMessage?: string | null;
  fullscreen?: boolean;
}

export interface DesktopMpvStateSnapshot {
  embedded?: boolean;
  voiceBoost?: boolean;
  positionSec?: number;
  durationSec?: number;
  bufferedAheadSec?: number;
  paused?: boolean;
  buffering?: boolean;
  volume?: number;
  muted?: boolean;
  speed?: number;
  eofReached?: boolean;
  activeAudioId?: number | null;
  activeSubtitleId?: number | null;
  subDelay?: number;
  subScale?: number;
  audioTracks?: DesktopMediaTrack[];
  subtitleTracks?: DesktopMediaTrack[];
}

export type DesktopMpvCommand =
  | { type: 'toggle-pause' }
  | { type: 'set-pause'; paused: boolean }
  | { type: 'seek'; seconds: number; mode: 'absolute' | 'relative' }
  | { type: 'set-volume'; volume: number }
  | { type: 'toggle-mute' }
  | { type: 'set-speed'; speed: number }
  | { type: 'set-audio-track'; id: number | 'no' }
  | { type: 'set-subtitle-track'; id: number | 'no' }
  | { type: 'set-subtitle-delay'; delta?: number; value?: number }
  | { type: 'set-subtitle-scale'; scale: number }
  | { type: 'set-voice-boost'; enabled: boolean };

export interface DesktopPlayRequest {
  url: string;
  title: string;
  subtitle?: string | null;
  sourceBadge?: string | null;
  startSeconds?: number;
  nextEpisodeLabel?: string | null;
  voiceBoost?: boolean;
}

export type DesktopMpvEvent =
  | { type: 'started'; title: string; embedded?: boolean; voiceBoost?: boolean }
  | { type: 'progress'; positionSec: number; durationSec: number; bufferedAheadSec?: number }
  | ({ type: 'state' } & Partial<DesktopMpvStateSnapshot>)
  | {
      type: 'tracks';
      audioTracks: DesktopMediaTrack[];
      subtitleTracks: DesktopMediaTrack[];
    }
  | { type: 'fullscreen-change'; fullscreen: boolean }
  | { type: 'ended'; reason: string }
  | { type: 'closed' }
  | { type: 'next-requested' }
  | { type: 'switch-vlc-requested' }
  | { type: 'error'; message: string };

export interface DesktopActionResult {
  ok: boolean;
  embedded?: boolean;
  fullscreen?: boolean;
  error?: string;
}

export interface DesktopHudBootstrap {
  session: DesktopHudSession | null;
  state: DesktopMpvStateSnapshot;
  fullscreen: boolean;
}

export interface GemioDesktopBridge {
  isDesktop: true;
  platform: string;
  appVersion: string;
  getCapabilities: () => Promise<DesktopCapabilities>;
  playWithMpv: (req: DesktopPlayRequest) => Promise<DesktopActionResult>;
  loadNextInMpv: (req: DesktopPlayRequest) => Promise<DesktopActionResult>;
  stopMpv: () => Promise<DesktopActionResult>;
  sendMpvCommand?: (cmd: DesktopMpvCommand) => Promise<DesktopActionResult>;
  getHudSession?: () => Promise<DesktopHudBootstrap>;
  syncHudSession?: (patch: Partial<DesktopHudSession>) => Promise<DesktopActionResult>;
  togglePlayerFullscreen?: () => Promise<DesktopActionResult>;
  setPlayerFullscreen?: (enabled: boolean) => Promise<DesktopActionResult>;
  requestNextEpisode?: () => Promise<DesktopActionResult>;
  requestSwitchToVlc?: () => Promise<DesktopActionResult>;
  playWithVlc: (req: { url: string; title: string }) => Promise<DesktopActionResult>;
  downloadAndInstallUpdate?: (req: { url: string; fileName: string }) => Promise<DesktopActionResult>;
  onUpdateProgress?: (listener: (payload: { percent: number }) => void) => () => void;
  onMpvEvent: (listener: (event: DesktopMpvEvent) => void) => () => void;
  onHudSession?: (listener: (session: DesktopHudSession | null) => void) => () => void;
}

declare global {
  interface Window {
    gemioDesktop?: GemioDesktopBridge;
  }
}

export function getDesktopBridge(): GemioDesktopBridge | null {
  if (typeof window === 'undefined') return null;
  return window.gemioDesktop?.isDesktop ? window.gemioDesktop : null;
}

export function isDesktopApp(): boolean {
  return Boolean(getDesktopBridge());
}
