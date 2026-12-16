/**
 * Client réseau hybride :
 * - En mode serveur Node (Vite dev / server.mjs / Docker), passe par `/api/proxy?url=...`
 * - En mode hébergement statique (ex. GitHub Pages) :
 *   - Utilise un proxy CORS personnalisé si configuré dans Réglages (`corsProxyUrl`)
 *   - Sinon appelle directement les APIs compatibles CORS (TMDB, Torrentio, Addons Stremio, Trakt)
 *   - Pour les APIs sans CORS (TorBox, trackers privés), renvoie un message explicite.
 */

const SETTINGS_STORAGE_KEY = 'gemio_web_settings_v1';

const DIRECT_CORS_HOSTS = new Set([
  'torrentio.strem.fun',
  'api.trakt.tv',
  'api.themoviedb.org',
  'v3-cinemeta.strem.io',
  'arm.haglund.dev',
  'anime-kitsu.strem.fun',
]);

export function isStaticHostingEnvironment(): boolean {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname.toLowerCase();
  return (
    host.endsWith('.github.io') ||
    host.endsWith('.pages.dev') ||
    host.endsWith('.netlify.app') ||
    host.endsWith('.vercel.app')
  );
}

export function getCustomCorsProxyUrl(): string {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return '';
    const parsed = JSON.parse(raw) as { corsProxyUrl?: unknown };
    return typeof parsed.corsProxyUrl === 'string' ? parsed.corsProxyUrl.trim() : '';
  } catch {
    return '';
  }
}

export function isUsingBuiltInLocalProxy(): boolean {
  return !isStaticHostingEnvironment() && !getCustomCorsProxyUrl();
}

function buildProxiedUrl(proxyBase: string, targetUrl: string): string {
  const trimmed = proxyBase.trim();
  if (trimmed.includes('{url}')) {
    return trimmed.replace('{url}', encodeURIComponent(targetUrl));
  }
  if (trimmed.includes('?url=') || trimmed.endsWith('url=')) {
    return `${trimmed}${encodeURIComponent(targetUrl)}`;
  }
  const sep = trimmed.includes('?') ? '&' : '?';
  return `${trimmed}${sep}url=${encodeURIComponent(targetUrl)}`;
}

export async function proxyFetch(
  targetUrl: string,
  init: RequestInit = {},
): Promise<Response> {
  const customProxy = getCustomCorsProxyUrl();
  if (customProxy) {
    return fetch(buildProxiedUrl(customProxy, targetUrl), init);
  }

  if (!isStaticHostingEnvironment()) {
    const proxied = `/api/proxy?url=${encodeURIComponent(targetUrl)}`;
    return fetch(proxied, init);
  }

  // Hébergement statique (GitHub Pages) sans proxy configuré : appel direct
  let hostname = '';
  try {
    hostname = new URL(targetUrl).hostname.toLowerCase();
  } catch {
    hostname = '';
  }

  try {
    return await fetch(targetUrl, init);
  } catch (err) {
    if (!DIRECT_CORS_HOSTS.has(hostname)) {
      throw new Error(
        `Requête bloquée par CORS vers ${hostname || 'ce service'} sur GitHub Pages (hébergement statique). Configurez un Proxy CORS dans Réglages ou lancez Gemio en local (npm run start).`,
      );
    }
    throw err;
  }
}
