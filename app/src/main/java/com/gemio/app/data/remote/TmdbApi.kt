package com.gemio.app.data.remote

import com.gemio.app.core.network.NetworkModule
import com.gemio.app.domain.model.EpisodeItem
import com.gemio.app.domain.model.MediaDetail
import com.gemio.app.domain.model.MediaItem
import com.gemio.app.domain.model.MediaType
import com.gemio.app.domain.model.SeasonSummary
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.OkHttpClient
import okhttp3.Request

@Serializable
private data class TmdbPagedResponse(
    val results: List<TmdbMediaDto> = emptyList()
)

@Serializable
private data class TmdbMediaDto(
    val id: Int = 0,
    @SerialName("media_type") val mediaType: String? = null,
    val title: String? = null,
    val name: String? = null,
    @SerialName("original_title") val originalTitle: String? = null,
    @SerialName("original_name") val originalName: String? = null,
    val overview: String? = null,
    @SerialName("poster_path") val posterPath: String? = null,
    @SerialName("backdrop_path") val backdropPath: String? = null,
    @SerialName("release_date") val releaseDate: String? = null,
    @SerialName("first_air_date") val firstAirDate: String? = null,
    @SerialName("vote_average") val voteAverage: Double = 0.0,
    @SerialName("genre_ids") val genreIds: List<Int> = emptyList(),
    @SerialName("original_language") val originalLanguage: String? = null
)

@Serializable
private data class TmdbDetailDto(
    val id: Int = 0,
    val title: String? = null,
    val name: String? = null,
    @SerialName("original_title") val originalTitle: String? = null,
    @SerialName("original_name") val originalName: String? = null,
    val overview: String? = null,
    @SerialName("poster_path") val posterPath: String? = null,
    @SerialName("backdrop_path") val backdropPath: String? = null,
    @SerialName("release_date") val releaseDate: String? = null,
    @SerialName("first_air_date") val firstAirDate: String? = null,
    @SerialName("vote_average") val voteAverage: Double = 0.0,
    @SerialName("original_language") val originalLanguage: String? = null,
    val runtime: Int? = null,
    @SerialName("episode_run_time") val episodeRunTime: List<Int> = emptyList(),
    val tagline: String? = null,
    val status: String? = null,
    val genres: List<TmdbGenreDto> = emptyList(),
    val seasons: List<TmdbSeasonSummaryDto> = emptyList(),
    @SerialName("external_ids") val externalIds: TmdbExternalIdsDto? = null
)

@Serializable
private data class TmdbGenreDto(val id: Int = 0, val name: String = "")

@Serializable
private data class TmdbExternalIdsDto(@SerialName("imdb_id") val imdbId: String? = null)

@Serializable
private data class TmdbSeasonSummaryDto(
    @SerialName("season_number") val seasonNumber: Int = 0,
    val name: String = "",
    @SerialName("episode_count") val episodeCount: Int = 0,
    @SerialName("poster_path") val posterPath: String? = null
)

@Serializable
private data class TmdbSeasonDetailDto(
    val episodes: List<TmdbEpisodeDto> = emptyList()
)

@Serializable
private data class TmdbEpisodeDto(
    @SerialName("season_number") val seasonNumber: Int = 1,
    @SerialName("episode_number") val episodeNumber: Int = 1,
    val name: String = "",
    val overview: String = "",
    @SerialName("still_path") val stillPath: String? = null,
    @SerialName("air_date") val airDate: String? = null,
    val runtime: Int? = null
)

class TmdbApi(private val client: OkHttpClient) {

    private val json = NetworkModule.json

    private fun buildRequest(apiKey: String, path: String, params: Map<String, String> = emptyMap()): Request {
        val trimmed = apiKey.trim()
        val isBearerToken = trimmed.length > 45 || trimmed.contains(".")
        val urlBuilder = "https://api.themoviedb.org/3/$path".toHttpUrl().newBuilder()
            .addQueryParameter("language", "fr-FR")
        params.forEach { (k, v) -> urlBuilder.addQueryParameter(k, v) }
        if (!isBearerToken) {
            urlBuilder.addQueryParameter("api_key", trimmed)
        }
        val reqBuilder = Request.Builder().url(urlBuilder.build()).get()
        if (isBearerToken) {
            reqBuilder.header("Authorization", "Bearer $trimmed")
        }
        return reqBuilder.build()
    }

