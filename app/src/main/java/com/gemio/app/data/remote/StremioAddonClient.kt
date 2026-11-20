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
class StremioAddonClient(private val client: OkHttpClient) {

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
        val isTorrentio = addon.baseUrl.contains("torrentio", ignoreCase = true)
        val streamId = if (mediaType == MediaType.MOVIE) {
            imdbId
        } else {
            "$imdbId:${season ?: 1}:${episode ?: 1}"
        }
        val stremioType = mediaType.stremioType
        val url = "${addon.baseUrl}/stream/$stremioType/$streamId.json"

        runCatching {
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
                        id = "${addon.baseUrl}:$index:${hash ?: directUrl.hashCode()}",
                        rawTitle = description,
                        addonName = dto.name.orEmpty(),
                        fileName = dto.behaviorHints?.filename,
                        provider = provider,
                        providerBadge = if (isTorrentio) "Torrentio" else addon.name,
                        infoHash = hash,
                        magnetUrl = magnet,
                        directStreamUrl = directUrl,
                        fileIdx = dto.fileIdx,
                        explicitSizeBytes = dto.behaviorHints?.videoSize ?: 0L,
                        isAnime = mediaType == MediaType.ANIME
                    )
                }
            }
        }.getOrDefault(emptyList())
    }
}
