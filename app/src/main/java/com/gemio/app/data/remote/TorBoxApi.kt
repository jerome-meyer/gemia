package com.gemio.app.data.remote

import com.gemio.app.core.network.NetworkModule
import com.gemio.app.domain.model.TorBoxFile
import com.gemio.app.domain.model.TorBoxTorrent
import com.gemio.app.domain.model.TorBoxUser
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.longOrNull
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.MultipartBody
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody

/**
 * Client direct API TorBox v1 (Option B — Souveraine).
 * La clé API est uniquement envoyée en header Bearer à api.torbox.app (jamais à Torrentio).
 */
class TorBoxApi(private val client: OkHttpClient) {

    private val json = NetworkModule.json
    private val baseUrl = "https://api.torbox.app/v1/api"

    private val videoExtensions = setOf("mkv", "mp4", "avi", "mov", "m4v", "webm", "ts", "m2ts")

    private suspend fun executeJson(request: Request): JsonObject = withContext(Dispatchers.IO) {
        client.newCall(request).execute().use { resp ->
            val raw = resp.body?.string().orEmpty()
            val parsed = runCatching { json.parseToJsonElement(raw).jsonObject }.getOrNull()
            if (!resp.isSuccessful) {
                val detail = parsed?.get("detail")?.jsonPrimitive?.contentOrNull
                    ?: parsed?.get("error")?.jsonPrimitive?.contentOrNull
                    ?: "HTTP ${resp.code}"
                throw IllegalStateException("TorBox : $detail")
            }
            parsed ?: throw IllegalStateException("Réponse TorBox invalide")
        }
    }

    suspend fun getUserInfo(apiKey: String): Result<TorBoxUser> = runCatching {
        if (apiKey.isBlank()) error("Clé API TorBox vide")
        val req = Request.Builder()
            .url("$baseUrl/user/me?settings=false")
            .header("Authorization", "Bearer ${apiKey.trim()}")
            .get()
            .build()
        val obj = executeJson(req)
        val data = obj["data"]?.jsonObject ?: error("Réponse TorBox incomplète")
        val planCode = data["plan"]?.jsonPrimitive?.intOrNull ?: 0
        val planName = when (planCode) {
            1 -> "Essential"
            2 -> "Pro"
            3 -> "Standard"
            else -> if (data["is_subscribed"]?.jsonPrimitive?.booleanOrNull == true) "Abonné" else "Gratuit"
        }
        TorBoxUser(
            email = data["email"]?.jsonPrimitive?.contentOrNull ?: "Compte TorBox",
            planName = planName,
            totalDownloadedBytes = data["total_bytes_downloaded"]?.jsonPrimitive?.longOrNull ?: 0L,
            isSubscribed = data["is_subscribed"]?.jsonPrimitive?.booleanOrNull ?: (planCode > 0)
        )
    }

    /**
     * Vérifie en lot quels infoHashes sont instantanément en cache sur les serveurs TorBox.
     * Retourne l'ensemble des hashes (en minuscules) disponibles immédiatement.
     */
    suspend fun checkCached(apiKey: String, hashes: List<String>): Set<String> {
        val cleanHashes = hashes.map { it.lowercase().trim() }.filter { it.length >= 32 }.distinct()
        if (apiKey.isBlank() || cleanHashes.isEmpty()) return emptySet()

        val cachedSet = mutableSetOf<String>()
        cleanHashes.chunked(40).forEach { chunk ->
            runCatching {
                val urlBuilder = "$baseUrl/torrents/checkcached".toHttpUrl().newBuilder()
                    .addQueryParameter("format", "object")
                    .addQueryParameter("list_files", "false")
                    .addQueryParameter("hash", chunk.joinToString(","))

                val req = Request.Builder()
                    .url(urlBuilder.build())
                    .header("Authorization", "Bearer ${apiKey.trim()}")
                    .get()
                    .build()

                val obj = executeJson(req)
                val data = obj["data"]
                when (data) {
                    is JsonObject -> {
                        data.forEach { (hashKey, value) ->
                            val isPresent = when (value) {
                                is JsonPrimitive -> value.booleanOrNull == true
                                is JsonObject -> true
                                is JsonArray -> value.isNotEmpty()
                            }
                            if (isPresent) cachedSet.add(hashKey.lowercase())
                        }
                    }
                    is JsonArray -> {
                        data.forEach { el ->
                            el.jsonObject["hash"]?.jsonPrimitive?.contentOrNull?.lowercase()?.let {
                                cachedSet.add(it)
                            }
                        }
                    }
                    else -> Unit
                }
            }.onFailure { if (it is kotlin.coroutines.cancellation.CancellationException) throw it }
        }
        return cachedSet
    }

