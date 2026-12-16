package com.gemio.app.data.remote

import com.gemio.app.core.network.NetworkModule
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import okhttp3.OkHttpClient
import okhttp3.Request
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.TimeUnit

data class CinemetaEpisode(
    val season: Int,
    val episode: Int,
    val cumulativeEpisode: Int,
    val name: String,
    val overview: String,
    val thumbnail: String?,
    val airDate: String?
)

data class CinemetaSeason(
    val seasonNumber: Int,
    val episodes: List<CinemetaEpisode>
)

data class SeasonEpisodeTarget(
    val season: Int,
    val episode: Int,
    val cumulativeEpisode: Int
)

data class KitsuStreamTarget(
    val streamId: String,
    val resolvedSeason: Int,
    val resolvedEpisode: Int
)

data class CinemetaSeriesMeta(
    val imdbId: String,
    val seasons: List<CinemetaSeason>
) {
    val allEpisodes: List<CinemetaEpisode> = seasons.flatMap { it.episodes }

    fun trimUnreleasedBeyond(totalTmdbEpisodes: Int): CinemetaSeriesMeta {
        if (totalTmdbEpisodes <= 0) return this
        val filteredSeasons = seasons.mapNotNull { season ->
            val kept = season.episodes.filter { ep ->
                ep.airDate != null || ep.cumulativeEpisode <= totalTmdbEpisodes
            }
            if (kept.isEmpty()) null else season.copy(episodes = kept)
        }
        return copy(seasons = filteredSeasons)
    }

    /**
     * Convertit une coordonnée (saison, épisode) potentiellement en numérotation continue TMDB
     * (ex: Kaiju No. 8 S01E13, Demon Slayer S02E08 ou S03E01) vers le découpage saisonnier
     * Cinemeta / TVDB attendu par Torrentio (ex: S02E01).
     */
    fun resolveOffset(
        requestedSeason: Int,
        requestedEpisode: Int,
        tmdbSeasonCounts: Map<Int, Int> = emptyMap()
    ): SeasonEpisodeTarget? {
        if (requestedSeason <= 0 || requestedEpisode <= 0 || seasons.isEmpty()) return null

        // Si nous connaissons le découpage TMDB et qu'il diffère du découpage Cinemeta,
        // on calcule l'index cumulé exact de l'épisode côté TMDB.
        if (tmdbSeasonCounts.isNotEmpty() && tmdbSeasonCounts.size < seasons.size) {
            val allPrevPresent = (1 until requestedSeason).all { it in tmdbSeasonCounts }
            if (allPrevPresent) {
                val priorEps = (1 until requestedSeason).sumOf { tmdbSeasonCounts.getValue(it) }
                val cumulative = priorEps + requestedEpisode
                val mapped = allEpisodes.firstOrNull { it.cumulativeEpisode == cumulative }
                if (mapped != null && (mapped.season != requestedSeason || mapped.episode != requestedEpisode)) {
                    return SeasonEpisodeTarget(mapped.season, mapped.episode, mapped.cumulativeEpisode)
                }
            }
        }

        // Sinon, si l'épisode demandé dépasse le nombre d'épisodes de cette saison dans Cinemeta
        // (ex: 1:13 alors que la Saison 1 Cinemeta compte 12 épisodes), on applique l'offset cumulé.
        val cmSeason = seasons.firstOrNull { it.seasonNumber == requestedSeason }
        val maxEpInSeason = cmSeason?.episodes?.maxOfOrNull { it.episode } ?: 0
        if (cmSeason == null || requestedEpisode > maxEpInSeason) {
            val priorCinemetaEps = seasons
                .filter { it.seasonNumber < requestedSeason }
                .sumOf { it.episodes.size }
            val cumulative = priorCinemetaEps + requestedEpisode
            val mapped = allEpisodes.firstOrNull { it.cumulativeEpisode == cumulative }
            if (mapped != null && (mapped.season != requestedSeason || mapped.episode != requestedEpisode)) {
                return SeasonEpisodeTarget(mapped.season, mapped.episode, mapped.cumulativeEpisode)
            }
        }

        return null
    }
}

/**
 * Résout le découpage saisonnier Cinemeta (TVDB/IMDb) et les identifiants Kitsu (via ARM + anime-kitsu)
 * afin d'aligner les animés multi-saisons (ex: Kaiju No. 8, Solo Leveling, JJK, Demon Slayer...)
 * entre le catalogue TMDB et les requêtes Torrentio / Stremio.
 */
class AnimeMetadataClient(client: OkHttpClient) {

    private val json = NetworkModule.json
    private val fastClient: OkHttpClient = client.newBuilder()
        .connectTimeout(5, TimeUnit.SECONDS)
        .readTimeout(6, TimeUnit.SECONDS)
        .build()

