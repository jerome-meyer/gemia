import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  Check,
  Dices,
  Film,
  Play,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  Star,
} from 'lucide-react';
import {
  DEFAULT_RECOMMEND_FILTERS,
  ERA_OPTIONS,
  fetchRecommendationPool,
  MOOD_OPTIONS,
  STYLE_OPTIONS,
  type CatalogCategory,
  type RecommendationFilters,
} from '../api/catalogCurator.ts';
import {
  mediaTypeLabel,
  tmdbBackdrop,
  tmdbPoster,
  type MediaItem,
} from '../types/models.ts';

interface RecommendModalProps {
  open: boolean;
  tmdbApiKey: string;
  demoMode: boolean;
  watchedKeys: Set<string>;
  isFavorite: (id: number, type: MediaItem['mediaType']) => boolean;
  onToggleFavorite: (item: MediaItem) => void;
  onSelectMedia: (item: MediaItem) => void;
  onOpenSettings: () => void;
  onClose: () => void;
}

const FORMAT_OPTIONS: { id: CatalogCategory; label: string }[] = [
  { id: 'ALL', label: 'Tout' },
  { id: 'MOVIE', label: 'Film' },
  { id: 'TV', label: 'Série' },
  { id: 'ANIME', label: 'Animé' },
];

interface RarityStyle {
  label: string;
  borderClass: string;
  badgeTextClass: string;
  glowBg: string;
  flashBg: string;
}

function getRarityStyle(item: MediaItem | null): RarityStyle {
  const score = item?.voteAverage ?? 0;
  if (score >= 8.2) {
    return {
      label: 'LÉGENDAIRE',
      borderClass: 'border-[#f5c518]/65',
      badgeTextClass: 'text-[#ffd86b]',
      glowBg: 'radial-gradient(ellipse at top, rgba(245,197,24,0.20), transparent 60%)',
      flashBg: 'radial-gradient(circle, rgba(255,255,255,0.92), rgba(245,197,24,0.6), transparent 72%)',
    };
  }
  if (score >= 7.5) {
    return {
      label: 'PÉPITE',
      borderClass: 'border-[#a855f7]/65',
      badgeTextClass: 'text-[#c084fc]',
      glowBg: 'radial-gradient(ellipse at top, rgba(168,85,247,0.22), transparent 60%)',
      flashBg: 'radial-gradient(circle, rgba(255,255,255,0.92), rgba(168,85,247,0.6), transparent 72%)',
    };
  }
  return {
    label: 'SÉLECTION',
    borderClass: 'border-[#E50914]/65',
    badgeTextClass: 'text-[#ff5a63]',
    glowBg: 'radial-gradient(ellipse at top, rgba(229,9,20,0.22), transparent 60%)',
    flashBg: 'radial-gradient(circle, rgba(255,255,255,0.92), rgba(229,9,20,0.55), transparent 72%)',
  };
}

