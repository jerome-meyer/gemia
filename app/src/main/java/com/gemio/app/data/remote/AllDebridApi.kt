package com.gemio.app.data.remote

import com.gemio.app.core.network.NetworkModule
import com.gemio.app.domain.model.AllDebridUser
import com.gemio.app.domain.model.DebridProvider
import com.gemio.app.domain.model.TorBoxFile
import com.gemio.app.domain.model.TorBoxTorrent
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.longOrNull
import okhttp3.FormBody
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.OkHttpClient
import okhttp3.Request

/**
 * Client direct API AllDebrid v4 / v4.1 (Option B — Souveraine).
 * La clé API est envoyée uniquement à api.alldebrid.com (jamais à Torrentio).
 */
class AllDebridApi(private val client: OkHttpClient) {

    private val json = NetworkModule.json
    private val baseUrl = "https://api.alldebrid.com"
    private val agentName = "Gemia"
    private val videoExtensions = setOf("mkv", "mp4", "avi", "mov", "m4v", "webm", "ts", "m2ts")

    private data class UnlockedCandidate(
        val id: Int,
        val name: String,
        val shortName: String,
        val sizeBytes: Long,
        val lockedLink: String
    )

    private suspend fun executeJson(request: Request): JsonObject = withContext(Dispatchers.IO) {
        client.newCall(request).execute().use { resp ->
            val raw = resp.body?.string().orEmpty()
            val parsed = runCatching { json.parseToJsonElement(raw).jsonObject }.getOrNull()
            if (!resp.isSuccessful) {
                val errMsg = parsed?.get("error")?.jsonObject?.get("message")?.jsonPrimitive?.contentOrNull
                    ?: "HTTP ${resp.code}"
                throw IllegalStateException("AllDebrid : $errMsg")
            }
            val root = parsed ?: throw IllegalStateException("Réponse AllDebrid invalide")
            val status = root["status"]?.jsonPrimitive?.contentOrNull
            if (status != "success") {
                val errObj = root["error"] as? JsonObject
                val msg = errObj?.get("message")?.jsonPrimitive?.contentOrNull
                    ?: errObj?.get("code")?.jsonPrimitive?.contentOrNull
                    ?: "Erreur AllDebrid"
                throw IllegalStateException("AllDebrid : $msg")
            }
            root["data"]?.jsonObject ?: JsonObject(emptyMap())
        }
    }

    suspend fun getUserInfo(apiKey: String): Result<AllDebridUser> = runCatching {
        if (apiKey.isBlank()) error("Clé API AllDebrid vide")
        val url = "$baseUrl/v4/user".toHttpUrl().newBuilder()
            .addQueryParameter("agent", agentName)
            .build()
        val req = Request.Builder()
            .url(url)
            .header("Authorization", "Bearer ${apiKey.trim()}")
            .get()
            .build()
        val data = executeJson(req)
        val user = data["user"]?.jsonObject ?: error("Réponse utilisateur AllDebrid incomplète")
        val isPremium = user["isPremium"]?.jsonPrimitive?.booleanOrNull ?: false
        val isTrial = user["isTrial"]?.jsonPrimitive?.booleanOrNull ?: false
        val planName = when {
            isPremium && isTrial -> "Essai Premium"
            isPremium -> "Premium"
            else -> "Gratuit"
        }
        AllDebridUser(
            username = user["username"]?.jsonPrimitive?.contentOrNull ?: "AllDebrid",
            email = user["email"]?.jsonPrimitive?.contentOrNull ?: "",
            planName = planName,
            isPremium = isPremium,
            fidelityPoints = user["fidelityPoints"]?.jsonPrimitive?.intOrNull ?: 0
        )
    }

