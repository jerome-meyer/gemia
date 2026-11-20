import test from 'node:test';
import assert from 'node:assert/strict';
import { parseStream } from '../src/engine/streamParser.ts';
import {
  maxResultsForProviders,
  rankAndFilterStreams,
} from '../src/engine/streamRanker.ts';
import { buildExternalPlayerScheme } from '../src/engine/iosPlayers.ts';
import { DEFAULT_SETTINGS } from '../src/store/useGemioStore.ts';
import type { NetworkProfile, StreamSource } from '../src/types/models.ts';

const FAST_NET: NetworkProfile = {
  label: 'Fibre',
  estimatedMbps: 100,
  recommendedMaxRes: 2160,
  recommendedMaxBitrateMbps: 35,
};

test('parseStream sépare Audio et Sous-titres, conserve uniquement les drapeaux et restreint le téléchargement à Torrentio', () => {
  const torrentio = parseStream({
    id: 't1',
    rawTitle:
      'Movie.2026.MULTI.VFF.2160p.WEB-DL.DV.HEVC.Atmos.mkv\n👤 142 💾 18.4 GB ⚙️ YTS\n🇫🇷 🇬🇧',
    provider: 'TORRENTIO',
    providerBadge: 'Torrentio',
    infoHash: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
  });

  assert.equal(torrentio.resolution, 2160);
  assert.equal(torrentio.hdrTag, 'Dolby Vision');
  assert.equal(torrentio.audio.variant, 'VFF');
  assert.equal(torrentio.audio.isFrenchAudio, true);
  assert.ok(torrentio.audio.flags.includes('🇫🇷'));
  assert.equal(torrentio.canDownloadOffline, true);

  const c411 = parseStream({
    id: 'c1',
    rawTitle: 'Movie.2026.VOSTFR.1080p.WEB.x264-TEAM.mkv',
    provider: 'C411_PRIVATE',
    providerBadge: 'C411 (Privé)',
    infoHash: 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
  });

  assert.equal(c411.isPrivateTracker, true);
  assert.equal(c411.canDownloadOffline, false);
  assert.equal(c411.subtitles.hasFrench, true);
  assert.ok(c411.subtitles.flags.includes('🇫🇷'));
});

test('maxResultsForProviders et rankAndFilterStreams appliquent les plafonds stricts (10 pour 1 source, 15 pour 0/2/3)', () => {
  assert.equal(maxResultsForProviders([]), 15);
  assert.equal(maxResultsForProviders(['TORRENTIO']), 10);
  assert.equal(maxResultsForProviders(['C411']), 10);
  assert.equal(maxResultsForProviders(['TORRENTIO', 'C411']), 15);
  assert.equal(maxResultsForProviders(['TORRENTIO', 'C411', 'TR4KER']), 15);

  const sources: StreamSource[] = [];
  for (let i = 0; i < 20; i++) {
    sources.push(
      parseStream({
        id: `tor:${i}`,
        rawTitle: `Film.2026.VFF.1080p.WEB-DL.x265-${i}.mkv`,
        provider: 'TORRENTIO',
        providerBadge: 'Torrentio',
        infoHash: `${String(i).padStart(2, '0')}aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa`,
        explicitSizeBytes: 5_000_000_000,
        explicitSeeders: 50 + i,
      }),
    );
    sources.push(
      parseStream({
        id: `c411:${i}`,
        rawTitle: `Film.2026.MULTI.VFF.1080p.BluRay.x265-${i}.mkv`,
        provider: 'C411_PRIVATE',
        providerBadge: 'C411 (Privé)',
        infoHash: `${String(i).padStart(2, '0')}bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb`,
        explicitSizeBytes: 6_000_000_000,
        explicitSeeders: 30 + i,
      }),
    );
  }

  const allMixed = rankAndFilterStreams(sources, 120, FAST_NET, DEFAULT_SETTINGS, 'ALL_ELIGIBLE', []);
  assert.equal(allMixed.length, 15);

  const singleTorrentio = rankAndFilterStreams(
    sources,
    120,
    FAST_NET,
    DEFAULT_SETTINGS,
    'ALL_ELIGIBLE',
    ['TORRENTIO'],
  );
  assert.equal(singleTorrentio.length, 10);
  assert.ok(singleTorrentio.every((s) => s.provider === 'TORRENTIO'));

  const twoProviders = rankAndFilterStreams(
    sources,
    120,
    FAST_NET,
    DEFAULT_SETTINGS,
    'ALL_ELIGIBLE',
    ['TORRENTIO', 'C411'],
  );
  assert.equal(twoProviders.length, 15);
});

test('buildExternalPlayerScheme génère des schémas iOS valides pour VLC, Outplayer et Infuse', () => {
  const url = 'https://cdn.torbox.app/dl/video.mkv?token=abc';
  assert.equal(
    buildExternalPlayerScheme('vlc', url),
    `vlc-x-callback://x-callback-url/stream?url=${encodeURIComponent(url)}`,
  );
  assert.equal(buildExternalPlayerScheme('outplayer', url), `outplayer://${url}`);
  assert.equal(
    buildExternalPlayerScheme('infuse', url),
    `infuse://x-callback-url/play?url=${encodeURIComponent(url)}`,
  );
});
