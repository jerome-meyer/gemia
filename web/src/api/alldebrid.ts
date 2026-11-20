import type { AllDebridUser, TorBoxFile, TorBoxTorrent } from '../types/models.ts';
import { selectBestVideoFile } from './torbox.ts';
import { proxyFetch } from './proxyFetch.ts';

const BASE = 'https://api.alldebrid.com';
const AGENT = 'Gemia';

interface UnlockedCandidate extends TorBoxFile {
  lockedLink: string;
}

async function allDebridJson<T = Record<string, unknown>>(
  path: string,
  apiKey: string,
  init: RequestInit = {},
): Promise<T> {
  const url = new URL(`${BASE}${path}`);
  if (!url.searchParams.has('agent')) {
    url.searchParams.set('agent', AGENT);
  }
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${apiKey.trim()}`);
  const resp = await proxyFetch(url.toString(), { ...init, headers });
  const text = await resp.text();
  let parsed: { status?: string; data?: T; error?: { code?: string; message?: string } } | null = null;
  try {
    parsed = JSON.parse(text);
  } catch {
    parsed = null;
  }
  if (!resp.ok || !parsed || parsed.status !== 'success') {
    const msg = parsed?.error?.message || parsed?.error?.code || `HTTP ${resp.status}`;
    throw new Error(`AllDebrid : ${msg}`);
  }
  return (parsed.data ?? ({} as T));
}

export async function getAllDebridUser(apiKey: string): Promise<AllDebridUser> {
  if (!apiKey.trim()) throw new Error('Clé API AllDebrid vide');
  const data = await allDebridJson<{ user?: Record<string, unknown> }>('/v4/user', apiKey);
  const u = data.user ?? {};
  const isPremium = Boolean(u.isPremium);
  const isTrial = Boolean(u.isTrial);
  const planName = isPremium && isTrial ? 'Essai Premium' : isPremium ? 'Premium' : 'Gratuit';
  return {
    username: String(u.username ?? 'AllDebrid'),
    email: String(u.email ?? ''),
    planName,
    isPremium,
    fidelityPoints: Number(u.fidelityPoints ?? 0),
  };
}

export async function checkAllDebridCached(apiKey: string, hashes: string[]): Promise<Set<string>> {
  const clean = [...new Set(hashes.map((h) => h.toLowerCase().trim()).filter((h) => h.length >= 32))];
  const cached = new Set<string>();
  if (!apiKey.trim() || clean.length === 0) return cached;

  try {
    const mine = await getMyAllDebridMagnets(apiKey);
    for (const m of mine) {
      if (m.cached && m.hash) cached.add(m.hash.toLowerCase());
    }
  } catch {
    // Ignore
  }

  const remaining = clean.filter((h) => !cached.has(h));
  for (let i = 0; i < remaining.length; i += 30) {
    const chunk = remaining.slice(i, i + 30);
    const body = new URLSearchParams();
    chunk.forEach((h) => body.append('magnets[]', h));
    try {
      const data = await allDebridJson<{ magnets?: { hash?: string; magnet?: string; instant?: boolean }[] }>(
        '/v4/magnet/instant',
        apiKey,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: body.toString(),
        },
      );
      for (const item of data.magnets ?? []) {
        const h = (item.hash ?? item.magnet ?? '').toLowerCase();
        if (item.instant && h) cached.add(h);
      }
    } catch {
      // Ignore if endpoint is disabled on account
    }
  }

  return cached;
}

export async function uploadAllDebridMagnet(apiKey: string, magnetOrHash: string): Promise<number> {
  const body = new URLSearchParams();
  body.append('magnets[]', magnetOrHash);
  const data = await allDebridJson<{
    magnets?: { id?: number; error?: { message?: string } }[];
  }>('/v4/magnet/upload', apiKey, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });
  const first = data.magnets?.[0];
  if (!first) throw new Error('Aucun magnet retourné par AllDebrid');
  if (first.error?.message) throw new Error(`AllDebrid : ${first.error.message}`);
  if (!first.id) throw new Error('Identifiant magnet AllDebrid manquant');
  return Number(first.id);
}

function parseMagnetStatus(raw: Record<string, unknown>): TorBoxTorrent | null {
  const id = Number(raw.id ?? 0);
  if (!id) return null;
  const size = Number(raw.size ?? 0);
  const downloaded = Number(raw.downloaded ?? 0);
  const statusCode = Number(raw.statusCode ?? 0);
  const isReady = statusCode === 4;
  const progress = isReady ? 1 : size > 0 ? Math.min(1, Math.max(0, downloaded / size)) : 0;
  const filename = String(raw.filename ?? `Magnet #${id}`);

  return {
    id,
    hash: String(raw.hash ?? '').toLowerCase(),
    name: filename,
    sizeBytes: size,
    progress,
    downloadState: String(raw.status ?? (isReady ? 'Ready' : 'Processing')),
    cached: isReady,
    active: !isReady,
    files: isReady
      ? [
          {
            id: 0,
            name: filename,
            shortName: filename,
            sizeBytes: size,
          },
        ]
      : [],
    debridProvider: 'ALLDEBRID',
  };
}

