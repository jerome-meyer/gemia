import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Check,
  EyeOff,
  Film,
  Heart,
  RotateCcw,
  Sparkles,
  Tv,
} from 'lucide-react';
import {
  ALL_MEDIA_TYPES,
  DEFAULT_TASTE_PREFERENCES,
  getTasteSummary,
  hasAnyTasteCustomization,
  normalizeTastePreferences,
  TASTE_GENRES,
} from '../engine/tastePreferences.ts';
import type { MediaType, TasteGenre, TastePreferences } from '../types/models.ts';

interface CategoryMeta {
  type: MediaType;
  title: string;
  subtitle: string;
  icon: typeof Film;
}

const CATEGORY_TILES: CategoryMeta[] = [
  { type: 'MOVIE', title: 'Films', subtitle: 'Cinéma, blockbusters & classiques', icon: Film },
  { type: 'TV', title: 'Séries', subtitle: 'Séries TV & mini-séries', icon: Tv },
  {
    type: 'ANIME',
    title: 'Animés',
    subtitle: 'Animation japonaise (Shōnen, Seinen…)',
    icon: Sparkles,
  },
];

interface TasteOnboardingModalProps {
  open: boolean;
  initialPreferences: TastePreferences;
  onSaveAndFinish: (prefs: TastePreferences) => void;
  onSkip: () => void;
}

