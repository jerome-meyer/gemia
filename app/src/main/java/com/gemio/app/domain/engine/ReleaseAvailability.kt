package com.gemio.app.domain.engine

import com.gemio.app.domain.model.EpisodeItem
import com.gemio.app.domain.model.MediaDetail
import com.gemio.app.domain.model.MediaType
import com.gemio.app.domain.model.StreamSource
import java.time.LocalDate
import java.time.temporal.ChronoUnit

enum class ReleaseState {
    NOT_YET_RELEASED,
    RECENTLY_RELEASED,
    RELEASED
}

data class ReleaseAvailability(
    val state: ReleaseState,
    val releaseDateIso: String?,
    val formattedDateFr: String?,
    val daysSinceRelease: Long?,
    val bannerTitle: String?,
    val bannerSubtitle: String?,
    val emptySourcesTitle: String?,
    val emptySourcesBody: String?
)

data class RecentQualityWarning(
    val title: String,
    val body: String
)

object ReleaseAvailabilityEvaluator {

    private val unreleasedStatuses = setOf(
        "rumored",
        "planned",
        "in production",
        "post production",
        "upcoming"
    )

    private val frMonths = listOf(
        "janvier", "février", "mars", "avril", "mai", "juin",
        "juillet", "août", "septembre", "octobre", "novembre", "décembre"
    )

    private val frMonthsShort = listOf(
        "janv.", "févr.", "mars", "avr.", "mai", "juin",
        "juil.", "août", "sept.", "oct.", "nov.", "déc."
    )

    private val cleanHdReleaseTag = Regex(
        """\b(REMUX|BLURAY|BLU-RAY|BDREMUX|WEB-DL|WEBDL|WEBRIP)\b""",
        RegexOption.IGNORE_CASE
    )

    fun parseIsoDate(iso: String?): LocalDate? {
        if (iso.isNullOrBlank() || iso.length < 10) return null
        return runCatching { LocalDate.parse(iso.trim().take(10)) }.getOrNull()
    }

    fun isFutureIsoDate(iso: String?, today: LocalDate = LocalDate.now()): Boolean {
        val date = parseIsoDate(iso) ?: return false
        return date.isAfter(today)
    }

    fun formatIsoDateFr(iso: String?, shortMonth: Boolean = false): String? {
        val date = parseIsoDate(iso) ?: return null
        val months = if (shortMonth) frMonthsShort else frMonths
        val dayLabel = if (date.dayOfMonth == 1) "1er" else date.dayOfMonth.toString()
        return "$dayLabel ${months[date.monthValue - 1]} ${date.year}"
    }

    private fun unreleasedTitleForMedia(type: MediaType): String = when (type) {
        MediaType.MOVIE -> "Ce film n’est pas encore sorti"
        MediaType.ANIME -> "Cet animé n’est pas encore sorti"
        MediaType.TV -> "Cette série n’est pas encore sortie"
    }

    private fun recentEmptyTitleForMedia(type: MediaType): String = when (type) {
        MediaType.MOVIE -> "Ce film est sorti récemment, aucune source n’est encore disponible"
        MediaType.ANIME -> "Cet animé est sorti récemment, aucune source n’est encore disponible"
        MediaType.TV -> "Cette série est sortie récemment, aucune source n’est encore disponible"
    }

    fun evaluateTitle(
        detail: MediaDetail,
        today: LocalDate = LocalDate.now()
    ): ReleaseAvailability {
        val iso = detail.item.releaseDate?.take(10)
        val parsed = parseIsoDate(iso)
        val formatted = formatIsoDateFr(iso)
        val daysSince = parsed?.let { ChronoUnit.DAYS.between(it, today) }
        val statusLower = detail.status?.trim()?.lowercase().orEmpty()
        val isUpcomingStatus = statusLower in unreleasedStatuses

        val notYetReleased =
            (daysSince != null && daysSince < 0L) ||
                (isUpcomingStatus && (daysSince == null || daysSince <= 0L))

        if (notYetReleased) {
            val title = unreleasedTitleForMedia(detail.item.mediaType)
            val verb = if (detail.item.mediaType == MediaType.MOVIE) "Sortie prévue" else "Diffusion prévue"
            val subtitle = if (formatted != null) {
                "$verb le $formatted. Ajoutez-le à Ma Liste pour le retrouver dès qu’il sera disponible."
            } else {
                "La date de sortie officielle n’est pas encore passée. Ajoutez-le à Ma Liste pour le retrouver plus tard."
            }
            return ReleaseAvailability(
                state = ReleaseState.NOT_YET_RELEASED,
                releaseDateIso = iso,
                formattedDateFr = formatted,
                daysSinceRelease = daysSince,
                bannerTitle = title,
                bannerSubtitle = subtitle,
                emptySourcesTitle = title,
                emptySourcesBody = subtitle
            )
        }

        val recentWindowDays = if (detail.item.mediaType == MediaType.MOVIE) 95L else 21L
        if (daysSince != null && daysSince in 0L..recentWindowDays) {
            val dateHint = formatted?.let { " (sorti le $it)" }.orEmpty()
            val emptyBody = if (detail.item.mediaType == MediaType.MOVIE) {
                "Ce film est bien sorti$dateHint, mais aucune source exploitable n’est encore disponible. Selon les sorties cinéma et VOD, il faut parfois patienter de quelques semaines à plusieurs mois : revenez d’ici quelque temps."
            } else {
                "Ce titre est bien sorti$dateHint, mais aucune source n’est encore apparue. Revenez d’ici quelque temps le temps que les premières sources soient publiées."
            }
            return ReleaseAvailability(
                state = ReleaseState.RECENTLY_RELEASED,
                releaseDateIso = iso,
                formattedDateFr = formatted,
                daysSinceRelease = daysSince,
                bannerTitle = null,
                bannerSubtitle = null,
                emptySourcesTitle = recentEmptyTitleForMedia(detail.item.mediaType),
                emptySourcesBody = emptyBody
            )
        }

        return ReleaseAvailability(
            state = ReleaseState.RELEASED,
            releaseDateIso = iso,
            formattedDateFr = formatted,
            daysSinceRelease = daysSince,
            bannerTitle = null,
            bannerSubtitle = null,
            emptySourcesTitle = null,
            emptySourcesBody = null
        )
    }

