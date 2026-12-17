import { useMemo, useState } from 'react';
import { Check, Copy, Download, ExternalLink, Monitor, Play, Smartphone } from 'lucide-react';
import { isDesktopApp } from '../engine/desktopBridge.ts';
import {
  detectClientPlatform,
  downloadM3uPlaylist,
  getPlayersForCurrentPlatform,
  launchIosExternalPlayer,
  type ExternalPlayerSpec,
} from '../engine/iosPlayers.ts';
import type { ResolvedPlayback, WebPlayerChoice } from '../types/models.ts';
import { FluidGlassSheet } from './FluidGlassSheet.tsx';

interface FallbackPlayerSheetProps {
  open: boolean;
  onClose: () => void;
  playback: ResolvedPlayback | null;
  preferredPlayer: WebPlayerChoice;
  onOpenNativePlayer: (playback: ResolvedPlayback) => void;
  title?: string;
  subtitle?: string;
}

export function FallbackPlayerSheet({
  open,
  onClose,
  playback,
  preferredPlayer,
  onOpenNativePlayer,
  title = 'Choisir un lecteur vidéo',
  subtitle,
}: FallbackPlayerSheetProps) {
  const [copied, setCopied] = useState(false);
  const desktopNative = useMemo(() => isDesktopApp(), []);
  const platform = useMemo(() => detectClientPlatform(), []);
  const players = useMemo(() => getPlayersForCurrentPlatform(), []);

  if (!playback) return null;

  const effectiveSubtitle =
    subtitle ??
    (desktopNative
      ? 'Lecteur MPV intégré (MKV, 4K HDR, AC3/DTS, reprise auto) ou lancement direct VLC en 1 clic.'
      : platform === 'ios'
        ? 'Lecteur intégré Safari ou lecteur iOS gratuit (VLC, Outplayer, Infuse).'
        : 'Lecteur intégré du navigateur, fichier .m3u pour VLC / MPV / IINA, ou lien direct.');

  const handleSelectPlayer = (spec: ExternalPlayerSpec) => {
    if (spec.id === 'default') {
      onClose();
      onOpenNativePlayer(playback);
      return;
    }
    if (desktopNative) onClose();
    launchIosExternalPlayer(spec.id, playback.streamUrl, playback.title);
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(playback.streamUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      // Fallback silencieux si clipboard refusé
    }
  };

  return (
    <FluidGlassSheet open={open} onClose={onClose} title={title} subtitle={effectiveSubtitle}>
      <div className="space-y-3">
        <div className="rounded-2xl bg-white/[0.06] px-3.5 py-2.5 border border-white/10">
          <div className="truncate text-[0.84rem] font-semibold text-white">{playback.title}</div>
          {playback.subtitle && (
            <div className="truncate text-[0.74rem] text-white/60">{playback.subtitle}</div>
          )}
        </div>

        <div className="space-y-2">
          {players.map((player) => {
            const isPreferred = preferredPlayer === player.id;
            const isDesktopBrowserVlc = !desktopNative && platform !== 'ios' && player.id === 'vlc';
            const displayName =
              desktopNative && player.id === 'default'
                ? 'Lecteur MPV intégré'
                : player.name;
            const displayBadge =
              desktopNative && player.id === 'default'
                ? 'Recommandé · MKV / 4K / AC3'
                : desktopNative && player.id === 'vlc'
                  ? 'Lancement direct 1 clic'
                  : isDesktopBrowserVlc
                    ? 'Playlist .m3u universelle'
                    : player.badge;
            const displayDesc =
              desktopNative && player.id === 'default'
                ? 'Lit nativement MKV, 4K HDR, AC3/EAC3/DTS, pistes audio & sous-titres avec reprise automatique et Épisode suivant.'
                : desktopNative && player.id === 'vlc'
                  ? 'Ouvre directement le flux dans VLC installé sur votre PC, sans télécharger de fichier .m3u.'
                  : isDesktopBrowserVlc
                    ? 'Télécharge un fichier .m3u qui lance instantanément le flux débridé dans VLC, MPV ou IINA (MKV, AC3, DTS, HDR).'
                    : player.description;
            const ctaLabel =
              player.id === 'default'
                ? desktopNative
                  ? 'Lire dans MPV intégré'
                  : 'Lire dans le lecteur intégré'
                : isDesktopBrowserVlc
                  ? 'Ouvrir dans VLC / MPV (.m3u)'
                  : desktopNative && player.id === 'vlc'
                    ? 'Ouvrir dans VLC (1 clic)'
                    : `Ouvrir dans ${player.name.split(' ')[0]}`;

            return (
              <div
                key={player.id}
                className={`rounded-2xl border p-3.5 transition-colors ${
                  isPreferred
                    ? 'border-[#0a84ff]/60 bg-[#0a84ff]/12'
                    : 'border-white/10 bg-white/[0.04]'
                }`}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[0.9rem] font-bold text-white">{displayName}</span>
                  <span className="rounded-full bg-white/12 px-2 py-0.5 text-[0.66rem] font-semibold text-white/80">
                    {displayBadge}
                  </span>
                </div>
                <p className="mt-1 text-[0.75rem] leading-relaxed text-white/60">
                  {displayDesc}
                </p>

                <div className="mt-3 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleSelectPlayer(player)}
                    className="fluid-press flex flex-1 items-center justify-center gap-1.5 rounded-full bg-white py-2 text-[0.82rem] font-bold text-black hover:bg-white/92"
                  >
                    {player.id === 'default' ? (
                      platform === 'ios' ? (
                        <Smartphone className="h-3.5 w-3.5" />
                      ) : (
                        <Monitor className="h-3.5 w-3.5" />
                      )
                    ) : isDesktopBrowserVlc ? (
                      <Download className="h-3.5 w-3.5" />
                    ) : (
                      <Play className="h-3.5 w-3.5 fill-current" />
                    )}
                    {ctaLabel}
                  </button>

                  {platform === 'ios' && player.appStoreUrl && (
                    <a
                      href={player.appStoreUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="fluid-press inline-flex items-center gap-1 rounded-full bg-white/10 px-3 py-2 text-[0.76rem] font-semibold text-white/85 hover:bg-white/16"
                    >
                      App Store
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <div className="flex gap-2">
          {platform === 'ios' && (
            <button
              type="button"
              onClick={() => downloadM3uPlaylist(playback.streamUrl, playback.title)}
              className="fluid-press flex flex-1 items-center justify-center gap-1.5 rounded-full bg-white/10 py-2.5 text-[0.8rem] font-semibold text-white/90 hover:bg-white/16"
            >
              <Download className="h-4 w-4" />
              Fichier .m3u
            </button>
          )}
          <button
            type="button"
            onClick={handleCopy}
            className="fluid-press flex flex-1 items-center justify-center gap-2 rounded-full bg-white/10 py-2.5 text-[0.82rem] font-semibold text-white/90 hover:bg-white/16"
          >
            {copied ? <Check className="h-4 w-4 text-[#30d158]" /> : <Copy className="h-4 w-4" />}
            {copied ? 'Lien direct copié' : 'Copier le lien direct'}
          </button>
        </div>
      </div>
    </FluidGlassSheet>
  );
}
