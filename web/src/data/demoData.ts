import type {
  MediaDetail,
  MediaItem,
  ResolvedPlayback,
  StreamSource,
  WatchProgressEntry,
} from '../types/models.ts';

function posterSvg(title: string, subtitle: string, c1: string, c2: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 600">
    <defs>
      <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${c1}"/>
        <stop offset="100%" stop-color="${c2}"/>
      </linearGradient>
      <radialGradient id="glow" cx="50%" cy="28%" r="55%">
        <stop offset="0%" stop-color="rgba(255,255,255,0.28)"/>
        <stop offset="100%" stop-color="rgba(255,255,255,0)"/>
      </radialGradient>
    </defs>
    <rect width="400" height="600" fill="url(#g)"/>
    <rect width="400" height="600" fill="url(#glow)"/>
    <rect x="0" y="340" width="400" height="260" fill="rgba(6,7,11,0.58)"/>
    <text x="28" y="495" fill="#ffffff" font-family="-apple-system,SF Pro Display,sans-serif" font-size="34" font-weight="800">${title}</text>
    <text x="28" y="535" fill="rgba(255,255,255,0.72)" font-family="-apple-system,SF Pro Text,sans-serif" font-size="18" font-weight="600">${subtitle}</text>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function backdropSvg(title: string, c1: string, c2: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${c1}"/>
        <stop offset="60%" stop-color="${c2}"/>
        <stop offset="100%" stop-color="#06070b"/>
      </linearGradient>
      <radialGradient id="orb" cx="68%" cy="32%" r="48%">
        <stop offset="0%" stop-color="rgba(100,210,255,0.34)"/>
        <stop offset="100%" stop-color="rgba(10,132,255,0)"/>
      </radialGradient>
    </defs>
    <rect width="1280" height="720" fill="url(#bg)"/>
    <rect width="1280" height="720" fill="url(#orb)"/>
    <circle cx="910" cy="240" r="190" fill="rgba(255,255,255,0.06)"/>
    <circle cx="910" cy="240" r="110" fill="rgba(255,255,255,0.07)"/>
    <text x="72" y="128" fill="rgba(255,255,255,0.14)" font-family="-apple-system,SF Pro Display,sans-serif" font-size="96" font-weight="800">${title}</text>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export const DEMO_MOVIES: MediaItem[] = [
  {
    id: 101,
    mediaType: 'MOVIE',
    title: 'Horizon Stellaire',
    originalTitle: 'Stellar Horizon',
    overview:
      'Une équipe d’explorateurs traverse une anomalie gravitationnelle aux confins du système solaire pour sauver la planète.',
    posterPath: posterSvg('Horizon', 'Science-Fiction · 2026', '#103778', '#091126'),
    backdropPath: backdropSvg('HORIZON', '#123a7a', '#09152b'),
    releaseYear: '2026',
    voteAverage: 8.7,
    genreIds: [878, 12],
    originalLanguage: 'en',
  },
  {
    id: 102,
    mediaType: 'MOVIE',
    title: 'Dune : Les Sables',
    originalTitle: 'Dune Sands',
    overview: 'L’ascension d’une maison noble sur une planète désertique convoitée par tout l’empire.',
    posterPath: posterSvg('Dune', 'Aventure · 2025', '#8a4b16', '#211108'),
    backdropPath: backdropSvg('DUNE', '#8c4c17', '#1f1208'),
    releaseYear: '2025',
    voteAverage: 8.5,
    genreIds: [878, 18],
    originalLanguage: 'en',
  },
  {
    id: 103,
    mediaType: 'MOVIE',
    title: 'Nocturne à Paris',
    originalTitle: 'Nocturne à Paris',
    overview: 'Un thriller haletant au cœur de la capitale française durant une nuit d’orage.',
    posterPath: posterSvg('Nocturne', 'Thriller · 2025', '#2a1d4f', '#0d0c18'),
    backdropPath: backdropSvg('NOCTURNE', '#2e1f59', '#0e0c1a'),
    releaseYear: '2025',
    voteAverage: 8.1,
    genreIds: [53, 80],
    originalLanguage: 'fr',
  },
  {
    id: 104,
    mediaType: 'MOVIE',
    title: 'L’Architecte du Temps',
    originalTitle: 'Time Architect',
    overview: 'Dans une métropole verticale, un horloger découvre comment suspendre une seconde.',
    posterPath: posterSvg('Architecte', 'Drame · 2024', '#124e59', '#09171c'),
    backdropPath: backdropSvg('ARCHITECTE', '#13525e', '#09171d'),
    releaseYear: '2024',
    voteAverage: 8.4,
    genreIds: [18, 878],
    originalLanguage: 'en',
  },
];

export const DEMO_SERIES: MediaItem[] = [
  {
    id: 201,
    mediaType: 'TV',
    title: 'Protocole Silencieux',
    originalTitle: 'Silent Protocol',
    overview: 'Deux analystes mettent au jour une faille mondiale dissimulée dans un satellite.',
    posterPath: posterSvg('Protocole', 'Série · 2 saisons', '#1d3b4d', '#0b111a'),
    backdropPath: backdropSvg('PROTOCOLE', '#1d3b4d', '#0a1019'),
    releaseYear: '2025',
    voteAverage: 8.6,
    genreIds: [18, 9648],
    originalLanguage: 'en',
  },
  {
    id: 202,
    mediaType: 'TV',
    title: 'Les Ombres du Nord',
    originalTitle: 'Northern Shadows',
    overview: 'Enquête polaire dans un archipel isolé où la nuit dure trois mois.',
    posterPath: posterSvg('Ombres', 'Polar · 2025', '#1d2d44', '#0d1321'),
    backdropPath: backdropSvg('OMBRES', '#1d2d44', '#0d1321'),
    releaseYear: '2025',
    voteAverage: 8.3,
    genreIds: [80, 9648],
    originalLanguage: 'fr',
  },
  {
    id: 203,
    mediaType: 'TV',
    title: 'Citadelle 09',
    originalTitle: 'Citadel 09',
    overview: 'La dernière station orbitale autonome cherche un nouveau cap.',
    posterPath: posterSvg('Citadelle', 'Sci-Fi · 2024', '#3c1e4a', '#120b1a'),
    backdropPath: backdropSvg('CITADELLE', '#3c1e4a', '#120b1a'),
    releaseYear: '2024',
    voteAverage: 8.2,
    genreIds: [878, 10765],
    originalLanguage: 'en',
  },
];

export const DEMO_ANIME: MediaItem[] = [
  {
    id: 301,
    mediaType: 'ANIME',
    title: 'Kaze no Kiseki',
    originalTitle: '風の奇跡',
    overview: 'Un jeune pilote traverse les îles flottantes pour réveiller l’ancien vent.',
    posterPath: posterSvg('Kaze', 'Animé · 2025', '#135c4b', '#091f1b'),
    backdropPath: backdropSvg('KAZE', '#135c4b', '#091f1b'),
    releaseYear: '2025',
    voteAverage: 8.9,
    genreIds: [16, 12],
    originalLanguage: 'ja',
  },
  {
    id: 302,
    mediaType: 'ANIME',
    title: 'Neo Kyoto 2099',
    originalTitle: 'ネオ京都2099',
    overview: 'Dans un Kyoto cybernétique, une coursière intercepte un fragment de mémoire.',
    posterPath: posterSvg('Neo Kyoto', 'Animé · 2026', '#7a1c4b', '#1b0916'),
    backdropPath: backdropSvg('NEO KYOTO', '#7a1c4b', '#1b0916'),
    releaseYear: '2026',
    voteAverage: 8.7,
    genreIds: [16, 878],
    originalLanguage: 'ja',
  },
  {
    id: 303,
    mediaType: 'ANIME',
    title: 'Lame d’Éclipse',
    originalTitle: 'Eclipse Blade',
    overview: 'L’ordre des forgerons célestes affronte le retour de l’éclipse rouge.',
    posterPath: posterSvg('Éclipse', 'Animé · 2024', '#6b2718', '#1a0b09'),
    backdropPath: backdropSvg('ECLIPSE', '#6b2718', '#1a0b09'),
    releaseYear: '2024',
    voteAverage: 8.6,
    genreIds: [16, 28],
    originalLanguage: 'ja',
  },
  {
    id: 304,
    mediaType: 'ANIME',
    title: 'Kaiju Division 8',
    originalTitle: '怪獣8号',
    overview: 'Au sein de l’unité de défense anti-kaiju, la deuxième vague déclenche une bataille décisive.',
    posterPath: posterSvg('Division 8', 'Animé · 2 saisons', '#7f1d1d', '#16090a'),
    backdropPath: backdropSvg('DIVISION 8', '#7f1d1d', '#16090a'),
    releaseYear: '2025',
    voteAverage: 8.8,
    genreIds: [16, 28, 878],
    originalLanguage: 'ja',
  },
];

export const DEMO_PROGRESS: WatchProgressEntry[] = [
  {
    key: 'MOVIE:101:0:0',
    tmdbId: 101,
    imdbId: 'tt0000101',
    mediaType: 'MOVIE',
    title: 'Horizon Stellaire',
    subtitle: '4K · Dolby Vision · VFF',
    posterPath: DEMO_MOVIES[0].posterPath,
    backdropPath: DEMO_MOVIES[0].backdropPath,
    season: null,
    episode: null,
    positionSec: 3420,
    durationSec: 7800,
    updatedAt: Date.now() - 1800_000,
  },
  {
    key: 'ANIME:301:1:4',
    tmdbId: 301,
    imdbId: 'tt0000301',
    mediaType: 'ANIME',
    title: 'Kaze no Kiseki',
    subtitle: 'S01E04 · Le Chant des Nuages',
    posterPath: DEMO_ANIME[0].posterPath,
    backdropPath: DEMO_ANIME[0].backdropPath,
    season: 1,
    episode: 4,
    positionSec: 940,
    durationSec: 1440,
    updatedAt: Date.now() - 3600_000,
  },
];

export const DEMO_DETAIL: MediaDetail = {
  item: DEMO_MOVIES[0],
  imdbId: 'tt0000101',
  runtimeMinutes: 138,
  genres: ['Science-Fiction', 'Aventure', 'Drame'],
  tagline: 'Au-delà de la lumière, un nouveau monde.',
  status: 'Released',
  seasons: [],
};

export const DEMO_SOURCES: StreamSource[] = [
  {
    id: 'demo:1',
    rawTitle: 'Horizon.Stellaire.2026.MULTI.VFF.2160p.WEB-DL.DV.HDR10.HEVC.EAC3.Atmos-GEMIO.mkv',
    fileName: 'Horizon.Stellaire.2026.MULTI.VFF.2160p.WEB-DL.DV.HEVC.mkv',
    provider: 'TORRENTIO',
    providerBadge: 'Torrentio',
    canDownloadOffline: true,
    infoHash: 'a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2',
    magnetUrl: 'magnet:?xt=urn:btih:a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2',
    directStreamUrl: 'https://cdn.example.invalid/horizon-4k-vff.mp4',
    fileIdx: 0,
    resolution: 2160,
    resolutionLabel: '4K',
    hdrTag: 'Dolby Vision',
    videoCodec: 'HEVC',
    sourceReleaseType: 'WEB-DL',
    sizeBytes: 18_400_000_000,
    formattedSize: '17.1 Go',
    seeders: 284,
    audio: {
      variant: 'VFF',
      priority: 100,
      flags: ['🇫🇷', '🇬🇧'],
      label: 'VFF (TrueFrench)',
      codec: 'Atmos',
      isFrenchAudio: true,
    },
    subtitles: {
      flags: ['🇫🇷', '🇬🇧'],
      label: 'Français, Anglais',
      hasFrench: true,
      hasEnglish: true,
      isKnown: true,
    },
    isCachedOnDebrid: true,
    isRecommendedForNetwork: true,
    estimatedBitrateMbps: 17.8,
    score: 2150,
  },
  {
    id: 'demo:2',
    rawTitle: 'Horizon.Stellaire.2026.MULTi.TRUEFRENCH.1080p.BluRay.x265-GEMIO.mkv',
    fileName: 'Horizon.Stellaire.2026.MULTi.TRUEFRENCH.1080p.BluRay.x265.mkv',
    provider: 'TORRENTIO',
    providerBadge: 'Torrentio',
    canDownloadOffline: true,
    infoHash: 'b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3',
    magnetUrl: 'magnet:?xt=urn:btih:b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3',
    directStreamUrl: 'https://cdn.example.invalid/horizon-1080p.mkv',
    fileIdx: 0,
    resolution: 1080,
    resolutionLabel: '1080p',
    hdrTag: 'HDR10',
    videoCodec: 'HEVC',
    sourceReleaseType: 'BluRay',
    sizeBytes: 8_200_000_000,
    formattedSize: '7.6 Go',
    seeders: 96,
    audio: {
      variant: 'VFF',
      priority: 100,
      flags: ['🇫🇷', '🇬🇧'],
      label: 'VFF (TrueFrench)',
      codec: 'DTS-HD',
      isFrenchAudio: true,
    },
    subtitles: {
      flags: ['🇫🇷'],
      label: 'Français',
      hasFrench: true,
      hasEnglish: false,
      isKnown: true,
    },
    isCachedOnDebrid: true,
    isRecommendedForNetwork: false,
    estimatedBitrateMbps: 7.9,
    score: 1840,
  },
  {
    id: 'demo:3',
    rawTitle: 'Horizon.Stellaire.2026.VOSTFR.1080p.WEB.x264-GEMIO.mkv',
    fileName: 'Horizon.Stellaire.2026.VOSTFR.1080p.WEB.x264.mkv',
    provider: 'TORRENTIO',
    providerBadge: 'Torrentio',
    canDownloadOffline: true,
    infoHash: 'c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4',
    magnetUrl: 'magnet:?xt=urn:btih:c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4',
    directStreamUrl: null,
    fileIdx: 0,
    resolution: 1080,
    resolutionLabel: '1080p',
    hdrTag: null,
    videoCodec: 'H.264',
    sourceReleaseType: 'WEB',
    sizeBytes: 4_100_000_000,
    formattedSize: '3.8 Go',
    seeders: 41,
    audio: {
      variant: 'VO_EN',
      priority: 52,
      flags: ['🇬🇧'],
      label: 'VO Anglais',
      codec: 'EAC3 5.1',
      isFrenchAudio: false,
    },
    subtitles: {
      flags: ['🇫🇷'],
      label: 'Français (VOSTFR)',
      hasFrench: true,
      hasEnglish: false,
      isKnown: true,
    },
    isCachedOnDebrid: false,
    isRecommendedForNetwork: false,
    estimatedBitrateMbps: 4.0,
    score: 1090,
  },
];

export const DEMO_PLAYBACK: ResolvedPlayback = {
  streamUrl: 'https://cdn.torbox.example/stream/horizon-stellaire-4k-vff.mkv',
  title: 'Horizon Stellaire',
  subtitle: '4K · Dolby Vision · 🇫🇷 VFF (TrueFrench)',
  isFromCache: true,
  source: DEMO_SOURCES[0],
};
