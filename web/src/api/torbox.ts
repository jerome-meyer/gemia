import type { TorBoxFile, TorBoxTorrent, TorBoxUser } from '../types/models.ts';
import { isUsingBuiltInLocalProxy, proxyFetch } from './proxyFetch.ts';

const BASE = 'https://api.torbox.app/v1/api';
const VIDEO_EXTS = new Set(['mkv', 'mp4', 'avi', 'mov', 'm4v', 'webm', 'ts', 'm2ts']);

async function torBoxJson<T = Record<string, unknown>>(
  url: string,
  apiKey: string,
  init: RequestInit = {},
): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${apiKey.trim()}`);
  const resp = await proxyFetch(url, { ...init, headers });
  const text = await resp.text();
  let parsed: Record<string, unknown> | null = null;
  try {
    parsed = JSON.parse(text) as Record<string, unknown>;
  } catch {
    parsed = null;
  }
  if (!resp.ok) {
    const detail =
      (parsed?.detail as string | undefined) ||
      (parsed?.error as string | undefined) ||
      `HTTP ${resp.status}`;
    throw new Error(`TorBox : ${detail}`);
  }
  return (parsed ?? {}) as T;
}

export async function getTorBoxUser(apiKey: string): Promise<TorBoxUser> {
  if (!apiKey.trim()) throw new Error('Clé API TorBox vide');
  const res = await torBoxJson<{ data?: Record<string, unknown> }>(
    `${BASE}/user/me?settings=false`,
    apiKey,
  );
  const d = res.data ?? {};
  const plan = Number(d.plan ?? 0);
  const planName =
    plan === 1
      ? 'Essential'
      : plan === 2
        ? 'Pro'
        : plan === 3
          ? 'Standard'
          : d.is_subscribed
            ? 'Abonné'
            : 'Gratuit';
  return {
    email: String(d.email ?? 'Compte TorBox'),
    planName,
    totalDownloadedBytes: Number(d.total_bytes_downloaded ?? 0),
    isSubscribed: Boolean(d.is_subscribed ?? plan > 0),
  };
}

export async function checkTorBoxCached(apiKey: string, hashes: string[]): Promise<Set<string>> {
  const clean = [...new Set(hashes.map((h) => h.toLowerCase().trim()).filter((h) => h.length >= 32))];
  const cached = new Set<string>();
  if (!apiKey.trim() || clean.length === 0) return cached;

  for (let i = 0; i < clean.length; i += 40) {
    const chunk = clean.slice(i, i + 40);
    const url = new URL(`${BASE}/torrents/checkcached`);
    url.searchParams.set('format', 'object');
    url.searchParams.set('list_files', 'false');
    // L'API TorBox attend UN seul paramètre `hash` séparé par des virgules
    // (un `hash=` répété ne vérifie que le dernier élément du lot).
    url.searchParams.set('hash', chunk.join(','));
    try {
      const res = await torBoxJson<{ data?: unknown }>(url.toString(), apiKey);
      const data = res.data;
      if (data && typeof data === 'object' && !Array.isArray(data)) {
        for (const [k, v] of Object.entries(data as Record<string, unknown>)) {
          const isPresent =
            v === true ||
            (Array.isArray(v) && v.length > 0) ||
            (Boolean(v) && typeof v === 'object' && !Array.isArray(v));
          if (isPresent) {
            cached.add(k.toLowerCase());
          }
        }
      } else if (Array.isArray(data)) {
        for (const item of data as { hash?: string }[]) {
          if (item?.hash) cached.add(item.hash.toLowerCase());
        }
      }
    } catch {
      // Ignore batch error gracefully
    }
  }
  return cached;
}

export async function createTorBoxMagnet(
  apiKey: string,
  magnet: string,
  seedMode: 1 | 2 | 3 = 1,
): Promise<number> {
  const form = new FormData();
  form.append('magnet', magnet);
  form.append('seed', String(seedMode));
  form.append('allow_zip', 'false');
  const res = await torBoxJson<{ data?: { torrent_id?: number; queued_id?: number }; detail?: string }>(
    `${BASE}/torrents/createtorrent`,
    apiKey,
    { method: 'POST', body: form },
  );
  const id = res.data?.torrent_id ?? res.data?.queued_id;
  if (!id) throw new Error(res.detail || 'Impossible de créer le torrent sur TorBox');
  return id;
}

export async function createTorBoxFromBytes(
  apiKey: string,
  torrentBytes: ArrayBuffer,
  fileName = 'release.torrent',
  seedMode: 1 | 2 = 2,
): Promise<number> {
  const form = new FormData();
  const blob = new Blob([torrentBytes], { type: 'application/x-bittorrent' });
  form.append('file', blob, fileName);
  form.append('seed', String(seedMode));
  form.append('allow_zip', 'false');
  const res = await torBoxJson<{ data?: { torrent_id?: number; queued_id?: number }; detail?: string }>(
    `${BASE}/torrents/createtorrent`,
    apiKey,
    { method: 'POST', body: form },
  );
  const id = res.data?.torrent_id ?? res.data?.queued_id;
  if (!id) throw new Error(res.detail || 'Impossible d’envoyer le .torrent sur TorBox');
  return id;
}

export function parseTorBoxTorrent(raw: Record<string, unknown>): TorBoxTorrent | null {
  const id = Number(raw.id ?? 0);
  if (!id) return null;
  const rawFiles = Array.isArray(raw.files) ? (raw.files as Record<string, unknown>[]) : [];
  const files: TorBoxFile[] = rawFiles
    .map((f): TorBoxFile | null => {
      if (f.id === undefined || f.id === null || f.id === '') return null;
      const fid = Number(f.id);
      if (!Number.isFinite(fid) || fid < 0) return null;
      const name = String(f.name ?? 'video.mkv');
      return {
        id: fid,
        name,
        shortName: String(f.short_name ?? name.split('/').pop() ?? name),
        sizeBytes: Number(f.size ?? 0),
      };
    })
    .filter((f): f is TorBoxFile => f !== null);
  return {
    id,
    hash: String(raw.hash ?? '').toLowerCase(),
    name: String(raw.name ?? `Torrent #${id}`),
    sizeBytes: Number(raw.size ?? 0),
    progress: Number(raw.progress ?? 0),
    downloadState: String(raw.download_state ?? 'unknown'),
    cached: Boolean(raw.cached),
    active: Boolean(raw.active),
    files,
  };
}