    /**
     * Ajoute un magnet sur TorBox (instantané si déjà en cache) et renvoie son torrentId.
     * seedMode : 1 = Auto, 2 = Always Seed (recommandé pour trackers privés), 3 = Never.
     */
    suspend fun createTorrentFromMagnet(
        apiKey: String,
        magnet: String,
        seedMode: Int = 1
    ): Int {
        val body = MultipartBody.Builder()
            .setType(MultipartBody.FORM)
            .addFormDataPart("magnet", magnet)
            .addFormDataPart("seed", seedMode.toString())
            .addFormDataPart("allow_zip", "false")
            .build()

        val req = Request.Builder()
            .url("$baseUrl/torrents/createtorrent")
            .header("Authorization", "Bearer ${apiKey.trim()}")
            .post(body)
            .build()

        val obj = executeJson(req)
        val data = obj["data"]?.jsonObject ?: error("Impossible de créer le torrent sur TorBox")
        return data["torrent_id"]?.jsonPrimitive?.intOrNull
            ?: data["queued_id"]?.jsonPrimitive?.intOrNull
            ?: error(obj["detail"]?.jsonPrimitive?.contentOrNull ?: "ID torrent manquant")
    }

    /**
     * Envoie un fichier .torrent binaire sur TorBox.
     */
    suspend fun createTorrentFromBytes(
        apiKey: String,
        torrentBytes: ByteArray,
        fileName: String = "release.torrent",
        seedMode: Int = 2
    ): Int {
        val fileBody = torrentBytes.toRequestBody("application/x-bittorrent".toMediaType())
        val body = MultipartBody.Builder()
            .setType(MultipartBody.FORM)
            .addFormDataPart("file", fileName, fileBody)
            .addFormDataPart("seed", seedMode.toString())
            .addFormDataPart("allow_zip", "false")
            .build()

        val req = Request.Builder()
            .url("$baseUrl/torrents/createtorrent")
            .header("Authorization", "Bearer ${apiKey.trim()}")
            .post(body)
            .build()

        val obj = executeJson(req)
        val data = obj["data"]?.jsonObject ?: error("Impossible d'envoyer le .torrent sur TorBox")
        return data["torrent_id"]?.jsonPrimitive?.intOrNull
            ?: data["queued_id"]?.jsonPrimitive?.intOrNull
            ?: error(obj["detail"]?.jsonPrimitive?.contentOrNull ?: "ID torrent manquant")
    }

    suspend fun getMyTorrents(apiKey: String, bypassCache: Boolean = true): List<TorBoxTorrent> {
        if (apiKey.isBlank()) return emptyList()
        val req = Request.Builder()
            .url("$baseUrl/torrents/mylist?bypass_cache=$bypassCache")
            .header("Authorization", "Bearer ${apiKey.trim()}")
            .get()
            .build()
        val obj = executeJson(req)
        val dataArr = obj["data"] as? JsonArray ?: return emptyList()
        return dataArr.mapNotNull { el -> parseTorrent(el) }
    }

    suspend fun getTorrentById(apiKey: String, torrentId: Int): TorBoxTorrent? {
        val req = Request.Builder()
            .url("$baseUrl/torrents/mylist?id=$torrentId&bypass_cache=true")
            .header("Authorization", "Bearer ${apiKey.trim()}")
            .get()
            .build()
        val obj = executeJson(req)
        val data = obj["data"]
        return when (data) {
            is JsonObject -> parseTorrent(data)
            is JsonArray -> data.firstOrNull()?.let { parseTorrent(it) }
            else -> null
        }
    }

