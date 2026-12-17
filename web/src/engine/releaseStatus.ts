import type { EpisodeItem, MediaDetail, MediaType, StreamSource } from '../types/models.ts';

export type ReleaseState = 'NOT_YET_RELEASED' | 'RECENTLY_RELEASED' | 'RELEASED';

export interface ReleaseAvailability {
  state: ReleaseState;
  releaseDateIso: string | null;
  formattedDateFr: string | null;
  daysSinceRelease: number | null;
  bannerTitle: string | null;
  bannerSubtitle: string | null;
  emptySourcesTitle: string | null;
  emptySourcesBody: string | null;
}

const UNRELEASED_TMDB_STATUSES = new Set([
  'rumored',
  'planned',
  'in production',
  'post production',
  'upcoming',
]);

const FR_MONTHS = [
  'janvier',
  'février',
  'mars',
  'avril',
  'mai',
  'juin',
  'juillet',
  'août',
  'septembre',
  'octobre',
  'novembre',
  'décembre',
];

const FR_MONTHS_SHORT = [
  'janv.',
  'févr.',
  'mars',
  'avr.',
  'mai',
  'juin',
  'juil.',
  'août',
  'sept.',
  'oct.',
  'nov.',
  'déc.',
];

function parseIsoDayUtc(iso: string | null | undefined): number | null {
  if (!iso || iso.length < 10) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return Date.UTC(year, month - 1, day);
}

function todayUtcDay(referenceNow: Date = new Date()): number {
  return Date.UTC(
    referenceNow.getFullYear(),
    referenceNow.getMonth(),
    referenceNow.getDate(),
  );
}

export function formatIsoDateFr(
  iso: string | null | undefined,
  shortMonth = false,
): string | null {
  if (!iso || iso.length < 10) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const monthIdx = Number(match[2]) - 1;
  const day = Number(match[3]);
  if (monthIdx < 0 || monthIdx > 11 || day < 1 || day > 31) return null;
  const months = shortMonth ? FR_MONTHS_SHORT : FR_MONTHS;
  const dayLabel = day === 1 ? '1er' : String(day);
  return `${dayLabel} ${months[monthIdx]} ${year}`;
}

export function isFutureIsoDate(
  iso: string | null | undefined,
  referenceNow: Date = new Date(),
): boolean {
  const target = parseIsoDayUtc(iso);
  if (target == null) return false;
  return target > todayUtcDay(referenceNow);
}

function unreleasedTitleForMedia(type: MediaType): string {
  if (type === 'MOVIE') return 'Ce film n’est pas encore sorti';
  if (type === 'ANIME') return 'Cet animé n’est pas encore sorti';
  return 'Cette série n’est pas encore sortie';
}

function recentEmptyTitleForMedia(type: MediaType): string {
  if (type === 'MOVIE') return 'Ce film est sorti récemment, aucune source n’est encore disponible';
  if (type === 'ANIME') return 'Cet animé est sorti récemment, aucune source n’est encore disponible';
  return 'Cette série est sortie récemment, aucune source n’est encore disponible';
}

export function evaluateTitleRelease(
  detail: MediaDetail,
  referenceNow: Date = new Date(),
): ReleaseAvailability {
  const iso = detail.item.releaseDate?.slice(0, 10) || null;
  const formatted = formatIsoDateFr(iso);
  const parsedMs = parseIsoDayUtc(iso);
  const todayMs = todayUtcDay(referenceNow);
  const daysSince = parsedMs != null ? Math.round((todayMs - parsedMs) / 86_400_000) : null;
  const statusLower = detail.status?.trim().toLowerCase() ?? '';
  const isUpcomingStatus = UNRELEASED_TMDB_STATUSES.has(statusLower);

  const isNotYetReleased =
    (daysSince != null && daysSince < 0) ||
    (isUpcomingStatus && (daysSince == null || daysSince <= 0));

  if (isNotYetReleased) {
    const title = unreleasedTitleForMedia(detail.item.mediaType);
    const verb = detail.item.mediaType === 'MOVIE' ? 'Sortie prévue' : 'Diffusion prévue';
    const subtitle = formatted
      ? `${verb} le ${formatted}. Ajoutez-le à Ma Liste pour le retrouver dès qu’il sera disponible.`
      : 'La date de sortie officielle n’est pas encore passée. Ajoutez-le à Ma Liste pour le retrouver plus tard.';
    return {
      state: 'NOT_YET_RELEASED',
      releaseDateIso: iso,
      formattedDateFr: formatted,
      daysSinceRelease: daysSince,
      bannerTitle: title,
      bannerSubtitle: subtitle,
      emptySourcesTitle: title,
      emptySourcesBody: subtitle,
    };
  }

  // Fenêtre « récent » : ~95 jours pour un film (délai cinéma → VOD/HD), ~21 jours pour une série/animé
  const recentWindowDays = detail.item.mediaType === 'MOVIE' ? 95 : 21;
  if (daysSince != null && daysSince >= 0 && daysSince <= recentWindowDays) {
    const dateHint = formatted ? ` (sorti le ${formatted})` : '';
    const emptyBody =
      detail.item.mediaType === 'MOVIE'
        ? `Ce film est bien sorti${dateHint}, mais aucune source exploitable n’est encore disponible. Selon les sorties cinéma et VOD, il faut parfois patienter de quelques semaines à plusieurs mois : revenez d’ici quelque temps.`
        : `Ce titre est bien sorti${dateHint}, mais aucune source n’est encore apparue. Revenez d’ici quelque temps le temps que les premières sources soient publiées.`;
    return {
      state: 'RECENTLY_RELEASED',
      releaseDateIso: iso,
      formattedDateFr: formatted,
      daysSinceRelease: daysSince,
      bannerTitle: null,
      bannerSubtitle: null,
      emptySourcesTitle: recentEmptyTitleForMedia(detail.item.mediaType),
      emptySourcesBody: emptyBody,
    };
  }

  return {
    state: 'RELEASED',
    releaseDateIso: iso,
    formattedDateFr: formatted,
    daysSinceRelease: daysSince,
    bannerTitle: null,
    bannerSubtitle: null,
    emptySourcesTitle: null,
    emptySourcesBody: null,
  };
}