export function TasteOnboardingModal({
  open,
  initialPreferences,
  onSaveAndFinish,
  onSkip,
}: TasteOnboardingModalProps) {
  const [step, setStep] = useState<1 | 2>(1);
  const [draft, setDraft] = useState<TastePreferences>(() =>
    normalizeTastePreferences(initialPreferences),
  );
  const [guardrailMsg, setGuardrailMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (step === 2) setStep(1);
        else onSkip();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [onSkip, open, step]);

  if (!open) return null;

  const toggleHiddenCategory = (type: MediaType) => {
    if (draft.hiddenCategories.includes(type)) {
      setGuardrailMsg(null);
      setDraft((prev) =>
        normalizeTastePreferences({
          ...prev,
          hiddenCategories: prev.hiddenCategories.filter((c) => c !== type),
        }),
      );
      return;
    }
    const nextHidden = [...draft.hiddenCategories, type];
    if (nextHidden.length >= ALL_MEDIA_TYPES.length) {
      setGuardrailMsg('Gardez au moins une catégorie principale active.');
      return;
    }
    setGuardrailMsg(null);
    setDraft((prev) =>
      normalizeTastePreferences({
        ...prev,
        hiddenCategories: nextHidden,
        preferredCategories: prev.preferredCategories.filter((c) => c !== type),
      }),
    );
  };

  const toggleHiddenGenre = (genre: TasteGenre) => {
    setGuardrailMsg(null);
    setDraft((prev) => {
      const exists = prev.hiddenGenres.includes(genre);
      const hiddenGenres = exists
        ? prev.hiddenGenres.filter((g) => g !== genre)
        : [...prev.hiddenGenres, genre];
      return normalizeTastePreferences({
        ...prev,
        hiddenGenres,
        preferredGenres: prev.preferredGenres.filter((g) => !hiddenGenres.includes(g)),
      });
    });
  };

  const togglePreferredCategory = (type: MediaType) => {
    setGuardrailMsg(null);
    setDraft((prev) => {
      const exists = prev.preferredCategories.includes(type);
      return normalizeTastePreferences({
        ...prev,
        preferredCategories: exists
          ? prev.preferredCategories.filter((c) => c !== type)
          : [...prev.preferredCategories, type],
      });
    });
  };

  const togglePreferredGenre = (genre: TasteGenre) => {
    setGuardrailMsg(null);
    setDraft((prev) => {
      const exists = prev.preferredGenres.includes(genre);
      return normalizeTastePreferences({
        ...prev,
        preferredGenres: exists
          ? prev.preferredGenres.filter((g) => g !== genre)
          : [...prev.preferredGenres, genre],
      });
    });
  };

  const visibleCats = CATEGORY_TILES.filter((t) => !draft.hiddenCategories.includes(t.type));
  const visibleGenres = TASTE_GENRES.filter((g) => !draft.hiddenGenres.includes(g.id));

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Personnaliser votre catalogue Gemio"
      className="fixed inset-0 z-[70] flex flex-col bg-[#0b0b0e] text-white"
    >
      <div className="pointer-events-none fixed inset-x-0 top-0 h-64 bg-gradient-to-b from-[#E50914]/15 to-transparent" />

      {/* En-tête */}
      <div className="relative z-10 border-b border-white/[0.08] bg-[#0b0b0e]/90 backdrop-blur-xl">
        <div className="safe-top mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-3.5 md:px-8">
          <div className="flex items-center gap-3">
            <span className="font-cinema-brand text-[1.6rem] leading-none text-[#E50914]">
              GEMIO
            </span>
            <span className="rounded-full bg-white/10 px-3 py-1 text-[0.72rem] font-bold text-white/90">
              Étape {step} / 2
            </span>
          </div>
          <button
            type="button"
            onClick={onSkip}
            className="fluid-press rounded-xl border border-white/15 bg-white/[0.06] px-4 py-2 text-[0.82rem] font-semibold text-white/85 hover:bg-white/12 hover:text-white"
          >
            Passer
          </button>
        </div>
      </div>

      {/* Corps scrollable */}
      <div className="relative z-10 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-3xl space-y-6 px-4 py-6 md:px-8 md:py-8">
          {step === 1 ? (
            <>
              <div className="space-y-1.5">
                <h1 className="text-[1.55rem] md:text-[1.9rem] font-extrabold tracking-tight text-white">
                  Ce que vous ne voulez pas voir
                </h1>
                <p className="text-[0.88rem] leading-relaxed text-white/65">
                  Masquez les catégories ou genres qui ne vous intéressent pas de l’accueil, des
                  découvertes et de Surprise. Ils resteront trouvables via la Recherche et
                  modifiables dans Réglages.
                </p>
              </div>

              {guardrailMsg && (
                <div className="rounded-xl border border-[#E50914]/40 bg-[#E50914]/15 px-4 py-2.5 text-[0.84rem] font-semibold text-[#ff8a90]">
                  {guardrailMsg}
                </div>
              )}

              <div className="space-y-2.5">
                <h2 className="text-[0.72rem] font-bold uppercase tracking-wider text-white/45">
                  Catégories principales à masquer
                </h2>
                <div className="grid gap-2.5 sm:grid-cols-3">
                  {CATEGORY_TILES.map((tile) => (
                    <CategoryTileButton
                      key={tile.type}
                      meta={tile}
                      selected={draft.hiddenCategories.includes(tile.type)}
                      mode="hide"
                      onClick={() => toggleHiddenCategory(tile.type)}
                    />
                  ))}
                </div>
              </div>

              <div className="space-y-2.5">
                <h2 className="text-[0.72rem] font-bold uppercase tracking-wider text-white/45">
                  Genres à masquer (optionnel)
                </h2>
                <div className="flex flex-wrap gap-2">
                  {TASTE_GENRES.map((genre) => (
                    <GenreChipButton
                      key={genre.id}
                      label={genre.label}
                      selected={draft.hiddenGenres.includes(genre.id)}
                      mode="hide"
                      onClick={() => toggleHiddenGenre(genre.id)}
                    />
                  ))}
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="space-y-1.5">
                <h1 className="text-[1.55rem] md:text-[1.9rem] font-extrabold tracking-tight text-white">
                  Ce que vous préférez
                </h1>
                <p className="text-[0.88rem] leading-relaxed text-white/65">
                  Sélectionnez vos catégories et genres favoris pour remonter en priorité les
                  sélections correspondantes sur votre écran d’accueil.
                </p>
              </div>

              <div className="space-y-2.5">
                <h2 className="text-[0.72rem] font-bold uppercase tracking-wider text-white/45">
                  Catégories préférées (optionnel)
                </h2>
                <div className="grid gap-2.5 sm:grid-cols-3">
                  {visibleCats.map((tile) => (
                    <CategoryTileButton
                      key={tile.type}
                      meta={tile}
                      selected={draft.preferredCategories.includes(tile.type)}
                      mode="prefer"
                      onClick={() => togglePreferredCategory(tile.type)}
                    />
                  ))}
                </div>
              </div>

              <div className="space-y-2.5">
                <h2 className="text-[0.72rem] font-bold uppercase tracking-wider text-white/45">
                  Genres préférés (optionnel)
                </h2>
                <div className="flex flex-wrap gap-2">
                  {visibleGenres.map((genre) => (
                    <GenreChipButton
                      key={genre.id}
                      label={genre.label}
                      selected={draft.preferredGenres.includes(genre.id)}
                      mode="prefer"
                      onClick={() => togglePreferredGenre(genre.id)}
                    />
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Pied de page fixe */}
      <div className="relative z-10 border-t border-white/[0.08] bg-[#0b0b0e]/95 backdrop-blur-xl safe-bottom">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-3.5 md:px-8">
          {step === 2 ? (
            <button
              type="button"
              onClick={() => setStep(1)}
              className="fluid-press rounded-xl border border-white/15 bg-white/[0.07] px-5 py-2.5 text-[0.86rem] font-bold text-white hover:bg-white/14"
            >
              Retour
            </button>
          ) : (
            <span className="text-[0.78rem] text-white/45">
              Modifiable à tout moment dans Réglages
            </span>
          )}

          {step === 1 ? (
            <button
              type="button"
              onClick={() => setStep(2)}
              className="fluid-press rounded-xl bg-[#E50914] px-6 py-2.5 text-[0.88rem] font-extrabold text-white shadow-[0_6px_22px_-4px_rgba(229,9,20,0.65)] hover:bg-[#f40612]"
            >
              Suivant
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onSaveAndFinish(normalizeTastePreferences(draft))}
              className="fluid-press rounded-xl bg-[#E50914] px-6 py-2.5 text-[0.88rem] font-extrabold text-white shadow-[0_6px_22px_-4px_rgba(229,9,20,0.65)] hover:bg-[#f40612]"
            >
              Terminer
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

interface TastePreferencesPageProps {
  preferences: TastePreferences;
  onChange: (next: TastePreferences) => void;
  onBack: () => void;
}

export function TastePreferencesPage({
  preferences,
  onChange,
  onBack,
}: TastePreferencesPageProps) {
  const prefs = normalizeTastePreferences(preferences);
  const [guardrailMsg, setGuardrailMsg] = useState<string | null>(null);

  const toggleHiddenCategory = (type: MediaType) => {
    if (prefs.hiddenCategories.includes(type)) {
      setGuardrailMsg(null);
      onChange(
        normalizeTastePreferences({
          ...prefs,
          hiddenCategories: prefs.hiddenCategories.filter((c) => c !== type),
        }),
      );
      return;
    }
    const nextHidden = [...prefs.hiddenCategories, type];
    if (nextHidden.length >= ALL_MEDIA_TYPES.length) {
      setGuardrailMsg('Gardez au moins une catégorie principale active.');
      return;
    }
    setGuardrailMsg(null);
    onChange(
      normalizeTastePreferences({
        ...prefs,
        hiddenCategories: nextHidden,
        preferredCategories: prefs.preferredCategories.filter((c) => c !== type),
      }),
    );
  };

  const toggleHiddenGenre = (genre: TasteGenre) => {
    setGuardrailMsg(null);
    const exists = prefs.hiddenGenres.includes(genre);
    const hiddenGenres = exists
      ? prefs.hiddenGenres.filter((g) => g !== genre)
      : [...prefs.hiddenGenres, genre];
    onChange(
      normalizeTastePreferences({
        ...prefs,
        hiddenGenres,
        preferredGenres: prefs.preferredGenres.filter((g) => !hiddenGenres.includes(g)),
      }),
    );
  };

  const togglePreferredCategory = (type: MediaType) => {
    setGuardrailMsg(null);
    const exists = prefs.preferredCategories.includes(type);
    const preferredCategories = exists
      ? prefs.preferredCategories.filter((c) => c !== type)
      : [...prefs.preferredCategories, type];
    onChange(
      normalizeTastePreferences({
        ...prefs,
        preferredCategories,
        hiddenCategories: prefs.hiddenCategories.filter((c) => !preferredCategories.includes(c)),
      }),
    );
  };

  const togglePreferredGenre = (genre: TasteGenre) => {
    setGuardrailMsg(null);
    const exists = prefs.preferredGenres.includes(genre);
    const preferredGenres = exists
      ? prefs.preferredGenres.filter((g) => g !== genre)
      : [...prefs.preferredGenres, genre];
    onChange(
      normalizeTastePreferences({
        ...prefs,
        preferredGenres,
        hiddenGenres: prefs.hiddenGenres.filter((g) => !preferredGenres.includes(g)),
      }),
    );
  };

  const visibleCats = CATEGORY_TILES.filter((t) => !prefs.hiddenCategories.includes(t.type));
  const visibleGenres = TASTE_GENRES.filter((g) => !prefs.hiddenGenres.includes(g.id));

  return (
    <div className="min-h-dvh pt-16 md:pt-20 pb-36 md:pb-20">
      <div className="mx-auto max-w-4xl">
        {/* En-tête sticky */}
        <div className="sticky top-[58px] md:top-[66px] z-30 border-b border-white/[0.06] bg-[#0b0b0e]/92 px-4 py-3.5 backdrop-blur-xl md:px-8">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={onBack}
                aria-label="Retour aux réglages"
                className="fluid-press flex h-10 w-10 items-center justify-center rounded-full border border-white/12 bg-white/[0.07] text-white hover:bg-white/14"
              >
                <ArrowLeft className="h-5 w-5" />
              </button>
              <div>
                <h1 className="text-[1.35rem] md:text-[1.6rem] font-extrabold text-white">
                  Goûts &amp; Catégories
                </h1>
                <p className="text-[0.78rem] text-white/55">{getTasteSummary(prefs)}</p>
              </div>
            </div>

            {hasAnyTasteCustomization(prefs) && (
              <button
                type="button"
                onClick={() => {
                  setGuardrailMsg(null);
                  onChange(DEFAULT_TASTE_PREFERENCES);
                }}
                className="fluid-press inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.07] px-3.5 py-2 text-[0.8rem] font-semibold text-white hover:bg-white/14"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Réinitialiser</span>
              </button>
            )}
          </div>
        </div>

        <div className="space-y-6 px-4 pt-6 md:px-8">
          {guardrailMsg && (
            <div className="rounded-xl border border-[#E50914]/40 bg-[#E50914]/15 px-4 py-2.5 text-[0.84rem] font-semibold text-[#ff8a90]">
              {guardrailMsg}
            </div>
          )}

          {/* Section 1 : Contenus masqués */}
          <section className="rounded-2xl border border-white/[0.09] bg-[#14141a] p-5 md:p-6 space-y-5">
            <div className="space-y-1">
              <h2 className="text-[1.05rem] font-bold text-white">
                Ce que vous ne voulez pas voir
              </h2>
              <p className="text-[0.82rem] leading-relaxed text-white/60">
                Les catégories et genres masqués disparaissent de la navigation, de l’accueil, des
                rayons découverte et de Surprise (mais restent trouvables si vous tapez leur titre
                dans Recherche).
              </p>
            </div>

            <div className="space-y-2.5">
              <div className="text-[0.7rem] font-bold uppercase tracking-wider text-white/45">
                Catégories principales
              </div>
              <div className="grid gap-2.5 sm:grid-cols-3">
                {CATEGORY_TILES.map((tile) => (
                  <CategoryTileButton
                    key={tile.type}
                    meta={tile}
                    selected={prefs.hiddenCategories.includes(tile.type)}
                    mode="hide"
                    onClick={() => toggleHiddenCategory(tile.type)}
                  />
                ))}
              </div>
            </div>

            <div className="space-y-2.5">
              <div className="text-[0.7rem] font-bold uppercase tracking-wider text-white/45">
                Genres à masquer
              </div>
              <div className="flex flex-wrap gap-2">
                {TASTE_GENRES.map((genre) => (
                  <GenreChipButton
                    key={genre.id}
                    label={genre.label}
                    selected={prefs.hiddenGenres.includes(genre.id)}
                    mode="hide"
                    onClick={() => toggleHiddenGenre(genre.id)}
                  />
                ))}
              </div>
            </div>
          </section>

          {/* Section 2 : Préférés */}
          <section className="rounded-2xl border border-white/[0.09] bg-[#14141a] p-5 md:p-6 space-y-5">
            <div className="space-y-1">
              <h2 className="text-[1.05rem] font-bold text-white">Ce que vous préférez</h2>
              <p className="text-[0.82rem] leading-relaxed text-white/60">
                Les sélections de l’écran d’accueil correspondant à vos favoris sont remontées en
                priorité.
              </p>
            </div>

            <div className="space-y-2.5">
              <div className="text-[0.7rem] font-bold uppercase tracking-wider text-white/45">
                Catégories préférées
              </div>
              <div className="grid gap-2.5 sm:grid-cols-3">
                {visibleCats.map((tile) => (
                  <CategoryTileButton
                    key={tile.type}
                    meta={tile}
                    selected={prefs.preferredCategories.includes(tile.type)}
                    mode="prefer"
                    onClick={() => togglePreferredCategory(tile.type)}
                  />
                ))}
              </div>
            </div>

            <div className="space-y-2.5">
              <div className="text-[0.7rem] font-bold uppercase tracking-wider text-white/45">
                Genres préférés
              </div>
              <div className="flex flex-wrap gap-2">
                {visibleGenres.map((genre) => (
                  <GenreChipButton
                    key={genre.id}
                    label={genre.label}
                    selected={prefs.preferredGenres.includes(genre.id)}
                    mode="prefer"
                    onClick={() => togglePreferredGenre(genre.id)}
                  />
                ))}
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

function CategoryTileButton({
  meta,
  selected,
  mode,
  onClick,
}: {
  meta: CategoryMeta;
  selected: boolean;
  mode: 'hide' | 'prefer';
  onClick: () => void;
}) {
  const Icon = meta.icon;
  const isHide = mode === 'hide';
  return (
    <button
      type="button"
      onClick={onClick}
      className={`fluid-press flex flex-col items-start gap-2.5 rounded-2xl border p-4 text-left transition-all ${
        selected
          ? isHide
            ? 'border-[#E50914] bg-[#E50914]/18 text-white'
            : 'border-[#30d158] bg-[#30d158]/16 text-white'
          : 'border-white/12 bg-white/[0.04] text-white/90 hover:bg-white/[0.09]'
      }`}
    >
      <div className="flex w-full items-center justify-between gap-2">
        <span
          className={`flex h-9 w-9 items-center justify-center rounded-xl ${
            selected
              ? isHide
                ? 'bg-[#E50914]/30 text-white'
                : 'bg-[#30d158]/30 text-white'
              : 'bg-white/10 text-white/75'
          }`}
        >
          <Icon className="h-4.5 w-4.5" />
        </span>

        {selected && (
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[0.68rem] font-extrabold text-white ${
              isHide ? 'bg-[#E50914]' : 'bg-[#30d158] text-black'
            }`}
          >
            {isHide ? <EyeOff className="h-3 w-3" /> : <Heart className="h-3 w-3" />}
            <span>{isHide ? 'Masqué' : 'Préféré'}</span>
          </span>
        )}
      </div>

      <div>
        <div className="text-[0.95rem] font-bold">{meta.title}</div>
        <div className="mt-0.5 text-[0.75rem] text-white/55">{meta.subtitle}</div>
      </div>
    </button>
  );
}

function GenreChipButton({
  label,
  selected,
  mode,
  onClick,
}: {
  label: string;
  selected: boolean;
  mode: 'hide' | 'prefer';
  onClick: () => void;
}) {
  const isHide = mode === 'hide';
  return (
    <button
      type="button"
      onClick={onClick}
      className={`fluid-press inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-[0.82rem] font-semibold transition-colors ${
        selected
          ? isHide
            ? 'border-[#E50914] bg-[#E50914]/25 text-white'
            : 'border-white bg-white text-black'
          : 'border-white/14 bg-white/[0.06] text-white/80 hover:bg-white/12 hover:text-white'
      }`}
    >
      {selected && (isHide ? <EyeOff className="h-3.5 w-3.5" /> : <Check className="h-3.5 w-3.5" />)}
      <span>{label}</span>
    </button>
  );
}
