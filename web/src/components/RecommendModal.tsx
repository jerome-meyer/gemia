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
  getTasteSignature,
  isItemAllowedByTaste,
} from '../engine/tastePreferences.ts';
import {
  mediaTypeLabel,
  tmdbBackdrop,
  tmdbPoster,
  type MediaItem,
  type TastePreferences,
} from '../types/models.ts';

interface RecommendModalProps {
  open: boolean;
  tmdbApiKey: string;
  tastePreferences: TastePreferences;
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


const DISCOVERY_HISTORY_KEY = 'gemio.discoveryHistory';
const DISCOVERY_HISTORY_MAX = 5000;

function loadDiscoveryHistory(): Set<string> {
  try {
    const raw = localStorage.getItem(DISCOVERY_HISTORY_KEY);
    return new Set(raw ? (JSON.parse(raw) as string[]) : []);
  } catch {
    return new Set();
  }
}

function saveDiscoveryHistory(keys: Set<string>): void {
  try {
    const arr = Array.from(keys).slice(-DISCOVERY_HISTORY_MAX);
    localStorage.setItem(DISCOVERY_HISTORY_KEY, JSON.stringify(arr));
  } catch {
    /* stockage indisponible : on ignore */
  }
}

export function RecommendModal({
  open,
  tmdbApiKey,
  tastePreferences,
  demoMode,
  watchedKeys,
  isFavorite,
  onToggleFavorite,
  onSelectMedia,
  onOpenSettings,
  onClose,
}: RecommendModalProps) {
  const [mode, setMode] = useState<'surprise' | 'filtered'>('surprise');
  const [filteredStep, setFilteredStep] = useState<'configure' | 'result'>('configure');
  const [filters, setFilters] = useState<RecommendationFilters>(DEFAULT_RECOMMEND_FILTERS);
  const [currentPick, setCurrentPick] = useState<MediaItem | null>(null);
  const [pool, setPool] = useState<MediaItem[]>([]);
  const [thinking, setThinking] = useState(false);
  const [revealSeq, setRevealSeq] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const seenInSessionRef = useRef<Set<string>>(loadDiscoveryHistory());
  const rollIdRef = useRef(0);
  const tasteSignature = getTasteSignature(tastePreferences);

  useEffect(() => {
    setPool([]);
    setCurrentPick((prev) =>
      prev && !isItemAllowedByTaste(prev, tastePreferences) ? null : prev,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tasteSignature]);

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
      const minThinkingMs = prefersReduced ? 80 : 680;

      setThinking(true);
      setError(null);
      if (targetMode === 'filtered') {
        setFilteredStep('result');
      }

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
          // Jusqu'à 4 tirages de pages aléatoires pour trouver des titres jamais proposés
          let fetched: MediaItem[] = [];
          let fresh: MediaItem[] = [];
          for (let attempt = 0; attempt < 4 && fresh.length === 0; attempt++) {
            fetched = await fetchRecommendationPool(
              tmdbApiKey,
              targetFilters,
              targetMode === 'surprise',
              demoMode,
              tastePreferences,
            );
            fresh = fetched.filter((item) => {
              const k = `${item.mediaType}:${item.id}`;
              return !seenInSessionRef.current.has(k) && !watchedKeys.has(k);
            });
            if (demoMode) break;
          }
          const usable = fresh.length > 0 ? fresh : fetched;
          if (usable.length === 0) {
            errMsg = 'Aucun titre trouvé avec ces critères. Essayez d’élargir un filtre.';
          } else {
            chosen = usable[0];
            nextPool = usable.slice(1);
          }
        }
      } catch (err) {
        errMsg = err instanceof Error ? err.message : 'Erreur lors de la recherche d’une idée';
      }

      const elapsed = Date.now() - startedAt;
      if (elapsed < minThinkingMs) {
        await new Promise((r) => setTimeout(r, minThinkingMs - elapsed));
      }

      if (myRollId !== rollIdRef.current) return;

      setThinking(false);
      if (errMsg || !chosen) {
        setCurrentPick(null);
        setPool([]);
        setError(errMsg);
      } else {
        const pickedKey = `${chosen.mediaType}:${chosen.id}`;
        seenInSessionRef.current.delete(pickedKey);
        seenInSessionRef.current.add(pickedKey);
        saveDiscoveryHistory(seenInSessionRef.current);
        setCurrentPick(chosen);
        setPool(nextPool);
        setRevealSeq((prev) => prev + 1);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [demoMode, tasteSignature, tmdbApiKey, watchedKeys],
  );

  // Premier tirage automatique dès l'ouverture en mode Surprends-moi
  useEffect(() => {
    if (!open) return;
    if (mode === 'surprise' && !currentPick && !thinking) {
      void rollSuggestion('surprise', filters, null);
    }
  }, [currentPick, filters, mode, open, rollSuggestion, thinking]);