    /**
     * Vérifie quels infoHashes sont déjà prêts sur le compte AllDebrid ou via magnet/instant.
     */
    suspend fun checkCached(apiKey: String, hashes: List<String>): Set<String> {
        val cleanHashes = hashes.map { it.lowercase().trim() }.filter { it.length >= 32 }.distinct()
        if (apiKey.isBlank() || cleanHashes.isEmpty()) return emptySet()

        val cachedSet = mutableSetOf<String>()

        // 1. Vérifie d'abord les magnets déjà présents et prêts ("Ready") dans le cloud AllDebrid
        runCatching {
            val myMagnets = getMyMagnets(apiKey)
            myMagnets.forEach { m ->
                if (m.cached && m.hash.isNotBlank()) {
                    cachedSet.add(m.hash.lowercase())
                }
            }
        }

        // 2. Tente l'endpoint /v4/magnet/instant si activé sur le compte AllDebrid
        val remaining = cleanHashes.filter { it !in cachedSet }
        remaining.chunked(30).forEach { chunk ->
            runCatching {
                val formBuilder = FormBody.Builder()
                chunk.forEach { h -> formBuilder.add("magnets[]", h) }
                val url = "$baseUrl/v4/magnet/instant".toHttpUrl().newBuilder()
                    .addQueryParameter("agent", agentName)
                    .build()
                val req = Request.Builder()
                    .url(url)
                    .header("Authorization", "Bearer ${apiKey.trim()}")
                    .post(formBuilder.build())
                    .build()
                val data = executeJson(req)
                val magnetsArr = data["magnets"] as? JsonArray
                magnetsArr?.forEach { el ->
                    val obj = el as? JsonObject ?: return@forEach
                    val hash = obj["hash"]?.jsonPrimitive?.contentOrNull?.lowercase()
                        ?: obj["magnet"]?.jsonPrimitive?.contentOrNull?.lowercase()
                    val instant = obj["instant"]?.jsonPrimitive?.booleanOrNull ?: false
                    if (instant && !hash.isNullOrBlank()) {
                        cachedSet.add(hash)
                    }
                }
            }.onFailure { if (it is kotlin.coroutines.cancellation.CancellationException) throw it }
        }

        return cachedSet
    }

    /**
     * Ajoute un magnet sur AllDebrid (/v4/magnet/upload) et renvoie son magnetId.
     */
    suspend fun uploadMagnet(apiKey: String, magnetOrHash: String): Int {
        val form = FormBody.Builder()
            .add("magnets[]", magnetOrHash)
            .build()
        val url = "$baseUrl/v4/magnet/upload".toHttpUrl().newBuilder()
            .addQueryParameter("agent", agentName)
            .build()
        val req = Request.Builder()
            .url(url)
            .header("Authorization", "Bearer ${apiKey.trim()}")
            .post(form)
            .build()

        val data = executeJson(req)
        val magnetsArr = data["magnets"] as? JsonArray
            ?: error("Impossible d'envoyer le magnet sur AllDebrid")
        val first = magnetsArr.firstOrNull()?.jsonObject
            ?: error("Aucun magnet retourné par AllDebrid")
        first["error"]?.jsonObject?.let { errObj ->
            val msg = errObj["message"]?.jsonPrimitive?.contentOrNull ?: "Magnet refusé par AllDebrid"
            error("AllDebrid : $msg")
        }
        return first["id"]?.jsonPrimitive?.intOrNull
            ?: error("Identifiant magnet AllDebrid manquant")
    }

    suspend fun getMyMagnets(apiKey: String): List<TorBoxTorrent> {
        if (apiKey.isBlank()) return emptyList()
        val url = "$baseUrl/v4.1/magnet/status".toHttpUrl().newBuilder()
            .addQueryParameter("agent", agentName)
            .build()
        val req = Request.Builder()
            .url(url)
            .header("Authorization", "Bearer ${apiKey.trim()}")
            .get()
            .build()
        val data = executeJson(req)
        val magnetsEl = data["magnets"] ?: return emptyList()
        return when (magnetsEl) {
            is JsonArray -> magnetsEl.mapNotNull { parseMagnetStatus(it) }
            is JsonObject -> listOfNotNull(parseMagnetStatus(magnetsEl))
            else -> emptyList()
        }
    }

    suspend fun deleteMagnet(apiKey: String, magnetId: Int): Result<Unit> = runCatching {
        val form = FormBody.Builder()
            .add("id", magnetId.toString())
            .build()
        val url = "$baseUrl/v4/magnet/delete".toHttpUrl().newBuilder()
            .addQueryParameter("agent", agentName)
            .build()
        val req = Request.Builder()
            .url(url)
            .header("Authorization", "Bearer ${apiKey.trim()}")
            .post(form)
            .build()
        executeJson(req)
    }

