import { useCallback, useEffect, useState } from 'react';
import { DEFAULT_TORRENTIO_URL } from '../api/stremio.ts';
import type {
  AppSettings,
  MediaItem,
  StremioAddonConfig,
  WatchProgressEntry,
} from '../types/models.ts';

const KEYS = {
  settings: 'gemio_web_settings_v1',
  addons: 'gemio_web_addons_v1',
  favorites: 'gemio_web_favorites_v1',
  progress: 'gemio_web_progress_v1',
};

export const DEFAULT_SETTINGS: AppSettings = {
  torBoxApiKey: '',
  tmdbApiKey: '',
  c411ApiKey: '',
  c411BaseUrl: 'https://c411.org/api',
  c411Enabled: false,
  tr4kerApiKey: '',
  tr4kerBaseUrl: 'https://tr4ker.net/api/torznab',
  tr4kerEnabled: false,
  privateTrackersFallbackOnly: true,
  confirmBeforePrivateUncached: true,
  traktClientId: '',
  traktClientSecret: '',
  traktAccessToken: '',
  traktRefreshToken: '',
  traktUsername: '',
  playerChoice: 'default',
  autoQualityByNetwork: true,
  requireFrOrEnSub: true,
  minResolution: 480,
};

const DEFAULT_ADDONS: StremioAddonConfig[] = [
  {
    baseUrl: DEFAULT_TORRENTIO_URL,
    name: 'Torrentio (Officiel — sans clé)',
    description: 'Scraper principal Option B souveraine (résolution directe via votre API TorBox).',
    enabled: true,
    isBuiltIn: true,
  },
];

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return { ...fallback, ...(JSON.parse(raw) as Partial<T>) };
  } catch {
    return fallback;
  }
}

function readArray<T>(key: string, fallback: T[]): T[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : fallback;
  } catch {
    return fallback;
  }
}

export function useGemioStore() {
  const [settings, setSettings] = useState<AppSettings>(() =>
    readJson(KEYS.settings, DEFAULT_SETTINGS),
  );
  const [addons, setAddons] = useState<StremioAddonConfig[]>(() => {
    const loaded = readArray<StremioAddonConfig>(KEYS.addons, DEFAULT_ADDONS);
    if (!loaded.some((a) => a.baseUrl === DEFAULT_TORRENTIO_URL)) {
      return [...DEFAULT_ADDONS, ...loaded];
    }
    return loaded;
  });
  const [favorites, setFavorites] = useState<MediaItem[]>(() =>
    readArray<MediaItem>(KEYS.favorites, []),
  );
  const [progress, setProgress] = useState<WatchProgressEntry[]>(() =>
    readArray<WatchProgressEntry>(KEYS.progress, []),
  );

  useEffect(() => {
    localStorage.setItem(KEYS.settings, JSON.stringify(settings));
  }, [settings]);

  useEffect(() => {
    localStorage.setItem(KEYS.addons, JSON.stringify(addons));
  }, [addons]);

  useEffect(() => {
    localStorage.setItem(KEYS.favorites, JSON.stringify(favorites));
  }, [favorites]);

  useEffect(() => {
    localStorage.setItem(KEYS.progress, JSON.stringify(progress));
  }, [progress]);

  const updateSettings = useCallback((patch: Partial<AppSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const toggleFavorite = useCallback((item: MediaItem) => {
    setFavorites((prev) => {
      const exists = prev.some((f) => f.id === item.id && f.mediaType === item.mediaType);
      if (exists) return prev.filter((f) => !(f.id === item.id && f.mediaType === item.mediaType));
      return [item, ...prev];
    });
  }, []);

  const isFavorite = useCallback(
    (id: number, mediaType: MediaItem['mediaType']) =>
      favorites.some((f) => f.id === id && f.mediaType === mediaType),
    [favorites],
  );

  const upsertProgress = useCallback((entry: WatchProgressEntry) => {
    setProgress((prev) => {
      const filtered = prev.filter((p) => p.key !== entry.key);
      return [entry, ...filtered].slice(0, 30);
    });
  }, []);

  const addAddon = useCallback((addon: StremioAddonConfig) => {
    setAddons((prev) => {
      const filtered = prev.filter((a) => a.baseUrl !== addon.baseUrl);
      return [...filtered, addon];
    });
  }, []);

  const toggleAddon = useCallback((baseUrl: string, enabled: boolean) => {
    setAddons((prev) => prev.map((a) => (a.baseUrl === baseUrl ? { ...a, enabled } : a)));
  }, []);

  const removeAddon = useCallback((baseUrl: string) => {
    setAddons((prev) => prev.filter((a) => a.baseUrl !== baseUrl || a.isBuiltIn));
  }, []);

  return {
    settings,
    updateSettings,
    addons,
    addAddon,
    toggleAddon,
    removeAddon,
    favorites,
    toggleFavorite,
    isFavorite,
    progress,
    upsertProgress,
  };
}

export type GemioStore = ReturnType<typeof useGemioStore>;
