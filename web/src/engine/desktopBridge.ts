export interface DesktopCapabilities {
  hasBundledMpv: boolean;
  hasVlc: boolean;
  mpvPath: string | null;
  vlcPath: string | null;
  platform: string;
}

export interface DesktopPlayRequest {
  url: string;
  title: string;
  subtitle?: string | null;
  startSeconds?: number;
  nextEpisodeLabel?: string | null;
  voiceBoost?: boolean;
}

export type DesktopMpvEvent =
  | { type: 'started'; title: string }
  | { type: 'progress'; positionSec: number; durationSec: number }
  | { type: 'ended'; reason: string }
  | { type: 'closed' }
  | { type: 'next-requested' }
  | { type: 'error'; message: string };

export interface DesktopActionResult {
  ok: boolean;
  error?: string;
}

export interface GemioDesktopBridge {
  isDesktop: true;
  platform: string;
  appVersion: string;
  getCapabilities: () => Promise<DesktopCapabilities>;
  playWithMpv: (req: DesktopPlayRequest) => Promise<DesktopActionResult>;
  loadNextInMpv: (req: DesktopPlayRequest) => Promise<DesktopActionResult>;
  stopMpv: () => Promise<DesktopActionResult>;
  playWithVlc: (req: { url: string; title: string }) => Promise<DesktopActionResult>;
  downloadAndInstallUpdate?: (req: { url: string; fileName: string }) => Promise<DesktopActionResult>;
  onUpdateProgress?: (listener: (payload: { percent: number }) => void) => () => void;
  onMpvEvent: (listener: (event: DesktopMpvEvent) => void) => () => void;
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
