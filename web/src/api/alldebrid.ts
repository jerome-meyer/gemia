import type { AllDebridUser, DebridTorrent } from '../types/models.ts';
import { proxyFetch } from './proxyFetch.ts';

const BASE_V4 = 'https://api.alldebrid.com/v4';
const BASE_V41 = 'https://api.alldebrid.com/v4.1';
const VIDEO_EXTS = new Set(['mkv', 'mp4', 'avi', 'mov', 'm4v', 'webm', 'ts', 'm2ts']);

export interface AllDebridFileEntry {
  path: string;
  shortName: string;
  sizeBytes: number;
  link: string;
}

interface AllDebridRawNode {
  n?: string;
  s?: number;
  l?: string;
  e?: AllDebridRawNode[];
}

interface AllDebridApiResponse<T> {
  status?: string;
  data?: T;
  error?: { code?: string; message?: string };
}

async function allDebridRequest<T>(
  url: string,
  apiKey: string,
  init: RequestInit = {},
): Promise<T> {
  const key = apiKey.trim();
  if (!key) throw new Error('Clé API AllDebrid vide');

  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${key}`);

  const resp = await proxyFetch(url, { ...init, headers });
  const text = await resp.text();

  let parsed: AllDebridApiResponse<T> | null = null;
  try {
    parsed = JSON.parse(text) as AllDebridApiResponse<T>;
  } catch {
    parsed = null;
  }

  if (!resp.ok || parsed?.status === 'error') {
    const msg = parsed?.error?.message || `HTTP ${resp.status}`;
    throw new Error(`AllDebrid : ${msg}`);
  }

  return (parsed?.data ?? {}) as T;
}

/**
 * Aplatit récursivement l'arbre de fichiers AllDebrid ({ n, s, l, e }) en liste de fichiers téléchargeables.
 */
export function flattenAllDebridFiles(
  nodes: AllDebridRawNode[] | undefined,
  prefix = '',
): AllDebridFileEntry[] {
  if (!Array.isArray(nodes)) return [];
  const results: AllDebridFileEntry[] = [];

  for (const node of nodes) {
    if (!node || typeof node !== 'object') continue;
    const name = String(node.n ?? '').trim();
    const fullPath = prefix ? `${prefix}/${name}` : name;

    if (Array.isArray(node.e) && node.e.length > 0) {
      results.push(...flattenAllDebridFiles(node.e, fullPath));
    } else if (typeof node.l === 'string' && node.l.startsWith('http')) {
      results.push({
        path: fullPath || name || 'video.mkv',
        shortName: name || fullPath.split('/').pop() || 'video.mkv',
        sizeBytes: Number(node.s ?? 0) || 0,
        link: node.l,
      });
    }
  }

  return results;
}

export async function getAllDebridUser(apiKey: string): Promise<AllDebridUser> {
  const data = await allDebridRequest<{
    user?: {
      username?: string;
      email?: string;
      isPremium?: boolean;
      isTrial?: boolean;
      premiumUntil?: number;
    };
  }>(`${BASE_V4}/user`, apiKey);

  const u = data.user ?? {};
  return {
    username: String(u.username ?? u.email ?? 'Compte AllDebrid'),
    isPremium: Boolean(u.isPremium),
    isTrial: Boolean(u.isTrial),
    premiumUntil: Number(u.premiumUntil ?? 0) || null,
  };
}

export async function getMyAllDebridMagnets(apiKey: string): Promise<DebridTorrent[]> {
  if (!apiKey.trim()) return [];
  const data = await allDebridRequest<{
    magnets?:
      | {
          id?: number;
          hash?: string;
          filename?: string;
          size?: number;
          downloaded?: number;
          status?: string;
          statusCode?: number;
        }[]
      | Record<string, unknown>;
  }>(`${BASE_V41}/magnet/status`, apiKey);

  const rawList = Array.isArray(data.magnets)
    ? data.magnets
    : data.magnets && typeof data.magnets === 'object'
      ? [data.magnets as Record<string, unknown>]
      : [];

  return rawList
    .map((m): DebridTorrent | null => {
      const id = Number(m.id ?? 0);
      if (!id) return null;
      const sizeBytes = Number(m.size ?? 0) || 0;
      const downloaded = Number(m.downloaded ?? 0) || 0;
      const statusCode = Number(m.statusCode ?? -1);
      const ready = statusCode === 4 || String(m.status ?? '').toLowerCase() === 'ready';
      const progress = ready ? 1 : sizeBytes > 0 ? Math.min(1, downloaded / sizeBytes) : 0;
      return {
        id,
        hash: String(m.hash ?? '').toLowerCase(),
        name: String(m.filename ?? `Magnet #${id}`),
        sizeBytes,
        progress,
        downloadState: String(m.status ?? (ready ? 'Prêt' : 'En cours')),
        ready,
        provider: 'alldebrid',
      };
    })
    .filter((item): item is DebridTorrent => item !== null);
}

