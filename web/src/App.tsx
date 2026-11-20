import { useCallback, useMemo, useState } from 'react';
import { FallbackPlayerSheet } from './components/FallbackPlayerSheet.tsx';
import { LiquidGlassNav, type NavTab } from './components/LiquidGlassNav.tsx';
import { NativeVideoModal } from './components/NativeVideoModal.tsx';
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

  const [selectedMedia, setSelectedMedia] = useState<MediaItem | null>(() =>
    preview === 'detail' || preview === 'sheet' ? DEMO_MOVIES[0] : null,
  );

  const [searchShelvesCache, setSearchShelvesCache] = useState<DiscoveryShelf[] | null>(null);

  const [nativePlayback, setNativePlayback] = useState<ActivePlaybackContext | null>(null);
  const [fallbackPlayback, setFallbackPlayback] = useState<ActivePlaybackContext | null>(() =>
    preview === 'sheet'
      ? { playback: DEMO_PLAYBACK, detail: DEMO_DETAIL, season: null, episode: null }
      : null,
  );

  const handleSelectTab = useCallback((tab: NavTab) => {
    setSelectedMedia(null);
    setActiveTab(tab);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, []);

  const findInitialPosition = useCallback(
    (detail: MediaDetail | null, season: number | null, episode: number | null) => {
      if (!detail) return 0;
      const key = `${detail.item.mediaType}:${detail.item.id}:${season ?? 0}:${episode ?? 0}`;
      return store.progress.find((p) => p.key === key)?.positionSec ?? 0;
    },
    [store.progress],
  );

  return (
    <div className="min-h-dvh bg-[#06070b] text-white">
      <LiquidGlassNav activeTab={activeTab} onSelectTab={handleSelectTab} />

      <main className="md:pl-[248px]">
        {selectedMedia ? (
          <DetailScreen
            media={selectedMedia}
            settings={store.settings}
            addons={store.addons}
            isFavorite={store.isFavorite(selectedMedia.id, selectedMedia.mediaType)}
            onToggleFavorite={store.toggleFavorite}
            onBack={() => setSelectedMedia(null)}
            onStartNativePlayback={(playback, detail, season, episode) =>
              setNativePlayback({ playback, detail, season, episode })
            }
            onOpenFallbackSheet={(playback, detail, season, episode) =>
              setFallbackPlayback({ playback, detail, season, episode })
            }
            demoMode={demoMode}
          />
        ) : activeTab === 'home' ? (
          <HomeScreen
            settings={store.settings}
            progress={store.progress}
            isFavorite={store.isFavorite}
            onToggleFavorite={store.toggleFavorite}
            onSelectMedia={setSelectedMedia}
            onOpenSettings={() => handleSelectTab('settings')}
            demoMode={demoMode}
          />
        ) : activeTab === 'search' ? (
          <SearchScreen
            settings={store.settings}
            shelvesCache={searchShelvesCache}
            onSaveShelvesCache={setSearchShelvesCache}
            onSelectMedia={setSelectedMedia}
            demoMode={demoMode}
          />
        ) : activeTab === 'library' ? (
          <LibraryScreen
            settings={store.settings}
            favorites={store.favorites}
            progress={store.progress}
            onSelectMedia={setSelectedMedia}
            onPlayCloudStream={(playback) =>
              setNativePlayback({ playback, detail: null, season: null, episode: null })
            }
            onOpenCloudFallback={(playback) =>
              setFallbackPlayback({ playback, detail: null, season: null, episode: null })
            }
          />
        ) : (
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
      </main>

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
        onClose={() => setNativePlayback(null)}
        onSaveProgress={store.upsertProgress}
        onOpenFallbackPlayers={() => {
          if (nativePlayback) {
            setFallbackPlayback(nativePlayback);
          }
        }}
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
