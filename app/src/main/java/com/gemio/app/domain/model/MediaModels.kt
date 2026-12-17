package com.gemio.app.domain.model

enum class MediaType(val tmdbPath: String, val stremioType: String, val labelFr: String) {
    MOVIE("movie", "movie", "Film"),
    TV("tv", "series", "Série"),
    ANIME("tv", "series", "Animé");

    companion object {
        fun fromKey(value: String): MediaType =
            entries.firstOrNull { it.name.equals(value, ignoreCase = true) } ?: MOVIE
    }
}

data class MediaItem(
    val id: Int,
    val mediaType: MediaType,
    val title: String,
    val originalTitle: String = title,
    val overview: String = "",
    val posterPath: String? = null,
    val backdropPath: String? = null,
    val releaseYear: String? = null,
    val releaseDate: String? = null,
    val voteAverage: Double = 0.0,
    val genreIds: List<Int> = emptyList(),
    val originalLanguage: String? = null
) {
    val posterUrl: String?
        get() = posterPath?.let {
            if (it.startsWith("http")) it else "https://image.tmdb.org/t/p/w500$it"
        }

    val backdropUrl: String?
        get() = backdropPath?.let {
            if (it.startsWith("http")) it else "https://image.tmdb.org/t/p/w1280$it"
        }

    val uniqueKey: String
        get() = "${mediaType.tmdbPath}:$id"
}

data class MediaDetail(
    val item: MediaItem,
    val imdbId: String? = null,
    val runtimeMinutes: Int? = null,
    val genres: List<String> = emptyList(),
    val tagline: String? = null,
    val status: String? = null,
    val seasons: List<SeasonSummary> = emptyList()
)

data class SeasonSummary(
    val seasonNumber: Int,
    val name: String,
    val episodeCount: Int,
    val posterPath: String? = null
)

data class TrailerVideo(
    val youtubeKey: String,
    val name: String,
    val language: String? = null,
    val official: Boolean = false,
    val isSeasonSpecific: Boolean = false,
    val seasonNumber: Int? = null
)

data class EpisodeItem(
    val seasonNumber: Int,
    val episodeNumber: Int,
    val name: String,
    val overview: String,
    val stillPath: String? = null,
    val airDate: String? = null,
    val runtimeMinutes: Int? = null,
    val absoluteEpisodeNumber: Int? = null,
    val tmdbSeasonNumber: Int = seasonNumber,
    val tmdbEpisodeNumber: Int = episodeNumber
) {
    val stillUrl: String?
        get() = stillPath?.let {
            if (it.startsWith("http")) it else "https://image.tmdb.org/t/p/w500$it"
        }

    val code: String
        get() = "S%02dE%02d".format(seasonNumber, episodeNumber)

    val cardCode: String
        get() = if (absoluteEpisodeNumber != null && absoluteEpisodeNumber != episodeNumber) {
            "$code · Ép. $absoluteEpisodeNumber"
        } else {
            code
        }
}