    private val cinemetaCache = ConcurrentHashMap<String, CinemetaSeriesMeta>()
    private val negativeCinemetaCache = ConcurrentHashMap.newKeySet<String>()
    private val tmdbSeasonCountsCache = ConcurrentHashMap<String, Map<Int, Int>>()
    private val armKitsuIdsCache = ConcurrentHashMap<String, List<Int>>()
    private val kitsuVideosCache = ConcurrentHashMap<Int, List<KitsuVideoEntry>>()

    internal data class KitsuVideoEntry(
        val id: String,
        val episode: Int,
        val imdbSeason: Int?,
        val imdbEpisode: Int?,
        val absoluteEpisode: Int?
    )

    fun registerTmdbSeasonCounts(imdbId: String, seasonCounts: Map<Int, Int>) {
        if (imdbId.isNotBlank() && seasonCounts.isNotEmpty()) {
            tmdbSeasonCountsCache[imdbId.trim()] = seasonCounts
        }
    }

    suspend fun getCinemetaSeries(imdbId: String): CinemetaSeriesMeta? {
        val cleanId = imdbId.trim()
        if (!cleanId.startsWith("tt")) return null
        cinemetaCache[cleanId]?.let { return it }
        if (cleanId in negativeCinemetaCache) return null

        val fetched = withContext(Dispatchers.IO) {
            runCatching {
                val req = Request.Builder()
                    .url("https://v3-cinemeta.strem.io/meta/series/$cleanId.json")
                    .get()
                    .build()
                fastClient.newCall(req).execute().use { resp ->
                    if (!resp.isSuccessful) return@use null
                    val raw = resp.body?.string().orEmpty()
                    parseCinemetaSeriesJson(cleanId, raw, json)
                }
            }.getOrNull()
        }

        if (fetched != null && fetched.seasons.isNotEmpty()) {
            cinemetaCache[cleanId] = fetched
            return fetched
        } else {
            negativeCinemetaCache.add(cleanId)
            return null
        }
    }

    suspend fun resolveSeasonEpisodeOffset(
        imdbId: String,
        requestedSeason: Int,
        requestedEpisode: Int
    ): SeasonEpisodeTarget? {
        val meta = getCinemetaSeries(imdbId) ?: return null
        val tmdbCounts = tmdbSeasonCountsCache[imdbId.trim()].orEmpty()
        return meta.resolveOffset(requestedSeason, requestedEpisode, tmdbCounts)
    }

    suspend fun resolveKitsuTargets(
        imdbId: String,
        targetSeason: Int,
        targetEpisode: Int,
        cumulativeEpisode: Int?
    ): List<KitsuStreamTarget> = withContext(Dispatchers.IO) {
        val cleanId = imdbId.trim()
        if (!cleanId.startsWith("tt")) return@withContext emptyList()

        val kitsuIds = getKitsuIdsForImdb(cleanId)
        if (kitsuIds.isEmpty()) return@withContext emptyList()

        // Si on cherche une saison >= 2 (ou un épisode > 12), l'entrée Kitsu correspondante est
        // généralement la plus récente dans la liste ARM : on l'inspecte en priorité.
        val orderedIds = if (targetSeason >= 2 || (cumulativeEpisode ?: 0) > 12) {
            kitsuIds.asReversed()
        } else {
            kitsuIds
        }

        val targets = mutableListOf<KitsuStreamTarget>()
        for (kitsuId in orderedIds) {
            val videos = getKitsuVideos(kitsuId)
            val match = videos.firstOrNull { v ->
                v.imdbSeason == targetSeason && v.imdbEpisode == targetEpisode
            } ?: cumulativeEpisode?.let { absEp ->
                videos.firstOrNull { v -> v.absoluteEpisode == absEp }
            }

            if (match != null) {
                targets += KitsuStreamTarget(
                    streamId = match.id,
                    resolvedSeason = match.imdbSeason ?: targetSeason,
                    resolvedEpisode = match.imdbEpisode ?: targetEpisode
                )
                break
            }
        }
        targets
    }

    private fun getKitsuIdsForImdb(imdbId: String): List<Int> {
        armKitsuIdsCache[imdbId]?.let { return it }
        val ids = runCatching {
            val req = Request.Builder()
                .url("https://arm.haglund.dev/api/v2/imdb?id=$imdbId&include=kitsu")
                .get()
                .build()
            fastClient.newCall(req).execute().use { resp ->
                if (!resp.isSuccessful) return@use emptyList()
                val arr = json.parseToJsonElement(resp.body?.string().orEmpty()) as? JsonArray
                    ?: return@use emptyList()
                arr.mapNotNull { el ->
                    (el as? JsonObject)?.get("kitsu")?.jsonPrimitive?.intOrNull
                }.distinct()
            }
        }.getOrDefault(emptyList())

        armKitsuIdsCache[imdbId] = ids
        return ids
    }