    suspend fun deleteTorrent(apiKey: String, torrentId: Int): Result<Unit> = runCatching {
        val payload = """{"torrent_id":$torrentId,"operation":"delete"}"""
            .toRequestBody("application/json".toMediaType())
        val req = Request.Builder()
            .url("$baseUrl/torrents/controltorrent")
            .header("Authorization", "Bearer ${apiKey.trim()}")
            .post(payload)
            .build()
        executeJson(req)
    }

    /**
     * Génère un lien HTTPS CDN frais (valide 3h pour démarrer le stream) via requestdl.
     */
    suspend fun requestDownloadLink(
        apiKey: String,
        torrentId: Int,
        fileId: Int
    ): String {
        val url = "$baseUrl/torrents/requestdl".toHttpUrl().newBuilder()
            .addQueryParameter("token", apiKey.trim())
            .addQueryParameter("torrent_id", torrentId.toString())
            .addQueryParameter("file_id", fileId.toString())
            .addQueryParameter("zip_link", "false")
            .build()

        val req = Request.Builder()
            .url(url)
            .header("Authorization", "Bearer ${apiKey.trim()}")
            .get()
            .build()

        val obj = executeJson(req)
        return obj["data"]?.jsonPrimitive?.contentOrNull
            ?.takeIf { it.startsWith("http") }
            ?: error(obj["detail"]?.jsonPrimitive?.contentOrNull ?: "Lien de streaming introuvable")
    }

    /**
     * Attend brièvement que les fichiers soient exposés (si tout juste ajouté du cache),
     * sélectionne le meilleur fichier vidéo (en gérant les packs de saisons), puis renvoie (torrentId, fileId, url).
     */
    suspend fun resolveStreamUrlForTorrent(
        apiKey: String,
        torrentId: Int,
        preferredFileIdx: Int? = null,
        preferredFileName: String? = null,
        season: Int? = null,
        episode: Int? = null
    ): Triple<Int, Int, String> {
        var torrent: TorBoxTorrent? = null
        for (attempt in 0 until 4) {
            torrent = getTorrentById(apiKey, torrentId)
            if (torrent != null && torrent.files.isNotEmpty()) break
            if (attempt < 3) delay(750)
        }

        val resolved = torrent ?: error("Torrent en cours de préparation dans votre cloud TorBox.")
        if (resolved.files.isEmpty()) {
            error("Torrent ajouté à votre cloud TorBox (téléchargement en cours : ${(resolved.progress * 100).toInt()}%). Réessayez dans un instant.")
        }

        val selectedFile = selectBestVideoFile(
            files = resolved.files,
            preferredFileIdx = preferredFileIdx,
            preferredFileName = preferredFileName,
            season = season,
            episode = episode
        ) ?: error("Aucun fichier vidéo compatible trouvé dans ce torrent.")

        val directUrl = requestDownloadLink(apiKey, resolved.id, selectedFile.id)
        return Triple(resolved.id, selectedFile.id, directUrl)
    }

