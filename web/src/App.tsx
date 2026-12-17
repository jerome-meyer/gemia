import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CatalogCategory } from './api/catalogCurator.ts';
import {
  computeNextEpisodeTarget,
  resolveNextEpisodeSameProvider,
} from './api/orchestrator.ts';
import { FallbackPlayerSheet } from './components/FallbackPlayerSheet.tsx';
import type { NavTab } from './components/LiquidGlassNav.tsx';
import { NativeVideoModal } from './components/NativeVideoModal.tsx';
import { NetflixHeader } from './components/NetflixHeader.tsx';
import { RecommendModal } from './components/RecommendModal.tsx';
import { DEMO_DETAIL, DEMO_MOVIES, DEMO_PLAYBACK } from './data/demoData.ts';
import { DetailScreen } from './screens/DetailScreen.tsx';
import { HomeScreen } from './screens/HomeScreen.tsx';
import { LibraryScreen } from './screens/LibraryScreen.tsx';
import { SearchScreen, type DiscoveryShelf } from './screens/SearchScreen.tsx';
import { SettingsScreen } from './screens/SettingsScreen.tsx';
import { useGemioStore } from './store/useGemioStore.ts';
import type { MediaDetail, MediaItem, ResolvedPlayback } from './types/models.ts';

interface ActivePlaybackContext {
  playback: ResolvedPlayback;
  detail: MediaDetail | null;
  season: number | null;
  episode: number | null;
}

export interface SelectedMediaTarget {
  item: MediaItem;
  initialSeason?: number | null;
  initialEpisode?: number | null;
}

interface HistoryRouteState {
  tab: NavTab;
  category: CatalogCategory;
  selected: SelectedMediaTarget | null;
}

function getPreviewParam(): string | null {
  try {
    return new URLSearchParams(window.location.search).get('preview');
  } catch {
    return null;
  }
}