export async function getMyTorBoxTorrents(apiKey: string): Promise<TorBoxTorrent[]> {
  if (!apiKey.trim()) return [];
  const res = await torBoxJson<{ data?: Record<string, unknown>[] }>(
    `${BASE}/torrents/mylist?bypass_cache=true`,
    apiKey,
  );
  return (res.data ?? []).map(parseTorBoxTorrent).filter((t): t is TorBoxTorrent => t !== null);
}

export async function getTorBoxTorrentById(
  apiKey: string,
  torrentId: number,
): Promise<TorBoxTorrent | null> {
  const res = await torBoxJson<{ data?: Record<string, unknown> | Record<string, unknown>[] }>(
    `${BASE}/torrents/mylist?id=${torrentId}&bypass_cache=true`,
    apiKey,
  );
  if (Array.isArray(res.data)) return res.data[0] ? parseTorBoxTorrent(res.data[0]) : null;
  return res.data ? parseTorBoxTorrent(res.data) : null;
}

export async function deleteTorBoxTorrent(apiKey: string, torrentId: number): Promise<void> {
  await torBoxJson(`${BASE}/torrents/controltorrent`, apiKey, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ torrent_id: torrentId, operation: 'delete' }),
  });
}

export async function requestTorBoxDownloadLink(
  apiKey: string,
  torrentId: number,
  fileId: number,
): Promise<string> {
  const url = new URL(`${BASE}/torrents/requestdl`);
  const useBuiltInProxy = isUsingBuiltInLocalProxy();
  if (!useBuiltInProxy) {
    url.searchParams.set('token', apiKey.trim());
  }
  url.searchParams.set('torrent_id', String(torrentId));
  url.searchParams.set('file_id', String(fileId));
  url.searchParams.set('zip_link', 'false');
  const res = await torBoxJson<{ data?: string; detail?: string }>(
    url.toString(),
    apiKey,
    useBuiltInProxy ? { headers: { 'x-torbox-token': apiKey.trim() } } : {},
  );
  if (!res.data || !res.data.startsWith('http')) {
    throw new Error(res.detail || 'Lien de streaming TorBox introuvable');
  }
  return res.data;
}