    fun findStrictEpisodeVideoFile(
        files: List<TorBoxFile>,
        season: Int,
        episode: Int
    ): TorBoxFile? {
        val videoFiles = files.filter { file ->
            val ext = file.shortName.substringAfterLast('.', "").lowercase()
            ext in videoExtensions && !file.shortName.contains("sample", ignoreCase = true)
        }
        if (videoFiles.size <= 1) return null

        val explicitSeasonEpPatterns = listOf(
            Regex("""S0?${season}[ ._\-]?E0?${episode}\b""", RegexOption.IGNORE_CASE),
            Regex("""\b${season}x0?${episode}\b""", RegexOption.IGNORE_CASE),
            Regex("""\bS0?${season}[ ._\-]+(?:-\s*)?0?${episode}\b""", RegexOption.IGNORE_CASE),
            Regex("""(?:Season\s*0?${season}|${season}(?:st|nd|rd|th)\s+Season)[^\n/]*?(?: - |E|Ep\.?\s?)0?${episode}\b""", RegexOption.IGNORE_CASE)
        )
        for (pattern in explicitSeasonEpPatterns) {
            videoFiles.firstOrNull { pattern.containsMatchIn(it.name) }?.let { return it }
        }

        val seasonFolderRegex = Regex("""(?:\bS0?${season}\b|Season\s*0?${season}\b)""", RegexOption.IGNORE_CASE)
        val epOnlyPatterns = listOf(
            Regex("""\bE0?${episode}\b""", RegexOption.IGNORE_CASE),
            Regex("""(?: - |Episode |Ep\.?\s?)0?${episode}(?:v\d)?\b""", RegexOption.IGNORE_CASE)
        )
        val inSeasonFolder = videoFiles.filter { seasonFolderRegex.containsMatchIn(it.name) }
        if (inSeasonFolder.isNotEmpty()) {
            for (pattern in epOnlyPatterns) {
                inSeasonFolder.firstOrNull { pattern.containsMatchIn(it.shortName) || pattern.containsMatchIn(it.name) }
                    ?.let { return it }
            }
        }

        val hasMultipleSeasons = videoFiles.any { Regex("""\bS0?[2-9]\b|Season\s*0?[2-9]\b""", RegexOption.IGNORE_CASE).containsMatchIn(it.name) }
        if (!hasMultipleSeasons) {
            for (pattern in epOnlyPatterns) {
                videoFiles.firstOrNull { pattern.containsMatchIn(it.shortName) || pattern.containsMatchIn(it.name) }
                    ?.let { return it }
            }
        }
        return null
    }

    suspend fun resolveNextEpisodeInSamePack(
        apiKey: String,
        torrentId: Int,
        currentFileId: Int?,
        nextSeason: Int,
        nextEpisode: Int
    ): Triple<Int, Int, String>? {
        val torrent = getTorrentById(apiKey, torrentId) ?: return null
        if (torrent.files.size <= 1) return null
        val matched = findStrictEpisodeVideoFile(torrent.files, nextSeason, nextEpisode) ?: return null
        if (currentFileId != null && matched.id == currentFileId) return null
        val directUrl = requestDownloadLink(apiKey, torrent.id, matched.id)
        return Triple(torrent.id, matched.id, directUrl)
    }

