import { extractInfoHashFromMagnet, formatBytes, parseStream } from '../engine/streamParser.ts';
import type { MediaType, SourceProvider, StreamSource } from '../types/models.ts';
import { proxyFetch } from './proxyFetch.ts';

export async function testTorznabConnection(baseUrl: string, apiKey: string): Promise<string> {
  if (!apiKey.trim()) throw new Error('Clé API vide');
  const url = new URL(baseUrl.trim().replace(/\/+$/, ''));
  url.searchParams.set('t', 'caps');
  url.searchParams.set('apikey', apiKey.trim());
  const resp = await proxyFetch(url.toString());
  const text = await resp.text();
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  if (/<error\b/i.test(text)) {
    const desc = /description="([^"]+)"/i.exec(text)?.[1] ?? 'Clé API refusée';
    throw new Error(desc);
  }
  const title = /<server[^>]*title="([^"]+)"/i.exec(text)?.[1] ?? url.hostname;
  return `Connecté à ${title} ✓`;
}

export async function fetchOptionalTrackerRatio(
  baseUrl: string,
  apiKey: string,
): Promise<string | null> {
  if (!baseUrl.trim() || !apiKey.trim()) return null;
  let origin: string;
  try {
    origin = new URL(baseUrl.trim()).origin;
  } catch {
    return null;
  }
  const endpoints = [
    `${origin}/api/me/stats`,
    `${origin}/api/user`,
    `${origin}/api/me`,
    `${origin}/api/profile`,
  ];
  for (const ep of endpoints) {
    try {
      const resp = await proxyFetch(ep, {
        headers: {
          Authorization: `Bearer ${apiKey.trim()}`,
          Accept: 'application/json',
        },
      });
      if (!resp.ok) continue;
      const text = (await resp.text()).trim();
      if (!text.startsWith('{')) continue;
      const root = JSON.parse(text) as Record<string, unknown>;
      const box =
        (root.summary as Record<string, unknown> | undefined) ??
        (root.data as Record<string, unknown> | undefined) ??
        (root.user as Record<string, unknown> | undefined) ??
        root;
      const ratio = typeof box.ratio === 'number' ? box.ratio : null;
      const up = Number(box.uploaded ?? box.upload ?? NaN);
      const down = Number(box.downloaded ?? box.download ?? NaN);
      const computed =
        ratio != null
          ? ratio.toFixed(2)
          : Number.isFinite(up) && Number.isFinite(down)
            ? down > 0
              ? (up / down).toFixed(2)
              : '∞'
            : null;
      if (!computed) continue;
      if (Number.isFinite(up) && Number.isFinite(down)) {
        return `Ratio : ${computed} (↑ ${formatBytes(up)} / ↓ ${formatBytes(down)})`;
      }
      return `Ratio : ${computed}`;
    } catch {
      // Silencieux si non supporté
    }
  }
  return null;
}

function parseTorznabXml(
  xml: string,
  provider: SourceProvider,
  providerBadge: string,
  isAnime: boolean,
): StreamSource[] {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xml, 'text/xml');
  const items = Array.from(doc.getElementsByTagName('item'));
  const results: StreamSource[] = [];

  items.forEach((item, idx) => {
    const title = item.getElementsByTagName('title')[0]?.textContent?.trim() ?? '';
    const link = item.getElementsByTagName('link')[0]?.textContent?.trim() ?? '';
    const enclosure = item.getElementsByTagName('enclosure')[0];
    const enclosureUrl = enclosure?.getAttribute('url') ?? '';
    let size = Number(enclosure?.getAttribute('length') ?? item.getElementsByTagName('size')[0]?.textContent ?? 0) || 0;
    let seeders = 0;
    let infoHash: string | null = null;
    let magnetUrl: string | null = null;
    let langAttr: string | null = null;

    const attrs = Array.from(item.children).filter(
      (el) => el.localName === 'attr' || el.tagName.toLowerCase().endsWith(':attr'),
    );
    for (const attr of attrs) {
      const name = (attr.getAttribute('name') ?? '').toLowerCase();
      const val = attr.getAttribute('value') ?? '';
      if (name === 'seeders') seeders = Number(val) || seeders;
      else if (name === 'size') size = Number(val) || size;
      else if (name === 'infohash' && val) infoHash = val.toLowerCase();
      else if (name === 'magneturl' && val.startsWith('magnet:')) magnetUrl = val;
      else if ((name === 'language' || name === 'audio') && val) langAttr = val;
    }

    const downloadUrl = enclosureUrl || link;
    const hash = infoHash || extractInfoHashFromMagnet(magnetUrl || downloadUrl);
    if (!title || (!downloadUrl && !magnetUrl)) return;

    results.push(
      parseStream({
        id: `${provider}:${idx}:${hash ?? title}`,
        rawTitle: langAttr ? `${title} [${langAttr}]` : title,
        fileName: title,
        provider,
        providerBadge,
        infoHash: hash,
        magnetUrl: magnetUrl || (downloadUrl.startsWith('magnet:') ? downloadUrl : null),
        torrentFileUrl: downloadUrl.startsWith('http') ? downloadUrl : null,
        explicitSizeBytes: size,
        explicitSeeders: seeders,
        isAnime,
      }),
    );
  });

  return results;
}