    private suspend fun executeString(request: Request): String = withContext(Dispatchers.IO) {
        client.newCall(request).execute().use { resp ->
            val body = resp.body?.string().orEmpty()
            if (!resp.isSuccessful) {
                throw IllegalStateException("TMDB HTTP ${resp.code}")
            }
            body
        }
    }

    suspend fun testConnection(apiKey: String): Result<String> = runCatching {
        if (apiKey.isBlank()) error("Clé API TMDB vide")
        executeString(buildRequest(apiKey, "configuration"))
        "Connexion TMDB validée ✓"
    }

    suspend fun getTrendingMovies(apiKey: String): List<MediaItem> {
        val raw = executeString(buildRequest(apiKey, "trending/movie/week"))
        return json.decodeFromString<TmdbPagedResponse>(raw).results.mapNotNull { it.toDomain(MediaType.MOVIE) }
    }

    suspend fun getTrendingTv(apiKey: String): List<MediaItem> {
        val raw = executeString(buildRequest(apiKey, "trending/tv/week"))
        return json.decodeFromString<TmdbPagedResponse>(raw).results
            .filterNot { it.isAnimeHeuristic() }
            .mapNotNull { it.toDomain(MediaType.TV) }
    }

    suspend fun getPopularAnime(apiKey: String): List<MediaItem> {
        val raw = executeString(
            buildRequest(
                apiKey,
                "discover/tv",
                mapOf(
                    "with_genres" to "16",
                    "with_original_language" to "ja",
                    "sort_by" to "popularity.desc"
                )
            )
        )
        return json.decodeFromString<TmdbPagedResponse>(raw).results.mapNotNull { it.toDomain(MediaType.ANIME) }
    }

    suspend fun getTopRatedMovies(apiKey: String): List<MediaItem> {
        val raw = executeString(buildRequest(apiKey, "movie/top_rated"))
        return json.decodeFromString<TmdbPagedResponse>(raw).results.mapNotNull { it.toDomain(MediaType.MOVIE) }
    }

    suspend fun getTrendingAll(apiKey: String): List<MediaItem> {
        val raw = executeString(buildRequest(apiKey, "trending/all/week"))
        return json.decodeFromString<TmdbPagedResponse>(raw).results.mapNotNull { dto ->
            val type = when (dto.mediaType) {
                "movie" -> MediaType.MOVIE
                "tv" -> if (dto.isAnimeHeuristic()) MediaType.ANIME else MediaType.TV
                else -> return@mapNotNull null
            }
            dto.toDomain(type)
        }
    }

    suspend fun getNowPlayingMovies(apiKey: String): List<MediaItem> {
        val raw = executeString(buildRequest(apiKey, "movie/now_playing"))
        return json.decodeFromString<TmdbPagedResponse>(raw).results.mapNotNull { it.toDomain(MediaType.MOVIE) }
    }

    suspend fun getMasterpieceMovies(apiKey: String): List<MediaItem> {
        val raw = executeString(
            buildRequest(
                apiKey,
                "discover/movie",
                mapOf(
                    "sort_by" to "vote_average.desc",
                    "vote_count.gte" to "2500",
                    "include_adult" to "false"
                )
            )
        )
        return json.decodeFromString<TmdbPagedResponse>(raw).results.mapNotNull { it.toDomain(MediaType.MOVIE) }
    }

    suspend fun getClassicMovies(apiKey: String): List<MediaItem> {
        val raw = executeString(
            buildRequest(
                apiKey,
                "discover/movie",
                mapOf(
                    "primary_release_date.lte" to "1999-12-31",
                    "sort_by" to "vote_average.desc",
                    "vote_count.gte" to "1500",
                    "include_adult" to "false"
                )
            )
        )
        return json.decodeFromString<TmdbPagedResponse>(raw).results.mapNotNull { it.toDomain(MediaType.MOVIE) }
    }

    suspend fun getMoviesByGenre(apiKey: String, genreIds: String): List<MediaItem> {
        val raw = executeString(
            buildRequest(
                apiKey,
                "discover/movie",
                mapOf(
                    "with_genres" to genreIds,
                    "sort_by" to "popularity.desc",
                    "include_adult" to "false"
                )
            )
        )
        return json.decodeFromString<TmdbPagedResponse>(raw).results.mapNotNull { it.toDomain(MediaType.MOVIE) }
    }

