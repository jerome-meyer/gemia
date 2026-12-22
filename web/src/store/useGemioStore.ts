import { useCallback, useEffect, useMemo, useState } from 'react';
import { DEFAULT_TORRENTIO_URL } from '../api/stremio.ts';
import {
  DEFAULT_TASTE_PREFERENCES,
  normalizeTastePreferences,
} from '../engine/tastePreferences.ts';
import type {
  AppSettings,
  DebridProvider,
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

const TRIMMED_STRING_KEYS: (keyof AppSettings)[] = [
  'torBoxApiKey',
  'allDebridApiKey',
  'tmdbApiKey',
  'traktClientId',
  'traktClientSecret',
  'traktAccessToken',
  'traktRefreshToken',
  'corsProxyUrl',
];

export const DEFAULT_SETTINGS: AppSettings = {
  debridProvider: 'torbox',
  torBoxApiKey: '',
  allDebridApiKey: '',
  tmdbApiKey: '',
  traktClientId: '',
  traktClientSecret: '',
  traktAccessToken: '',
  traktRefreshToken: '',
  traktUsername: '',
  playerChoice: 'default',
  voiceBoostEnabled: true,
  autoQualityByNetwork: true,
  requireFrOrEnSub: true,
  minResolution: 480,
  corsProxyUrl: '',
  tastePreferences: DEFAULT_TASTE_PREFERENCES,
  hasCompletedTasteOnboarding: false,
};

/**
 * Retourne le débrideur actif en tenant compte de la préférence et des clés configurées.
 */
export function resolveActiveDebridProvider(settings: AppSettings): DebridProvider {
  if (settings.debridProvider === 'alldebrid' && settings.allDebridApiKey.trim()) {
    return 'alldebrid';
  }
  if (settings.debridProvider === 'torbox' && settings.torBoxApiKey.trim()) {
    return 'torbox';
  }
  if (settings.allDebridApiKey.trim() && !settings.torBoxApiKey.trim()) {
    return 'alldebrid';
  }
  return settings.debridProvider;
}

export function getActiveDebridApiKey(settings: AppSettings): string {
  const provider = resolveActiveDebridProvider(settings);
  return provider === 'alldebrid'
    ? settings.allDebridApiKey.trim()
    : settings.torBoxApiKey.trim();
}

function sanitizeSettingsPatch(patch: Partial<AppSettings>): Partial<AppSettings> {
  const cleaned: Partial<AppSettings> = { ...patch };
  for (const key of TRIMMED_STRING_KEYS) {
    const val = cleaned[key];
    if (typeof val === 'string') {
      (cleaned as Record<string, unknown>)[key] = val.trim();
    }
  }
  if (cleaned.tastePreferences !== undefined) {
    cleaned.tastePreferences = normalizeTastePreferences(cleaned.tastePreferences);
  }
  return cleaned;
}

const DEFAULT_ADDONS: StremioAddonConfig[] = [
  {
    baseUrl: DEFAULT_TORRENTIO_URL,
    name: 'Torrentio (Officiel — sans clé)',
    description: 'Scraper principal Option B souveraine (résolution directe via TorBox ou AllDebrid).',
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

/**
 * Retourne la liste « Reprendre la lecture » dédupliquée (1 seule carte par film/série,
 * correspondant au dernier épisode regardé) et sans les contenus déjà terminés (>= 95%).
 */
export function buildContinueWatchingList(progress: WatchProgressEntry[]): WatchProgressEntry[] {
  const sorted = [...progress].sort((a, b) => b.updatedAt - a.updatedAt);
  const seenMedia = new Set<string>();
  const result: WatchProgressEntry[] = [];

  for (const entry of sorted) {
    const mediaKey = `${entry.mediaType}:${entry.tmdbId}`;
    if (seenMedia.has(mediaKey)) continue;
    seenMedia.add(mediaKey);
    const ratio = entry.durationSec > 0 ? entry.positionSec / entry.durationSec : 0;
    if (ratio >= 0.95 && entry.mediaType === 'MOVIE') continue;
    result.push(entry);
  }
  return result;
}

export function useGemioStore() {
  const [settings, setSettings] = useState<AppSettings>(() => {
    const loaded = readJson(KEYS.settings, DEFAULT_SETTINGS);
    return { ...loaded, ...sanitizeSettingsPatch(loaded) };
  });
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
    const cleaned = sanitizeSettingsPatch(patch);
    setSettings((prev) => ({ ...prev, ...cleaned }));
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
      return [entry, ...filtered].slice(0, 60);
    });
  }, []);

  const removeProgress = useCallback((key: string) => {
    setProgress((prev) => {
      const target = prev.find((p) => p.key === key);
      if (!target) return prev.filter((p) => p.key !== key);
      return prev.filter(
        (p) => p.key !== key && !(p.mediaType === target.mediaType && p.tmdbId === target.tmdbId),
      );
    });
  }, []);

  const continueWatching = useMemo(() => buildContinueWatchingList(progress), [progress]);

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
    continueWatching,
    upsertProgress,
    removeProgress,
  };
}

export type GemioStore = ReturnType<typeof useGemioStore>;