export function App() {
  const store = useGemioStore();
  const preview = useMemo(() => getPreviewParam(), []);
  const demoMode = Boolean(preview);

  const [activeTab, setActiveTab] = useState<NavTab>(() => {
    if (preview === 'search') return 'search';
    if (preview === 'library') return 'library';
    if (preview === 'settings') return 'settings';
    return 'home';
  });
  const [activeCategory, setActiveCategory] = useState<CatalogCategory>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [recommenderOpen, setRecommenderOpen] = useState(() => preview === 'recommend');

  const [selectedTarget, setSelectedTarget] = useState<SelectedMediaTarget | null>(() =>
    preview === 'detail' || preview === 'sheet' ? { item: DEMO_MOVIES[0] } : null,
  );

  const [searchShelvesCache, setSearchShelvesCache] = useState<DiscoveryShelf[] | null>(null);

  const [nativePlayback, setNativePlayback] = useState<ActivePlaybackContext | null>(null);
  const [resolvingNextEpisode, setResolvingNextEpisode] = useState(false);
  const [detailNotice, setDetailNotice] = useState<string | null>(null);
  const [fallbackPlayback, setFallbackPlayback] = useState<ActivePlaybackContext | null>(() =>
    preview === 'sheet'
      ? { playback: DEMO_PLAYBACK, detail: DEMO_DETAIL, season: null, episode: null }
      : null,
  );

  const savedScrollRef = useRef<number>(0);

  useEffect(() => {
    const initialState: HistoryRouteState = {
      tab: activeTab,
      category: activeCategory,
      selected: selectedTarget,
    };
    try {
      window.history.replaceState(initialState, '');
    } catch {
      // Ignorer dans les environnements restreints
    }

    const onPopState = (event: PopStateEvent) => {
      const state = event.state as HistoryRouteState | null;
      if (state) {
        setActiveTab(state.tab);
        if (state.category) setActiveCategory(state.category);
        setSelectedTarget(state.selected);
        if (!state.selected) {
          requestAnimationFrame(() => {
            window.scrollTo({ top: savedScrollRef.current, behavior: 'instant' as ScrollBehavior });
          });
        }
      } else {
        setSelectedTarget(null);
      }
    };

    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pushHistory = useCallback(
    (tab: NavTab, category: CatalogCategory, selected: SelectedMediaTarget | null) => {
      try {
        const state: HistoryRouteState = { tab, category, selected };
        window.history.pushState(state, '');
      } catch {
        // Non-bloquant
      }
    },
    [],
  );

  const handleSelectTab = useCallback(
    (tab: NavTab) => {
      const changed = tab !== activeTab || selectedTarget !== null;
      setSelectedTarget(null);
      setActiveTab(tab);
      if (tab !== 'search' && searchQuery) {
        setSearchQuery('');
      }
      savedScrollRef.current = 0;
      if (changed) {
        pushHistory(tab, activeCategory, null);
      }
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    },
    [activeCategory, activeTab, pushHistory, searchQuery, selectedTarget],
  );

  const handleSelectCategory = useCallback(
    (category: CatalogCategory) => {
      const changed = activeTab !== 'home' || category !== activeCategory || selectedTarget !== null;
      setSelectedTarget(null);
      setActiveTab('home');
      setActiveCategory(category);
      if (searchQuery) setSearchQuery('');
      savedScrollRef.current = 0;
      if (changed) {
        pushHistory('home', category, null);
      }
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    },
    [activeCategory, activeTab, pushHistory, searchQuery, selectedTarget],
  );

  const handleOpenMedia = useCallback(
    (item: MediaItem, initialSeason?: number | null, initialEpisode?: number | null) => {
      savedScrollRef.current = window.scrollY;
      setDetailNotice(null);
      const target: SelectedMediaTarget = { item, initialSeason, initialEpisode };
      setSelectedTarget(target);
      pushHistory(activeTab, activeCategory, target);
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    },
    [activeCategory, activeTab, pushHistory],
  );

  const nextEpisodeTarget = useMemo(
    () =>
      computeNextEpisodeTarget(
        nativePlayback?.detail ?? null,
        nativePlayback?.season ?? null,
        nativePlayback?.episode ?? null,
      ),
    [nativePlayback?.detail, nativePlayback?.episode, nativePlayback?.season],
  );

  const handlePlayNextEpisode = useCallback(async () => {
    if (!nativePlayback?.detail || !nextEpisodeTarget || resolvingNextEpisode) return;
    const { detail, playback } = nativePlayback;
    setResolvingNextEpisode(true);
    try {
      const nextResolved = await resolveNextEpisodeSameProvider({
        detail,
        currentPlayback: playback,
        nextSeason: nextEpisodeTarget.season,
        nextEpisode: nextEpisodeTarget.episode,
        settings: store.settings,
        addons: store.addons,
      });

      if (nextResolved) {
        setDetailNotice(null);
        setSelectedTarget({
          item: detail.item,
          initialSeason: nextEpisodeTarget.season,
          initialEpisode: nextEpisodeTarget.episode,
        });
        setNativePlayback({
          playback: nextResolved,
          detail,
          season: nextEpisodeTarget.season,
          episode: nextEpisodeTarget.episode,
        });
      } else {
        setNativePlayback(null);
        setSelectedTarget({
          item: detail.item,
          initialSeason: nextEpisodeTarget.season,
          initialEpisode: nextEpisodeTarget.episode,
        });
        setDetailNotice(
          `Aucune source trouvée chez ${playback.source.providerBadge} pour ${nextEpisodeTarget.code} — choisissez votre source ci-dessous.`,
        );
      }
    } finally {
      setResolvingNextEpisode(false);
    }
  }, [nativePlayback, nextEpisodeTarget, resolvingNextEpisode, store.addons, store.settings]);

  const handleBackFromDetail = useCallback(() => {
    setSelectedTarget(null);
    requestAnimationFrame(() => {
      window.scrollTo({ top: savedScrollRef.current, behavior: 'instant' as ScrollBehavior });
    });
  }, []);

  const findInitialPosition = useCallback(
    (detail: MediaDetail | null, season: number | null, episode: number | null) => {
      if (!detail) return 0;
      const key = `${detail.item.mediaType}:${detail.item.id}:${season ?? 0}:${episode ?? 0}`;
      const entry = store.progress.find((p) => p.key === key);
      if (!entry) return 0;
      if (
        entry.durationSec > 0 &&
        (entry.positionSec / entry.durationSec >= 0.95 ||
          entry.durationSec - entry.positionSec < 30)
      ) {
        return 0;
      }
      return entry.positionSec;
    },
    [store.progress],
  );

  const watchedKeys = useMemo(
    () => new Set(store.progress.map((p) => `${p.mediaType}:${p.tmdbId}`)),
    [store.progress],
  );

  const isFullyConfigured = Boolean(
    store.settings.tmdbApiKey.trim() &&
      (store.settings.torBoxApiKey.trim() || store.settings.allDebridApiKey.trim()),
  );

  return (
    <div className="min-h-dvh bg-[#0b0b0e] text-white">
      {!selectedTarget && (
        <NetflixHeader
          activeTab={activeTab}
          activeCategory={activeCategory}
          searchQuery={searchQuery}
          isConfigured={isFullyConfigured}
          recommenderOpen={recommenderOpen}
          hideMobileBottomBar={Boolean(selectedTarget)}
          onSelectCategory={handleSelectCategory}
          onSelectTab={handleSelectTab}
          onSearchQueryChange={setSearchQuery}
          onOpenRecommender={() => setRecommenderOpen(true)}
        />
      )}

      <main>
        <div className={selectedTarget || activeTab !== 'home' ? 'hidden' : 'block'}>
          <HomeScreen
            settings={store.settings}
            category={activeCategory}
            continueWatching={store.continueWatching}
            isFavorite={store.isFavorite}
            onToggleFavorite={store.toggleFavorite}
            onSelectMedia={handleOpenMedia}
            onOpenRecommender={() => setRecommenderOpen(true)}
            onOpenSettings={() => handleSelectTab('settings')}
            demoMode={demoMode}
          />
        </div>

        <div className={selectedTarget || activeTab !== 'search' ? 'hidden' : 'block'}>
          <SearchScreen
            query={searchQuery}
            onQueryChange={setSearchQuery}
            settings={store.settings}
            shelvesCache={searchShelvesCache}
            onSaveShelvesCache={setSearchShelvesCache}
            onSelectMedia={handleOpenMedia}
            onOpenRecommender={() => setRecommenderOpen(true)}
            demoMode={demoMode}
          />
        </div>

        {!selectedTarget && activeTab === 'library' && (
          <LibraryScreen
            settings={store.settings}
            favorites={store.favorites}
            progress={store.continueWatching}
            onSelectMedia={handleOpenMedia}
            onRemoveProgress={store.removeProgress}
            onPlayCloudStream={(playback) =>
              setNativePlayback({ playback, detail: null, season: null, episode: null })
            }
            onOpenCloudFallback={(playback) =>
              setFallbackPlayback({ playback, detail: null, season: null, episode: null })
            }
          />
        )}

        {!selectedTarget && activeTab === 'settings' && (
          <SettingsScreen
            settings={store.settings}
            onUpdateSettings={store.updateSettings}
            addons={store.addons}
            onAddAddon={store.addAddon}
            onToggleAddon={store.toggleAddon}
            onRemoveAddon={store.removeAddon}
            demoMode={demoMode}
          />
        )}

        {selectedTarget && (
          <DetailScreen
            key={`${selectedTarget.item.mediaType}:${selectedTarget.item.id}`}
            media={selectedTarget.item}
            initialSeason={selectedTarget.initialSeason ?? null}
            initialEpisode={selectedTarget.initialEpisode ?? null}
            progress={store.progress}
            settings={store.settings}
            addons={store.addons}
            isFavorite={store.isFavorite(selectedTarget.item.id, selectedTarget.item.mediaType)}
            onToggleFavorite={store.toggleFavorite}
            onBack={handleBackFromDetail}
            onStartNativePlayback={(playback, detail, season, episode) =>
              setNativePlayback({ playback, detail, season, episode })
            }
            onOpenFallbackSheet={(playback, detail, season, episode) =>
              setFallbackPlayback({ playback, detail, season, episode })
            }
            externalNotice={detailNotice}
            onClearExternalNotice={() => setDetailNotice(null)}
            demoMode={demoMode}
          />
        )}
      </main>

      <RecommendModal
        open={recommenderOpen}
        tmdbApiKey={store.settings.tmdbApiKey}
        demoMode={demoMode}
        watchedKeys={watchedKeys}
        isFavorite={store.isFavorite}
        onToggleFavorite={store.toggleFavorite}
        onSelectMedia={(item) => handleOpenMedia(item)}
        onOpenSettings={() => handleSelectTab('settings')}
        onClose={() => setRecommenderOpen(false)}
      />

      <NativeVideoModal
        playback={nativePlayback?.playback ?? null}
        detail={nativePlayback?.detail ?? null}
        season={nativePlayback?.season ?? null}
        episode={nativePlayback?.episode ?? null}
        initialPositionSec={findInitialPosition(
          nativePlayback?.detail ?? null,
          nativePlayback?.season ?? null,
          nativePlayback?.episode ?? null,
        )}
        settings={store.settings}
        pausedByOverlay={Boolean(fallbackPlayback)}
        onClose={() => setNativePlayback(null)}
        onSaveProgress={store.upsertProgress}
        onTraktTokensRefreshed={(tokens) =>
          store.updateSettings({
            traktAccessToken: tokens.accessToken,
            traktRefreshToken: tokens.refreshToken,
          })
        }
        onOpenFallbackPlayers={() => {
          if (nativePlayback) {
            setFallbackPlayback(nativePlayback);
          }
        }}
        nextEpisodeLabel={nextEpisodeTarget?.code ?? null}
        resolvingNextEpisode={resolvingNextEpisode}
        onPlayNextEpisode={nextEpisodeTarget ? () => void handlePlayNextEpisode() : undefined}
      />

      <FallbackPlayerSheet
        open={Boolean(fallbackPlayback)}
        onClose={() => setFallbackPlayback(null)}
        playback={fallbackPlayback?.playback ?? null}
        preferredPlayer={store.settings.playerChoice}
        onOpenNativePlayer={(pb) => {
          setNativePlayback({
            playback: pb,
            detail: fallbackPlayback?.detail ?? null,
            season: fallbackPlayback?.season ?? null,
            episode: fallbackPlayback?.episode ?? null,
          });
        }}
      />
    </div>
  );
}