  const isFilteredFullResult = mode === 'filtered' && filteredStep === 'result';

  const handleBack = useCallback(() => {
    if (isFilteredFullResult) {
      rollIdRef.current += 1;
      setThinking(false);
      setFilteredStep('configure');
    } else {
      onClose();
    }
  }, [isFilteredFullResult, onClose]);

  // Verrouillage du scroll arrière-plan + touche Échap
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleBack();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [handleBack, open]);

  if (!open) return null;

  // En mode filtré, cliquer sur un filtre ne relance pas le tirage : on attend le bouton dédié
  // Multi-sélection : l'option « peu importe » (ALL/ANY) vide la liste, les autres se cumulent
  const toggleFilter = <K extends keyof RecommendationFilters>(
    key: K,
    val: RecommendationFilters[K][number],
  ) => {
    setFilters((prev) => {
      if (val === 'ALL' || val === 'ANY') return { ...prev, [key]: [] };
      const list = prev[key] as string[];
      const next = list.includes(val) ? list.filter((v) => v !== val) : [...list, val];
      return { ...prev, [key]: next };
    });
  };
  const isSelected = <K extends keyof RecommendationFilters>(
    key: K,
    val: RecommendationFilters[K][number],
  ) => {
    const list = filters[key] as string[];
    return val === 'ALL' || val === 'ANY' ? list.length === 0 : list.includes(val);
  };

  const backdrop = currentPick ? tmdbBackdrop(currentPick.backdropPath) : null;
  const poster = currentPick ? tmdbPoster(currentPick.posterPath) : null;
  const usingDemoFallback = !demoMode && !tmdbApiKey.trim();

  const renderResultCard = (showInlineReroll: boolean) => {
    if (!currentPick) return null;
    return (
      <div
        key={`reveal:${revealSeq}:${currentPick.mediaType}:${currentPick.id}`}
        className="animate-pack-reveal relative overflow-hidden rounded-3xl bg-[#191922] border border-white/[0.13] shadow-[0_24px_70px_rgba(0,0,0,0.85)]"
      >
        {/* Léger reflet neutre et discret à l'ouverture */}
        <div className="animate-reveal-flash pointer-events-none absolute inset-0 z-30 bg-white" />

        <div className="relative h-56 sm:h-64 w-full bg-[#101015]">
          {backdrop ? (
            <img
              src={backdrop}
              alt={currentPick.title}
              className="h-full w-full object-cover"
            />
          ) : null}
          <div className="absolute inset-0 bg-gradient-to-t from-[#191922] via-[#191922]/45 to-black/30" />

          <div className="absolute bottom-3.5 left-4 right-4 flex items-end gap-4">
            <div className="hidden sm:block h-32 w-22 shrink-0 overflow-hidden rounded-xl bg-[#252530] ring-1 ring-white/20 shadow-xl">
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

            {showInlineReroll && (
              <button
                type="button"
                onClick={() => void rollSuggestion('surprise', filters, pool)}
                className="fluid-press inline-flex items-center justify-center gap-2 rounded-xl bg-white/12 px-4 py-3 text-[0.86rem] font-bold text-white hover:bg-white/18 border border-white/12"
              >
                <RefreshCw className="h-4 w-4" />
                <span>Relancer</span>
              </button>
            )}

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
    );
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Surprise — Propose-moi un film, une série ou un animé"
      className="fixed inset-0 z-50 flex flex-col overflow-y-auto bg-[#0b0b0e] text-white"
      style={{
        backgroundImage:
          'radial-gradient(ellipse at top, rgba(229,9,20,0.10), transparent 52%)',
      }}
    >
      {/* En-tête plein écran fixe */}
      <div className="sticky top-0 z-20 border-b border-white/[0.08] bg-[#0b0b0e]/92 backdrop-blur-xl">
        <div className="safe-top mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3 md:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={handleBack}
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
                {isFilteredFullResult
                  ? 'Proposition selon vos filtres'
                  : 'Tirage instantané ou critères sur mesure'}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Mode filtré — Étape Résultat : plein écran pur pour la réflexion puis la carte + boutons en dessous */}
      {isFilteredFullResult ? (
        <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center gap-5 px-4 py-8 md:px-8">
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

          {thinking ? (
            <ThinkingStage fullScreen />
          ) : error ? (
            <>
              <div className="rounded-2xl bg-[#E50914]/14 border border-[#E50914]/35 p-6 text-center text-[0.9rem] text-white/90">
                {error}
              </div>
              <FilteredFooterButtons
                onReroll={() => {
                  setPool([]);
                  void rollSuggestion('filtered', filters, null);
                }}
                onEditFilters={() => setFilteredStep('configure')}
              />
            </>
          ) : (
            <>
              {renderResultCard(false)}
              <FilteredFooterButtons
                onReroll={() => void rollSuggestion('filtered', filters, pool)}
                onEditFilters={() => setFilteredStep('configure')}
              />
            </>
          )}
        </div>
      ) : (
        /* Mode Surprends-moi (inchangé) OU Étape 1 de Filtrer mon envie (filtres uniquement) */
        <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 px-4 py-6 md:px-8 md:py-8">
          {/* Sélecteur des 2 modes */}
          <div className="mx-auto grid w-full max-w-xl grid-cols-2 gap-1.5 rounded-2xl bg-[#14141a] p-1.5 border border-white/[0.08]">
            <button
              type="button"
              onClick={() => {
                setMode('surprise');
                setFilteredStep('configure');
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
                rollIdRef.current += 1;
                setThinking(false);
                setMode('filtered');
                setFilteredStep('configure');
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

          {mode === 'filtered' ? (
            /* Étape 1 filtrée : panneau de filtres propre + bouton Lancer le tirage */
            <div className="space-y-4 rounded-2xl bg-[#14141a] p-5 sm:p-6 border border-white/[0.08]">
              <p className="text-[0.8rem] text-white/55">
                Combinez librement : touchez plusieurs options dans chaque section.
              </p>
              <div>
                <div className="mb-1.5 text-[0.72rem] font-bold uppercase tracking-wide text-white/55">
                  Format
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {FORMAT_OPTIONS.map((opt) => (
                    <FilterChip
                      key={opt.id}
                      label={opt.label}
                      selected={isSelected('formats', opt.id)}
                      onClick={() => toggleFilter('formats', opt.id)}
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
                      selected={isSelected('moods', opt.id)}
                      onClick={() => toggleFilter('moods', opt.id)}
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
                      selected={isSelected('eras', opt.id)}
                      onClick={() => toggleFilter('eras', opt.id)}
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
                      selected={isSelected('styles', opt.id)}
                      onClick={() => toggleFilter('styles', opt.id)}
                    />
                  ))}
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  setPool([]);
                  void rollSuggestion('filtered', filters, null);
                }}
                className="fluid-press mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-[#E50914] px-5 py-3.5 text-[0.92rem] font-extrabold text-white hover:bg-[#f40612]"
              >
                <Sparkles className="h-4 w-4" />
                <span>Lancer le tirage</span>
              </button>
            </div>
          ) : (
            /* Mode Surprends-moi (sans filtre) */
            <div className="space-y-4">
              {thinking ? (
                <ThinkingStage fullScreen={false} />
              ) : error ? (
                <div className="rounded-2xl bg-[#E50914]/15 border border-[#E50914]/35 p-5 text-[0.88rem] text-white/90">
                  {error}
                </div>
              ) : (
                renderResultCard(true)
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function ThinkingStage({ fullScreen }: { fullScreen: boolean }) {
  return (
    <div
      className={
        fullScreen
          ? 'flex min-h-[380px] flex-col items-center justify-center gap-5'
          : 'flex h-[340px] flex-col items-center justify-center gap-5 rounded-3xl border border-white/[0.1] bg-[#13131a]'
      }
    >
      <div className="relative flex h-28 w-28 items-center justify-center">
        <div className="pointer-events-none absolute inset-0 rounded-full border-2 border-white/10" />
        <div className="animate-summon-ring pointer-events-none absolute inset-0 rounded-full border-2 border-transparent border-t-white/85 border-r-[#E50914]" />
        <div className="relative z-10 flex h-14 w-14 items-center justify-center rounded-full bg-[#1a1a23] border border-white/15">
          <Sparkles className="h-6 w-6 text-white/90" />
        </div>
      </div>
      <div className="flex flex-col items-center gap-1 text-center">
        <div className="text-[1.02rem] font-bold tracking-tight text-white">
          Réflexion en cours…
        </div>
        <div className="text-[0.8rem] text-white/55">
          Recherche d’un titre sur mesure
        </div>
      </div>
    </div>
  );
}

function FilteredFooterButtons({
  onReroll,
  onEditFilters,
}: {
  onReroll: () => void;
  onEditFilters: () => void;
}) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <button
        type="button"
        onClick={onReroll}
        className="fluid-press inline-flex items-center justify-center gap-2 rounded-xl bg-[#E50914] px-5 py-3.5 text-[0.9rem] font-extrabold text-white hover:bg-[#f40612]"
      >
        <RefreshCw className="h-4 w-4" />
        <span>Relancer</span>
      </button>
      <button
        type="button"
        onClick={onEditFilters}
        className="fluid-press inline-flex items-center justify-center gap-2 rounded-xl bg-white/10 px-5 py-3.5 text-[0.9rem] font-bold text-white hover:bg-white/16 border border-white/15"
      >
        <SlidersHorizontal className="h-4 w-4" />
        <span>Modifier les filtres</span>
      </button>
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
