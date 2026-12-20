/**
 * Vérification semi-automatique des mises à jour Gemio Desktop via GitHub Releases.
 * Compare la version locale (window.gemioDesktop.appVersion) aux assets de jerome-meyer/gemia.
 */

const GITHUB_RELEASES_API = 'https://api.github.com/repos/jerome-meyer/gemia/releases?per_page=10';

export interface AppUpdateInfo {
  currentVersion: string;
  latestVersion: string;
  releaseTitle: string;
  changelog: string;
  downloadUrl: string;
  assetName: string;
  releasePageUrl: string;
}

interface GithubAsset {
  name?: string;
  browser_download_url?: string;
}

interface GithubRelease {
  tag_name?: string;
  name?: string;
  body?: string;
  html_url?: string;
  draft?: boolean;
  prerelease?: boolean;
  assets?: GithubAsset[];
}

export function extractSemver(raw: string | undefined | null): string | null {
  if (!raw) return null;
  const match = String(raw).match(/(\d+\.\d+\.\d+)/);
  return match ? match[1] : null;
}

export function compareSemver(a: string, b: string): number {
  const pa = a.split('.').map((n) => parseInt(n, 10) || 0);
  const pb = b.split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

export function formatChangelogLines(body: string): string[] {
  return body
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith('---'))
    .map((line) => line.replace(/^#{1,6}\s+/, '').replace(/\*\*/g, ''))
    .slice(0, 24);
}

export async function checkDesktopUpdate(currentVersion: string): Promise<AppUpdateInfo | null> {
  const cleanCurrent = extractSemver(currentVersion) ?? '0.0.0';
  const resp = await fetch(GITHUB_RELEASES_API, {
    headers: { Accept: 'application/vnd.github+json' },
    signal: AbortSignal.timeout(10_000),
  });
  if (!resp.ok) {
    throw new Error(`GitHub API HTTP ${resp.status}`);
  }
  const releases = (await resp.json()) as GithubRelease[];
  if (!Array.isArray(releases)) return null;

  let best: AppUpdateInfo | null = null;

  for (const rel of releases) {
    if (rel.draft || rel.prerelease) continue;
    const assets = Array.isArray(rel.assets) ? rel.assets : [];
    const setupAsset =
      assets.find((a) => /^Gemio-Setup-.*\.exe$/i.test(a.name || '')) ??
      assets.find((a) => /^Gemio-Portable-.*\.exe$/i.test(a.name || '')) ??
      assets.find((a) => /\.exe$/i.test(a.name || ''));

    if (!setupAsset?.browser_download_url || !setupAsset.name) continue;

    const latestVersion = extractSemver(setupAsset.name) ?? extractSemver(rel.tag_name);
    if (!latestVersion) continue;

    if (compareSemver(latestVersion, cleanCurrent) > 0) {
      if (!best || compareSemver(latestVersion, best.latestVersion) > 0) {
        best = {
          currentVersion: cleanCurrent,
          latestVersion,
          releaseTitle: rel.name?.trim() || `Gemio v${latestVersion}`,
          changelog: (rel.body || '').trim(),
          downloadUrl: setupAsset.browser_download_url,
          assetName: setupAsset.name,
          releasePageUrl:
            rel.html_url || 'https://github.com/jerome-meyer/gemia/releases/tag/desktop-latest',
        };
      }
    }
  }

  return best;
}
