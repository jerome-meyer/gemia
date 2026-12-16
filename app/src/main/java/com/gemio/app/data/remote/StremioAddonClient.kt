package com.gemio.app.data.remote

import com.gemio.app.core.database.GemioDatabase
import com.gemio.app.core.database.StremioAddonEntity
import com.gemio.app.core.network.NetworkModule
import com.gemio.app.domain.engine.StreamParser
import com.gemio.app.domain.model.MediaType
import com.gemio.app.domain.model.SourceProvider
import com.gemio.app.domain.model.StreamSource
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import okhttp3.OkHttpClient
import okhttp3.Request

@Serializable
data class StremioManifestDto(
    val id: String = "",
    val name: String = "Addon Stremio",
    val description: String = "",
    val version: String = ""
)

@Serializable
private data class StremioStreamsResponseDto(
    val streams: List<StremioStreamDto> = emptyList()
)

@Serializable
private data class StremioStreamDto(
    val name: String? = null,
    val title: String? = null,
    val description: String? = null,
    val url: String? = null,
    val infoHash: String? = null,
    val fileIdx: Int? = null,
    val behaviorHints: StremioBehaviorHintsDto? = null
)

@Serializable
private data class StremioBehaviorHintsDto(
    val filename: String? = null,
    val videoSize: Long? = null
)

/**
 * Client générique pour le protocole Stremio Addon :
 * - Torrentio interrogé SANS clé TorBox (Option B : souveraine, zéro fuite de clé)
 * - N'importe quel addon Stremio personnalisé ajouté par l'utilisateur via son manifest.json
 */
