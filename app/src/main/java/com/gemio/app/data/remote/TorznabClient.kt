package com.gemio.app.data.remote

import android.util.Xml
import com.gemio.app.core.network.NetworkModule
import com.gemio.app.domain.engine.StreamParser
import com.gemio.app.domain.model.MediaType
import com.gemio.app.domain.model.SourceProvider
import com.gemio.app.domain.model.StreamSource
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.longOrNull
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.OkHttpClient
import okhttp3.Request
import org.xmlpull.v1.XmlPullParser
import java.io.StringReader

data class TrackerRatioInfo(
    val ratio: Double?,
    val uploadedBytes: Long?,
    val downloadedBytes: Long?
) {
    fun formatSummary(): String {
        val ratioStr = ratio?.let { "%.2f".format(it) } ?: when {
            uploadedBytes != null && downloadedBytes != null && downloadedBytes > 0L ->
                "%.2f".format(uploadedBytes.toDouble() / downloadedBytes.toDouble())
            uploadedBytes != null && downloadedBytes == 0L -> "∞"
            else -> null
        } ?: return ""

        val up = uploadedBytes?.let { formatBytes(it) }
        val down = downloadedBytes?.let { formatBytes(it) }
        return if (up != null && down != null) {
            "Ratio : $ratioStr (↑ $up / ↓ $down)"
        } else {
            "Ratio : $ratioStr"
        }
    }

    private fun formatBytes(bytes: Long): String = when {
        bytes >= 1_099_511_627_776L -> "%.2f To".format(bytes / 1_099_511_627_776.0)
        bytes >= 1_073_741_824L -> "%.1f Go".format(bytes / 1_073_741_824.0)
        else -> "%d Mo".format((bytes / 1_048_576L).coerceAtLeast(1L))
    }
}

/**
 * Client Torznab XML standard pour les trackers privés facultatifs :
 * - c411.org (https://c411.org/api)
 * - tr4ker.net (https://tr4ker.net/api/torznab)
 */
class TorznabClient(private val client: OkHttpClient) {

    private val json = NetworkModule.json