export function evaluateEpisodeRelease(
  episode: EpisodeItem | null | undefined,
  parentDetail: MediaDetail,
  referenceNow: Date = new Date(),
): ReleaseAvailability {
  const parentStatus = evaluateTitleRelease(parentDetail, referenceNow);
  if (parentStatus.state === 'NOT_YET_RELEASED') {
    return parentStatus;
  }

  const iso = episode?.airDate?.slice(0, 10) || null;
  const formatted = formatIsoDateFr(iso);
  const parsedMs = parseIsoDayUtc(iso);
  const todayMs = todayUtcDay(referenceNow);
  const daysSince = parsedMs != null ? Math.round((todayMs - parsedMs) / 86_400_000) : null;

  if (daysSince != null && daysSince < 0) {
    const subtitle = formatted
      ? `Diffusion prévue le ${formatted}. Revenez après sa sortie pour voir les sources.`
      : 'Cet épisode n’a pas encore été diffusé. Revenez après sa sortie.';
    return {
      state: 'NOT_YET_RELEASED',
      releaseDateIso: iso,
      formattedDateFr: formatted,
      daysSinceRelease: daysSince,
      bannerTitle: 'Cet épisode n’est pas encore diffusé',
      bannerSubtitle: subtitle,
      emptySourcesTitle: 'Cet épisode n’est pas encore diffusé',
      emptySourcesBody: subtitle,
    };
  }

  if (daysSince != null && daysSince >= 0 && daysSince <= 10) {
    const dateHint = formatted ? ` (diffusé le ${formatted})` : '';
    return {
      state: 'RECENTLY_RELEASED',
      releaseDateIso: iso,
      formattedDateFr: formatted,
      daysSinceRelease: daysSince,
      bannerTitle: null,
      bannerSubtitle: null,
      emptySourcesTitle: 'Épisode très récent — aucune source encore disponible',
      emptySourcesBody: `Cet épisode est bien sorti${dateHint}, mais aucune source n’est encore disponible. Il faudra revenir d’ici quelque temps.`,
    };
  }

  return parentStatus;
}

const CLEAN_HD_RELEASE_TAG = /\b(REMUX|BLURAY|BLU-RAY|BDREMUX|WEB-DL|WEBDL|WEBRIP)\b/i;

/**
 * Détermine s'il faut afficher un avertissement discret de qualité potentiellement limitée
 * (enregistrements cinéma SD/Cam) lorsque des sources existent pour une sortie récente.
 */
export function buildRecentQualityWarning(
  availability: ReleaseAvailability,
  mediaType: MediaType,
  displayedSources: StreamSource[],
): { title: string; body: string } | null {
  if (availability.state !== 'RECENTLY_RELEASED' || displayedSources.length === 0) {
    return null;
  }

  const hasLowQualitySource = displayedSources.some((s) => s.resolution < 1080);
  const hasVerifiedCleanHd = displayedSources.some(
    (s) =>
      s.resolution >= 1080 &&
      (CLEAN_HD_RELEASE_TAG.test(s.sourceReleaseType ?? '') ||
        CLEAN_HD_RELEASE_TAG.test(s.rawTitle)),
  );

  // Pour les films récents : on prévient s'il n'y a pas encore de vraie release WEB-DL/BluRay HD propre,
  // ou si des sources SD/<1080p figurent dans les résultats (fréquent juste après la sortie cinéma).
  if (mediaType === 'MOVIE') {
    if (!hasVerifiedCleanHd || hasLowQualitySource) {
      const dateSuffix = availability.formattedDateFr
        ? ` (${availability.formattedDateFr})`
        : '';
      return {
        title: 'Sortie cinéma récente · Qualité potentiellement limitée',
        body: `Ce film étant sorti récemment${dateSuffix}, il est possible que seules des sources de qualité réduite ou filmées en salle (SD / Cam) soient disponibles pour le moment. Pour une vraie version HD/4K propre, il faudra parfois patienter encore un peu.`,
      };
    }
    return null;
  }

  // Pour séries / animés très récents : avertir uniquement si toutes les sources sont < 720p
  if (displayedSources.every((s) => s.resolution < 720)) {
    return {
      title: 'Sortie récente · Qualité encore limitée',
      body: 'Cet épisode vient tout juste de sortir : les premières sources disponibles peuvent être en basse qualité (SD). Revenez un peu plus tard pour une version HD propre.',
    };
  }

  return null;
}
