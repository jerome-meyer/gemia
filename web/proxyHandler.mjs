/**
 * Proxy CORS léger et sécurisé pour la PWA iOS / Web Gemio :
 * - Autorise uniquement les requêtes HTTPS publiques (bloque SSRF vers localhost / LAN privé)
 * - Ne logue et ne stocke JAMAIS aucune clé API (transite uniquement en mémoire)
 * - Permet à Safari iOS / navigateurs d'interroger TorBox, Torrentio, Addons Stremio, c411.org, tr4ker.net et Trakt sans blocage CORS.
 */
import net from 'node:net';

const USER_AGENT =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Mobile/15E148 Safari/604.1';

function isPrivateOrLocalHost(hostname) {
  const lower = hostname.toLowerCase();
  if (
    lower === 'localhost' ||
    lower === '::1' ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal')
  ) {
    return true;
  }
  if (net.isIP(lower)) {
    if (
      lower.startsWith('127.') ||
      lower.startsWith('10.') ||
      lower.startsWith('192.168.') ||
      lower.startsWith('169.254.') ||
      lower === '0.0.0.0' ||
      lower.startsWith('fc') ||
      lower.startsWith('fd') ||
      lower.startsWith('fe80')
    ) {
      return true;
    }
    const parts = lower.split('.').map(Number);
    if (parts.length === 4 && parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) {
      return true;
    }
  }
  return false;
}

export async function handleProxyRequest(req, res) {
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
      res.end(JSON.stringify({ error: 'URL cible invalide' }));
      return;
    }

    if (targetUrl.protocol !== 'https:' || isPrivateOrLocalHost(targetUrl.hostname)) {
      res.statusCode = 403;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: 'Seules les URL HTTPS publiques sont autorisées' }));
      return;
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
    });

    res.statusCode = upstream.status;
    const contentType = upstream.headers.get('content-type');
    if (contentType) res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'no-store');

    const arrayBuf = await upstream.arrayBuffer();
    res.end(Buffer.from(arrayBuf));
  } catch (err) {
    res.statusCode = 502;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ error: err?.message || 'Erreur proxy réseau' }));
  }
}