export function selectBestVideoFile(
  files: TorBoxFile[],
  preferredFileIdx: number | null,
  preferredFileName: string | null,
  season: number | null,
  episode: number | null,
): TorBoxFile | null {
  const vids = files.filter((f) => {
    const ext = f.shortName.split('.').pop()?.toLowerCase() ?? '';
    return VIDEO_EXTS.has(ext) && !/sample/i.test(f.shortName);
  });
  const pool = vids.length > 0 ? vids : files;
  if (pool.length === 0) return null;
  if (pool.length === 1) return pool[0];

  if (preferredFileName) {
    const target = preferredFileName.split('/').pop()?.toLowerCase() ?? '';
    const match = pool.find(
      (f) => f.shortName.toLowerCase() === target || f.name.toLowerCase().endsWith(target),
    );
    if (match) return match;
  }

  if (season != null && episode != null) {
    const explicitPatterns = [
      new RegExp(`S0?${season}[ ._\\-]?E0?${episode}\\b`, 'i'),
      new RegExp(`\\b${season}x0?${episode}\\b`, 'i'),
      new RegExp(`\\bS0?${season}[ ._\\-]+(?:-\\s*)?0?${episode}\\b`, 'i'),
      new RegExp(
        `(?:Season\\s*0?${season}|${season}(?:st|nd|rd|th)\\s+Season)[^\\n/]*?(?: - |E|Ep\\.?\\s?)0?${episode}\\b`,
        'i',
      ),
    ];
    for (const p of explicitPatterns) {
      const m = pool.find((f) => p.test(f.name));
      if (m) return m;
    }

    const seasonFolder = new RegExp(`(?:\\bS0?${season}\\b|Season\\s*0?${season}\\b)`, 'i');
    const epOnly = [
      new RegExp(`\\bE0?${episode}\\b`, 'i'),
      new RegExp(`(?: - |Episode |Ep\\.?\\s?)0?${episode}(?:v\\d)?\\b`, 'i'),
    ];
    const inFolder = pool.filter((f) => seasonFolder.test(f.name));
    if (inFolder.length > 0) {
      for (const p of epOnly) {
        const m = inFolder.find((f) => p.test(f.shortName) || p.test(f.name));
        if (m) return m;
      }
    }
  }

  if (preferredFileIdx != null && preferredFileIdx >= 0 && preferredFileIdx < files.length) {
    const cand = files[preferredFileIdx];
    if (pool.includes(cand)) return cand;
  }

  if (episode != null) {
    const epFallback = [
      new RegExp(`\\bE0?${episode}\\b`, 'i'),
      new RegExp(`(?: - |Episode |Ep\\.?\\s?)0?${episode}(?:v\\d)?\\b`, 'i'),
    ];
    for (const p of epFallback) {
      const m = pool.find((f) => p.test(f.name));
      if (m) return m;
    }
  }

  return pool.reduce((best, cur) => (cur.sizeBytes > best.sizeBytes ? cur : best), pool[0]);
}

