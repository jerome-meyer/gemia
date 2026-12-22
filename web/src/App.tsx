import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CatalogCategory } from './api/catalogCurator.ts';
import {
  computeNextEpisodeTarget,
  resolveNextEpisodeSameProvider,
} from './api/orchestrator.ts';
import { checkDesktopUpdate, type AppUpdateInfo } from './api/updater.ts';
import { DesktopPlayerBar } from './components/DesktopPlayerBar.tsx';
import { FallbackPlayerSheet } from './components/FallbackPlayerSheet.tsx';
import type { NavTab } from './components/LiquidGlassNav.tsx';
import { NativeVideoModal } from './components/NativeVideoModal.tsx';
import { NetflixHeader } from './components/NetflixHeader.tsx';
import { RecommendModal } from './components/RecommendModal.tsx';
import { TasteOnboardingModal } from './components/TastePreferencesView.tsx';
import { UpdateModal } from './components/UpdateModal.tsx';
import { DEMO_DETAIL, DEMO_MOVIES, DEMO_PLAYBACK } from './data/demoData.ts';
import { getDesktopBridge } from './engine/desktopBridge.ts';
import {
  getVisibleCatalogCategories,
  resolveActiveCatalogCategory,
} from './engine/tastePreferences.ts';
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
  const visibleCategories = useMemo(
    () => getVisibleCatalogCategories(store.settings.tastePreferences),
    [store.settings.tastePreferences],
  );
  const effectiveActiveCategory = useMemo(
    () => resolveActiveCatalogCategory(activeCategory, store.settings.tastePreferences),
    [activeCategory, store.settings.tastePreferences],
  );
  useEffect(() => {
    if (activeCategory !== effectiveActiveCategory) {
      setActiveCategory(effectiveActiveCategory);
    }
  }, [activeCategory, effectiveActiveCategory]);
  const [searchQuery, setSearchQuery] = useState('');
  const [recommenderOpen, setRecommenderOpen] = useState(() => preview === 'recommend');

  const [selectedTarget, setSelectedTarget] = useState<SelectedMediaTarget | null>(() =>
    preview === 'detail' || preview === 'sheet' ? { item: DEMO_MOVIES[0] } : null,
  );

  const [searchShelvesCache, setSearchShelvesCache] = useState<DiscoveryShelf[] | null>(null);

  const [nativePlayback, setNativePlayback] = useState<ActivePlaybackContext | null>(null);
  const [desktopPlayback, setDesktopPlayback] = useState<ActivePlaybackContext | null>(null);
  const [desktopEmbedded, setDesktopEmbedded] = useState(false);
  const [desktopPosSec, setDesktopPosSec] = useState(0);
  const [desktopDurSec, setDesktopDurSec] = useState(0);
  const [desktopStatusMsg, setDesktopStatusMsg] = useState<string | null>(null);
  const [desktopErrorMsg, setDesktopErrorMsg] = useState<string | null>(null);
  const [resolvingNextEpisode, setResolvingNextEpisode] = useState(false);
  const [availableUpdate, setAvailableUpdate] = useState<AppUpdateInfo | null>(null);
  const [updateDownloading, setUpdateDownloading] = useState(false);
  const [updateProgress, setUpdateProgress] = useState<number | null>(null);
  const [updateError, setUpdateError] = useState<string | null>(null);
  const [detailNotice, setDetailNotice] = useState<string | null>(null);
  const [fallbackPlayback, setFallbackPlayback] = useState<ActivePlaybackContext | null>(() =>
    preview === 'sheet'
      ? { playback: DEMO_PLAYBACK, detail: DEMO_DETAIL, season: null, episode: null }
      : null,
  );

  const savedScrollRef = useRef<number>(0);
  const desktopPlaybackRef = useRef<ActivePlaybackContext | null>(null);
  const desktopLastSavedAtRef = useRef<number>(0);
  const desktopPosRef = useRef<number>(0);
  const desktopDurRef = useRef<number>(0);
  desktopPlaybackRef.current = desktopPlayback;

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

  const activePlaybackForNext = desktopPlayback ?? nativePlayback;
  const nextEpisodeTarget = useMemo(
    () =>
      computeNextEpisodeTarget(
        activePlaybackForNext?.detail ?? null,
        activePlaybackForNext?.season ?? null,
        activePlaybackForNext?.episode ?? null,
      ),
    [activePlaybackForNext?.detail, activePlaybackForNext?.episode, activePlaybackForNext?.season],
  );

  const saveDesktopWatchProgress = useCallback(
    (ctx: ActivePlaybackContext | null, positionSec: number, durationSec: number) => {
      if (!ctx?.detail || positionSec <= 2) return;
      const d = ctx.detail;
      store.upsertProgress({
        key: `${d.item.mediaType}:${d.item.id}:${ctx.season ?? 0}:${ctx.episode ?? 0}`,
        tmdbId: d.item.id,
        imdbId: d.imdbId,
        mediaType: d.item.mediaType,
        title: d.item.title,
        subtitle: ctx.playback.subtitle,
        posterPath: d.item.posterPath,
        backdropPath: d.item.backdropPath,
        season: ctx.season,
        episode: ctx.episode,
        positionSec,
        durationSec,
        updatedAt: Date.now(),
      });
    },
    [store],
  );

  const startPlayback = useCallback(
    async (
      playback: ResolvedPlayback,
      detail: MediaDetail | null,
      season: number | null,
      episode: number | null,
    ) => {
      const bridge = getDesktopBridge();
      if (!bridge) {
        setNativePlayback({ playback, detail, season, episode });
        return;
      }

      const startSec = detail
        ? (() => {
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
          })()
        : 0;
      const nextTarget = computeNextEpisodeTarget(detail, season, episode);
      const ctx: ActivePlaybackContext = { playback, detail, season, episode };
      setDesktopPlayback(ctx);
      setDesktopPosSec(startSec);
      setDesktopDurSec(0);
      desktopPosRef.current = startSec;
      desktopDurRef.current = 0;
      setDesktopStatusMsg('Ouverture de MPV…');
      setDesktopErrorMsg(null);

      const sourceBadge = [
        playback.source.resolutionLabel,
        playback.source.hdrTag,
        playback.source.audio.label,
      ]
        .filter(Boolean)
        .join(' · ');

      const res = await bridge.playWithMpv({
        url: playback.streamUrl,
        title: playback.title,
        subtitle: playback.subtitle,
        sourceBadge: sourceBadge || null,
        startSeconds: startSec,
        nextEpisodeLabel: nextTarget?.code ?? null,
        voiceBoost: store.settings.voiceBoostEnabled,
      });
      if (!res.ok) {
        setDesktopEmbedded(false);
        setDesktopStatusMsg(null);
        setDesktopErrorMsg(res.error || 'Impossible de lancer MPV');
      } else {
        setDesktopEmbedded(Boolean(res.embedded));
        setDesktopStatusMsg('Lecture en cours');
      }
    },
    [store.progress, store.settings.voiceBoostEnabled],
  );

  const handlePlayNextEpisode = useCallback(async () => {
    const activeCtx = desktopPlayback ?? nativePlayback;
    if (!activeCtx?.detail || !nextEpisodeTarget || resolvingNextEpisode) return;
    const { detail, playback } = activeCtx;
    const isDesktopCtx = Boolean(desktopPlayback);
    setResolvingNextEpisode(true);
    if (isDesktopCtx) {
      setDesktopStatusMsg(`Recherche ${nextEpisodeTarget.code}…`);
      setDesktopErrorMsg(null);
      void getDesktopBridge()?.syncHudSession?.({
        resolvingNextEpisode: true,
        statusMessage: `Recherche ${nextEpisodeTarget.code}…`,
        errorMessage: null,
      });
    }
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

        const bridge = getDesktopBridge();
        if (isDesktopCtx && bridge) {
          const nextCtx: ActivePlaybackContext = {
            playback: nextResolved,
            detail,
            season: nextEpisodeTarget.season,
            episode: nextEpisodeTarget.episode,
          };
          setDesktopPlayback(nextCtx);
          setDesktopPosSec(0);
          setDesktopDurSec(0);
          desktopPosRef.current = 0;
          desktopDurRef.current = 0;
          const afterNext = computeNextEpisodeTarget(
            detail,
            nextEpisodeTarget.season,
            nextEpisodeTarget.episode,
          );
          const nextSourceBadge = [
            nextResolved.source.resolutionLabel,
            nextResolved.source.hdrTag,
            nextResolved.source.audio.label,
          ]
            .filter(Boolean)
            .join(' · ');
          const res = await bridge.loadNextInMpv({
            url: nextResolved.streamUrl,
            title: nextResolved.title,
            subtitle: nextResolved.subtitle,
            sourceBadge: nextSourceBadge || null,
            startSeconds: 0,
            nextEpisodeLabel: afterNext?.code ?? null,
            voiceBoost: store.settings.voiceBoostEnabled,
          });
          if (!res.ok) {
            setDesktopErrorMsg(res.error || 'Impossible de charger l’épisode suivant dans MPV');
            setDesktopStatusMsg(null);
            void bridge.syncHudSession?.({
              errorMessage: res.error || 'Impossible de charger l’épisode suivant dans MPV',
              statusMessage: null,
            });
          } else {
            setDesktopEmbedded(Boolean(res.embedded ?? desktopEmbedded));
            setDesktopStatusMsg('Lecture en cours');
          }
        } else {
          setNativePlayback({
            playback: nextResolved,
            detail,
            season: nextEpisodeTarget.season,
            episode: nextEpisodeTarget.episode,
          });
        }
      } else {
        if (isDesktopCtx) {
          void getDesktopBridge()?.stopMpv();
          setDesktopPlayback(null);
        } else {
          setNativePlayback(null);
        }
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
      if (isDesktopCtx) {
        void getDesktopBridge()?.syncHudSession?.({ resolvingNextEpisode: false });
      }
    }
  }, [desktopEmbedded, desktopPlayback, nativePlayback, nextEpisodeTarget, resolvingNextEpisode, store.addons, store.settings]);

  const handlePlayNextRef = useRef(handlePlayNextEpisode);
  handlePlayNextRef.current = handlePlayNextEpisode;
  const voiceBoostSettingRef = useRef(store.settings.voiceBoostEnabled);
  voiceBoostSettingRef.current = store.settings.voiceBoostEnabled;

  // Écoute temps réel des événements IPC MPV sur Windows/Desktop
  useEffect(() => {
    const bridge = getDesktopBridge();
    if (!bridge) return;
    return bridge.onMpvEvent((ev) => {
      const ctx = desktopPlaybackRef.current;
      if (ev.type === 'started') {
        setDesktopStatusMsg('Lecture en cours');
        setDesktopErrorMsg(null);
        if (typeof ev.embedded === 'boolean') {
          setDesktopEmbedded(ev.embedded);
        }
      } else if (ev.type === 'progress') {
        desktopPosRef.current = ev.positionSec;
        desktopDurRef.current = ev.durationSec;
        setDesktopPosSec(ev.positionSec);
        setDesktopDurSec(ev.durationSec);
        const now = Date.now();
        if (now - desktopLastSavedAtRef.current >= 5000) {
          desktopLastSavedAtRef.current = now;
          saveDesktopWatchProgress(ctx, ev.positionSec, ev.durationSec);
        }
      } else if (ev.type === 'state') {
        if (
          typeof ev.voiceBoost === 'boolean' &&
          ev.voiceBoost !== voiceBoostSettingRef.current
        ) {
          store.updateSettings({ voiceBoostEnabled: ev.voiceBoost });
        }
      } else if (ev.type === 'ended') {
        saveDesktopWatchProgress(ctx, desktopPosRef.current, desktopDurRef.current);
        setDesktopStatusMsg(ev.reason === 'eof' ? 'Lecture terminée' : 'Lecture arrêtée');
      } else if (ev.type === 'next-requested') {
        void handlePlayNextRef.current();
      } else if (ev.type === 'switch-vlc-requested') {
        const cur = desktopPlaybackRef.current;
        if (cur) {
          saveDesktopWatchProgress(cur, desktopPosRef.current, desktopDurRef.current);
          void bridge.stopMpv();
          setDesktopEmbedded(false);
          setDesktopPlayback(null);
          void bridge.playWithVlc({
            url: cur.playback.streamUrl,
            title: cur.playback.title,
          });
        }
      } else if (ev.type === 'error') {
        setDesktopErrorMsg(ev.message);
        setDesktopStatusMsg(null);
      } else if (ev.type === 'closed') {
        saveDesktopWatchProgress(ctx, desktopPosRef.current, desktopDurRef.current);
        setDesktopEmbedded(false);
        setDesktopPlayback(null);
        setDesktopStatusMsg(null);
      }
    });
  }, [saveDesktopWatchProgress, store]);

  // Vérification silencieuse d'une mise à jour Windows Desktop au démarrage
  useEffect(() => {
    const bridge = getDesktopBridge();
    if (!bridge || demoMode) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void checkDesktopUpdate(bridge.appVersion)
        .then((info) => {
          if (!cancelled && info) setAvailableUpdate(info);
        })
        .catch(() => {
          // Silencieux en cas de hors-ligne ou rate-limit GitHub
        });
    }, 1800);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [demoMode]);

  const handleInstallDesktopUpdate = useCallback(async () => {
    if (!availableUpdate || updateDownloading) return;
    const bridge = getDesktopBridge();
    if (!bridge?.downloadAndInstallUpdate) {
      window.open(availableUpdate.downloadUrl, '_blank', 'noopener,noreferrer');
      return;
    }
    setUpdateDownloading(true);
    setUpdateProgress(0);
    setUpdateError(null);
    const unsub = bridge.onUpdateProgress?.(({ percent }) => {
      setUpdateProgress(percent);
    });
    try {
      const res = await bridge.downloadAndInstallUpdate({
        url: availableUpdate.downloadUrl,
        fileName: availableUpdate.assetName,
      });
      if (!res.ok) {
        setUpdateError(res.error || 'Échec du téléchargement de la mise à jour.');
        setUpdateDownloading(false);
      }
    } catch (err) {
      setUpdateError(err instanceof Error ? err.message : 'Erreur lors de la mise à jour.');
      setUpdateDownloading(false);
    } finally {
      unsub?.();
    }
  }, [availableUpdate, updateDownloading]);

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
          activeCategory={effectiveActiveCategory}
          visibleCategories={visibleCategories}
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
            category={effectiveActiveCategory}
            continueWatching={store.continueWatching}
            onRemoveProgress={store.removeProgress}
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
            onPlayCloudStream={(playback) => void startPlayback(playback, null, null, null)}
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
            onUpdateFound={(info) => {
              setUpdateError(null);
              setUpdateDownloading(false);
              setUpdateProgress(null);
              setAvailableUpdate(info);
            }}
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
              void startPlayback(playback, detail, season, episode)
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
        tastePreferences={store.settings.tastePreferences}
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
          void startPlayback(
            pb,
            fallbackPlayback?.detail ?? null,
            fallbackPlayback?.season ?? null,
            fallbackPlayback?.episode ?? null,
          );
        }}
      />

      {desktopPlayback && desktopEmbedded && (
        <div className="fixed inset-0 z-50 bg-black" aria-hidden="true" />
      )}

      {!desktopEmbedded && (
        <DesktopPlayerBar
          playback={desktopPlayback?.playback ?? null}
          positionSec={desktopPosSec}
          durationSec={desktopDurSec}
          statusMessage={desktopStatusMsg}
          errorMessage={desktopErrorMsg}
          nextEpisodeLabel={desktopPlayback ? nextEpisodeTarget?.code ?? null : null}
          resolvingNextEpisode={resolvingNextEpisode}
          onPlayNextEpisode={
            desktopPlayback && nextEpisodeTarget ? () => void handlePlayNextEpisode() : undefined
          }
          onSwitchToVlc={() => {
            const cur = desktopPlayback;
            const bridge = getDesktopBridge();
            if (!cur || !bridge) return;
            void bridge.stopMpv();
            setDesktopEmbedded(false);
            setDesktopPlayback(null);
            void bridge.playWithVlc({
              url: cur.playback.streamUrl,
              title: cur.playback.title,
            });
          }}
          onStop={() => {
            void getDesktopBridge()?.stopMpv();
            setDesktopEmbedded(false);
            setDesktopPlayback(null);
            setDesktopStatusMsg(null);
            setDesktopErrorMsg(null);
          }}
        />
      )}

      {!demoMode && !store.settings.hasCompletedTasteOnboarding && (
        <TasteOnboardingModal
          open
          initialPreferences={store.settings.tastePreferences}
          onSaveAndFinish={(prefs) =>
            store.updateSettings({
              tastePreferences: prefs,
              hasCompletedTasteOnboarding: true,
            })
          }
          onSkip={() => store.updateSettings({ hasCompletedTasteOnboarding: true })}
        />
      )}

      {availableUpdate && (
        <UpdateModal
          update={availableUpdate}
          downloading={updateDownloading}
          progressPercent={updateProgress}
          error={updateError}
          onInstall={() => void handleInstallDesktopUpdate()}
          onLater={() => {
            if (!updateDownloading) setAvailableUpdate(null);
          }}
        />
      )}
    </div>
  );
}
