import type { MediaType } from '../types/models.ts';
import { proxyFetch } from './proxyFetch.ts';

export interface TraktDeviceCode {
  deviceCode: string;
  userCode: string;
  verificationUrl: string;
  expiresIn: number;
  interval: number;
}

export interface TraktTokenResult {
  accessToken: string;
  refreshToken: string;
}

export async function requestTraktDeviceCode(clientId: string): Promise<TraktDeviceCode> {
  if (!clientId.trim()) throw new Error('Client ID Trakt manquant');
  const resp = await proxyFetch('https://api.trakt.tv/oauth/device/code', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ client_id: clientId.trim() }),
  });
  if (!resp.ok) throw new Error(`Trakt HTTP ${resp.status}`);
  const d = (await resp.json()) as {
    device_code: string;
    user_code: string;
    verification_url: string;
    expires_in: number;
    interval: number;
  };
  return {
    deviceCode: d.device_code,
    userCode: d.user_code,
    verificationUrl: d.verification_url,
    expiresIn: d.expires_in,
    interval: d.interval,
  };
}

export async function pollTraktDeviceToken(
  clientId: string,
  clientSecret: string,
  deviceCode: string,
): Promise<TraktTokenResult | null> {
  const resp = await proxyFetch('https://api.trakt.tv/oauth/device/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      code: deviceCode,
      client_id: clientId.trim(),
      client_secret: clientSecret.trim(),
    }),
  });
  if (resp.status === 400) return null;
  if (!resp.ok) throw new Error(`Trakt HTTP ${resp.status}`);
  const d = (await resp.json()) as { access_token: string; refresh_token: string };
  return { accessToken: d.access_token, refreshToken: d.refresh_token };
}

export async function getTraktUsername(clientId: string, accessToken: string): Promise<string> {
  try {
    const resp = await proxyFetch('https://api.trakt.tv/users/settings', {
      headers: {
        'trakt-api-version': '2',
        'trakt-api-key': clientId.trim(),
        Authorization: `Bearer ${accessToken.trim()}`,
      },
    });
    if (!resp.ok) return '';
    const d = (await resp.json()) as { user?: { username?: string } };
    return d.user?.username ?? '';
  } catch {
    return '';
  }
}

export async function scrobbleTrakt(params: {
  clientId: string;
  accessToken: string;
  action: 'start' | 'pause' | 'stop';
  mediaType: MediaType;
  tmdbId: number;
  season: number | null;
  episode: number | null;
  progressPercent: number;
}): Promise<void> {
  if (!params.clientId || !params.accessToken) return;
  const clamped = Math.max(0, Math.min(100, params.progressPercent));
  const payload =
    params.mediaType === 'MOVIE'
      ? { movie: { ids: { tmdb: params.tmdbId } }, progress: clamped }
      : {
          show: { ids: { tmdb: params.tmdbId } },
          episode: { season: params.season ?? 1, number: params.episode ?? 1 },
          progress: clamped,
        };
  try {
    await proxyFetch(`https://api.trakt.tv/scrobble/${params.action}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'trakt-api-version': '2',
        'trakt-api-key': params.clientId.trim(),
        Authorization: `Bearer ${params.accessToken.trim()}`,
      },
      body: JSON.stringify(payload),
    });
  } catch {
    // Non-bloquant
  }
}