    fun selectBestVideoFile(
        files: List<TorBoxFile>,
        preferredFileIdx: Int?,
        preferredFileName: String?,
        season: Int?,
        episode: Int?
    ): TorBoxFile? {
        val videoFiles = files.filter { file ->
            val ext = file.shortName.substringAfterLast('.', "").lowercase()
            ext in videoExtensions && !file.shortName.contains("sample", ignoreCase = true)
        }.ifEmpty { files }

        if (videoFiles.size == 1) return videoFiles.first()

        // 1. Correspondance par nom de fichier exact/partiel
        if (!preferredFileName.isNullOrBlank()) {
            val cleanTarget = preferredFileName.substringAfterLast('/').lowercase()
            videoFiles.firstOrNull {
                it.shortName.lowercase() == cleanTarget || it.name.lowercase().endsWith(cleanTarget)
            }?.let { return it }
        }

        // 2. Correspondance Saison + Épisode explicite pour les packs de séries & animés (S02E01, 2x01, S2 - 01, 2nd Season - 01)
        if (season != null && episode != null) {
            val explicitSeasonEpPatterns = listOf(
                Regex("""S0?${season}[ ._\-]?E0?${episode}\b""", RegexOption.IGNORE_CASE),
                Regex("""\b${season}x0?${episode}\b""", RegexOption.IGNORE_CASE),
                Regex("""\bS0?${season}[ ._\-]+(?:-\s*)?0?${episode}\b""", RegexOption.IGNORE_CASE),
                Regex("""(?:Season\s*0?${season}|${season}(?:st|nd|rd|th)\s+Season)[^\n/]*?(?: - |E|Ep\.?\s?)0?${episode}\b""", RegexOption.IGNORE_CASE)
            )
            for (pattern in explicitSeasonEpPatterns) {
                videoFiles.firstOrNull { pattern.containsMatchIn(it.name) }?.let { return it }
            }

            // Pack multi-saisons avec sous-dossiers par saison (ex: "Kaijuu 8 Gou S02/... - 01.mkv")
            val seasonFolderRegex = Regex("""(?:\bS0?${season}\b|Season\s*0?${season}\b)""", RegexOption.IGNORE_CASE)
            val epOnlyPatterns = listOf(
                Regex("""\bE0?${episode}\b""", RegexOption.IGNORE_CASE),
                Regex("""(?: - |Episode |Ep\.?\s?)0?${episode}(?:v\d)?\b""", RegexOption.IGNORE_CASE)
            )
            val inSeasonFolder = videoFiles.filter { seasonFolderRegex.containsMatchIn(it.name) }
            if (inSeasonFolder.isNotEmpty()) {
                for (pattern in epOnlyPatterns) {
                    inSeasonFolder.firstOrNull { pattern.containsMatchIn(it.shortName) || pattern.containsMatchIn(it.name) }
                        ?.let { return it }
                }
            }
        }

        // 3. Correspondance par index Stremio (fileIdx)
        if (preferredFileIdx != null && preferredFileIdx in files.indices) {
            val candidate = files[preferredFileIdx]
            if (candidate in videoFiles) return candidate
        }

        // 4. Correspondance par numéro d'épisode seul (packs mono-saison d'animés type "[Group] Title - 01.mkv")
        if (episode != null) {
            val epFallbackPatterns = listOf(
                Regex("""\bE0?${episode}\b""", RegexOption.IGNORE_CASE),
                Regex("""(?: - |Episode |Ep\.?\s?)0?${episode}(?:v\d)?\b""", RegexOption.IGNORE_CASE)
            )
            for (pattern in epFallbackPatterns) {
                videoFiles.firstOrNull { pattern.containsMatchIn(it.name) }?.let { return it }
            }
        }

        // 5. Par défaut : le plus gros fichier vidéo
        return videoFiles.maxByOrNull { it.sizeBytes }
    }

    private fun parseTorrent(element: JsonElement): TorBoxTorrent? {
        val obj = element as? JsonObject ?: return null
        val id = obj["id"]?.jsonPrimitive?.intOrNull ?: return null
        val filesArr = obj["files"] as? JsonArray
        val files = filesArr?.mapNotNull { fEl ->
            val fObj = fEl as? JsonObject ?: return@mapNotNull null
            val fId = fObj["id"]?.jsonPrimitive?.intOrNull ?: return@mapNotNull null
            val fullName = fObj["name"]?.jsonPrimitive?.contentOrNull ?: "video.mkv"
            val shortName = fObj["short_name"]?.jsonPrimitive?.contentOrNull
                ?: fullName.substringAfterLast('/')
            TorBoxFile(
                id = fId,
                name = fullName,
                shortName = shortName,
                sizeBytes = fObj["size"]?.jsonPrimitive?.longOrNull ?: 0L
            )
        }.orEmpty()

        return TorBoxTorrent(
            id = id,
            hash = obj["hash"]?.jsonPrimitive?.contentOrNull?.lowercase().orEmpty(),
            name = obj["name"]?.jsonPrimitive?.contentOrNull ?: "Torrent #$id",
            sizeBytes = obj["size"]?.jsonPrimitive?.longOrNull ?: 0L,
            progress = obj["progress"]?.jsonPrimitive?.doubleOrNull ?: 0.0,
            downloadState = obj["download_state"]?.jsonPrimitive?.contentOrNull ?: "unknown",
            cached = obj["cached"]?.jsonPrimitive?.booleanOrNull ?: false,
            active = obj["active"]?.jsonPrimitive?.booleanOrNull ?: false,
            files = files
        )
    }
}
