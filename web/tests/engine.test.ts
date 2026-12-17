import test from 'node:test';
import assert from 'node:assert/strict';
import { flattenAllDebridFiles, selectBestAllDebridFile } from '../src/api/alldebrid.ts';
import {
  computeNextEpisodeTarget,
  pickBestSameProviderSource,
} from '../src/api/orchestrator.ts';
import {
  findStrictEpisodeVideoFile,
  parseTorBoxTorrent,
  selectBestVideoFile,
} from '../src/api/torbox.ts';
import {
  parseCinemetaSeriesPayload,
  resolveCinemetaOffset,
} from '../src/api/animeMetadata.ts';
import { buildDemoCatalog } from '../src/api/catalogCurator.ts';
import { pickBestYoutubeVideo } from '../src/api/tmdb.ts';
import { parseStream } from '../src/engine/streamParser.ts';
import { MAX_DISPLAYED_SOURCES, rankAndFilterStreams } from '../src/engine/streamRanker.ts';
import { buildExternalPlayerScheme } from '../src/engine/iosPlayers.ts';
import {
  buildContinueWatchingList,
  DEFAULT_SETTINGS,
  resolveActiveDebridProvider,
} from '../src/store/useGemioStore.ts';
import {
  formatEpisodeCode,
  type NetworkProfile,
  type StreamSource,
  type WatchProgressEntry,
} from '../src/types/models.ts';

const FAST_NET: NetworkProfile = {
  label: 'Fibre',
  estimatedMbps: 100,
  recommendedMaxRes: 2160,
  recommendedMaxBitrateMbps: 35,
};

test('parseStream sépare Audio et Sous-titres et conserve les drapeaux', () => {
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
});

test('parseStream distingue MULTi VF+VO des releases Nyaa Multi-Subs et Dual-Audio EN+JP', () => {
  const frenchMulti = parseStream({
    id: 'varyg',
    rawTitle:
      'Kaiju No 8 S02E01 Kaiju Weapon 1080p CR WEB-DL MULTi AAC2.0 H 264-VARYG\n👤 22 💾 1.51 GB ⚙️ NyaaSi\nDubbed / Multi Audio / Multi Subs / 🇬🇧 / 🇫🇷',
    provider: 'TORRENTIO',
    providerBadge: 'Torrentio',
    isAnime: true,
  });
  assert.equal(frenchMulti.audio.variant, 'VF_MULTI');
  assert.equal(frenchMulti.audio.isFrenchAudio, true);
  assert.equal(frenchMulti.subtitles.hasFrench, true);

  const eraiMultiSub = parseStream({
    id: 'erai',
    rawTitle:
      '[Erai-raws] Kaijuu 8 Gou 2nd Season - 01 [1080p CR WEBRip HEVC EAC3][MultiSub].mkv\n👤 31 💾 654.62 MB ⚙️ NyaaSi\nMulti Subs / 🇬🇧 / 🇪🇸 / 🇫🇷 / 🇩🇪',
    provider: 'TORRENTIO',
    providerBadge: 'Torrentio',
    isAnime: true,
  });
  assert.equal(eraiMultiSub.audio.variant, 'VO_JP');
  assert.equal(eraiMultiSub.audio.isFrenchAudio, false);
  assert.equal(eraiMultiSub.subtitles.hasFrench, true);

  const judasDual = parseStream({
    id: 'judas',
    rawTitle:
      '[Judas] Kaijuu 8-gou (Season 2) [1080p][HEVC x265 10bit][Dual-Audio][Multi-Subs] (Batch)\n👤 137 💾 330.11 MB ⚙️ NyaaSi\nDubbed / Multi Subs / Dual Audio / 🇬🇧 / 🇪🇸 / 🇫🇷 / 🇩🇪',
    provider: 'TORRENTIO',
    providerBadge: 'Torrentio',
    isAnime: true,
  });
  assert.equal(judasDual.audio.isFrenchAudio, false);
  assert.equal(judasDual.subtitles.hasFrench, true);
});

