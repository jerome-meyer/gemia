import { AlertTriangle, ExternalLink, Loader2, Play, SkipForward, Square } from 'lucide-react';
import type { ResolvedPlayback } from '../types/models.ts';

interface DesktopPlayerBarProps {
  playback: ResolvedPlayback | null;
  positionSec: number;
  durationSec: number;
  statusMessage?: string | null;
  errorMessage?: string | null;
  nextEpisodeLabel?: string | null;
  resolvingNextEpisode?: boolean;
  onPlayNextEpisode?: () => void;
  onSwitchToVlc: () => void;
  onStop: () => void;
}

function formatClock(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '0:00';
  const total = Math.floor(sec);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function DesktopPlayerBar({
  playback,
  positionSec,
  durationSec,
  statusMessage,
  errorMessage,
  nextEpisodeLabel,
  resolvingNextEpisode = false,
  onPlayNextEpisode,
  onSwitchToVlc,
  onStop,
}: DesktopPlayerBarProps) {
  if (!playback) return null;

  const ratio =
    durationSec > 0 ? Math.max(0, Math.min(1, positionSec / durationSec)) : 0;

  return (
    <div className="fixed inset-x-0 bottom-4 z-50 mx-auto max-w-4xl px-4">
      <div className="overflow-hidden rounded-2xl border border-white/15 bg-[#12121a]/95 shadow-[0_24px_64px_rgba(0,0,0,0.85)] backdrop-blur-xl">
        {/* Barre de progression temps réel MPV */}
        <div className="h-1 w-full bg-white/10">
          <div
            className="h-full bg-[#E50914] transition-all duration-500"
            style={{ width: `${Math.round(ratio * 100)}%` }}
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#E50914]/18 text-[#ff4d57] border border-[#E50914]/35">
              <Play className="h-4.5 w-4.5 fill-current ml-0.5" />
            </span>

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="truncate text-[0.9rem] font-bold text-white">
                  {playback.title}
                </span>
                <span className="shrink-0 rounded-full bg-[#2ecc71]/16 px-2 py-0.5 text-[0.65rem] font-bold text-[#2ecc71]">
                  MPV intégré
                </span>
              </div>

              <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[0.74rem] text-white/60">
                {playback.subtitle && <span className="truncate">{playback.subtitle}</span>}
                {durationSec > 0 && (
                  <span className="tabular-nums text-white/75">
                    {formatClock(positionSec)} / {formatClock(durationSec)}
                  </span>
                )}
                {statusMessage && <span className="text-white/70">· {statusMessage}</span>}
              </div>

              {errorMessage && (
                <div className="mt-1 flex items-center gap-1.5 text-[0.74rem] text-[#ff8b85]">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{errorMessage}</span>
                </div>
              )}
            </div>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {nextEpisodeLabel && onPlayNextEpisode && (
              <button
                type="button"
                disabled={resolvingNextEpisode}
                onClick={onPlayNextEpisode}
                className="fluid-press inline-flex items-center gap-1.5 rounded-xl bg-white px-3.5 py-2 text-[0.8rem] font-extrabold text-black hover:bg-white/90 disabled:opacity-60"
              >
                {resolvingNextEpisode ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <SkipForward className="h-3.5 w-3.5 fill-current" />
                )}
                <span>Épisode suivant ({nextEpisodeLabel})</span>
              </button>
            )}

            <button
              type="button"
              onClick={onSwitchToVlc}
              className="fluid-press inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-3 py-2 text-[0.78rem] font-semibold text-white hover:bg-white/18 border border-white/12"
              title="Lancer directement dans VLC (sans .m3u)"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span>VLC</span>
            </button>

            <button
              type="button"
              onClick={onStop}
              aria-label="Arrêter la lecture"
              className="fluid-press inline-flex items-center gap-1.5 rounded-xl bg-[#E50914]/18 px-3 py-2 text-[0.78rem] font-semibold text-[#ff6b73] hover:bg-[#E50914]/28 border border-[#E50914]/30"
            >
              <Square className="h-3.5 w-3.5 fill-current" />
              <span>Fermer</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