    fun evaluateEpisode(
        episode: EpisodeItem?,
        parentDetail: MediaDetail,
        today: LocalDate = LocalDate.now()
    ): ReleaseAvailability {
        val parentStatus = evaluateTitle(parentDetail, today)
        if (parentStatus.state == ReleaseState.NOT_YET_RELEASED) {
            return parentStatus
        }

        val iso = episode?.airDate?.take(10)
        val parsed = parseIsoDate(iso)
        val formatted = formatIsoDateFr(iso)
        val daysSince = parsed?.let { ChronoUnit.DAYS.between(it, today) }

        if (daysSince != null && daysSince < 0L) {
            val subtitle = if (formatted != null) {
                "Diffusion prévue le $formatted. Revenez après sa sortie pour voir les sources."
            } else {
                "Cet épisode n’a pas encore été diffusé. Revenez après sa sortie."
            }
            return ReleaseAvailability(
                state = ReleaseState.NOT_YET_RELEASED,
                releaseDateIso = iso,
                formattedDateFr = formatted,
                daysSinceRelease = daysSince,
                bannerTitle = "Cet épisode n’est pas encore diffusé",
                bannerSubtitle = subtitle,
                emptySourcesTitle = "Cet épisode n’est pas encore diffusé",
                emptySourcesBody = subtitle
            )
        }

        if (daysSince != null && daysSince in 0L..10L) {
            val dateHint = formatted?.let { " (diffusé le $it)" }.orEmpty()
            return ReleaseAvailability(
                state = ReleaseState.RECENTLY_RELEASED,
                releaseDateIso = iso,
                formattedDateFr = formatted,
                daysSinceRelease = daysSince,
                bannerTitle = null,
                bannerSubtitle = null,
                emptySourcesTitle = "Épisode très récent — aucune source encore disponible",
                emptySourcesBody = "Cet épisode est bien sorti$dateHint, mais aucune source n’est encore disponible. Il faudra revenir d’ici quelque temps."
            )
        }

        return parentStatus
    }

    fun buildRecentQualityWarning(
        availability: ReleaseAvailability,
        mediaType: MediaType,
        displayedSources: List<StreamSource>
    ): RecentQualityWarning? {
        if (availability.state != ReleaseState.RECENTLY_RELEASED || displayedSources.isEmpty()) {
            return null
        }

        val hasLowQualitySource = displayedSources.any { it.resolution < 1080 }
        val hasVerifiedCleanHd = displayedSources.any { s ->
            s.resolution >= 1080 && (
                cleanHdReleaseTag.containsMatchIn(s.sourceReleaseType.orEmpty()) ||
                    cleanHdReleaseTag.containsMatchIn(s.rawTitle)
                )
        }

        if (mediaType == MediaType.MOVIE) {
            if (!hasVerifiedCleanHd || hasLowQualitySource) {
                val dateSuffix = availability.formattedDateFr?.let { " ($it)" }.orEmpty()
                return RecentQualityWarning(
                    title = "Sortie cinéma récente · Qualité potentiellement limitée",
                    body = "Ce film étant sorti récemment$dateSuffix, il est possible que seules des sources de qualité réduite ou filmées en salle (SD / Cam) soient disponibles pour le moment. Pour une vraie version HD/4K propre, il faudra parfois patienter encore un peu."
                )
            }
            return null
        }

        if (displayedSources.all { it.resolution < 720 }) {
            return RecentQualityWarning(
                title = "Sortie récente · Qualité encore limitée",
                body = "Cet épisode vient tout juste de sortir : les premières sources disponibles peuvent être en basse qualité (SD). Revenez un peu plus tard pour une version HD propre."
            )
        }

        return null
    }
}
