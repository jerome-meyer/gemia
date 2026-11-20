/**
 * Passe par /api/proxy (Vite dev & server.mjs prod) pour contourner les blocages CORS
 * sur Safari iOS / navigateurs tout en gardant les clés uniquement dans le navigateur.
 */
export async function proxyFetch(
  targetUrl: string,
  init: RequestInit = {},
): Promise<Response> {
  const proxied = `/api/proxy?url=${encodeURIComponent(targetUrl)}`;
  return fetch(proxied, init);
}