export async function uploadAllDebridMagnet(
  apiKey: string,
  magnetOrHash: string,
): Promise<{ id: number; ready: boolean; name: string }> {
  const body = new URLSearchParams();
  body.append('magnets[]', magnetOrHash);

  const data = await allDebridRequest<{
    magnets?: {
      id?: number;
      name?: string;
      ready?: boolean;
      error?: { message?: string };
    }[];
  }>(`${BASE_V4}/magnet/upload`, apiKey, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });

  const first = data.magnets?.[0];
  if (!first) throw new Error('AllDebrid : réponse vide lors de l’envoi du magnet.');
  if (first.error?.message) throw new Error(`AllDebrid : ${first.error.message}`);
  if (!first.id) throw new Error('AllDebrid : identifiant magnet introuvable.');

  return {
    id: first.id,
    ready: Boolean(first.ready),
    name: first.name ?? `Magnet #${first.id}`,
  };
}

export async function getAllDebridMagnetFiles(
  apiKey: string,
  magnetId: number,
): Promise<AllDebridFileEntry[]> {
  const body = new URLSearchParams();
  body.append('id[]', String(magnetId));

  const data = await allDebridRequest<{
    magnets?: {
      id?: number;
      files?: AllDebridRawNode[];
      error?: { message?: string };
    }[];
  }>(`${BASE_V4}/magnet/files`, apiKey, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });

  const target = data.magnets?.find((m) => Number(m.id) === magnetId) ?? data.magnets?.[0];
  if (target?.error?.message) {
    throw new Error(`AllDebrid : ${target.error.message}`);
  }
  return flattenAllDebridFiles(target?.files);
}

export async function unlockAllDebridLink(apiKey: string, link: string): Promise<string> {
  const body = new URLSearchParams();
  body.set('link', link);

  const data = await allDebridRequest<{ link?: string }>(`${BASE_V4}/link/unlock`, apiKey, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });

  if (!data.link || !data.link.startsWith('http')) {
    throw new Error('AllDebrid : impossible de débrider ce lien.');
  }
  return data.link;
}

export async function deleteAllDebridMagnet(apiKey: string, magnetId: number): Promise<void> {
  const body = new URLSearchParams();
  body.set('id', String(magnetId));

  await allDebridRequest(`${BASE_V4}/magnet/delete`, apiKey, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });
}

export function selectBestAllDebridFile(
  files: AllDebridFileEntry[],
  preferredFileName: string | null,
  season: number | null,
  episode: number | null,
): AllDebridFileEntry | null {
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
      (f) => f.shortName.toLowerCase() === target || f.path.toLowerCase().endsWith(target),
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
      const m = pool.find((f) => p.test(f.path));
      if (m) return m;
    }

    const seasonFolder = new RegExp(`(?:\\bS0?${season}\\b|Season\\s*0?${season}\\b)`, 'i');
    const epOnly = [
      new RegExp(`\\bE0?${episode}\\b`, 'i'),
      new RegExp(`(?: - |Episode |Ep\\.?\\s?)0?${episode}(?:v\\d)?\\b`, 'i'),
    ];
    const inFolder = pool.filter((f) => seasonFolder.test(f.path));
    if (inFolder.length > 0) {
      for (const p of epOnly) {
        const m = inFolder.find((f) => p.test(f.shortName) || p.test(f.path));
        if (m) return m;
      }
    }

    for (const p of epOnly) {
      const m = pool.find((f) => p.test(f.path));
      if (m) return m;
    }
  }

  return pool.reduce((best, cur) => (cur.sizeBytes > best.sizeBytes ? cur : best), pool[0]);
}

export interface AllDebridMagnetStatus {
  id: number;
  status: string;
  statusCode: number;
  ready: boolean;
  sizeBytes: number;
  downloadedBytes: number;
  progressPercent: number;
  seeders: number | null;
  downloadSpeed: number | null;
}

export async function getAllDebridMagnetStatus(
  apiKey: string,
  magnetId: number,
): Promise<AllDebridMagnetStatus | null> {
  const body = new URLSearchParams();
  body.set('id', String(magnetId));

  const data = await allDebridRequest<{
    magnets?:
      | {
          id?: number;
          status?: string;
          statusCode?: number;
          size?: number;
          downloaded?: number;
          seeders?: number;
          downloadSpeed?: number;
        }
      | {
          id?: number;
          status?: string;
          statusCode?: number;
          size?: number;
          downloaded?: number;
          seeders?: number;
          downloadSpeed?: number;
        }[];
  }>(`${BASE_V41}/magnet/status`, apiKey, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });

  const list = Array.isArray(data.magnets)
    ? data.magnets
    : data.magnets && typeof data.magnets === 'object'
      ? [data.magnets]
      : [];
  const m = list.find((item) => Number(item.id) === magnetId) ?? list[0];
  if (!m) return null;

  const sizeBytes = Number(m.size ?? 0) || 0;
  const downloadedBytes = Number(m.downloaded ?? 0) || 0;
  const statusCode = Number(m.statusCode ?? -1);
  const status = String(m.status ?? 'Inconnu');
  const ready = statusCode === 4 || status.toLowerCase() === 'ready';
  const progressPercent = ready
    ? 100
    : sizeBytes > 0
      ? Math.min(99, Math.round((downloadedBytes / sizeBytes) * 100))
      : 0;

  return {
    id: Number(m.id ?? magnetId),
    status,
    statusCode,
    ready,
    sizeBytes,
    downloadedBytes,
    progressPercent,
    seeders: typeof m.seeders === 'number' ? m.seeders : null,
    downloadSpeed: typeof m.downloadSpeed === 'number' ? m.downloadSpeed : null,
  };
}

