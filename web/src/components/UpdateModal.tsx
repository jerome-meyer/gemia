import { Download, Sparkles, X } from 'lucide-react';
import { formatChangelogLines, type AppUpdateInfo } from '../api/updater.ts';

interface UpdateModalProps {
  update: AppUpdateInfo;
  downloading: boolean;
  progressPercent: number | null;
  error: string | null;
  onInstall: () => void;
  onLater: () => void;
}

export function UpdateModal({
  update,
  downloading,
  progressPercent,
  error,
  onInstall,
  onLater,
}: UpdateModalProps) {
  const lines = formatChangelogLines(update.changelog);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-label="Mise à jour disponible"
    >
      <div className="ios26-surface-card relative w-full max-w-lg overflow-hidden rounded-[26px] border border-white/15 bg-[#121216]/95 p-6 shadow-2xl">
        <button
          type="button"
          onClick={onLater}
          disabled={downloading}
          aria-label="Fermer"
          className="fluid-press absolute right-4 top-4 flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-white/75 hover:bg-white/20 hover:text-white disabled:opacity-40"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#0a84ff]/20 text-[#64d2ff]">
            <Sparkles className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-[1.1rem] font-bold text-white">Mise à jour disponible</h2>
            <p className="text-[0.8rem] text-white/60">
              v{update.currentVersion} → <span className="font-semibold text-[#30d158]">v{update.latestVersion}</span>
            </p>
          </div>
        </div>

        <div className="mt-4 max-h-60 overflow-y-auto rounded-2xl border border-white/10 bg-black/40 p-4">
          <div className="mb-2 text-[0.72rem] font-bold uppercase tracking-wider text-white/45">
            Nouveautés de cette version
          </div>
          {lines.length > 0 ? (
            <ul className="space-y-1.5 text-[0.82rem] leading-relaxed text-white/85">
              {lines.map((line, i) => (
                <li key={i} className={line.startsWith('-') || line.startsWith('•') ? 'pl-1' : 'font-semibold text-white pt-1 first:pt-0'}>
                  {line}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[0.82rem] text-white/65">
              Améliorations de stabilité, performances et nouvelles fonctionnalités.
            </p>
          )}
        </div>

        <p className="mt-3 text-[0.74rem] text-white/50">
          Vos clés API, Ma Liste et votre reprise de lecture sont automatiquement conservées.
        </p>

        {downloading && (
          <div className="mt-4 space-y-1.5">
            <div className="flex justify-between text-[0.76rem] font-medium text-white/80">
              <span>Téléchargement de l’installateur…</span>
              <span>{progressPercent != null ? `${progressPercent}%` : '…'}</span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-white/12">
              <div
                className="h-full rounded-full bg-[#0a84ff] transition-all duration-200"
                style={{ width: `${progressPercent ?? 15}%` }}
              />
            </div>
          </div>
        )}

        {error && (
          <div className="mt-3 rounded-xl border border-[#ff453a]/30 bg-[#ff453a]/12 px-3 py-2 text-[0.78rem] text-[#ff6961]">
            {error}
          </div>
        )}

        <div className="mt-5 flex flex-wrap items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onLater}
            disabled={downloading}
            className="fluid-press rounded-full bg-white/10 px-4 py-2.5 text-[0.84rem] font-semibold text-white/80 hover:bg-white/18 hover:text-white disabled:opacity-40"
          >
            Plus tard
          </button>
          <button
            type="button"
            onClick={onInstall}
            disabled={downloading}
            className="fluid-press inline-flex items-center gap-2 rounded-full bg-[#0a84ff] px-5 py-2.5 text-[0.84rem] font-semibold text-white hover:bg-[#0071e3] disabled:opacity-50"
          >
            <Download className="h-4 w-4" />
            {downloading ? 'Téléchargement…' : 'Mettre à jour'}
          </button>
        </div>
      </div>
    </div>
  );
}
