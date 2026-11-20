import { useCallback, useEffect, useState } from 'react';
import { Bookmark, Check, Play, RefreshCw, Settings, Star } from 'lucide-react';
import {
  getPopularAnime,
  getTopRatedMovies,
  getTrendingMovies,
  getTrendingTv,
} from '../api/tmdb.ts';
import { ContinueWatchingCard, PosterCard } from '../components/MediaCards.tsx';
import { DEMO_ANIME, DEMO_MOVIES, DEMO_PROGRESS, DEMO_SERIES } from '../data/demoData.ts';
import {
  mediaTypeLabel,
  tmdbBackdrop,
  type AppSettings,
  type MediaItem,
  type WatchProgressEntry,
} from '../types/models.ts';

interface HomeData {
  movies: MediaItem[];
  series: MediaItem[];
  anime: MediaItem[];
  classics: MediaItem[];
}

interface HomeScreenProps {
  settings: AppSettings;
  progress: WatchProgressEntry[];
  isFavorite: (id: number, type: MediaItem['mediaType']) => boolean;
  onToggleFavorite: (item: MediaItem) => void;
  onSelectMedia: (item: MediaItem) => void;
  onOpenSettings: () => void;
  demoMode: boolean;
}

export function HomeScreen({
  settings,
  progress,
  isFavorite,
  onToggleFavorite,
  onSelectMedia,
  onOpenSettings,
  demoMode,
}: HomeScreenProps) {
  const [data, setData] = useState<HomeData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const hasTmdb = Boolean(settings.tmdbApiKey.trim());
  const effectiveProgress = demoMode ? DEMO_PROGRESS : progress;

  const loadCatalog = useCallback(async () => {
    if (demoMode) {
      setData({
        movies: DEMO_MOVIES,
        series: DEMO_SERIES,
        anime: DEMO_ANIME,
        classics: [...DEMO_MOVIES].reverse(),
      });
      setError(null);
      return;
    }
    if (!settings.tmdbApiKey.trim()) {
      setData(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [movies, series, anime, classics] = await Promise.all([
        getTrendingMovies(settings.tmdbApiKey),
        getTrendingTv(settings.tmdbApiKey),
        getPopularAnime(settings.tmdbApiKey),
        getTopRatedMovies(settings.tmdbApiKey),
      ]);
      setData({ movies, series, anime, classics });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors du chargement TMDB');
    } finally {
      setLoading(false);
    }
  }, [demoMode, settings.tmdbApiKey]);

  useEffect(() => {
    void loadCatalog();
  }, [loadCatalog]);

  const hero = data?.movies[0] ?? null;
  const heroBackdrop = hero ? tmdbBackdrop(hero.backdropPath) : null;

  return (
    <div className="min-h-dvh pb-32 md:pb-12">
      {/* Header épuré iOS 26 : uniquement le titre Gemio + bouton Rafraîchir */}
      <header className="safe-top sticky top-0 z-30 flex items-center justify-between px-4 pb-3 pt-3 md:px-8 bg-gradient-to-b from-[#06070b]/92 via-[#06070b]/70 to-transparent backdrop-blur-md">
        <div className="text-[1.45rem] font-extrabold tracking-[-0.03em] text-white">Gemio</div>
        <button
          type="button"
          onClick={() => void loadCatalog()}
          disabled={loading}
          aria-label="Actualiser le catalogue"
          className="fluid-press ios26-glass-clear flex h-10 w-10 items-center justify-center rounded-full text-white disabled:opacity-50"
        >
          <RefreshCw className={`h-4.5 w-4.5 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </header>

      {/* Onboarding si TMDB non configuré */}
      {!hasTmdb && !demoMode && (
        <section className="mx-4 mt-4 md:mx-8">
          <div className="ios26-surface-card rounded-[28px] p-6 max-w-2xl">
            <div className="type-overline">Configuration initiale</div>
            <h1 className="type-display mt-2 text-white">Bienvenue sur Gemio Web & iOS</h1>
            <p className="mt-3 text-[0.92rem] leading-relaxed text-white/70">
              Ajoutez votre clé API <strong>TMDB</strong> (catalogue) et votre clé{' '}
              <strong>TorBox</strong> et/ou <strong>AllDebrid</strong> (streaming direct) dans les
              réglages. Vos clés restent stockées localement dans votre navigateur.
            </p>
            <div className="mt-4 grid gap-2.5 sm:grid-cols-2 text-[0.8rem] text-white/75">
              <div className="rounded-2xl bg-white/[0.04] p-3 border border-white/8">
                <div className="font-semibold text-white">Lecteurs iOS & Web</div>
                <p className="mt-1 text-white/60">
                  Lecteur par défaut du téléphone (Safari / AirPlay / PiP), VLC, Outplayer et Infuse.
                </p>
              </div>
              <div className="rounded-2xl bg-white/[0.04] p-3 border border-white/8">
                <div className="font-semibold text-white">Débridage direct TorBox & AllDebrid</div>
                <p className="mt-1 text-white/60">
                  Torrentio & Addons Stremio en Option B souveraine, synchronisation Trakt et Cloud.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onOpenSettings}
              className="fluid-press mt-5 inline-flex items-center gap-2 rounded-full bg-white px-5 py-3 text-[0.9rem] font-bold text-[#06070b]"
            >
              <Settings className="h-4 w-4" />
              Configurer mes clés API
            </button>
          </div>
        </section>
      )}

      {error && (
        <div className="mx-4 mt-3 md:mx-8 rounded-2xl bg-[#ff453a]/15 border border-[#ff453a]/30 px-4 py-3 text-[0.86rem] text-[#ff8b85]">
          {error}
        </div>
      )}

      {/* Apple TV Immersive Hero */}
      {hero && (
        <section className="relative mx-4 mt-1 md:mx-8 overflow-hidden rounded-[28px] ring-1 ring-white/12">
          <div className="relative aspect-[4/5] sm:aspect-[16/9] max-h-[500px] w-full bg-[#121521]">
            {heroBackdrop && (
              <img
                src={heroBackdrop}
                alt={hero.title}
                className="h-full w-full object-cover"
              />
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-[#06070b] via-[#06070b]/40 to-transparent" />
            <div className="absolute inset-x-5 bottom-5 sm:inset-x-7 sm:bottom-7 max-w-xl">
              <div className="flex items-center gap-2 text-[0.74rem] font-semibold text-white/80">
                <span className="rounded-full bg-white/15 px-2.5 py-0.5 backdrop-blur-md">
                  {mediaTypeLabel(hero.mediaType)}
                </span>
                {hero.releaseYear && <span>{hero.releaseYear}</span>}
                {hero.voteAverage > 0 && (
                  <span className="inline-flex items-center gap-1">
                    <Star className="h-3 w-3 fill-[#ffd60a] text-[#ffd60a]" />
                    {hero.voteAverage.toFixed(1)}
                  </span>
                )}
              </div>

              <h1 className="type-display mt-2 text-white">{hero.title}</h1>
              {hero.overview && (
                <p className="mt-2 line-clamp-2 text-[0.86rem] leading-relaxed text-white/75">
                  {hero.overview}
                </p>
              )}

              <div className="mt-4 flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => onSelectMedia(hero)}
                  className="fluid-press inline-flex items-center gap-2 rounded-full bg-white px-5 py-2.5 text-[0.88rem] font-bold text-[#06070b]"
                >
                  <Play className="h-4 w-4 fill-current" />
                  Regarder
                </button>
                <button
                  type="button"
                  onClick={() => onToggleFavorite(hero)}
                  className="fluid-press ios26-glass-clear inline-flex items-center gap-2 rounded-full px-4 py-2.5 text-[0.86rem] font-semibold text-white"
                >
                  {isFavorite(hero.id, hero.mediaType) ? (
                    <>
                      <Check className="h-4 w-4 text-[#30d158]" />
                      Dans ma liste
                    </>
                  ) : (
                    <>
                      <Bookmark className="h-4 w-4" />
                      Ma liste
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Reprendre la lecture */}
      {effectiveProgress.length > 0 && (
        <section className="mt-7">
          <h2 className="type-section px-4 md:px-8 text-white">Reprendre la lecture</h2>
          <div className="no-scrollbar mt-3 flex gap-3.5 overflow-x-auto px-4 md:px-8 pb-2">
            {effectiveProgress.map((entry) => (
              <ContinueWatchingCard
                key={entry.key}
                entry={entry}
                onClick={() =>
                  onSelectMedia({
                    id: entry.tmdbId,
                    mediaType: entry.mediaType,
                    title: entry.title,
                    originalTitle: entry.title,
                    overview: '',
                    posterPath: entry.posterPath,
                    backdropPath: entry.backdropPath,
                    releaseYear: null,
                    voteAverage: 0,
                    genreIds: [],
                    originalLanguage: null,
                  })
                }
              />
            ))}
          </div>
        </section>
      )}

      {/* Shelves Apple TV */}
      {data && (
        <div className="mt-7 space-y-7">
          <ShelfRow title="Films du moment" items={data.movies} onSelect={onSelectMedia} />
          <ShelfRow title="Séries tendances" items={data.series} onSelect={onSelectMedia} />
          <ShelfRow title="Animés populaires" items={data.anime} onSelect={onSelectMedia} />
          <ShelfRow title="Grands classiques" items={data.classics} onSelect={onSelectMedia} />
        </div>
      )}
    </div>
  );
}

function ShelfRow({
  title,
  items,
  onSelect,
}: {
  title: string;
  items: MediaItem[];
  onSelect: (item: MediaItem) => void;
}) {
  if (items.length === 0) return null;
  return (
    <section>
      <h2 className="type-section px-4 md:px-8 text-white">{title}</h2>
      <div className="no-scrollbar mt-3 flex gap-3.5 overflow-x-auto px-4 md:px-8 pb-2">
        {items.map((item) => (
          <PosterCard
            key={`${item.mediaType}:${item.id}`}
            item={item}
            onClick={() => onSelect(item)}
          />
        ))}
      </div>
    </section>
  );
}