    suspend fun searchMulti(apiKey: String, query: String): List<MediaItem> {
        if (query.isBlank()) return emptyList()
        val raw = executeString(
            buildRequest(
                apiKey,
                "search/multi",
                mapOf("query" to query.trim(), "include_adult" to "false")
            )
        )
        return json.decodeFromString<TmdbPagedResponse>(raw).results.mapNotNull { dto ->
            val type = when (dto.mediaType) {
                "movie" -> MediaType.MOVIE
                "tv" -> if (dto.isAnimeHeuristic()) MediaType.ANIME else MediaType.TV
                else -> return@mapNotNull null
            }
            dto.toDomain(type)
        }
    }

    suspend fun getDetail(apiKey: String, id: Int, mediaType: MediaType): MediaDetail {
        val path = "${mediaType.tmdbPath}/$id"
        val raw = executeString(
            buildRequest(apiKey, path, mapOf("append_to_response" to "external_ids"))
        )
        val dto = json.decodeFromString<TmdbDetailDto>(raw)
        val detectedType = if (
            mediaType == MediaType.TV &&
            dto.originalLanguage == "ja" &&
            dto.genres.any { it.id == 16 }
        ) MediaType.ANIME else mediaType

        val item = MediaItem(
            id = dto.id,
            mediaType = detectedType,
            title = dto.title ?: dto.name ?: "Sans titre",
            originalTitle = dto.originalTitle ?: dto.originalName ?: dto.title ?: dto.name ?: "",
            overview = dto.overview.orEmpty(),
            posterPath = dto.posterPath,
            backdropPath = dto.backdropPath,
            releaseYear = (dto.releaseDate ?: dto.firstAirDate)?.take(4),
            voteAverage = dto.voteAverage,
            genreIds = dto.genres.map { it.id },
            originalLanguage = dto.originalLanguage
        )

        return MediaDetail(
            item = item,
            imdbId = dto.externalIds?.imdbId,
            runtimeMinutes = dto.runtime ?: dto.episodeRunTime.firstOrNull(),
            genres = dto.genres.map { it.name },
            tagline = dto.tagline?.takeIf { it.isNotBlank() },
            status = dto.status,
            seasons = dto.seasons
                .filter { it.seasonNumber > 0 }
                .map {
                    SeasonSummary(
                        seasonNumber = it.seasonNumber,
                        name = it.name.ifBlank { "Saison ${it.seasonNumber}" },
                        episodeCount = it.episodeCount,
                        posterPath = it.posterPath
                    )
                }
        )
    }

    suspend fun getSeasonEpisodes(apiKey: String, tvId: Int, seasonNumber: Int): List<EpisodeItem> {
        val raw = executeString(buildRequest(apiKey, "tv/$tvId/season/$seasonNumber"))
        return json.decodeFromString<TmdbSeasonDetailDto>(raw).episodes.map { ep ->
            EpisodeItem(
                seasonNumber = ep.seasonNumber,
                episodeNumber = ep.episodeNumber,
                name = ep.name.ifBlank { "Épisode ${ep.episodeNumber}" },
                overview = ep.overview,
                stillPath = ep.stillPath,
                airDate = ep.airDate,
                runtimeMinutes = ep.runtime
            )
        }
    }

    private fun TmdbMediaDto.isAnimeHeuristic(): Boolean =
        originalLanguage == "ja" && genreIds.contains(16)

    private fun TmdbMediaDto.toDomain(type: MediaType): MediaItem? {
        if (id <= 0) return null
        val displayTitle = title ?: name ?: return null
        return MediaItem(
            id = id,
            mediaType = type,
            title = displayTitle,
            originalTitle = originalTitle ?: originalName ?: displayTitle,
            overview = overview.orEmpty(),
            posterPath = posterPath,
            backdropPath = backdropPath,
            releaseYear = (releaseDate ?: firstAirDate)?.take(4),
            voteAverage = voteAverage,
            genreIds = genreIds,
            originalLanguage = originalLanguage
        )
    }
}