    suspend fun testConnection(baseUrl: String, apiKey: String): Result<String> = withContext(Dispatchers.IO) {
        runCatching {
            if (apiKey.isBlank()) error("Clé API vide")
            val parsedBase = baseUrl.trim().removeSuffix("/").toHttpUrlOrNull()
                ?: error("URL Torznab invalide")
            val url = parsedBase.newBuilder()
                .addQueryParameter("t", "caps")
                .addQueryParameter("apikey", apiKey.trim())
                .build()

            val req = Request.Builder().url(url).get().build()
            client.newCall(req).execute().use { resp ->
                val body = resp.body?.string().orEmpty()
                if (!resp.isSuccessful) error("HTTP ${resp.code}")
                if (body.contains("<error", ignoreCase = true)) {
                    val desc = Regex("""description="([^"]+)"""").find(body)?.groupValues?.getOrNull(1)
                        ?: "Clé API refusée"
                    error(desc)
                }
                val title = Regex("""<server[^>]*title="([^"]+)"""").find(body)?.groupValues?.getOrNull(1)
                    ?: parsedBase.host
                "Connecté à $title ✓"
            }
        }
    }

    /**
     * Tente silencieusement de récupérer le ratio si la clé API dispose d'un accès profil REST
     * (Torznab pur ne fournit pas le ratio ; si non supporté, retourne null sans erreur).
     */
    suspend fun fetchOptionalRatio(baseUrl: String, apiKey: String): TrackerRatioInfo? = withContext(Dispatchers.IO) {
        if (baseUrl.isBlank() || apiKey.isBlank()) return@withContext null
        val parsed = baseUrl.trim().toHttpUrlOrNull() ?: return@withContext null
        val origin = "${parsed.scheme}://${parsed.host}"
        val candidateUrls = listOf(
            "$origin/api/me/stats",
            "$origin/api/user",
            "$origin/api/me",
            "$origin/api/profile"
        )

        for (endpoint in candidateUrls) {
            val info = runCatching {
                val req = Request.Builder()
                    .url(endpoint)
                    .header("Authorization", "Bearer ${apiKey.trim()}")
                    .header("Accept", "application/json")
                    .get()
                    .build()
                client.newCall(req).execute().use { resp ->
                    if (!resp.isSuccessful) return@use null
                    val raw = resp.body?.string().orEmpty().trim()
                    if (!raw.startsWith("{")) return@use null
                    val root = json.parseToJsonElement(raw).jsonObject
                    extractRatioFromJson(root)
                }
            }.getOrNull()
            if (info != null) return@withContext info
        }
        null
    }

    private fun extractRatioFromJson(root: JsonObject): TrackerRatioInfo? {
        val container = root["summary"] as? JsonObject
            ?: root["data"] as? JsonObject
            ?: root["user"] as? JsonObject
            ?: root

        val ratio = container["ratio"]?.jsonPrimitive?.doubleOrNull
            ?: root["ratio"]?.jsonPrimitive?.doubleOrNull
        val uploaded = container["uploaded"]?.jsonPrimitive?.longOrNull
            ?: container["upload"]?.jsonPrimitive?.longOrNull
            ?: root["uploaded"]?.jsonPrimitive?.longOrNull
        val downloaded = container["downloaded"]?.jsonPrimitive?.longOrNull
            ?: container["download"]?.jsonPrimitive?.longOrNull
            ?: root["downloaded"]?.jsonPrimitive?.longOrNull

        if (ratio == null && uploaded == null && downloaded == null) return null
        return TrackerRatioInfo(ratio = ratio, uploadedBytes = uploaded, downloadedBytes = downloaded)
    }

    suspend fun search(
        baseUrl: String,
        apiKey: String,
        provider: SourceProvider,
        title: String,
        originalTitle: String?,
        tmdbId: Int,
        imdbId: String?,
        mediaType: MediaType,
        season: Int? = null,
        episode: Int? = null
    ): List<StreamSource> = withContext(Dispatchers.IO) {
        if (baseUrl.isBlank() || apiKey.isBlank()) return@withContext emptyList()
        val parsedBase = baseUrl.trim().removeSuffix("/").toHttpUrlOrNull() ?: return@withContext emptyList()
        val isAnime = mediaType == MediaType.ANIME
        val results = mutableListOf<StreamSource>()

        val fullImdb = imdbId?.trim()?.takeIf { it.isNotBlank() }?.let {
            if (it.startsWith("tt")) it else "tt$it"
        }

        // 1. Requête Torznab standard avec imdbid=ttXXXXXXXX + tmdbid (format attendu par C411 & Tr4ker)
        if (fullImdb != null || tmdbId > 0) {
            val urlBuilder = parsedBase.newBuilder()
                .addQueryParameter("apikey", apiKey.trim())
            if (mediaType == MediaType.MOVIE) {
                urlBuilder.addQueryParameter("t", "movie")
            } else {
                urlBuilder.addQueryParameter("t", "tvsearch")
                if (season != null) urlBuilder.addQueryParameter("season", season.toString())
                if (episode != null) urlBuilder.addQueryParameter("ep", episode.toString())
            }
            if (fullImdb != null) urlBuilder.addQueryParameter("imdbid", fullImdb)
            if (tmdbId > 0) urlBuilder.addQueryParameter("tmdbid", tmdbId.toString())
            results += executeTorznabQuery(urlBuilder.build().toString(), provider, isAnime)
        }

        // 2. Fallback par imdbid sans préfixe "tt" (certains indexeurs Torznab anciens)
        if (results.isEmpty() && fullImdb != null) {
            val numericImdb = fullImdb.removePrefix("tt")
            val urlBuilder = parsedBase.newBuilder()
                .addQueryParameter("apikey", apiKey.trim())
                .addQueryParameter("imdbid", numericImdb)
            if (mediaType == MediaType.MOVIE) {
                urlBuilder.addQueryParameter("t", "movie")
            } else {
                urlBuilder.addQueryParameter("t", "tvsearch")
                if (season != null) urlBuilder.addQueryParameter("season", season.toString())
                if (episode != null) urlBuilder.addQueryParameter("ep", episode.toString())
            }
            results += executeTorznabQuery(urlBuilder.build().toString(), provider, isAnime)
        }

        // 3. Fallback recherche texte (titre français puis titre original)
        if (results.isEmpty()) {
            val queries = buildList {
                val baseFr = cleanSearchQuery(title)
                if (mediaType != MediaType.MOVIE && season != null && episode != null) {
                    add("$baseFr S%02dE%02d".format(season, episode))
                }
                add(baseFr)
                if (!originalTitle.isNullOrBlank() && !originalTitle.equals(title, ignoreCase = true)) {
                    val baseOrig = cleanSearchQuery(originalTitle)
                    if (mediaType != MediaType.MOVIE && season != null && episode != null) {
                        add("$baseOrig S%02dE%02d".format(season, episode))
                    }
                    add(baseOrig)
                }
            }.distinct()

            for (q in queries) {
                val searchUrl = parsedBase.newBuilder()
                    .addQueryParameter("apikey", apiKey.trim())
                    .addQueryParameter("t", "search")
                    .addQueryParameter("q", q)
                    .build()
                results += executeTorznabQuery(searchUrl.toString(), provider, isAnime)
                if (results.isNotEmpty()) break
            }
        }

        results
    }

    private fun cleanSearchQuery(raw: String): String =
        raw.replace(Regex("[:/\\-–—!?\"']"), " ").replace(Regex("\\s+"), " ").trim()

    suspend fun downloadTorrentBytes(torrentUrl: String, apiKey: String? = null): ByteArray = withContext(Dispatchers.IO) {
        val reqBuilder = Request.Builder().url(torrentUrl).get()
        if (!apiKey.isNullOrBlank() && !torrentUrl.contains("apikey=")) {
            reqBuilder.header("Authorization", "Bearer ${apiKey.trim()}")
        }
        client.newCall(reqBuilder.build()).execute().use { resp ->
            if (!resp.isSuccessful) error("Impossible de récupérer le fichier .torrent (HTTP ${resp.code})")
            resp.body?.bytes() ?: error("Fichier .torrent vide")
        }
    }

    private fun executeTorznabQuery(
        url: String,
        provider: SourceProvider,
        isAnime: Boolean
    ): List<StreamSource> = runCatching {
        val req = Request.Builder().url(url).get().build()
        client.newCall(req).execute().use { resp ->
            if (!resp.isSuccessful) return@use emptyList()
            val xml = resp.body?.string().orEmpty()
            if (xml.isBlank() || xml.contains("<error", ignoreCase = true)) return@use emptyList()
            parseTorznabXml(xml, provider, isAnime)
        }
    }.getOrDefault(emptyList())

    internal fun parseTorznabXml(
        xml: String,
        provider: SourceProvider,
        isAnime: Boolean
    ): List<StreamSource> {
        val sources = mutableListOf<StreamSource>()
        val parser = Xml.newPullParser()
        parser.setFeature(XmlPullParser.FEATURE_PROCESS_NAMESPACES, false)
        parser.setInput(StringReader(xml))

        var insideItem = false
        var currentTag = ""
        var title = ""
        var link = ""
        var enclosureUrl = ""
        var size = 0L
        var seeders = 0
        var infoHash: String? = null
        var magnetUrl: String? = null
        var languageAttr: String? = null
        var idx = 0

        var eventType = parser.eventType
        while (eventType != XmlPullParser.END_DOCUMENT) {
            when (eventType) {
                XmlPullParser.START_TAG -> {
                    val tag = parser.name.lowercase()
                    currentTag = tag
                    if (tag == "item") {
                        insideItem = true
                        title = ""
                        link = ""
                        enclosureUrl = ""
                        size = 0L
                        seeders = 0
                        infoHash = null
                        magnetUrl = null
                        languageAttr = null
                    } else if (insideItem) {
                        when (tag) {
                            "enclosure" -> {
                                enclosureUrl = parser.getAttributeValue(null, "url").orEmpty()
                                val len = parser.getAttributeValue(null, "length")?.toLongOrNull()
                                if (len != null && len > 0) size = len
                            }
                            "torznab:attr", "newznab:attr", "attr" -> {
                                val attrName = parser.getAttributeValue(null, "name")?.lowercase()
                                val attrVal = parser.getAttributeValue(null, "value").orEmpty()
                                when (attrName) {
                                    "seeders" -> seeders = attrVal.toIntOrNull() ?: seeders
                                    "size" -> size = attrVal.toLongOrNull() ?: size
                                    "infohash" -> if (attrVal.isNotBlank()) infoHash = attrVal.lowercase()
                                    "magneturl" -> if (attrVal.startsWith("magnet:")) magnetUrl = attrVal
                                    "language", "audio" -> if (attrVal.isNotBlank()) languageAttr = attrVal
                                }
                            }
                        }
                    }
                }
                XmlPullParser.TEXT, XmlPullParser.CDSECT -> {
                    if (insideItem) {
                        val text = parser.text.orEmpty().trim()
                        if (text.isNotEmpty()) {
                            when (currentTag) {
                                "title" -> title += text
                                "link" -> link += text
                                "size" -> size = text.toLongOrNull() ?: size
                            }
                        }
                    }
                }
                XmlPullParser.END_TAG -> {
                    if (parser.name.equals("item", ignoreCase = true) && insideItem) {
                        insideItem = false
                        val downloadUrl = enclosureUrl.ifBlank { link }
                        val resolvedHash = infoHash ?: StreamParser.extractInfoHashFromMagnet(magnetUrl ?: downloadUrl)
                        val enrichedTitle = if (!languageAttr.isNullOrBlank()) "$title [$languageAttr]" else title

                        if (title.isNotBlank() && (downloadUrl.isNotBlank() || !magnetUrl.isNullOrBlank())) {
                            sources += StreamParser.parseStream(
                                id = "${provider.name}:${idx++}:${resolvedHash ?: title.hashCode()}",
                                rawTitle = enrichedTitle,
                                fileName = title,
                                provider = provider,
                                providerBadge = provider.displayName,
                                infoHash = resolvedHash,
                                magnetUrl = magnetUrl ?: downloadUrl.takeIf { it.startsWith("magnet:") },
                                torrentFileUrl = downloadUrl.takeIf { it.startsWith("http") },
                                explicitSizeBytes = size,
                                explicitSeeders = seeders,
                                isAnime = isAnime
                            )
                        }
                    }
                    currentTag = ""
                }
            }
            eventType = parser.next()
        }
        return sources
    }
}