async function execTorznab(
  url: string,
  provider: SourceProvider,
  providerBadge: string,
  isAnime: boolean,
): Promise<StreamSource[]> {
  try {
    const resp = await proxyFetch(url);
    if (!resp.ok) return [];
    const xml = await resp.text();
    if (!xml || /<error\b/i.test(xml)) return [];
    return parseTorznabXml(xml, provider, providerBadge, isAnime);
  } catch {
    return [];
  }
}

export async function searchTorznab(params: {
  baseUrl: string;
  apiKey: string;
  provider: SourceProvider;
  providerBadge: string;
  title: string;
  originalTitle: string;
  tmdbId: number;
  imdbId: string | null;
  mediaType: MediaType;
  season: number | null;
  episode: number | null;
}): Promise<StreamSource[]> {
  if (!params.baseUrl.trim() || !params.apiKey.trim()) return [];
  const base = params.baseUrl.trim().replace(/\/+$/, '');
  const isAnime = params.mediaType === 'ANIME';
  const fullImdb = params.imdbId
    ? params.imdbId.startsWith('tt')
      ? params.imdbId
      : `tt${params.imdbId}`
    : null;

  const buildUrl = (t: string, extra: Record<string, string>) => {
    const u = new URL(base);
    u.searchParams.set('apikey', params.apiKey.trim());
    u.searchParams.set('t', t);
    for (const [k, v] of Object.entries(extra)) u.searchParams.set(k, v);
    return u.toString();
  };

  let results: StreamSource[] = [];
  if (fullImdb || params.tmdbId > 0) {
    const extra: Record<string, string> = {};
    if (fullImdb) extra.imdbid = fullImdb;
    if (params.tmdbId > 0) extra.tmdbid = String(params.tmdbId);
    if (params.mediaType !== 'MOVIE') {
      if (params.season != null) extra.season = String(params.season);
      if (params.episode != null) extra.ep = String(params.episode);
    }
    results = await execTorznab(
      buildUrl(params.mediaType === 'MOVIE' ? 'movie' : 'tvsearch', extra),
      params.provider,
      params.providerBadge,
      isAnime,
    );
  }

  if (results.length === 0 && fullImdb) {
    const extra: Record<string, string> = { imdbid: fullImdb.replace(/^tt/, '') };
    if (params.mediaType !== 'MOVIE') {
      if (params.season != null) extra.season = String(params.season);
      if (params.episode != null) extra.ep = String(params.episode);
    }
    results = await execTorznab(
      buildUrl(params.mediaType === 'MOVIE' ? 'movie' : 'tvsearch', extra),
      params.provider,
      params.providerBadge,
      isAnime,
    );
  }

  if (results.length === 0) {
    const clean = (s: string) => s.replace(/[:/\-–—!?"']/g, ' ').replace(/\s+/g, ' ').trim();
    const epTag =
      params.mediaType !== 'MOVIE' && params.season != null && params.episode != null
        ? ` S${String(params.season).padStart(2, '0')}E${String(params.episode).padStart(2, '0')}`
        : '';
    const queries = [
      `${clean(params.title)}${epTag}`,
      clean(params.title),
      ...(params.originalTitle && params.originalTitle.toLowerCase() !== params.title.toLowerCase()
        ? [`${clean(params.originalTitle)}${epTag}`, clean(params.originalTitle)]
        : []),
    ];
    for (const q of [...new Set(queries)]) {
      results = await execTorznab(
        buildUrl('search', { q }),
        params.provider,
        params.providerBadge,
        isAnime,
      );
      if (results.length > 0) break;
    }
  }
  return results;
}

export async function downloadTorznabTorrentBytes(
  torrentUrl: string,
  apiKey?: string,
): Promise<ArrayBuffer> {
  const headers: Record<string, string> = {};
  if (apiKey?.trim() && !torrentUrl.includes('apikey=')) {
    headers.Authorization = `Bearer ${apiKey.trim()}`;
  }
  const resp = await proxyFetch(torrentUrl, { headers });
  if (!resp.ok) throw new Error(`Impossible de récupérer le .torrent (HTTP ${resp.status})`);
  return await resp.arrayBuffer();
}