test('Cinemeta découpe Kaiju No. 8 en 2 saisons et convertit 1:13 en S02E01', () => {
  const videos = [
    ...Array.from({ length: 12 }, (_, i) => ({
      id: `tt21975436:1:${i + 1}`,
      season: 1,
      episode: i + 1,
      name: `Ep ${i + 1}`,
      released: '2024-05-01T14:00:00.000Z',
    })),
    ...Array.from({ length: 11 }, (_, i) => ({
      id: `tt21975436:2:${i + 1}`,
      season: 2,
      episode: i + 1,
      name: `S2 Ep ${i + 1}`,
      released: '2025-07-19T14:00:00.000Z',
    })),
    {
      id: 'tt21975436:3:1',
      season: 3,
      episode: 1,
      name: 'Episode 1',
      released: null,
    },
  ];
  const meta = parseCinemetaSeriesPayload('tt21975436', { meta: { videos } });
  assert.ok(meta);
  assert.equal(meta.seasons.length, 2);
  assert.equal(resolveCinemetaOffset(meta, 1, 12, { 1: 23 }), null);

  const mapped = resolveCinemetaOffset(meta, 1, 13, { 1: 23 });
  assert.deepEqual(mapped, { season: 2, episode: 1, cumulativeEpisode: 13 });
  assert.equal(
    formatEpisodeCode({ seasonNumber: 2, episodeNumber: 1, absoluteEpisodeNumber: 13 }),
    'S02E01 · Ép. 13',
  );
});

test('buildDemoCatalog renouvelle l’ordre des sélections quand l’offset change', () => {
  const c0 = buildDemoCatalog('ALL', 0);
  const c1 = buildDemoCatalog('ALL', 1);
  assert.equal(c0.topTenToday.length, 10);
  assert.notEqual(c0.seedUsed, c1.seedUsed);
});

test('rankAndFilterStreams applique le plafond de 15 sources max', () => {
  const sources: StreamSource[] = [];
  for (let i = 0; i < 25; i++) {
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
  }
  const ranked = rankAndFilterStreams(sources, 120, FAST_NET, DEFAULT_SETTINGS, 'ALL_ELIGIBLE');
  assert.equal(ranked.length, MAX_DISPLAYED_SOURCES);
});