    /**
     * Débride un lien hébergeur / fichier magnet AllDebrid (/v4/link/unlock) en lien HTTPS direct.
     */
    suspend fun unlockLink(apiKey: String, lockedLink: String): String {
        val form = FormBody.Builder()
            .add("link", lockedLink)
            .build()
        val url = "$baseUrl/v4/link/unlock".toHttpUrl().newBuilder()
            .addQueryParameter("agent", agentName)
            .build()
        val req = Request.Builder()
            .url(url)
            .header("Authorization", "Bearer ${apiKey.trim()}")
            .post(form)
            .build()
        val data = executeJson(req)
        return data["link"]?.jsonPrimitive?.contentOrNull
            ?.takeIf { it.startsWith("http") }
            ?: error("Lien de streaming AllDebrid introuvable")
    }

    /**
     * Récupère l'arborescence des fichiers d'un magnet via /v4/magnet/files (ou /v4.1/magnet/status).
     */
    private suspend fun fetchMagnetFiles(apiKey: String, magnetId: Int): List<UnlockedCandidate> {
        // 1. Endpoint dédié /v4/magnet/files
        val candidates = runCatching {
            val form = FormBody.Builder()
                .add("id[]", magnetId.toString())
                .build()
            val url = "$baseUrl/v4/magnet/files".toHttpUrl().newBuilder()
                .addQueryParameter("agent", agentName)
                .build()
            val req = Request.Builder()
                .url(url)
                .header("Authorization", "Bearer ${apiKey.trim()}")
                .post(form)
                .build()
            val data = executeJson(req)
            val magnetsEl = data["magnets"]
            val magnetObj = when (magnetsEl) {
                is JsonArray -> magnetsEl.firstOrNull()?.jsonObject
                is JsonObject -> magnetsEl
                else -> null
            }
            val list = mutableListOf<UnlockedCandidate>()
            var nextId = 0
            magnetObj?.get("files")?.let { filesEl ->
                collectFilesFromTree(filesEl, "", list) { nextId++ }
            }
            list
        }.getOrDefault(emptyList())

        if (candidates.isNotEmpty()) return candidates

        // 2. Fallback sur /v4.1/magnet/status?id=magnetId
        val url = "$baseUrl/v4.1/magnet/status".toHttpUrl().newBuilder()
            .addQueryParameter("agent", agentName)
            .addQueryParameter("id", magnetId.toString())
            .build()
        val req = Request.Builder()
            .url(url)
            .header("Authorization", "Bearer ${apiKey.trim()}")
            .get()
            .build()
        val data = executeJson(req)
        val magnetsEl = data["magnets"]
        val magnetObj = when (magnetsEl) {
            is JsonArray -> magnetsEl.firstOrNull()?.jsonObject
            is JsonObject -> magnetsEl
            else -> null
        } ?: return emptyList()

        val fallbackList = mutableListOf<UnlockedCandidate>()
        var idx = 0
        magnetObj["files"]?.let { filesEl ->
            collectFilesFromTree(filesEl, "", fallbackList) { idx++ }
        }
        if (fallbackList.isEmpty()) {
            (magnetObj["links"] as? JsonArray)?.forEach { lEl ->
                val lObj = lEl as? JsonObject ?: return@forEach
                val link = lObj["link"]?.jsonPrimitive?.contentOrNull ?: return@forEach
                val fname = lObj["filename"]?.jsonPrimitive?.contentOrNull ?: "video.mkv"
                val size = lObj["size"]?.jsonPrimitive?.longOrNull ?: 0L
                fallbackList += UnlockedCandidate(
                    id = idx++,
                    name = fname,
                    shortName = fname.substringAfterLast('/'),
                    sizeBytes = size,
                    lockedLink = link
                )
            }
        }
        return fallbackList
    }

