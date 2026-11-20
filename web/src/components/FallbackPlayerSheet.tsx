import { useState } from 'react';
import { Check, Copy, ExternalLink, Play, Smartphone } from 'lucide-react';
import {
  IOS_WEB_PLAYERS,
  launchIosExternalPlayer,
  type IosExternalPlayerSpec,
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
  title = 'Ça ne marche pas ? Essayez une autre application',
  subtitle = 'Choisissez le lecteur par défaut du téléphone ou un lecteur iOS gratuit (VLC, Outplayer, Infuse).',
}: FallbackPlayerSheetProps) {
  const [copied, setCopied] = useState(false);

  if (!playback) return null;

  const handleSelectPlayer = (spec: IosExternalPlayerSpec) => {
    if (spec.id === 'default') {
      onClose();
      onOpenNativePlayer(playback);
      return;
    }
    launchIosExternalPlayer(spec.id, playback.streamUrl, playback.title);
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(playback.streamUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      // Fallback silencieux si clipboard refusé
    }
  };

  return (
    <FluidGlassSheet open={open} onClose={onClose} title={title} subtitle={subtitle}>
      <div className="space-y-2.5">
        <div className="rounded-2xl bg-white/[0.06] px-3.5 py-2.5 border border-white/10">
          <div className="truncate text-[0.84rem] font-semibold text-white">{playback.title}</div>
          {playback.subtitle && (
            <div className="truncate text-[0.74rem] text-white/60">{playback.subtitle}</div>
          )}
        </div>

        <div className="space-y-2">
          {IOS_WEB_PLAYERS.map((player) => {
            const isPreferred = preferredPlayer === player.id;
            return (
              <div
                key={player.id}
                className={`rounded-2xl border p-3.5 transition-colors ${
                  isPreferred
                    ? 'border-[#0a84ff]/60 bg-[#0a84ff]/12'
                    : 'border-white/10 bg-white/[0.05]'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[0.92rem] font-bold text-white">{player.name}</span>
                      <span className="rounded-full bg-white/12 px-2 py-0.5 text-[0.68rem] font-semibold text-white/80">
                        {player.badge}
                      </span>
                    </div>
                    <p className="mt-1 text-[0.76rem] leading-relaxed text-white/62">
                      {player.description}
                    </p>
                  </div>
                </div>

                <div className="mt-3 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleSelectPlayer(player)}
                    className="fluid-press flex flex-1 items-center justify-center gap-1.5 rounded-full bg-white py-2 text-[0.82rem] font-bold text-[#06070b]"
                  >
                    {player.id === 'default' ? (
                      <Smartphone className="h-3.5 w-3.5" />
                    ) : (
                      <Play className="h-3.5 w-3.5 fill-current" />
                    )}
                    {player.id === 'default' ? 'Lire dans le lecteur natif' : `Ouvrir dans ${player.name.split(' ')[0]}`}
                  </button>

                  {player.appStoreUrl && (
                    <a
                      href={player.appStoreUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="fluid-press inline-flex items-center gap-1 rounded-full bg-white/10 px-3 py-2 text-[0.76rem] font-semibold text-white/85 hover:bg-white/15"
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

        <button
          type="button"
          onClick={handleCopy}
          className="fluid-press mt-1 flex w-full items-center justify-center gap-2 rounded-full bg-white/10 py-2.5 text-[0.82rem] font-semibold text-white/90 hover:bg-white/15"
        >
          {copied ? <Check className="h-4 w-4 text-[#30d158]" /> : <Copy className="h-4 w-4" />}
          {copied ? 'Lien direct TorBox copié' : 'Copier le lien direct TorBox'}
        </button>
      </div>
    </FluidGlassSheet>
  );
}