class StremioAddonClient(
    private val client: OkHttpClient,
    private val animeMetadataClient: AnimeMetadataClient = AnimeMetadataClient(client)
) {

    private val json = NetworkModule.json

    fun normalizeBaseUrl(rawUrl: String): String {
        return rawUrl.trim()
            .replace("stremio://", "https://")
            .removeSuffix("/")
            .removeSuffix("/manifest.json")
            .removeSuffix("/")
    }

    suspend fun fetchManifest(rawUrl: String): Result<StremioAddonEntity> = runCatching {
        val baseUrl = normalizeBaseUrl(rawUrl)
        if (!baseUrl.startsWith("https://")) {
            error("L'URL de l'addon doit utiliser HTTPS")
        }
        val body = withContext(Dispatchers.IO) {
            val req = Request.Builder().url("$baseUrl/manifest.json").get().build()
            client.newCall(req).execute().use { resp ->
                if (!resp.isSuccessful) error("Addon inaccessible (HTTP ${resp.code})")
                resp.body?.string().orEmpty()
            }
        }
        val dto = json.decodeFromString<StremioManifestDto>(body)
        StremioAddonEntity(
            baseUrl = baseUrl,
            name = dto.name.ifBlank { "Addon Stremio" },
            description = dto.description.ifBlank { baseUrl },
            enabled = true,
            isBuiltIn = baseUrl == GemioDatabase.DEFAULT_TORRENTIO_URL,
            priorityOrder = if (baseUrl == GemioDatabase.DEFAULT_TORRENTIO_URL) 0 else 10
        )
    }

    suspend fun fetchStreams(
        addon: StremioAddonEntity,
        mediaType: MediaType,
        imdbId: String,
        season: Int? = null,
        episode: Int? = null
    ): List<StreamSource> = withContext(Dispatchers.IO) {
        if (imdbId.isBlank()) return@withContext emptyList()

        if (mediaType == MediaType.MOVIE) {
            return@withContext executeStreamQuery(
                addon = addon,
                mediaType = mediaType,
                stremioType = mediaType.stremioType,
                streamId = imdbId,
                resolvedSeason = null,
                resolvedEpisode = null
            )
        }

        val reqSeason = season ?: 1
        val reqEpisode = episode ?: 1
        val primaryId = "$imdbId:$reqSeason:$reqEpisode"
        val primaryStreams = executeStreamQuery(
            addon = addon,
            mediaType = mediaType,
            stremioType = mediaType.stremioType,
            streamId = primaryId,
            resolvedSeason = reqSeason,
            resolvedEpisode = reqEpisode
        )

        if (isResultSufficient(primaryStreams, mediaType, reqSeason, reqEpisode)) {
            return@withContext primaryStreams
        }

        val merged = LinkedHashMap<String, StreamSource>()
        fun appendStreams(candidates: List<StreamSource>) {
            for (src in candidates) {
                val dedupKey = src.infoHash?.takeIf { it.isNotBlank() }
                    ?.let { "hash:$it:${src.fileIdx ?: -1}:${src.fileName.orEmpty()}" }
                    ?: src.directStreamUrl?.let { "url:$it" }
                    ?: src.id
                if (dedupKey !in merged) {
                    merged[dedupKey] = src
                }
            }
        }
        appendStreams(primaryStreams)

        // Fallback 1 : découpage saisonnier Cinemeta / TVDB (ex: Kaiju No. 8 1:13 -> 2:1)
        val offsetTarget = animeMetadataClient.resolveSeasonEpisodeOffset(imdbId, reqSeason, reqEpisode)
        if (offsetTarget != null && (offsetTarget.season != reqSeason || offsetTarget.episode != reqEpisode)) {
            val offsetStreams = executeStreamQuery(
                addon = addon,
                mediaType = mediaType,
                stremioType = mediaType.stremioType,
                streamId = "$imdbId:${offsetTarget.season}:${offsetTarget.episode}",
                resolvedSeason = offsetTarget.season,
                resolvedEpisode = offsetTarget.episode
            )
            appendStreams(offsetStreams)
        }

        // Fallback 2 : résolution Kitsu directe (kitsu:{id}:{ep}) pour les animés si résultat encore vide/pauvre
        val isAnimeOrContinuous = mediaType == MediaType.ANIME || (reqSeason == 1 && reqEpisode > 12)
        if (isAnimeOrContinuous && !isResultSufficient(merged.values.toList(), mediaType, reqSeason, reqEpisode)) {
            val targetS = offsetTarget?.season ?: reqSeason
            val targetE = offsetTarget?.episode ?: reqEpisode
            val cumulativeEp = offsetTarget?.cumulativeEpisode ?: reqEpisode.takeIf { reqSeason == 1 }
            val kitsuTargets = animeMetadataClient.resolveKitsuTargets(
                imdbId = imdbId,
                targetSeason = targetS,
                targetEpisode = targetE,
                cumulativeEpisode = cumulativeEp
            )
            for (kitsuTarget in kitsuTargets) {
                val kitsuStreams = executeStreamQuery(
                    addon = addon,
                    mediaType = mediaType,
                    stremioType = "series",
                    streamId = kitsuTarget.streamId,
                    resolvedSeason = kitsuTarget.resolvedSeason,
                    resolvedEpisode = kitsuTarget.resolvedEpisode
                )
                appendStreams(kitsuStreams)
                if (isResultSufficient(merged.values.toList(), mediaType, reqSeason, reqEpisode)) {
                    break
                }
            }
        }

        // Fallback 3 : secours hors-ligne par offset de cour standard (12 / 13 / 24 ép.) si Cinemeta & Kitsu indisponibles
        if (merged.isEmpty() && offsetTarget == null && isAnimeOrContinuous && reqSeason == 1 && reqEpisode > 12) {
            val candidateOffsets = buildCourFallbackCandidates(reqEpisode)
            for ((candSeason, candEpisode) in candidateOffsets) {
                val seasonConfirmRegex = Regex(
                    """\b(?:S0?${candSeason}(?:E0?${candEpisode}|\b|[ ._\-])|Season\s*0?${candSeason}\b|${candSeason}(?:nd|rd|th)\s+Season)\b""",
                    RegexOption.IGNORE_CASE
                )
                val heuristicStreams = executeStreamQuery(
                    addon = addon,
                    mediaType = mediaType,
                    stremioType = mediaType.stremioType,
                    streamId = "$imdbId:$candSeason:$candEpisode",
                    resolvedSeason = candSeason,
                    resolvedEpisode = candEpisode
                ).filter { src ->
                    seasonConfirmRegex.containsMatchIn(src.rawTitle) ||
                        (src.fileName != null && seasonConfirmRegex.containsMatchIn(src.fileName))
                }
                if (heuristicStreams.isNotEmpty()) {
                    appendStreams(heuristicStreams)
                    break
                }
            }
        }

        merged.values.toList()
    }

    private fun isResultSufficient(
        streams: List<StreamSource>,
        mediaType: MediaType,
        requestedSeason: Int,
        requestedEpisode: Int
    ): Boolean {
        if (streams.isEmpty()) return false
        val mayHaveAnimeOffsetMismatch = mediaType == MediaType.ANIME || (requestedSeason == 1 && requestedEpisode > 12)
        return if (mayHaveAnimeOffsetMismatch && requestedEpisode > 12) {
            streams.size >= 3 && streams.any { it.matchesMinimumLanguageRule }
        } else {
            streams.size >= 3 || (mediaType != MediaType.ANIME && streams.isNotEmpty())
        }
    }

    private fun buildCourFallbackCandidates(episode: Int): List<Pair<Int, Int>> = when {
        episode in 13..24 -> listOf(2 to (episode - 12), 2 to (episode - 13)).filter { it.second >= 1 }
        episode in 25..37 -> listOf(
            2 to (episode - 24),
            2 to (episode - 25),
            3 to (episode - 24)
        ).filter { it.second >= 1 }
        else -> emptyList()
    }

    private fun executeStreamQuery(
        addon: StremioAddonEntity,
        mediaType: MediaType,
        stremioType: String,
        streamId: String,
        resolvedSeason: Int?,
        resolvedEpisode: Int?
    ): List<StreamSource> {
        val isTorrentio = addon.baseUrl.contains("torrentio", ignoreCase = true)
        val url = "${addon.baseUrl}/stream/$stremioType/$streamId.json"

        return runCatching {
            val req = Request.Builder().url(url).get().build()
            client.newCall(req).execute().use { resp ->
                if (!resp.isSuccessful) return@use emptyList()
                val raw = resp.body?.string().orEmpty()
                val parsed = json.decodeFromString<StremioStreamsResponseDto>(raw)
                val provider = if (isTorrentio) SourceProvider.TORRENTIO else SourceProvider.STREMIO_ADDON

                parsed.streams.mapIndexedNotNull { index, dto ->
                    val description = dto.title ?: dto.description ?: dto.name ?: return@mapIndexedNotNull null
                    val hash = dto.infoHash?.lowercase()?.trim()
                        ?: StreamParser.extractInfoHashFromMagnet(dto.url)
                    val directUrl = dto.url?.takeIf { it.startsWith("http") }

                    if (hash.isNullOrBlank() && directUrl.isNullOrBlank()) {
                        return@mapIndexedNotNull null
                    }

                    val magnet = hash?.let { "magnet:?xt=urn:btih:$it" }
                    StreamParser.parseStream(
                        id = "${addon.baseUrl}:$streamId:$index:${hash ?: directUrl.hashCode()}",
                        rawTitle = description,
                        addonName = dto.name.orEmpty(),
                        fileName = dto.behaviorHints?.filename,
                        provider = provider,
                        providerBadge = if (isTorrentio) "Torrentio" else addon.name,
                        infoHash = hash,
                        magnetUrl = magnet,
                        directStreamUrl = directUrl,
                        fileIdx = dto.fileIdx,
                        resolvedSeason = resolvedSeason,
                        resolvedEpisode = resolvedEpisode,
                        explicitSizeBytes = dto.behaviorHints?.videoSize ?: 0L,
                        isAnime = mediaType == MediaType.ANIME
                    )
                }
            }
        }.getOrDefault(emptyList())
    }
}