    private fun collectFilesFromTree(
        element: JsonElement,
        parentPath: String,
        out: MutableList<UnlockedCandidate>,
        nextId: () -> Int
    ) {
        when (element) {
            is JsonArray -> element.forEach { child ->
                collectFilesFromTree(child, parentPath, out, nextId)
            }
            is JsonObject -> {
                val name = element["n"]?.jsonPrimitive?.contentOrNull.orEmpty()
                val fullPath = if (parentPath.isEmpty()) name else "$parentPath/$name"
                val link = element["l"]?.jsonPrimitive?.contentOrNull
                val subEntries = element["e"]
                if (!link.isNullOrBlank()) {
                    val size = element["s"]?.jsonPrimitive?.longOrNull ?: 0L
                    out += UnlockedCandidate(
                        id = nextId(),
                        name = fullPath.ifBlank { "video.mkv" },
                        shortName = name.ifBlank { fullPath.substringAfterLast('/') },
                        sizeBytes = size,
                        lockedLink = link
                    )
                }
                if (subEntries != null) {
                    collectFilesFromTree(subEntries, fullPath, out, nextId)
                }
            }
            else -> Unit
        }
    }

    /**
     * Attend que les fichiers du magnet soient prêts sur AllDebrid, sélectionne le meilleur fichier vidéo
     * (film ou épisode SxxExx) et déverrouille son lien de streaming direct.
     */
    suspend fun resolveStreamUrlForMagnet(
        apiKey: String,
        magnetId: Int,
        preferredFileIdx: Int? = null,
        preferredFileName: String? = null,
        season: Int? = null,
        episode: Int? = null
    ): Triple<Int, Int, String> {
        var candidates: List<UnlockedCandidate> = emptyList()
        for (attempt in 0 until 4) {
            candidates = runCatching { fetchMagnetFiles(apiKey, magnetId) }.getOrDefault(emptyList())
            if (candidates.isNotEmpty()) break
            if (attempt < 3) delay(750)
        }

        if (candidates.isEmpty()) {
            error("Magnet ajouté à votre cloud AllDebrid (téléchargement en cours). Réessayez dans un instant.")
        }

        val selected = selectBestCandidate(
            candidates = candidates,
            preferredFileIdx = preferredFileIdx,
            preferredFileName = preferredFileName,
            season = season,
            episode = episode
        ) ?: error("Aucun fichier vidéo compatible trouvé dans ce magnet AllDebrid.")

        val directUrl = unlockLink(apiKey, selected.lockedLink)
        return Triple(magnetId, selected.id, directUrl)
    }

    private fun selectBestCandidate(
        candidates: List<UnlockedCandidate>,
        preferredFileIdx: Int?,
        preferredFileName: String?,
        season: Int?,
        episode: Int?
    ): UnlockedCandidate? {
        val videoFiles = candidates.filter { file ->
            val ext = file.shortName.substringAfterLast('.', "").lowercase()
            ext in videoExtensions && !file.shortName.contains("sample", ignoreCase = true)
        }.ifEmpty { candidates }

        if (videoFiles.size == 1) return videoFiles.first()

        if (!preferredFileName.isNullOrBlank()) {
            val cleanTarget = preferredFileName.substringAfterLast('/').lowercase()
            videoFiles.firstOrNull {
                it.shortName.lowercase() == cleanTarget || it.name.lowercase().endsWith(cleanTarget)
            }?.let { return it }
        }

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

        if (preferredFileIdx != null && preferredFileIdx in candidates.indices) {
            val cand = candidates[preferredFileIdx]
            if (cand in videoFiles) return cand
        }

        if (episode != null) {
            val epFallbackPatterns = listOf(
                Regex("""\bE0?${episode}\b""", RegexOption.IGNORE_CASE),
                Regex("""(?: - |Episode |Ep\.?\s?)0?${episode}(?:v\d)?\b""", RegexOption.IGNORE_CASE)
            )
            for (pattern in epFallbackPatterns) {
                videoFiles.firstOrNull { pattern.containsMatchIn(it.name) }?.let { return it }
            }
        }

        return videoFiles.maxByOrNull { it.sizeBytes }
    }