export async function getMyAllDebridMagnets(apiKey: string): Promise<TorBoxTorrent[]> {
  if (!apiKey.trim()) return [];
  const data = await allDebridJson<{ magnets?: Record<string, unknown>[] | Record<string, unknown> }>(
    '/v4.1/magnet/status',
    apiKey,
  );
  const m = data.magnets;
  if (!m) return [];
  const arr = Array.isArray(m) ? m : [m];
  return arr.map(parseMagnetStatus).filter((t): t is TorBoxTorrent => t !== null);
}

export async function deleteAllDebridMagnet(apiKey: string, magnetId: number): Promise<void> {
  const body = new URLSearchParams();
  body.set('id', String(magnetId));
  await allDebridJson('/v4/magnet/delete', apiKey, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });
}

export async function unlockAllDebridLink(apiKey: string, lockedLink: string): Promise<string> {
  const body = new URLSearchParams();
  body.set('link', lockedLink);
  const data = await allDebridJson<{ link?: string }>('/v4/link/unlock', apiKey, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });
  if (!data.link || !data.link.startsWith('http')) {
    throw new Error('Lien de streaming AllDebrid introuvable');
  }
  return data.link;
}

function collectFilesFromTree(
  node: unknown,
  parentPath: string,
  out: UnlockedCandidate[],
  nextId: () => number,
): void {
  if (Array.isArray(node)) {
    for (const child of node) collectFilesFromTree(child, parentPath, out, nextId);
    return;
  }
  if (!node || typeof node !== 'object') return;
  const obj = node as Record<string, unknown>;
  const name = typeof obj.n === 'string' ? obj.n : '';
  const fullPath = parentPath ? `${parentPath}/${name}` : name;
  const link = typeof obj.l === 'string' ? obj.l : '';
  if (link) {
    const id = nextId();
    out.push({
      id,
      name: fullPath || 'video.mkv',
      shortName: name || fullPath.split('/').pop() || 'video.mkv',
      sizeBytes: Number(obj.s ?? 0),
      lockedLink: link,
    });
  }
  if (obj.e) {
    collectFilesFromTree(obj.e, fullPath, out, nextId);
  }
}

async function fetchAllDebridMagnetFiles(
  apiKey: string,
  magnetId: number,
): Promise<UnlockedCandidate[]> {
  try {
    const body = new URLSearchParams();
    body.append('id[]', String(magnetId));
    const data = await allDebridJson<{ magnets?: unknown }>('/v4/magnet/files', apiKey, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });
    const m = Array.isArray(data.magnets) ? data.magnets[0] : data.magnets;
    if (m && typeof m === 'object' && 'files' in m) {
      const out: UnlockedCandidate[] = [];
      let idx = 0;
      collectFilesFromTree((m as { files?: unknown }).files, '', out, () => idx++);
      if (out.length > 0) return out;
    }
  } catch {
    // Fallback to status below
  }

  const data = await allDebridJson<{ magnets?: unknown }>(
    `/v4.1/magnet/status?id=${magnetId}`,
    apiKey,
  );
  const m = (Array.isArray(data.magnets) ? data.magnets[0] : data.magnets) as
    | Record<string, unknown>
    | undefined;
  if (!m) return [];

  const out: UnlockedCandidate[] = [];
  let idx = 0;
  if (m.files) {
    collectFilesFromTree(m.files, '', out, () => idx++);
  }
  if (out.length === 0 && Array.isArray(m.links)) {
    for (const l of m.links as Record<string, unknown>[]) {
      const link = typeof l.link === 'string' ? l.link : '';
      if (!link) continue;
      const fname = String(l.filename ?? 'video.mkv');
      out.push({
        id: idx++,
        name: fname,
        shortName: fname.split('/').pop() ?? fname,
        sizeBytes: Number(l.size ?? 0),
        lockedLink: link,
      });
    }
  }
  return out;
}

export async function resolveStreamUrlForAllDebridMagnet(
  apiKey: string,
  magnetId: number,
  preferredFileIdx: number | null = null,
  preferredFileName: string | null = null,
  season: number | null = null,
  episode: number | null = null,
): Promise<{ torrentId: number; fileId: number; streamUrl: string }> {
  let candidates: UnlockedCandidate[] = [];
  for (let i = 0; i < 4; i++) {
    candidates = await fetchAllDebridMagnetFiles(apiKey, magnetId);
    if (candidates.length > 0) break;
    await new Promise((r) => setTimeout(r, 750));
  }
  if (candidates.length === 0) {
    throw new Error('Magnet ajouté à votre cloud AllDebrid (téléchargement en cours). Réessayez dans un instant.');
  }
  const best = selectBestVideoFile(
    candidates,
    preferredFileIdx,
    preferredFileName,
    season,
    episode,
  ) as UnlockedCandidate | null;
  if (!best) throw new Error('Aucun fichier vidéo compatible trouvé sur AllDebrid.');
  const streamUrl = await unlockAllDebridLink(apiKey, best.lockedLink);
  return { torrentId: magnetId, fileId: best.id, streamUrl };
}
