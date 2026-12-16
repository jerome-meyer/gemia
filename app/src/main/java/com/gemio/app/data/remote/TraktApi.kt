package com.gemio.app.data.remote

import com.gemio.app.core.network.NetworkModule
import com.gemio.app.domain.model.MediaType
import com.gemio.app.domain.model.TraktDeviceCode
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody

@Serializable
private data class TraktDeviceCodeDto(
    @SerialName("device_code") val deviceCode: String,
    @SerialName("user_code") val userCode: String,
    @SerialName("verification_url") val verificationUrl: String,
    @SerialName("expires_in") val expiresIn: Int,
    val interval: Int
)

@Serializable
data class TraktTokenDto(
    @SerialName("access_token") val accessToken: String,
    @SerialName("refresh_token") val refreshToken: String,
    @SerialName("expires_in") val expiresIn: Long,
    @SerialName("created_at") val createdAt: Long
)

/**
 * Client Trakt v2 utilisant OAuth Device Flow :
 * affiche un code court à valider sur trakt.tv/activate (fonctionne aussi à la télécommande sur Android TV).
 */
class TraktApi(private val client: OkHttpClient) {

    private val json = NetworkModule.json
    private val jsonMediaType = "application/json".toMediaType()

    suspend fun requestDeviceCode(clientId: String): Result<TraktDeviceCode> = withContext(Dispatchers.IO) {
        runCatching {
            if (clientId.isBlank()) error("Client ID Trakt manquant")
            val body = """{"client_id":"${clientId.trim()}"}""".toRequestBody(jsonMediaType)
            val req = Request.Builder()
                .url("https://api.trakt.tv/oauth/device/code")
                .header("Content-Type", "application/json")
                .post(body)
                .build()
            client.newCall(req).execute().use { resp ->
                if (!resp.isSuccessful) error("Trakt HTTP ${resp.code}")
                val dto = json.decodeFromString<TraktDeviceCodeDto>(resp.body?.string().orEmpty())
                TraktDeviceCode(
                    deviceCode = dto.deviceCode,
                    userCode = dto.userCode,
                    verificationUrl = dto.verificationUrl,
                    expiresIn = dto.expiresIn,
                    interval = dto.interval
                )
            }
        }
    }

    /**
     * Retourne null tant que l'utilisateur n'a pas encore validé le code sur trakt.tv/activate (HTTP 400).
     */
    suspend fun pollDeviceToken(
        clientId: String,
        clientSecret: String,
        deviceCode: String
    ): Result<TraktTokenDto?> = withContext(Dispatchers.IO) {
        runCatching {
            val payload = """{"code":"$deviceCode","client_id":"${clientId.trim()}","client_secret":"${clientSecret.trim()}"}"""
                .toRequestBody(jsonMediaType)
            val req = Request.Builder()
                .url("https://api.trakt.tv/oauth/device/token")
                .header("Content-Type", "application/json")
                .post(payload)
                .build()
            client.newCall(req).execute().use { resp ->
                when (resp.code) {
                    200 -> json.decodeFromString<TraktTokenDto>(resp.body?.string().orEmpty())
                    400 -> null // En attente d'autorisation
                    429 -> null // Slow down : on attend le prochain intervalle
                    404 -> error("Code appareil invalide")
                    409 -> error("Code déjà utilisé")
                    410 -> error("Code expiré, veuillez recommencer")
                    418 -> error("Autorisation refusée sur Trakt")
                    else -> error("Trakt HTTP ${resp.code}")
                }
            }
        }
    }

    suspend fun refreshAccessToken(
        clientId: String,
        clientSecret: String,
        refreshToken: String
    ): Result<TraktTokenDto> = withContext(Dispatchers.IO) {
        runCatching {
            if (clientId.isBlank() || clientSecret.isBlank() || refreshToken.isBlank()) {
                error("Configuration Trakt incomplète")
            }
            val payload = buildJsonObject {
                put("refresh_token", refreshToken.trim())
                put("client_id", clientId.trim())
                put("client_secret", clientSecret.trim())
                put("redirect_uri", "urn:ietf:wg:oauth:2.0:oob")
                put("grant_type", "refresh_token")
            }.toString().toRequestBody(jsonMediaType)
            val req = Request.Builder()
                .url("https://api.trakt.tv/oauth/token")
                .header("Content-Type", "application/json")
                .post(payload)
                .build()
            client.newCall(req).execute().use { resp ->
                if (!resp.isSuccessful) error("Trakt HTTP ${resp.code}")
                json.decodeFromString<TraktTokenDto>(resp.body?.string().orEmpty())
            }
        }
    }

    suspend fun getUsername(clientId: String, accessToken: String): String? = withContext(Dispatchers.IO) {
        runCatching {
            val req = Request.Builder()
                .url("https://api.trakt.tv/users/settings")
                .header("trakt-api-version", "2")
                .header("trakt-api-key", clientId.trim())
                .header("Authorization", "Bearer ${accessToken.trim()}")
                .get()
                .build()
            client.newCall(req).execute().use { resp ->
                if (!resp.isSuccessful) return@use null
                val root = json.parseToJsonElement(resp.body?.string().orEmpty()).jsonObject
                root["user"]?.jsonObject?.get("username")?.jsonPrimitive?.content
            }
        }.getOrNull()
    }

    suspend fun scrobble(
        clientId: String,
        accessToken: String,
        action: String, // "start", "pause", "stop"
        mediaType: MediaType,
        tmdbId: Int,
        season: Int?,
        episode: Int?,
        progressPercent: Float
    ): Int = withContext(Dispatchers.IO) {
        if (clientId.isBlank() || accessToken.isBlank()) return@withContext -1
        val clamped = progressPercent.coerceIn(0f, 100f)
        val payload = if (mediaType == MediaType.MOVIE) {
            """{"movie":{"ids":{"tmdb":$tmdbId}},"progress":$clamped}"""
        } else {
            """{"show":{"ids":{"tmdb":$tmdbId}},"episode":{"season":${season ?: 1},"number":${episode ?: 1}},"progress":$clamped}"""
        }
        runCatching {
            val req = Request.Builder()
                .url("https://api.trakt.tv/scrobble/$action")
                .header("Content-Type", "application/json")
                .header("trakt-api-version", "2")
                .header("trakt-api-key", clientId.trim())
                .header("Authorization", "Bearer ${accessToken.trim()}")
                .post(payload.toRequestBody(jsonMediaType))
                .build()
            client.newCall(req).execute().use { it.code }
        }.getOrDefault(-1)
    }
}