    suspend fun resolveNextEpisodeInSamePack(
        apiKey: String,
        magnetId: Int,
        currentFileId: Int?,
        nextSeason: Int,
        nextEpisode: Int
    ): Triple<Int, Int, String>? {
        val candidates = fetchMagnetFiles(apiKey, magnetId)
        val videoFiles = candidates.filter { file ->
            val ext = file.shortName.substringAfterLast('.', "").lowercase()
            ext in videoExtensions && !file.shortName.contains("sample", ignoreCase = true)
        }
        if (videoFiles.size <= 1) return null

        val explicitSeasonEpPatterns = listOf(
            Regex("""S0?${nextSeason}[ ._\-]?E0?${nextEpisode}\b""", RegexOption.IGNORE_CASE),
            Regex("""\b${nextSeason}x0?${nextEpisode}\b""", RegexOption.IGNORE_CASE),
            Regex("""\bS0?${nextSeason}[ ._\-]+(?:-\s*)?0?${nextEpisode}\b""", RegexOption.IGNORE_CASE),
            Regex("""(?:Season\s*0?${nextSeason}|${nextSeason}(?:st|nd|rd|th)\s+Season)[^\n/]*?(?: - |E|Ep\.?\s?)0?${nextEpisode}\b""", RegexOption.IGNORE_CASE)
        )
        var matched = explicitSeasonEpPatterns.firstNotNullOfOrNull { p ->
            videoFiles.firstOrNull { p.containsMatchIn(it.name) }
        }

        if (matched == null) {
            val seasonFolderRegex = Regex("""(?:\bS0?${nextSeason}\b|Season\s*0?${nextSeason}\b)""", RegexOption.IGNORE_CASE)
            val epOnlyPatterns = listOf(
                Regex("""\bE0?${nextEpisode}\b""", RegexOption.IGNORE_CASE),
                Regex("""(?: - |Episode |Ep\.?\s?)0?${nextEpisode}(?:v\d)?\b""", RegexOption.IGNORE_CASE)
            )
            val inSeasonFolder = videoFiles.filter { seasonFolderRegex.containsMatchIn(it.name) }
            if (inSeasonFolder.isNotEmpty()) {
                matched = epOnlyPatterns.firstNotNullOfOrNull { p ->
                    inSeasonFolder.firstOrNull { p.containsMatchIn(it.shortName) || p.containsMatchIn(it.name) }
                }
            } else {
                val hasMultipleSeasons = videoFiles.any { Regex("""\bS0?[2-9]\b|Season\s*0?[2-9]\b""", RegexOption.IGNORE_CASE).containsMatchIn(it.name) }
                if (!hasMultipleSeasons) {
                    matched = epOnlyPatterns.firstNotNullOfOrNull { p ->
                        videoFiles.firstOrNull { p.containsMatchIn(it.shortName) || p.containsMatchIn(it.name) }
                    }
                }
            }
        }

        val chosen = matched ?: return null
        if (currentFileId != null && chosen.id == currentFileId) return null
        val directUrl = unlockLink(apiKey, chosen.lockedLink)
        return Triple(magnetId, chosen.id, directUrl)
    }

    private fun parseMagnetStatus(element: JsonElement): TorBoxTorrent? {
        val obj = element as? JsonObject ?: return null
        val id = obj["id"]?.jsonPrimitive?.intOrNull ?: return null
        val size = obj["size"]?.jsonPrimitive?.longOrNull ?: 0L
        val downloaded = obj["downloaded"]?.jsonPrimitive?.longOrNull ?: 0L
        val statusCode = obj["statusCode"]?.jsonPrimitive?.intOrNull ?: 0
        val isReady = statusCode == 4
        val progress = when {
            isReady -> 1.0
            size > 0L -> (downloaded.toDouble() / size.toDouble()).coerceIn(0.0, 1.0)
            else -> 0.0
        }
        val filename = obj["filename"]?.jsonPrimitive?.contentOrNull ?: "Magnet #$id"

        val dummyFiles = if (isReady) {
            listOf(
                TorBoxFile(
                    id = 0,
                    name = filename,
                    shortName = filename,
                    sizeBytes = size
                )
            )
        } else {
            emptyList()
        }

        return TorBoxTorrent(
            id = id,
            hash = obj["hash"]?.jsonPrimitive?.contentOrNull?.lowercase().orEmpty(),
            name = filename,
            sizeBytes = size,
            progress = progress,
            downloadState = obj["status"]?.jsonPrimitive?.contentOrNull ?: if (isReady) "Ready" else "Processing",
            cached = isReady,
            active = !isReady,
            files = dummyFiles,
            debridProvider = DebridProvider.ALLDEBRID
        )
    }
}
