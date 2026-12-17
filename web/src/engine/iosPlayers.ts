import type { WebPlayerChoice } from '../types/models.ts';
import { getDesktopBridge } from './desktopBridge.ts';

export type ClientPlatform = 'ios' | 'macos' | 'desktop';

export function detectClientPlatform(): ClientPlatform {
  if (typeof navigator === 'undefined') return 'desktop';
  const ua = navigator.userAgent || '';
  const platform = navigator.platform || '';
  const maxTouchPoints = navigator.maxTouchPoints || 0;
  if (/iPad|iPhone|iPod/i.test(ua) || (platform === 'MacIntel' && maxTouchPoints > 1)) {
    return 'ios';
  }
  if (/Macintosh|Mac OS X/i.test(ua)) {
    return 'macos';
  }
  return 'desktop';
}

export interface ExternalPlayerSpec {
  id: Exclude<WebPlayerChoice, 'ask'>;
  name: string;
  badge: string;
  description: string;
  platforms: ClientPlatform[];
  appStoreUrl?: string;
  buildUrl?: (streamUrl: string, title?: string) => string;
}

/**
 * Lecteurs supportés sur iOS / iPadOS / macOS / Desktop Web.
 */
export const IOS_WEB_PLAYERS: ExternalPlayerSpec[] = [
  {
    id: 'default',
    name: 'Lecteur intégré (Navigateur)',
    badge: 'Intégré · Reprise auto',
    description:
      'Lecture directe dans Gemio (AirPlay & PiP sur Safari, reprise automatique et scrobble Trakt). Idéal pour MP4/HLS.',
    platforms: ['ios', 'macos', 'desktop'],
  },
  {
    id: 'vlc',
    name: 'VLC Media Player',
    badge: 'Gratuit · MKV / DTS',
    description:
      'Lit pratiquement tous les formats (MKV, HEVC, AC3/EAC3, DTS, sous-titres ASS/SRT) sans limitation.',
    platforms: ['ios', 'macos', 'desktop'],
    appStoreUrl: 'https://apps.apple.com/app/vlc-media-player/id650377962',
    buildUrl: (streamUrl) =>
      `vlc-x-callback://x-callback-url/stream?url=${encodeURIComponent(streamUrl)}`,
  },
  {
    id: 'outplayer',
    name: 'Outplayer',
    badge: 'Gratuit iOS',
    description:
      'Lecteur iOS léger basé sur MPV, excellent pour les gros MKV 4K HDR, pistes audio multiples et sous-titres.',
    platforms: ['ios'],
    appStoreUrl: 'https://apps.apple.com/app/outplayer/id1449923287',
    buildUrl: (streamUrl) => `outplayer://${streamUrl}`,
  },
  {
    id: 'infuse',
    name: 'Infuse',
    badge: 'iOS · macOS · Apple TV',
    description:
      'Interface Apple native haut de gamme, support Dolby Vision / Atmos et AirPlay ultra fluide.',
    platforms: ['ios', 'macos'],
    appStoreUrl: 'https://apps.apple.com/app/infuse/id1136220934',
    buildUrl: (streamUrl) =>
      `infuse://x-callback-url/play?url=${encodeURIComponent(streamUrl)}`,
  },
];

export type IosExternalPlayerSpec = ExternalPlayerSpec;

export function getPlayersForCurrentPlatform(): ExternalPlayerSpec[] {
  const platform = detectClientPlatform();
  const matching = IOS_WEB_PLAYERS.filter((p) => p.platforms.includes(platform));
  return matching.length > 0 ? matching : IOS_WEB_PLAYERS;
}

export function buildExternalPlayerScheme(
  player: Exclude<WebPlayerChoice, 'ask' | 'default'>,
  streamUrl: string,
  title?: string,
): string {
  const spec = IOS_WEB_PLAYERS.find((p) => p.id === player);
  if (!spec?.buildUrl) return streamUrl;
  return spec.buildUrl(streamUrl, title);
}

/**
 * Télécharge une micro-playlist .m3u ouvrable en un clic par VLC / MPV / IINA sur Windows, Linux et macOS.
 */
export function downloadM3uPlaylist(streamUrl: string, title = 'Gemio'): void {
  const safeTitle = title.replace(/[^\w\s\-().À-ÿ]/g, '').trim() || 'Gemio';
  const content = `#EXTM3U\n#EXTINF:-1,${safeTitle}\n${streamUrl}\n`;
  const blob = new Blob([content], { type: 'audio/x-mpegurl;charset=utf-8' });
  const blobUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = blobUrl;
  a.download = `${safeTitle}.m3u`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
}

export function launchIosExternalPlayer(
  player: Exclude<WebPlayerChoice, 'ask' | 'default'>,
  streamUrl: string,
  title?: string,
): void {
  const desktopBridge = getDesktopBridge();
  if (desktopBridge && player === 'vlc') {
    void desktopBridge.playWithVlc({ url: streamUrl, title: title || 'Gemio' });
    return;
  }

  const platform = detectClientPlatform();
  // Sur Desktop navigateur (hors app native), on télécharge une playlist .m3u ouvrable par VLC/MPV/IINA.
  if (platform !== 'ios' && player === 'vlc') {
    downloadM3uPlaylist(streamUrl, title);
    return;
  }
  const schemeUrl = buildExternalPlayerScheme(player, streamUrl, title);
  window.location.href = schemeUrl;
}
