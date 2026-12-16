/**
 * Proxy CORS léger et sécurisé pour la PWA iOS / Web Gemio :
 * - Autorise uniquement les requêtes HTTPS publiques (bloque SSRF vers localhost / LAN privé IPv4 & IPv6)
 * - Ne logue et ne stocke JAMAIS aucune clé API (transite uniquement en mémoire / headers)
 * - Timeout réseau de 20s pour éviter les blocages infinis sur les trackers lents.
 */
import net from 'node:net';

const USER_AGENT =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Mobile/15E148 Safari/604.1';

const PROXY_TIMEOUT_MS = 20_000;

function isPrivateOrLocalHost(rawHostname) {
  const lower = rawHostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    lower === 'localhost' ||
    lower === '::1' ||
    lower === '::' ||
    lower === '0:0:0:0:0:0:0:1' ||
    lower === '0:0:0:0:0:0:0:0' ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal') ||
    lower.endsWith('.localhost')
  ) {
    return true;
  }

  // IPv4-mapped IPv6 addresses (e.g. ::ffff:127.0.0.1)
  const v4Mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(lower);
  const ip = v4Mapped ? v4Mapped[1] : lower;

  if (net.isIP(ip)) {
    if (
      ip.startsWith('127.') ||
      ip.startsWith('10.') ||
      ip.startsWith('192.168.') ||
      ip.startsWith('169.254.') ||
      ip === '0.0.0.0' ||
      ip.startsWith('fc') ||
      ip.startsWith('fd') ||
      ip.startsWith('fe80')
    ) {
      return true;
    }
    const parts = ip.split('.').map(Number);
    if (parts.length === 4) {
      if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
      if (parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127) return true; // CGNAT
    }
  }
  return false;
}

export async function handleProxyRequest(req, res) {
  // Autorise les appels cross-origin (ex. depuis GitHub Pages vers votre serveur personnel)
  const origin = req.headers.origin;
  if (origin) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    res.setHeader(
      'Access-Control-Allow-Headers',
      'authorization, content-type, accept, trakt-api-version, trakt-api-key, x-torbox-token',
    );
  }
  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }

  try {
    const reqUrl = new URL(req.url || '/', 'http://localhost');
    const targetRaw = reqUrl.searchParams.get('url');
    if (!targetRaw) {
      res.statusCode = 400;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: 'Paramètre url manquant' }));
      return;
    }

    let targetUrl;
    try {
      targetUrl = new URL(targetRaw);
    } catch {
      res.statusCode = 400;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: 'URL cible invalide' }));
      return;
    }

    if (targetUrl.protocol !== 'https:' || isPrivateOrLocalHost(targetUrl.hostname)) {
      res.statusCode = 403;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: 'Seules les URL HTTPS publiques sont autorisées' }));
      return;
    }

    // Injection en mémoire du token TorBox pour éviter qu'il n'apparaisse dans les logs d'URL proxy
    const torboxToken = req.headers['x-torbox-token'];
    if (
      torboxToken &&
      typeof torboxToken === 'string' &&
      targetUrl.hostname === 'api.torbox.app' &&
      !targetUrl.searchParams.has('token')
    ) {
      targetUrl.searchParams.set('token', torboxToken.trim());
    }

    const forwardHeaders = { 'User-Agent': USER_AGENT };
    const passHeaders = ['authorization', 'content-type', 'accept', 'trakt-api-version', 'trakt-api-key'];
    for (const h of passHeaders) {
      const val = req.headers[h];
      if (val && typeof val === 'string') {
        forwardHeaders[h] = val;
      }
    }

    let bodyBuffer = undefined;
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      const chunks = [];
      for await (const chunk of req) {
        chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
      }
      bodyBuffer = Buffer.concat(chunks);
    }

    const upstream = await fetch(targetUrl.toString(), {
      method: req.method || 'GET',
      headers: forwardHeaders,
      body: bodyBuffer,
      redirect: 'follow',
      signal: AbortSignal.timeout(PROXY_TIMEOUT_MS),
    });

    res.statusCode = upstream.status;
    const contentType = upstream.headers.get('content-type');
    if (contentType) res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'no-store');

    const arrayBuf = await upstream.arrayBuffer();
    res.end(Buffer.from(arrayBuf));
  } catch (err) {
    const isTimeout = err?.name === 'TimeoutError' || err?.name === 'AbortError';
    res.statusCode = isTimeout ? 504 : 502;
    res.setHeader('Content-Type', 'application/json');
    res.end(
      JSON.stringify({
        error: isTimeout ? 'Délai dépassé sur le serveur distant' : err?.message || 'Erreur proxy réseau',
      }),
    );
  }
}