export function RecommendModal({
  open,
  tmdbApiKey,
  demoMode,
  watchedKeys,
  isFavorite,
  onToggleFavorite,
  onSelectMedia,
  onOpenSettings,
  onClose,
}: RecommendModalProps) {
  const [mode, setMode] = useState<'surprise' | 'filtered'>('surprise');
  const [filters, setFilters] = useState<RecommendationFilters>(DEFAULT_RECOMMEND_FILTERS);
  const [filtersDirty, setFiltersDirty] = useState(false);
  const [currentPick, setCurrentPick] = useState<MediaItem | null>(null);
  const [pool, setPool] = useState<MediaItem[]>([]);
  const [summoning, setSummoning] = useState(false);
  const [revealSeq, setRevealSeq] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const seenInSessionRef = useRef<Set<string>>(new Set());
  const rollIdRef = useRef(0);

  const rollSuggestion = useCallback(
    async (
      targetMode: 'surprise' | 'filtered',
      targetFilters: RecommendationFilters,
      reusePool: MediaItem[] | null = null,
    ) => {
      const myRollId = ++rollIdRef.current;
      const startedAt = Date.now();
      const prefersReduced =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      const minSummonMs = prefersReduced ? 80 : 720;

      setSummoning(true);
      setError(null);
      setFiltersDirty(false);

      let chosen: MediaItem | null = null;
      let nextPool: MediaItem[] = [];
      let errMsg: string | null = null;

      try {
        if (reusePool && reusePool.length > 0) {
          const nextIdx = reusePool.findIndex((item) => {
            const k = `${item.mediaType}:${item.id}`;
            return !seenInSessionRef.current.has(k) && !watchedKeys.has(k);
          });
          if (nextIdx >= 0) {
            chosen = reusePool[nextIdx];
            nextPool = reusePool.filter((_, idx) => idx !== nextIdx);
          }
        }

        if (!chosen) {
          const fetched = await fetchRecommendationPool(
            tmdbApiKey,
            targetFilters,
            targetMode === 'surprise',
            demoMode,
          );
          const fresh = fetched.filter((item) => {
            const k = `${item.mediaType}:${item.id}`;
            return !seenInSessionRef.current.has(k) && !watchedKeys.has(k);
          });
          const usable = fresh.length > 0 ? fresh : fetched;
          if (usable.length === 0) {
            errMsg = 'Aucun titre trouvé avec ces critères précis. Essayez d’élargir un filtre.';
          } else {
            chosen = usable[0];
            nextPool = usable.slice(1);
          }
        }
      } catch (err) {
        errMsg = err instanceof Error ? err.message : 'Erreur lors de la recherche d’une idée';
      }

      const elapsed = Date.now() - startedAt;
      if (elapsed < minSummonMs) {
        await new Promise((r) => setTimeout(r, minSummonMs - elapsed));
      }

      if (myRollId !== rollIdRef.current) return;

      setSummoning(false);
      if (errMsg || !chosen) {
        setCurrentPick(null);
        setPool([]);
        setError(errMsg);
      } else {
        seenInSessionRef.current.add(`${chosen.mediaType}:${chosen.id}`);
        setCurrentPick(chosen);
        setPool(nextPool);
        setRevealSeq((prev) => prev + 1);
      }
    },
    [demoMode, tmdbApiKey, watchedKeys],
  );

  // Premier tirage automatique dès l'ouverture en mode Surprends-moi
  useEffect(() => {
    if (!open) return;
    if (!currentPick && !summoning) {
      void rollSuggestion('surprise', filters, null);
    }
  }, [currentPick, filters, open, rollSuggestion, summoning]);

  // Verrouillage du scroll arrière-plan + touche Échap
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [onClose, open]);

  if (!open) return null;

  // En mode filtré, cliquer sur un filtre ne relance PLUS le tirage : on attend le bouton dédié !
  const selectFilter = <K extends keyof RecommendationFilters>(
    key: K,
    val: RecommendationFilters[K],
  ) => {
    setFilters((prev) => ({ ...prev, [key]: val }));
    setFiltersDirty(true);
  };

  const rarity = getRarityStyle(currentPick);
  const backdrop = currentPick ? tmdbBackdrop(currentPick.backdropPath) : null;
  const poster = currentPick ? tmdbPoster(currentPick.posterPath) : null;
  const usingDemoFallback = !demoMode && !tmdbApiKey.trim();

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Surprise — Propose-moi un film, une série ou un animé"
      className="fixed inset-0 z-50 flex flex-col overflow-y-auto bg-[#0b0b0e] text-white"
      style={{
        backgroundImage: !summoning && currentPick ? rarity.glowBg : undefined,
      }}
    >
      {/* En-tête plein écran fixe */}
      <div className="sticky top-0 z-20 border-b border-white/[0.08] bg-[#0b0b0e]/92 backdrop-blur-xl">
        <div className="safe-top mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3 md:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              aria-label="Retour"
              className="fluid-press inline-flex h-10 items-center gap-1.5 rounded-full bg-white/10 px-3.5 text-[0.82rem] font-semibold text-white hover:bg-white/18"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Retour</span>
            </button>
            <div>
              <h2 className="text-[1.08rem] sm:text-[1.2rem] font-extrabold tracking-[-0.02em] text-white">
                Surprise
              </h2>
              <p className="text-[0.74rem] text-white/55">
                Tirage instantané ou critères sur mesure
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Corps plein écran centré */}
      <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-4 py-6 md:px-8 md:py-8">
        {/* Sélecteur des 2 modes */}
        <div className="mx-auto grid w-full max-w-xl grid-cols-2 gap-1.5 rounded-2xl bg-[#14141a] p-1.5 border border-white/[0.08]">
          <button
            type="button"
            onClick={() => {
              setMode('surprise');
              setPool([]);
              void rollSuggestion('surprise', filters, null);
            }}
            className={`fluid-press flex items-center justify-center gap-2 rounded-xl py-2.5 text-[0.85rem] font-bold transition-colors ${
              mode === 'surprise'
                ? 'bg-[#E50914] text-white shadow'
                : 'text-white/65 hover:text-white'
            }`}
          >
            <Dices className="h-4 w-4" />
            <span>Surprends-moi</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setMode('filtered');
              setFiltersDirty(true);
            }}
            className={`fluid-press flex items-center justify-center gap-2 rounded-xl py-2.5 text-[0.85rem] font-bold transition-colors ${
              mode === 'filtered'
                ? 'bg-white text-black shadow'
                : 'text-white/65 hover:text-white'
            }`}
          >
            <SlidersHorizontal className="h-4 w-4" />
            <span>Filtrer mon envie</span>
          </button>
        </div>

        {/* Contenu principal : 2 colonnes sur Desktop en mode filtré, centré en mode Surprise */}
        <div
          className={
            mode === 'filtered'
              ? 'grid gap-6 lg:grid-cols-[1fr_1.05fr] lg:items-start'
              : 'mx-auto w-full max-w-2xl space-y-4'
          }
        >
          {/* Panneau de filtres (ne déclenche RIEN tant qu'on n'a pas cliqué sur « Lancer le tirage ») */}
          {mode === 'filtered' && (
            <div className="space-y-4 rounded-2xl bg-[#14141a] p-5 border border-white/[0.08]">
              <div>
                <div className="mb-1.5 text-[0.72rem] font-bold uppercase tracking-wide text-white/55">
                  Format
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {FORMAT_OPTIONS.map((opt) => (
                    <FilterChip
                      key={opt.id}
                      label={opt.label}
                      selected={filters.format === opt.id}
                      onClick={() => selectFilter('format', opt.id)}
                    />
                  ))}
                </div>
              </div>

              <div>
                <div className="mb-1.5 text-[0.72rem] font-bold uppercase tracking-wide text-white/55">
                  Ambiance &amp; Genre
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {MOOD_OPTIONS.map((opt) => (
                    <FilterChip
                      key={opt.id}
                      label={opt.label}
                      selected={filters.mood === opt.id}
                      onClick={() => selectFilter('mood', opt.id)}
                    />
                  ))}
                </div>
              </div>

              <div>
                <div className="mb-1.5 text-[0.72rem] font-bold uppercase tracking-wide text-white/55">
                  Époque
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {ERA_OPTIONS.map((opt) => (
                    <FilterChip
                      key={opt.id}
                      label={opt.label}
                      selected={filters.era === opt.id}
                      onClick={() => selectFilter('era', opt.id)}
                    />
                  ))}
                </div>
              </div>

              <div>
                <div className="mb-1.5 text-[0.72rem] font-bold uppercase tracking-wide text-white/55">
                  Type
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {STYLE_OPTIONS.map((opt) => (
                    <FilterChip
                      key={opt.id}
                      label={`${opt.label} (${opt.hint})`}
                      selected={filters.style === opt.id}
                      onClick={() => selectFilter('style', opt.id)}
                    />
                  ))}
                </div>
              </div>

              <button
                type="button"
                disabled={summoning}
                onClick={() => {
                  setPool([]);
                  void rollSuggestion('filtered', filters, null);
                }}
                className="fluid-press mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-[#E50914] px-5 py-3 text-[0.9rem] font-extrabold text-white shadow-[0_10px_28px_-6px_rgba(229,9,20,0.65)] hover:bg-[#f40612] disabled:opacity-60"
              >
                <Sparkles className="h-4.5 w-4.5" />
                <span>
                  {filtersDirty || !currentPick
                    ? 'Lancer le tirage'
                    : 'Relancer avec ces critères'}
                </span>
              </button>
            </div>
          )}

          {/* Zone Résultat + Mini animation Pack-Opening / Invocation */}
          <div className="space-y-4">
            {usingDemoFallback && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white/[0.05] border border-white/10 px-3.5 py-2.5 text-[0.76rem] text-white/75">
                <span>
                  Mode aperçu. Ajoutez votre clé TMDB pour tirer parmi des milliers de titres réels.
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenSettings();
                  }}
                  className="font-bold text-[#ff4d57] hover:underline"
                >
                  Configurer TMDB
                </button>
              </div>
            )}

            {summoning ? (
              <div className="relative flex h-[360px] flex-col items-center justify-center gap-5 overflow-hidden rounded-3xl border border-white/15 bg-[radial-gradient(circle_at_center,rgba(229,9,20,0.28),#13131a_58%,#0e0e14_100%)] shadow-2xl">
                {/* Anneau lumineux d'invocation rotatif centré autour de l'icône */}
                <div className="relative flex h-40 w-40 items-center justify-center">
                  <div className="animate-summon-ring pointer-events-none absolute inset-0 rounded-full border-2 border-transparent border-t-[#E50914] border-r-[#f5c518] border-b-white/75" />
                  <div className="relative z-10 flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-[#E50914] to-[#9e0b14] ring-1 ring-white/50 shadow-[0_0_40px_rgba(229,9,20,0.65)]">
                    <Sparkles className="h-8 w-8 text-white" />
                  </div>
                </div>
                <div className="relative z-10 flex flex-col items-center gap-1 text-center">
                  <div className="text-[1rem] font-extrabold tracking-wide text-white">
                    Invocation en cours…
                  </div>
                  <div className="text-[0.78rem] text-white/55">
                    Tirage d’une pépite sur mesure
                  </div>
                </div>
              </div>
            ) : error ? (
              <div className="rounded-2xl bg-[#E50914]/15 border border-[#E50914]/35 p-5 text-[0.88rem] text-white/90">
                {error}
              </div>
            ) : currentPick ? (
              <div
                key={`reveal:${revealSeq}:${currentPick.mediaType}:${currentPick.id}`}
                className={`animate-pack-reveal relative overflow-hidden rounded-3xl bg-[#191922] border-2 ${rarity.borderClass} shadow-[0_24px_70px_rgba(0,0,0,0.85)]`}
              >
                {/* Flash lumineux rapide de révélation */}
                <div
                  className="animate-reveal-flash pointer-events-none absolute inset-0 z-30"
                  style={{ background: rarity.flashBg }}
                />

                <div className="relative h-56 sm:h-64 w-full bg-[#101015]">
                  {backdrop ? (
                    <img
                      src={backdrop}
                      alt={currentPick.title}
                      className="h-full w-full object-cover"
                    />
                  ) : null}
                  <div className="absolute inset-0 bg-gradient-to-t from-[#191922] via-[#191922]/45 to-black/30" />

                  {/* Badge rareté discret */}
                  <span
                    className={`absolute right-4 top-4 inline-flex items-center gap-1.5 rounded-full bg-black/75 border ${rarity.borderClass} px-3 py-1 text-[0.68rem] font-extrabold tracking-wider ${rarity.badgeTextClass} backdrop-blur-md`}
                  >
                    <Sparkles className="h-3 w-3" />
                    {rarity.label}
                  </span>

                  <div className="absolute bottom-3.5 left-4 right-4 flex items-end gap-4">
                    <div className="hidden sm:block h-32 w-22 shrink-0 overflow-hidden rounded-xl bg-[#252530] ring-1 ring-white/25 shadow-xl">
                      {poster ? (
                        <img
                          src={poster}
                          alt={currentPick.title}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center">
                          <Film className="h-6 w-6 text-white/30" />
                        </div>
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-[0.74rem] font-bold">
                        <span className="rounded bg-[#E50914] px-2 py-0.5 text-white">
                          {mediaTypeLabel(currentPick.mediaType)}
                        </span>
                        {currentPick.releaseYear && (
                          <span className="text-white/85">{currentPick.releaseYear}</span>
                        )}
                        {currentPick.voteAverage > 0 && (
                          <span className="inline-flex items-center gap-1 rounded bg-black/65 px-2 py-0.5 text-white">
                            <Star className="h-3 w-3 fill-[#f5c518] text-[#f5c518]" />
                            {currentPick.voteAverage.toFixed(1)}
                          </span>
                        )}
                      </div>
                      <h3 className="mt-1.5 text-[1.45rem] sm:text-[1.7rem] font-extrabold leading-tight text-white">
                        {currentPick.title}
                      </h3>
                    </div>
                  </div>
                </div>

                <div className="space-y-4 p-5 sm:p-6">
                  <p className="text-[0.9rem] leading-relaxed text-white/80 line-clamp-4">
                    {currentPick.overview ||
                      'Ouvrez la fiche pour consulter les détails, les épisodes et les sources disponibles.'}
                  </p>

                  <div className="flex flex-wrap items-center gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        const chosen = currentPick;
                        onClose();
                        onSelectMedia(chosen);
                      }}
                      className="fluid-press inline-flex flex-1 sm:flex-initial items-center justify-center gap-2 rounded-xl bg-white px-5 py-3 text-[0.9rem] font-extrabold text-black hover:bg-white/90"
                    >
                      <Play className="h-4 w-4 fill-current" />
                      <span>Ouvrir la fiche</span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        void rollSuggestion(mode, filters, filtersDirty ? null : pool)
                      }
                      className="fluid-press inline-flex items-center justify-center gap-2 rounded-xl bg-white/12 px-4 py-3 text-[0.86rem] font-bold text-white hover:bg-white/18 border border-white/12"
                    >
                      <RefreshCw className="h-4 w-4" />
                      <span>Relancer</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onToggleFavorite(currentPick)}
                      className="fluid-press inline-flex items-center justify-center gap-1.5 rounded-xl bg-white/[0.07] px-4 py-3 text-[0.84rem] font-semibold text-white hover:bg-white/14 border border-white/10"
                    >
                      {isFavorite(currentPick.id, currentPick.mediaType) ? (
                        <>
                          <Check className="h-4 w-4 text-[#2ecc71]" />
                          <span>Ma Liste</span>
                        </>
                      ) : (
                        <>
                          <Bookmark className="h-4 w-4" />
                          <span>+ Ma Liste</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}

function FilterChip({
  label,
  selected,
  onClick,
}: {
  label: string;
  selected: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`fluid-press rounded-full px-3 py-1 text-[0.76rem] font-semibold transition-colors ${
        selected
          ? 'bg-[#E50914] text-white'
          : 'bg-white/[0.07] text-white/75 hover:bg-white/14 hover:text-white border border-white/[0.08]'
      }`}
    >
      {label}
    </button>
  );
}