    private fun getKitsuVideos(kitsuId: Int): List<KitsuVideoEntry> {
        kitsuVideosCache[kitsuId]?.let { return it }
        val videos = runCatching {
            val req = Request.Builder()
                .url("https://anime-kitsu.strem.fun/meta/series/kitsu:$kitsuId.json")
                .get()
                .build()
            fastClient.newCall(req).execute().use { resp ->
                if (!resp.isSuccessful) return@use emptyList()
                parseKitsuMetaJson(kitsuId, resp.body?.string().orEmpty(), json)
            }
        }.getOrDefault(emptyList())

        if (videos.isNotEmpty()) {
            kitsuVideosCache[kitsuId] = videos
        }
        return videos
    }

    companion object {
        internal fun parseCinemetaSeriesJson(
            imdbId: String,
            rawJson: String,
            json: kotlinx.serialization.json.Json = NetworkModule.json
        ): CinemetaSeriesMeta? {
            if (rawJson.isBlank()) return null
            val root = runCatching { json.parseToJsonElement(rawJson).jsonObject }.getOrNull() ?: return null
            val meta = root["meta"] as? JsonObject ?: return null
            val videos = meta["videos"] as? JsonArray ?: return null

            data class RawVideo(
                val season: Int,
                val episode: Int,
                val name: String,
                val overview: String,
                val thumbnail: String?,
                val airDate: String?
            )

            val rawList = videos.mapNotNull { el ->
                val obj = el as? JsonObject ?: return@mapNotNull null
                val season = obj["season"]?.intField() ?: return@mapNotNull null
                val episode = obj["episode"]?.intField() ?: obj["number"]?.intField() ?: return@mapNotNull null
                if (season <= 0 || episode <= 0) return@mapNotNull null

                val releasedRaw = obj["released"]?.stringField() ?: obj["firstAired"]?.stringField()
                val airDate = releasedRaw?.take(10)?.takeIf { it.length == 10 && it[4] == '-' }
                val title = obj["name"]?.stringField()
                    ?: obj["title"]?.stringField()
                    ?: "Épisode $episode"
                val overview = obj["overview"]?.stringField()
                    ?: obj["description"]?.stringField()
                    ?: ""
                val thumb = obj["thumbnail"]?.stringField()?.takeIf { it.startsWith("http") }

                RawVideo(
                    season = season,
                    episode = episode,
                    name = title,
                    overview = overview,
                    thumbnail = thumb,
                    airDate = airDate
                )
            }

            if (rawList.isEmpty()) return null

            // Regroupe par saison (> 0), dédoublonne par numéro d'épisode et ignore les saisons
            // placeholders non diffusées (où aucun épisode n'a de date de sortie).
            val grouped = rawList
                .groupBy { it.season }
                .toSortedMap()
                .mapNotNull { (seasonNum, eps) ->
                    val hasAnyReleaseDate = eps.any { it.airDate != null }
                    if (!hasAnyReleaseDate) return@mapNotNull null
                    val sortedDistinct = eps
                        .distinctBy { it.episode }
                        .sortedBy { it.episode }
                    seasonNum to sortedDistinct
                }

            if (grouped.isEmpty()) return null

            var cumulative = 0
            val seasons = grouped.map { (seasonNum, eps) ->
                CinemetaSeason(
                    seasonNumber = seasonNum,
                    episodes = eps.map { raw ->
                        cumulative += 1
                        CinemetaEpisode(
                            season = seasonNum,
                            episode = raw.episode,
                            cumulativeEpisode = cumulative,
                            name = raw.name,
                            overview = raw.overview,
                            thumbnail = raw.thumbnail,
                            airDate = raw.airDate
                        )
                    }
                )
            }

            return CinemetaSeriesMeta(imdbId = imdbId, seasons = seasons)
        }

        internal fun parseKitsuMetaJson(
            kitsuId: Int,
            rawJson: String,
            json: kotlinx.serialization.json.Json = NetworkModule.json
        ): List<KitsuVideoEntry> {
            if (rawJson.isBlank()) return emptyList()
            val root = runCatching { json.parseToJsonElement(rawJson).jsonObject }.getOrNull() ?: return emptyList()
            val meta = root["meta"] as? JsonObject ?: return emptyList()
            val videos = meta["videos"] as? JsonArray ?: return emptyList()

            return videos.mapNotNull { el ->
                val obj = el as? JsonObject ?: return@mapNotNull null
                val ep = obj["episode"]?.intField() ?: obj["number"]?.intField() ?: return@mapNotNull null
                val id = obj["id"]?.stringField()?.takeIf { it.isNotBlank() } ?: "kitsu:$kitsuId:$ep"
                KitsuVideoEntry(
                    id = id,
                    episode = ep,
                    imdbSeason = obj["imdbSeason"]?.intField(),
                    imdbEpisode = obj["imdbEpisode"]?.intField(),
                    absoluteEpisode = obj["absoluteEpisode"]?.intField()
                )
            }
        }

        private fun JsonElement.intField(): Int? = runCatching { jsonPrimitive.intOrNull }.getOrNull()
        private fun JsonElement.stringField(): String? = runCatching {
            jsonPrimitive.contentOrNull?.takeIf { it.isNotBlank() && it != "null" && it != "None" }
        }.getOrNull()
    }
}