export function findStrictAllDebridEpisodeFile(
  files: AllDebridFileEntry[],
  season: number,
  episode: number,
): AllDebridFileEntry | null {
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
    const m = vids.find((f) => p.test(f.path));
    if (m) return m;
  }

  const seasonFolder = new RegExp(`(?:\\bS0?${season}\\b|Season\\s*0?${season}\\b)`, 'i');
  const epOnly = [
    new RegExp(`\\bE0?${episode}\\b`, 'i'),
    new RegExp(`(?: - |Episode |Ep\\.?\\s?)0?${episode}(?:v\\d)?\\b`, 'i'),
  ];
  const inFolder = vids.filter((f) => seasonFolder.test(f.path));
  if (inFolder.length > 0) {
    for (const p of epOnly) {
      const m = inFolder.find((f) => p.test(f.shortName) || p.test(f.path));
      if (m) return m;
    }
  }

  const hasMultipleSeasonsInPack = vids.some((f) => /\bS0?[2-9]\b|Season\s*0?[2-9]\b/i.test(f.path));
  if (!hasMultipleSeasonsInPack) {
    for (const p of epOnly) {
      const m = vids.find((f) => p.test(f.shortName) || p.test(f.path));
      if (m) return m;
    }
  }

  return null;
}

export async function resolveNextEpisodeInSameAllDebridPack(
  apiKey: string,
  magnetId: number,
  nextSeason: number,
  nextEpisode: number,
): Promise<{ magnetId: number; streamUrl: string } | null> {
  const files = await getAllDebridMagnetFiles(apiKey, magnetId);
  if (files.length <= 1) return null;
  const matched = findStrictAllDebridEpisodeFile(files, nextSeason, nextEpisode);
  if (!matched) return null;
  const streamUrl = await unlockAllDebridLink(apiKey, matched.link);
  return { magnetId, streamUrl };
}

export async function resolveStreamUrlForAllDebridMagnet(
  apiKey: string,
  magnetId: number,
  preferredFileName: string | null = null,
  season: number | null = null,
  episode: number | null = null,
): Promise<{ magnetId: number; streamUrl: string }> {
  let files: AllDebridFileEntry[] = [];
  let lastError: string | null = null;
  for (let i = 0; i < 4; i++) {
    try {
      files = await getAllDebridMagnetFiles(apiKey, magnetId);
      if (files.length > 0) break;
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
    }
    await new Promise((r) => setTimeout(r, 800));
  }

  if (files.length === 0) {
    let st: AllDebridMagnetStatus | null = null;
    try {
      st = await getAllDebridMagnetStatus(apiKey, magnetId);
    } catch {
      st = null;
    }

    if (st) {
      if (st.ready) {
        throw new Error(
          lastError ||
            'Magnet prêt sur AllDebrid mais aucun fichier téléchargeable n’a été renvoyé par /magnet/files.',
        );
      }
      if (st.statusCode >= 5) {
        throw new Error(
          `AllDebrid : échec du magnet (${st.status}, code ${st.statusCode}). Essayez une autre source.`,
        );
      }
      const seedInfo = st.seeders != null ? ` · ${st.seeders} seeder(s)` : '';
      const hint =
        st.seeders === 0
          ? 'Aucune source active sur ce torrent : passez le filtre sur « Tout afficher » pour essayer une autre source.'
          : 'Téléchargement en cours dans votre cloud AllDebrid, réessayez dans un instant.';
      throw new Error(`AllDebrid : ${st.status} (${st.progressPercent}%${seedInfo}). ${hint}`);
    }

    throw new Error(
      lastError ||
        'Magnet ajouté sur AllDebrid mais pas encore prêt (téléchargement en cours dans votre cloud). Réessayez dans un instant.',
    );
  }

  const chosen = selectBestAllDebridFile(files, preferredFileName, season, episode);
  if (!chosen) throw new Error('Aucun fichier vidéo compatible trouvé sur AllDebrid.');

  const streamUrl = await unlockAllDebridLink(apiKey, chosen.link);
  return { magnetId, streamUrl };
}