test('buildExternalPlayerScheme génère des schémas iOS valides pour VLC, Outplayer et Infuse', () => {
  const url = 'https://cdn.alldebrid.com/dl/video.mkv?token=abc';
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

test('flattenAllDebridFiles et selectBestAllDebridFile gèrent les packs multi-saisons', () => {
  const files = flattenAllDebridFiles([
    {
      n: 'Kaijuu 8 Gou S01',
      e: [{ n: '[Group] Kaijuu 8 Gou - 01.mkv', s: 800_000_000, l: 'https://alldebrid.com/f/s1e1' }],
    },
    {
      n: 'Kaijuu 8 Gou S02',
      e: [{ n: '[Group] Kaijuu 8 Gou - 01.mkv', s: 850_000_000, l: 'https://alldebrid.com/f/s2e1' }],
    },
  ]);
  const picked = selectBestAllDebridFile(files, null, 2, 1);
  assert.equal(picked?.link, 'https://alldebrid.com/f/s2e1');
});

test('resolveActiveDebridProvider et buildContinueWatchingList fonctionnent', () => {
  assert.equal(
    resolveActiveDebridProvider({
      ...DEFAULT_SETTINGS,
      debridProvider: 'torbox',
      torBoxApiKey: '',
      allDebridApiKey: 'ad-secret-key',
    }),
    'alldebrid',
  );

  const entries: WatchProgressEntry[] = [
    {
      key: 'MOVIE:99:0:0',
      tmdbId: 99,
      imdbId: null,
      mediaType: 'MOVIE',
      title: 'Film Fini',
      subtitle: null,
      posterPath: null,
      backdropPath: null,
      season: null,
      episode: null,
      positionSec: 7100,
      durationSec: 7200,
      updatedAt: 300,
    },
  ];
  assert.equal(buildContinueWatchingList(entries).length, 0);
});

test('parseTorBoxTorrent conserve le fichier unique avec id = 0 (épisodes d’animés)', () => {
  const parsed = parseTorBoxTorrent({
    id: 4242,
    hash: 'ABCDEF1234567890ABCDEF1234567890ABCDEF12',
    name: '[SubsPlease] Anime - 01 (1080p).mkv',
    size: 1_400_000_000,
    progress: 1,
    download_state: 'cached',
    cached: true,
    active: true,
    files: [
      {
        id: 0,
        name: '[SubsPlease] Anime - 01 (1080p).mkv',
        short_name: '[SubsPlease] Anime - 01 (1080p).mkv',
        size: 1_400_000_000,
      },
    ],
  });
  assert.ok(parsed);
  assert.equal(parsed.files.length, 1);
  assert.equal(parsed.files[0].id, 0);
  const picked = selectBestVideoFile(parsed.files, 0, null, 1, 1);
  assert.equal(picked?.id, 0);
});

test('computeNextEpisodeTarget, findStrictEpisodeVideoFile et pickBestSameProviderSource', () => {
  const detail = {
    item: {
      id: 304,
      mediaType: 'ANIME' as const,
      title: 'Kaiju No. 8',
      originalTitle: '怪獣8号',
      overview: '',
      posterPath: null,
      backdropPath: null,
      releaseYear: '2024',
      voteAverage: 8.6,
      genreIds: [16],
      originalLanguage: 'ja',
    },
    imdbId: 'tt21975436',
    runtimeMinutes: 24,
    genres: ['Animation'],
    tagline: null,
    status: 'Returning Series',
    seasons: [
      { seasonNumber: 1, name: 'Saison 1', episodeCount: 12, posterPath: null },
      { seasonNumber: 2, name: 'Saison 2', episodeCount: 11, posterPath: null },
    ],
  };

  assert.deepEqual(computeNextEpisodeTarget(detail, 1, 5), {
    season: 1,
    episode: 6,
    code: 'S01E06',
  });
  assert.deepEqual(computeNextEpisodeTarget(detail, 1, 12), {
    season: 2,
    episode: 1,
    code: 'S02E01',
  });
  assert.equal(computeNextEpisodeTarget(detail, 2, 11), null);

  const packFiles = [
    { id: 0, name: 'Kaiju.No.8.S01E01.1080p.mkv', shortName: 'Kaiju.No.8.S01E01.1080p.mkv', sizeBytes: 1_200_000_000 },
    { id: 1, name: 'Kaiju.No.8.S01E02.1080p.mkv', shortName: 'Kaiju.No.8.S01E02.1080p.mkv', sizeBytes: 1_250_000_000 },
  ];
  assert.equal(findStrictEpisodeVideoFile(packFiles, 1, 2)?.id, 1);
  assert.equal(findStrictEpisodeVideoFile(packFiles, 1, 9), null);

  const cur = parseStream({
    id: 'cur',
    rawTitle: '[SubsPlease] Kaiju No. 8 - 01 (1080p) [VOSTFR]\n👤 40 💾 1.4 GB',
    provider: 'TORRENTIO',
    providerBadge: 'Torrentio',
    infoHash: '1111111111111111111111111111111111111111',
    isAnime: true,
  });
  const otherProvider = parseStream({
    id: 'other',
    rawTitle: '[SubsPlease] Kaiju No. 8 - 02 (1080p) [VOSTFR]\n👤 90 💾 1.4 GB',
    provider: 'STREMIO_ADDON',
    providerBadge: 'Comet',
    infoHash: '2222222222222222222222222222222222222222',
    isAnime: true,
  });
  const sameTeam = parseStream({
    id: 'same',
    rawTitle: '[SubsPlease] Kaiju No. 8 - 02 (1080p) [VOSTFR]\n👤 50 💾 1.4 GB',
    provider: 'TORRENTIO',
    providerBadge: 'Torrentio',
    infoHash: '3333333333333333333333333333333333333333',
    isAnime: true,
  });
  assert.equal(pickBestSameProviderSource([otherProvider], cur), null);
  assert.equal(pickBestSameProviderSource([otherProvider, sameTeam], cur)?.id, 'same');
});

test('pickBestYoutubeVideo privilégie Trailer officiel FR sur Teaser et ignore les sites non-YouTube', () => {
  const picked = pickBestYoutubeVideo(
    [
      { site: 'Vimeo', key: '999', type: 'Trailer', official: true, iso_639_1: 'fr', name: 'Vimeo' },
      { site: 'YouTube', key: 'en_teaser', type: 'Teaser', official: true, iso_639_1: 'en', name: 'Teaser EN' },
      { site: 'YouTube', key: 'fr_trailer', type: 'Trailer', official: true, iso_639_1: 'fr', name: 'Bande-annonce VF' },
      { site: 'YouTube', key: 'en_trailer', type: 'Trailer', official: true, iso_639_1: 'en', name: 'Official Trailer' },
    ],
    true,
    2,
  );
  assert.ok(picked);
  assert.equal(picked.youtubeKey, 'fr_trailer');
  assert.equal(picked.language, 'fr');
  assert.equal(picked.isSeasonSpecific, true);
  assert.equal(picked.seasonNumber, 2);
});
