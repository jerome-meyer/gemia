import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bookmark,
  Check,
  Dices,
  Film,
  Loader2,
  Play,
  RefreshCw,
  SlidersHorizontal,
  Star,
  X,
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
  { id: 'ALL', label: 'Tout (Film / Série / Animé)' },
  { id: 'MOVIE', label: 'Film' },
  { id: 'TV', label: 'Série' },
  { id: 'ANIME', label: 'Animé' },
];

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
  const [currentPick, setCurrentPick] = useState<MediaItem | null>(null);
  const [pool, setPool] = useState<MediaItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const seenInSessionRef = useRef<Set<string>>(new Set());

  const rollSuggestion = useCallback(
    async (
      targetMode: 'surprise' | 'filtered',
      targetFilters: RecommendationFilters,
      reusePool: MediaItem[] | null = null,
    ) => {
      // S'il reste des candidats non vus dans le tirage courant, pioche instantanément (< 10ms)
      if (reusePool && reusePool.length > 0) {
        const nextIdx = reusePool.findIndex((item) => {
          const k = `${item.mediaType}:${item.id}`;
          return !seenInSessionRef.current.has(k) && !watchedKeys.has(k);
        });
        if (nextIdx >= 0) {
          const chosen = reusePool[nextIdx];
          seenInSessionRef.current.add(`${chosen.mediaType}:${chosen.id}`);
          setCurrentPick(chosen);
          setPool(reusePool.filter((_, idx) => idx !== nextIdx));
          return;
        }
      }

      setLoading(true);
      setError(null);
      try {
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
          setCurrentPick(null);
          setPool([]);
          setError('Aucun titre trouvé avec ces critères précis. Essayez d’élargir un filtre.');
        } else {
          const [first, ...rest] = usable;
          seenInSessionRef.current.add(`${first.mediaType}:${first.id}`);
          setCurrentPick(first);
          setPool(rest);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Erreur lors de la recherche d’une idée');
      } finally {
        setLoading(false);
      }
    },
    [demoMode, tmdbApiKey, watchedKeys],
  );

  // Dès l'ouverture, propose immédiatement une idée sans friction
  useEffect(() => {
    if (!open) return;
    if (!currentPick && !loading) {
      void rollSuggestion(mode, filters, null);
    }
  }, [currentPick, filters, loading, mode, open, rollSuggestion]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, open]);

  if (!open) return null;

  const updateFilter = <K extends keyof RecommendationFilters>(
    key: K,
    val: RecommendationFilters[K],
  ) => {
    const next = { ...filters, [key]: val };
    setFilters(next);
    setPool([]);
    void rollSuggestion('filtered', next, null);
  };

  const backdrop = currentPick ? tmdbBackdrop(currentPick.backdropPath) : null;
  const poster = currentPick ? tmdbPoster(currentPick.posterPath) : null;
  const usingDemoFallback = !demoMode && !tmdbApiKey.trim();

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Propose-moi un film, une série ou un animé"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-md p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`relative max-h-[92dvh] w-full ${
          mode === 'filtered' ? 'max-w-5xl' : 'max-w-3xl'
        } overflow-y-auto rounded-t-[26px] sm:rounded-[24px] bg-[#141419] border border-white/12 shadow-[0_28px_80px_rgba(0,0,0,0.9)] transition-[max-width] duration-200`}
      >
        {/* Barre supérieure de la modale */}
        <div className="sticky top-0 z-20 flex items-center justify-between gap-3 border-b border-white/[0.08] bg-[#141419]/95 px-5 py-4 backdrop-blur-xl">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#E50914] text-white">
              <Dices className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-[1.05rem] font-extrabold tracking-[-0.015em] text-white">
                Qu’est-ce qu’on regarde ?
              </h2>
              <p className="text-[0.75rem] text-white/55">
                Au hasard en 1 clic ou filtré selon votre envie du moment
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="fluid-press flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/18"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        <div className="space-y-5 p-5 sm:p-6">
          {/* Sélecteur des 2 modes : Sans idée vs Filtrer mon envie */}
          <div className="grid grid-cols-2 gap-2 rounded-2xl bg-black/45 p-1.5 border border-white/[0.07]">
            <button
              type="button"
              onClick={() => {
                setMode('surprise');
                setPool([]);
                void rollSuggestion('surprise', filters, null);
              }}
              className={`fluid-press flex items-center justify-center gap-2 rounded-xl py-2.5 text-[0.84rem] font-bold transition-colors ${
                mode === 'surprise'
                  ? 'bg-[#E50914] text-white shadow'
                  : 'text-white/65 hover:text-white'
              }`}
            >
              <Dices className="h-4 w-4" />
              <span>Sans idée · Surprends-moi</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setMode('filtered');
                setPool([]);
                void rollSuggestion('filtered', filters, null);
              }}
              className={`fluid-press flex items-center justify-center gap-2 rounded-xl py-2.5 text-[0.84rem] font-bold transition-colors ${
                mode === 'filtered'
                  ? 'bg-white text-black shadow'
                  : 'text-white/65 hover:text-white'
              }`}
            >
              <SlidersHorizontal className="h-4 w-4" />
              <span>Filtrer mon envie</span>
            </button>
          </div>

          {/* Contenu principal : côte à côte sur desktop en mode filtré pour voir la suggestion en temps réel */}
          <div
            className={
              mode === 'filtered'
                ? 'grid gap-5 lg:grid-cols-[1fr_1.05fr] lg:items-start'
                : 'space-y-4'
            }
          >
            {/* Panneau de filtres rapides si mode 'filtered' actif */}
            {mode === 'filtered' && (
              <div className="space-y-3 rounded-2xl bg-white/[0.03] p-4 border border-white/[0.08]">
                <div>
                  <div className="mb-1.5 text-[0.72rem] font-semibold uppercase tracking-wide text-white/55">
                    Format
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {FORMAT_OPTIONS.map((opt) => (
                      <FilterChip
                        key={opt.id}
                        label={opt.label}
                        selected={filters.format === opt.id}
                        onClick={() => updateFilter('format', opt.id)}
                      />
                    ))}
                  </div>
                </div>

                <div>
                  <div className="mb-1.5 text-[0.72rem] font-semibold uppercase tracking-wide text-white/55">
                    Ambiance &amp; Genre
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {MOOD_OPTIONS.map((opt) => (
                      <FilterChip
                        key={opt.id}
                        label={opt.label}
                        selected={filters.mood === opt.id}
                        onClick={() => updateFilter('mood', opt.id)}
                      />
                    ))}
                  </div>
                </div>

                <div>
                  <div className="mb-1.5 text-[0.72rem] font-semibold uppercase tracking-wide text-white/55">
                    Époque
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {ERA_OPTIONS.map((opt) => (
                      <FilterChip
                        key={opt.id}
                        label={opt.label}
                        selected={filters.era === opt.id}
                        onClick={() => updateFilter('era', opt.id)}
                      />
                    ))}
                  </div>
                </div>

                <div>
                  <div className="mb-1.5 text-[0.72rem] font-semibold uppercase tracking-wide text-white/55">
                    Type de recommandation
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {STYLE_OPTIONS.map((opt) => (
                      <FilterChip
                        key={opt.id}
                        label={`${opt.label} (${opt.hint})`}
                        selected={filters.style === opt.id}
                        onClick={() => updateFilter('style', opt.id)}
                      />
                    ))}
                  </div>
                </div>
              </div>
            )}

            <div className="space-y-4">
              {usingDemoFallback && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white/[0.05] border border-white/10 px-3.5 py-2.5 text-[0.76rem] text-white/75">
                  <span>
                    Mode aperçu. Ajoutez votre clé TMDB pour tirer parmi des milliers de titres
                    réels.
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

              {/* Carte de résultat proposée */}
              {loading ? (
                <div className="flex h-64 flex-col items-center justify-center gap-3 rounded-2xl bg-black/40 border border-white/[0.07]">
                  <Loader2 className="h-7 w-7 animate-spin text-[#E50914]" />
                  <span className="text-[0.86rem] text-white/65">
                    Recherche d’une pépite adaptée…
                  </span>
                </div>
              ) : error ? (
                <div className="rounded-2xl bg-[#E50914]/15 border border-[#E50914]/35 p-4 text-[0.86rem] text-white/90">
                  {error}
                </div>
              ) : currentPick ? (
                <div className="overflow-hidden rounded-2xl bg-[#1b1b22] border border-white/12 shadow-xl">
                  <div className="relative h-48 sm:h-52 w-full bg-[#101015]">
                    {backdrop ? (
                      <img
                        src={backdrop}
                        alt={currentPick.title}
                        className="h-full w-full object-cover"
                      />
                    ) : null}
                    <div className="absolute inset-0 bg-gradient-to-t from-[#1b1b22] via-[#1b1b22]/45 to-transparent" />

                    <div className="absolute bottom-3 left-4 right-4 flex items-end gap-4">
                      <div className="hidden sm:block h-28 w-20 shrink-0 overflow-hidden rounded-lg bg-[#252530] ring-1 ring-white/20 shadow-lg">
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
                        <div className="flex flex-wrap items-center gap-2 text-[0.73rem] font-bold">
                          <span className="rounded bg-[#E50914] px-2 py-0.5 text-white">
                            {mediaTypeLabel(currentPick.mediaType)}
                          </span>
                          {currentPick.releaseYear && (
                            <span className="text-white/80">{currentPick.releaseYear}</span>
                          )}
                          {currentPick.voteAverage > 0 && (
                            <span className="inline-flex items-center gap-1 rounded bg-black/60 px-2 py-0.5 text-white">
                              <Star className="h-3 w-3 fill-[#f5c518] text-[#f5c518]" />
                              {currentPick.voteAverage.toFixed(1)}
                            </span>
                          )}
                        </div>
                        <h3 className="mt-1.5 text-[1.35rem] sm:text-[1.5rem] font-extrabold leading-tight text-white">
                          {currentPick.title}
                        </h3>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-4 p-4 sm:p-5">
                    <p className="text-[0.88rem] leading-relaxed text-white/78 line-clamp-4">
                      {currentPick.overview ||
                        'Aucune description française disponible pour ce titre, ouvrez la fiche pour consulter les détails et les sources.'}
                    </p>

                    <div className="flex flex-wrap items-center gap-2.5 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          const chosen = currentPick;
                          onClose();
                          onSelectMedia(chosen);
                        }}
                        className="fluid-press inline-flex flex-1 sm:flex-initial items-center justify-center gap-2 rounded-lg bg-white px-5 py-2.5 text-[0.88rem] font-extrabold text-black hover:bg-white/90"
                      >
                        <Play className="h-4 w-4 fill-current" />
                        <span>Voir les sources &amp; Regarder</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => void rollSuggestion(mode, filters, pool)}
                        className="fluid-press inline-flex items-center justify-center gap-2 rounded-lg bg-white/12 px-4 py-2.5 text-[0.86rem] font-bold text-white hover:bg-white/18 border border-white/12"
                      >
                        <RefreshCw className="h-4 w-4" />
                        <span>Autre proposition</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onToggleFavorite(currentPick)}
                        className="fluid-press inline-flex items-center justify-center gap-1.5 rounded-lg bg-white/[0.07] px-3.5 py-2.5 text-[0.84rem] font-semibold text-white hover:bg-white/14 border border-white/10"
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
          : 'bg-white/[0.07] text-white/72 hover:bg-white/14 hover:text-white border border-white/[0.08]'
      }`}
    >
      {label}
    </button>
  );
}
