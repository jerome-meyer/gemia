/**
 * Serveur HTTP + Proxy CORS local embarqué dans Gemio Desktop.
 * Écoute uniquement sur 127.0.0.1 sur un port libre afin de servir l'interface Gemio
 * et proxifier les APIs publiques HTTPS (TorBox, AllDebrid, Torrentio, Cinemeta, Addons)
 * sans jamais exposer de fenêtre terminal ni bloquer les clés API.
 */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const net = require('node:net');

const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36';
const PROXY_TIMEOUT_MS = 20_000;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.ico': 'image/x-icon',
};

function isPrivateOrLocalHost(rawHostname) {
  const lower = String(rawHostname || '').toLowerCase().replace(/^\[|\]$/g, '');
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
      if (parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127) return true;
    }
  }
  return false;
}

async function handleProxyRequest(req, res) {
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
    const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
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
    const isTimeout = err && (err.name === 'TimeoutError' || err.name === 'AbortError');
    res.statusCode = isTimeout ? 504 : 502;
    res.setHeader('Content-Type', 'application/json');
    res.end(
      JSON.stringify({
        error: isTimeout ? 'Délai dépassé sur le serveur distant' : (err && err.message) || 'Erreur proxy réseau',
      }),
    );
  }
}

function startEmbeddedServer(distDir) {
  return new Promise((resolve, reject) => {
    const server = http.createServer(async (req, res) => {
      const urlPath = (req.url || '/').split('?')[0];
      if (urlPath === '/api/proxy') {
        await handleProxyRequest(req, res);
        return;
      }

      const safePath = path.normalize(urlPath).replace(/^(\.\.[/\\])+/, '');
      let filePath = path.join(distDir, safePath === '/' ? 'index.html' : safePath);
      if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        filePath = path.join(distDir, 'index.html');
      }

      const ext = path.extname(filePath).toLowerCase();
      res.setHeader('Content-Type', MIME[ext] || 'application/octet-stream');
      if (ext === '.html') {
        res.setHeader('Cache-Control', 'no-cache');
      } else if (urlPath.startsWith('/assets/')) {
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      }
      fs.createReadStream(filePath).pipe(res);
    });

    // Port fixe 14173 en priorité pour conserver le localStorage (clés API, Ma Liste, reprise) entre les lancements !
    const onError = (err) => {
      if (err && err.code === 'EADDRINUSE') {
        server.removeListener('error', onError);
        server.once('error', reject);
        server.listen(0, '127.0.0.1', () => {
          const addr = server.address();
          resolve({ server, port: addr.port, url: `http://127.0.0.1:${addr.port}` });
        });
      } else {
        reject(err);
      }
    };
    server.on('error', onError);
    server.listen(14173, '127.0.0.1', () => {
      server.removeListener('error', onError);
      const addr = server.address();
      resolve({ server, port: addr.port, url: `http://127.0.0.1:${addr.port}` });
    });
  });
}

module.exports = { startEmbeddedServer };