export function findStrictEpisodeVideoFile(
  files: TorBoxFile[],
  season: number,
  episode: number,
): TorBoxFile | null {
  const vids = files.filter((f) => {
    const ext = f.shortName.split('.').pop()?.toLowerCase() ?? '';
    return VIDEO_EXTS.has(ext) && !/sample/i.test(f.shortName);
  });
  if (vids.length <= 1) return null;

  const explicitPatterns = [
    new RegExp(`S0?${season}[ ._\\-]?E0?${episode}\\b`, 'i'),
    new RegExp(`\\b${season}x0?${episode}\\b`, 'i'),
    new RegExp(`\\bS0?${season}[ ._\\-]+(?:-\\s*)?0?${episode}\\b`, 'i'),
    new RegExp(
      `(?:Season\\s*0?${season}|${season}(?:st|nd|rd|th)\\s+Season)[^\\n/]*?(?: - |E|Ep\\.?\\s?)0?${episode}\\b`,
      'i',
    ),
  ];
  for (const p of explicitPatterns) {
    const m = vids.find((f) => p.test(f.name));
    if (m) return m;
  }

  const seasonFolder = new RegExp(`(?:\\bS0?${season}\\b|Season\\s*0?${season}\\b)`, 'i');
  const epOnly = [
    new RegExp(`\\bE0?${episode}\\b`, 'i'),
    new RegExp(`(?: - |Episode |Ep\\.?\\s?)0?${episode}(?:v\\d)?\\b`, 'i'),
  ];
  const inFolder = vids.filter((f) => seasonFolder.test(f.name));
  if (inFolder.length > 0) {
    for (const p of epOnly) {
      const m = inFolder.find((f) => p.test(f.shortName) || p.test(f.name));
      if (m) return m;
    }
  }

  // Pack mono-saison d'animé sans mention explicite de saison dans les noms de fichiers
  const hasMultipleSeasonsInPack = vids.some((f) => /\bS0?[2-9]\b|Season\s*0?[2-9]\b/i.test(f.name));
  if (!hasMultipleSeasonsInPack) {
    for (const p of epOnly) {
      const m = vids.find((f) => p.test(f.shortName) || p.test(f.name));
      if (m) return m;
    }
  }

  return null;
}

export async function resolveNextEpisodeInSameTorBoxPack(
  apiKey: string,
  torrentId: number,
  currentFileId: number | undefined,
  nextSeason: number,
  nextEpisode: number,
): Promise<{ torrentId: number; fileId: number; streamUrl: string } | null> {
  const torrent = await getTorBoxTorrentById(apiKey, torrentId);
  if (!torrent || torrent.files.length <= 1) return null;
  const matched = findStrictEpisodeVideoFile(torrent.files, nextSeason, nextEpisode);
  if (!matched || (currentFileId != null && matched.id === currentFileId)) return null;
  const streamUrl = await requestTorBoxDownloadLink(apiKey, torrent.id, matched.id);
  return { torrentId: torrent.id, fileId: matched.id, streamUrl };
}

export async function resolveStreamUrlForTorBoxTorrent(
  apiKey: string,
  torrentId: number,
  preferredFileIdx: number | null = null,
  preferredFileName: string | null = null,
  season: number | null = null,
  episode: number | null = null,
): Promise<{ torrentId: number; fileId: number; streamUrl: string }> {
  let torrent: TorBoxTorrent | null = null;
  for (let i = 0; i < 4; i++) {
    torrent = await getTorBoxTorrentById(apiKey, torrentId);
    if (torrent && torrent.files.length > 0) break;
    await new Promise((r) => setTimeout(r, 750));
  }
  if (!torrent) throw new Error('Torrent en cours de préparation dans votre cloud TorBox.');
  if (torrent.files.length === 0) {
    throw new Error(
      `Torrent ajouté à votre cloud TorBox (${Math.round(torrent.progress * 100)}%). Réessayez dans un instant.`,
    );
  }
  const file = selectBestVideoFile(
    torrent.files,
    preferredFileIdx,
    preferredFileName,
    season,
    episode,
  );
  if (!file) throw new Error('Aucun fichier vidéo compatible trouvé.');
  const streamUrl = await requestTorBoxDownloadLink(apiKey, torrent.id, file.id);
  return { torrentId: torrent.id, fileId: file.id, streamUrl };
}
