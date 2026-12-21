package com.gemio.app.data.remote

import com.gemio.app.core.network.NetworkModule
import com.gemio.app.domain.model.EpisodeItem
import com.gemio.app.domain.model.MediaDetail
import com.gemio.app.domain.model.MediaItem
import com.gemio.app.domain.model.MediaType
import com.gemio.app.domain.model.SeasonSummary
import com.gemio.app.domain.model.TrailerVideo
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.withContext
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.OkHttpClient
import okhttp3.Request
import java.time.LocalDate
import java.time.temporal.ChronoUnit
import java.util.concurrent.ConcurrentHashMap

@Serializable
private data class TmdbPagedResponse(
    val results: List<TmdbMediaDto> = emptyList(),
    @SerialName("total_pages") val totalPages: Int = 1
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

@Serializable
private data class TmdbVideosResponse(
    val results: List<TmdbVideoDto> = emptyList()
)

@Serializable
private data class TmdbVideoDto(
    val key: String = "",
    val name: String = "",
    val site: String = "",
    val type: String = "",
    val official: Boolean = false,
    @SerialName("iso_639_1") val iso6391: String? = null
)

class TmdbApi(
    private val client: OkHttpClient,
    private val animeMetadataClient: AnimeMetadataClient = AnimeMetadataClient(client)
) {

    private data class RemappedSeriesPlan(
        val imdbId: String,
        val tmdbSeasonNumbers: List<Int>,
        val seasonsByNumber: Map<Int, CinemetaSeason>
    )

    private val json = NetworkModule.json
    private val remappedPlans = ConcurrentHashMap<Int, RemappedSeriesPlan>()
    private val cachedTmdbEpisodes = ConcurrentHashMap<Int, List<TmdbEpisodeDto>>()
    private val cachedTrailers = ConcurrentHashMap<String, TrailerVideo>()
    private val missingTrailerKeys = ConcurrentHashMap.newKeySet<String>()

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

    /** Comme fetchCatalogPage mais renvoie aussi le nombre total de pages TMDB. */
    suspend fun fetchCatalogPageWithTotal(
        apiKey: String,
        path: String,
        params: Map<String, String> = emptyMap(),
        forcedType: MediaType? = null,
        excludeAnime: Boolean = false
    ): Pair<List<MediaItem>, Int> {
        val raw = executeString(buildRequest(apiKey, path, params))
        val resp = json.decodeFromString<TmdbPagedResponse>(raw)
        val items = resp.results.mapNotNull { dto ->
            if (excludeAnime && dto.isAnimeHeuristic()) return@mapNotNull null
            val resolvedType = forcedType ?: when (dto.mediaType) {
                "movie" -> MediaType.MOVIE
                "tv" -> if (dto.isAnimeHeuristic()) MediaType.ANIME else MediaType.TV
                else -> return@mapNotNull null
            }
            dto.toDomain(resolvedType)
        }
        return items to resp.totalPages
    }

    suspend fun fetchCatalogPage(
        apiKey: String,
        path: String,
        params: Map<String, String> = emptyMap(),
        forcedType: MediaType? = null,
        excludeAnime: Boolean = false
    ): List<MediaItem> {
        val raw = executeString(buildRequest(apiKey, path, params))
        return json.decodeFromString<TmdbPagedResponse>(raw).results.mapNotNull { dto ->
            if (excludeAnime && dto.isAnimeHeuristic()) return@mapNotNull null
            val resolvedType = forcedType ?: when (dto.mediaType) {
                "movie" -> MediaType.MOVIE
                "tv" -> if (dto.isAnimeHeuristic()) MediaType.ANIME else MediaType.TV
                else -> return@mapNotNull null
            }
            dto.toDomain(resolvedType)
        }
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
            releaseDate = (dto.releaseDate ?: dto.firstAirDate)?.take(10)?.takeIf { it.length == 10 },
            voteAverage = dto.voteAverage,
            genreIds = dto.genres.map { it.id },
            originalLanguage = dto.originalLanguage
        )

        val imdbId = dto.externalIds?.imdbId?.takeIf { it.isNotBlank() }
        val positiveTmdbSeasons = dto.seasons
            .filter { it.seasonNumber > 0 }
            .sortedBy { it.seasonNumber }
        val nonEmptyTmdbSeasons = positiveTmdbSeasons.filter { it.episodeCount > 0 }
        val totalTmdbEpisodes = nonEmptyTmdbSeasons.sumOf { it.episodeCount }

        if (imdbId != null && nonEmptyTmdbSeasons.isNotEmpty()) {
            animeMetadataClient.registerTmdbSeasonCounts(
                imdbId = imdbId,
                seasonCounts = nonEmptyTmdbSeasons.associate { it.seasonNumber to it.episodeCount }
            )
        }

        val shouldTryCinemetaSplit = imdbId != null &&
            nonEmptyTmdbSeasons.isNotEmpty() &&
            (detectedType == MediaType.ANIME || (nonEmptyTmdbSeasons.size == 1 && totalTmdbEpisodes > 13))

        val remappedSeasons: List<SeasonSummary>? = if (shouldTryCinemetaSplit) {
            val cmSeries = animeMetadataClient.getCinemetaSeries(imdbId!!)
                ?.trimUnreleasedBeyond(totalTmdbEpisodes)
            if (cmSeries != null && cmSeries.seasons.size > nonEmptyTmdbSeasons.size) {
                val adjustedCmSeasons = extendWithTrailingTmdbEpisodesIfNeeded(
                    cmSeasons = cmSeries.seasons,
                    totalTmdbEpisodes = totalTmdbEpisodes
                )
                remappedPlans[dto.id] = RemappedSeriesPlan(
                    imdbId = imdbId,
                    tmdbSeasonNumbers = nonEmptyTmdbSeasons.map { it.seasonNumber },
                    seasonsByNumber = adjustedCmSeasons.associateBy { it.seasonNumber }
                )
                cachedTmdbEpisodes.remove(dto.id)
                val tmdbPosterBySeason = positiveTmdbSeasons.associate { it.seasonNumber to it.posterPath }
                adjustedCmSeasons.map { cmSeason ->
                    SeasonSummary(
                        seasonNumber = cmSeason.seasonNumber,
                        name = "Saison ${cmSeason.seasonNumber}",
                        episodeCount = cmSeason.episodes.size,
                        posterPath = tmdbPosterBySeason[cmSeason.seasonNumber] ?: dto.posterPath
                    )
                }
            } else {
                remappedPlans.remove(dto.id)
                null
            }
        } else {
            remappedPlans.remove(dto.id)
            null
        }

        return MediaDetail(
            item = item,
            imdbId = imdbId,
            runtimeMinutes = dto.runtime ?: dto.episodeRunTime.firstOrNull(),
            genres = dto.genres.map { it.name },
            tagline = dto.tagline?.takeIf { it.isNotBlank() },
            status = dto.status,
            seasons = remappedSeasons ?: positiveTmdbSeasons.map {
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
        val plan = remappedPlans[tvId]
        if (plan != null) {
            val cmSeason = plan.seasonsByNumber[seasonNumber] ?: return emptyList()
            val allTmdbEps = cachedTmdbEpisodes[tvId] ?: coroutineScope {
                plan.tmdbSeasonNumbers.sorted().map { sNum ->
                    async { fetchRawSeasonEpisodes(apiKey, tvId, sNum) }
                }.awaitAll().flatten()
            }.also { loaded ->
                if (loaded.isNotEmpty()) {
                    cachedTmdbEpisodes[tvId] = loaded
                }
            }

            return cmSeason.episodes.map { cmEp ->
                val matchedTmdb = matchTmdbEpisode(cmEp, allTmdbEps)
                EpisodeItem(
                    seasonNumber = cmEp.season,
                    episodeNumber = cmEp.episode,
                    name = matchedTmdb?.name?.takeIf { it.isNotBlank() }
                        ?: cmEp.name.ifBlank { "Épisode ${cmEp.episode}" },
                    overview = matchedTmdb?.overview?.takeIf { it.isNotBlank() } ?: cmEp.overview,
                    stillPath = matchedTmdb?.stillPath ?: cmEp.thumbnail,
                    airDate = matchedTmdb?.airDate ?: cmEp.airDate,
                    runtimeMinutes = matchedTmdb?.runtime,
                    absoluteEpisodeNumber = cmEp.cumulativeEpisode,
                    tmdbSeasonNumber = matchedTmdb?.seasonNumber ?: cmEp.season,
                    tmdbEpisodeNumber = matchedTmdb?.episodeNumber ?: cmEp.episode
                )
            }
        }

        return fetchRawSeasonEpisodes(apiKey, tvId, seasonNumber).map { ep ->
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

    private suspend fun fetchRawSeasonEpisodes(apiKey: String, tvId: Int, seasonNumber: Int): List<TmdbEpisodeDto> {
        val raw = executeString(buildRequest(apiKey, "tv/$tvId/season/$seasonNumber"))
        return json.decodeFromString<TmdbSeasonDetailDto>(raw).episodes
    }

    private fun extendWithTrailingTmdbEpisodesIfNeeded(
        cmSeasons: List<CinemetaSeason>,
        totalTmdbEpisodes: Int
    ): List<CinemetaSeason> {
        if (cmSeasons.isEmpty()) return cmSeasons
        val maxCm = cmSeasons.last().episodes.lastOrNull()?.cumulativeEpisode ?: return cmSeasons
        val missingTail = totalTmdbEpisodes - maxCm
        if (missingTail !in 1..15) return cmSeasons

        val lastSeason = cmSeasons.last()
        val lastEpNum = lastSeason.episodes.maxOfOrNull { it.episode } ?: 0
        val extraEpisodes = (1..missingTail).map { offset ->
            val epNum = lastEpNum + offset
            CinemetaEpisode(
                season = lastSeason.seasonNumber,
                episode = epNum,
                cumulativeEpisode = maxCm + offset,
                name = "Épisode $epNum",
                overview = "",
                thumbnail = null,
                airDate = null
            )
        }
        return cmSeasons.dropLast(1) + lastSeason.copy(episodes = lastSeason.episodes + extraEpisodes)
    }

    private fun matchTmdbEpisode(cmEp: CinemetaEpisode, allTmdbEps: List<TmdbEpisodeDto>): TmdbEpisodeDto? {
        if (allTmdbEps.isEmpty()) return null
        val directIdx = cmEp.cumulativeEpisode - 1
        val byIndex = allTmdbEps.getOrNull(directIdx)

        val cmDate = parseIsoDate(cmEp.airDate)
        if (cmDate != null) {
            val byIndexDate = parseIsoDate(byIndex?.airDate)
            if (byIndex != null && byIndexDate != null && kotlin.math.abs(ChronoUnit.DAYS.between(cmDate, byIndexDate)) <= 3L) {
                return byIndex
            }
            val byAirDate = allTmdbEps.withIndex()
                .mapNotNull { (idx, tmdb) ->
                    val d = parseIsoDate(tmdb.airDate) ?: return@mapNotNull null
                    val diffDays = kotlin.math.abs(ChronoUnit.DAYS.between(cmDate, d))
                    if (diffDays <= 1L) Triple(idx, diffDays, tmdb) else null
                }
                .minWithOrNull(compareBy<Triple<Int, Long, TmdbEpisodeDto>> { it.second }.thenBy { kotlin.math.abs(it.first - directIdx) })
                ?.third
            if (byAirDate != null) return byAirDate
        }

        return byIndex
    }

    private fun parseIsoDate(raw: String?): LocalDate? {
        if (raw.isNullOrBlank() || raw.length < 10) return null
        return runCatching { LocalDate.parse(raw.take(10)) }.getOrNull()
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
            releaseDate = (releaseDate ?: firstAirDate)?.take(10)?.takeIf { it.length == 10 },
            voteAverage = voteAverage,
            genreIds = genreIds,
            originalLanguage = originalLanguage
        )
    }

    suspend fun getTrailerVideo(
        apiKey: String,
        tmdbId: Int,
        mediaType: MediaType,
        seasonNumber: Int? = null
    ): TrailerVideo? {
        if (apiKey.isBlank()) return null
        val effectiveSeason = if (mediaType == MediaType.MOVIE) null else (seasonNumber ?: 1)
        val cacheKey = "${mediaType.name}:$tmdbId:s${effectiveSeason ?: 0}"
        cachedTrailers[cacheKey]?.let { return it }
        if (cacheKey in missingTrailerKeys) return null

        val params = mapOf("include_video_language" to "fr,en,ja,null")

        if (mediaType == MediaType.MOVIE) {
            val picked = runCatching {
                val raw = executeString(buildRequest(apiKey, "movie/$tmdbId/videos", params))
                pickBestYoutubeVideo(json.decodeFromString<TmdbVideosResponse>(raw).results, false, null)
            }.getOrNull()
            if (picked != null) cachedTrailers[cacheKey] = picked else missingTrailerKeys.add(cacheKey)
            return picked
        }

        // Séries & Animés : d'abord la bande-annonce dédiée de la saison sélectionnée
        if (effectiveSeason != null && effectiveSeason > 0) {
            val seasonPick = runCatching {
                val raw = executeString(buildRequest(apiKey, "tv/$tmdbId/season/$effectiveSeason/videos", params))
                pickBestYoutubeVideo(json.decodeFromString<TmdbVideosResponse>(raw).results, true, effectiveSeason)
            }.getOrNull()
            if (seasonPick != null) {
                cachedTrailers[cacheKey] = seasonPick
                return seasonPick
            }
        }

        // Fallback : bande-annonce globale de la série / animé
        val showPick = runCatching {
            val raw = executeString(buildRequest(apiKey, "tv/$tmdbId/videos", params))
            pickBestYoutubeVideo(json.decodeFromString<TmdbVideosResponse>(raw).results, false, effectiveSeason)
        }.getOrNull()
        if (showPick != null) cachedTrailers[cacheKey] = showPick else missingTrailerKeys.add(cacheKey)
        return showPick
    }

    private fun pickBestYoutubeVideo(
        videos: List<TmdbVideoDto>,
        isSeasonSpecific: Boolean,
        seasonNumber: Int?
    ): TrailerVideo? {
        val candidates = videos.filter {
            it.site.equals("YouTube", ignoreCase = true) && it.key.isNotBlank()
        }
        if (candidates.isEmpty()) return null

        val best = candidates.maxByOrNull { v ->
            var pts = 0
            pts += when (v.type.lowercase()) {
                "trailer" -> 100
                "teaser" -> 60
                "opening credits" -> 40
                "clip" -> 20
                else -> 5
            }
            pts += when (v.iso6391?.lowercase()) {
                "fr" -> 50
                "en" -> 30
                "ja" -> 20
                else -> 5
            }
            if (v.official) pts += 25
            pts
        } ?: return null

        return TrailerVideo(
            youtubeKey = best.key.trim(),
            name = best.name.trim().ifBlank { "Bande-annonce" },
            language = best.iso6391?.lowercase(),
            official = best.official,
            isSeasonSpecific = isSeasonSpecific,
            seasonNumber = seasonNumber
        )
    }
}
