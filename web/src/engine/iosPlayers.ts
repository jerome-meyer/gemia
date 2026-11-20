import type { WebPlayerChoice } from '../types/models.ts';

export interface IosExternalPlayerSpec {
  id: Exclude<WebPlayerChoice, 'ask'>;
  name: string;
  badge: string;
  description: string;
  appStoreUrl?: string;
  buildUrl?: (streamUrl: string, title?: string) => string;
}

/**
 * Lecteurs supportés sur iOS / iPadOS / Web :
 * - Lecteur par défaut du téléphone (HTML5 / QuickTime natif iOS avec AirPlay & PiP)
 * - VLC for Mobile (gratuit sur App Store)
 * - Outplayer (gratuit sur App Store, top pour MKV / HDR / sous-titres)
 * - Infuse (gratuit & Pro sur App Store, référence iOS/iPadOS/Apple TV)
 */
export const IOS_WEB_PLAYERS: IosExternalPlayerSpec[] = [
  {
    id: 'default',
    name: 'Lecteur par défaut du téléphone',
    badge: 'Intégré · Natif iOS',
    description:
      'Lecture directe dans Gemio via le lecteur natif Safari / QuickTime (AirPlay, Picture-in-Picture et reprise automatique). Idéal pour MP4/HLS.',
  },
  {
    id: 'vlc',
    name: 'VLC for Mobile',
    badge: 'Gratuit iOS',
    description:
      'Lit pratiquement tous les formats (MKV, HEVC, AC3/EAC3, DTS, sous-titres ASS/SRT) sans limitation.',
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
    appStoreUrl: 'https://apps.apple.com/app/outplayer/id1449923287',
    buildUrl: (streamUrl) => `outplayer://${streamUrl}`,
  },
  {
    id: 'infuse',
    name: 'Infuse',
    badge: 'iOS · Apple TV',
    description:
      'Interface Apple native haut de gamme, support Dolby Vision / Atmos et AirPlay ultra fluide.',
    appStoreUrl: 'https://apps.apple.com/app/infuse/id1136220934',
    buildUrl: (streamUrl) =>
      `infuse://x-callback-url/play?url=${encodeURIComponent(streamUrl)}`,
  },
];

export function buildExternalPlayerScheme(
  player: Exclude<WebPlayerChoice, 'ask' | 'default'>,
  streamUrl: string,
  title?: string,
): string {
  const spec = IOS_WEB_PLAYERS.find((p) => p.id === player);
  if (!spec?.buildUrl) return streamUrl;
  return spec.buildUrl(streamUrl, title);
}

export function launchIosExternalPlayer(
  player: Exclude<WebPlayerChoice, 'ask' | 'default'>,
  streamUrl: string,
  title?: string,
): void {
  const schemeUrl = buildExternalPlayerScheme(player, streamUrl, title);
  window.location.href = schemeUrl;
}
