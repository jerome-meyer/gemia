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

export class TraktFatalPollError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'TraktFatalPollError';
    this.status = status;
  }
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
  if (resp.status === 400 || resp.status === 429) return null;
  if (resp.status === 404) throw new TraktFatalPollError('Code appareil Trakt invalide', 404);
  if (resp.status === 409) throw new TraktFatalPollError('Code déjà utilisé', 409);
  if (resp.status === 410) throw new TraktFatalPollError('Code expiré, veuillez recommencer', 410);
  if (resp.status === 418) throw new TraktFatalPollError('Autorisation refusée sur Trakt', 418);
  if (!resp.ok) throw new Error(`Trakt HTTP ${resp.status}`);
  const d = (await resp.json()) as { access_token: string; refresh_token: string };
  return { accessToken: d.access_token, refreshToken: d.refresh_token };
}

export async function refreshTraktAccessToken(
  clientId: string,
  clientSecret: string,
  refreshToken: string,
): Promise<TraktTokenResult | null> {
  if (!clientId.trim() || !clientSecret.trim() || !refreshToken.trim()) return null;
  try {
    const resp = await proxyFetch('https://api.trakt.tv/oauth/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        refresh_token: refreshToken.trim(),
        client_id: clientId.trim(),
        client_secret: clientSecret.trim(),
        redirect_uri: 'urn:ietf:wg:oauth:2.0:oob',
        grant_type: 'refresh_token',
      }),
    });
    if (!resp.ok) return null;
    const d = (await resp.json()) as { access_token?: string; refresh_token?: string };
    if (!d.access_token) return null;
    return {
      accessToken: d.access_token,
      refreshToken: d.refresh_token || refreshToken.trim(),
    };
  } catch {
    return null;
  }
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
  clientSecret?: string;
  accessToken: string;
  refreshToken?: string;
  onTokensRefreshed?: (tokens: TraktTokenResult) => void;
  action: 'start' | 'pause' | 'stop';
  mediaType: MediaType;
  tmdbId: number;
  season: number | null;
  episode: number | null;
  progressPercent: number;
}): Promise<void> {
  if (!params.clientId.trim() || !params.accessToken.trim()) return;
  const clamped = Math.max(0, Math.min(100, params.progressPercent));
  const payload =
    params.mediaType === 'MOVIE'
      ? { movie: { ids: { tmdb: params.tmdbId } }, progress: clamped }
      : {
          show: { ids: { tmdb: params.tmdbId } },
          episode: { season: params.season ?? 1, number: params.episode ?? 1 },
          progress: clamped,
        };

  const sendScrobble = (token: string) =>
    proxyFetch(`https://api.trakt.tv/scrobble/${params.action}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'trakt-api-version': '2',
        'trakt-api-key': params.clientId.trim(),
        Authorization: `Bearer ${token.trim()}`,
      },
      body: JSON.stringify(payload),
    });

  try {
    const resp = await sendScrobble(params.accessToken);
    if (resp.status === 401 && params.clientSecret && params.refreshToken) {
      const refreshed = await refreshTraktAccessToken(
        params.clientId,
        params.clientSecret,
        params.refreshToken,
      );
      if (refreshed) {
        params.onTokensRefreshed?.(refreshed);
        await sendScrobble(refreshed.accessToken);
      }
    }
  } catch {
    // Non-bloquant
  }
}
