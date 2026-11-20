package com.gemio.app.data.repository

import com.gemio.app.core.database.GemioDatabase
import com.gemio.app.core.database.StremioAddonDao
import com.gemio.app.core.database.StremioAddonEntity
import com.gemio.app.core.security.SecureVault
import com.gemio.app.domain.model.AppSettings
import com.gemio.app.domain.model.PlayerMode
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.shareIn

class SettingsRepository(
    private val vault: SecureVault,
    private val addonDao: StremioAddonDao,
    repoScope: CoroutineScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
) {
    /**
     * Partagé via shareIn(replay = 1) afin de ne pas relancer les 8 déchiffrements AES-GCM
     * à chaque changement d'écran ou recomposition.
     */
    val settingsFlow: Flow<AppSettings> = vault.preferencesFlow.map { prefs ->
        val modeName = prefs[SecureVault.KEY_PLAYER_MODE] ?: PlayerMode.INTERNAL_MEDIA3.name
        val playerMode = PlayerMode.entries.firstOrNull { it.name == modeName } ?: PlayerMode.INTERNAL_MEDIA3

        AppSettings(
            torBoxApiKey = vault.decrypt(prefs[SecureVault.KEY_TORBOX_API]),
            tmdbApiKey = vault.decrypt(prefs[SecureVault.KEY_TMDB_API]),
            c411ApiKey = vault.decrypt(prefs[SecureVault.KEY_C411_API]),
            c411BaseUrl = prefs[SecureVault.KEY_C411_URL] ?: "https://c411.org/api",
            c411Enabled = prefs[SecureVault.KEY_C411_ENABLED] ?: false,
            tr4kerApiKey = vault.decrypt(prefs[SecureVault.KEY_TR4KER_API]),
            tr4kerBaseUrl = prefs[SecureVault.KEY_TR4KER_URL] ?: "https://tr4ker.net/api/torznab",
            tr4kerEnabled = prefs[SecureVault.KEY_TR4KER_ENABLED] ?: false,
            privateTrackersFallbackOnly = prefs[SecureVault.KEY_PRIVATE_FALLBACK_ONLY] ?: true,
            confirmBeforePrivateUncached = prefs[SecureVault.KEY_PRIVATE_CONFIRM_UNCACHED] ?: true,
            traktClientId = vault.decrypt(prefs[SecureVault.KEY_TRAKT_CLIENT_ID]),
            traktClientSecret = vault.decrypt(prefs[SecureVault.KEY_TRAKT_CLIENT_SECRET]),
            traktAccessToken = vault.decrypt(prefs[SecureVault.KEY_TRAKT_ACCESS_TOKEN]),
            traktRefreshToken = vault.decrypt(prefs[SecureVault.KEY_TRAKT_REFRESH_TOKEN]),
            traktExpiresAt = prefs[SecureVault.KEY_TRAKT_EXPIRES_AT] ?: 0L,
            traktUsername = prefs[SecureVault.KEY_TRAKT_USERNAME].orEmpty(),
            playerMode = playerMode,
            externalPlayerPackage = prefs[SecureVault.KEY_EXTERNAL_PLAYER_PACKAGE].orEmpty(),
            autoQualityByNetwork = prefs[SecureVault.KEY_AUTO_QUALITY_BY_NETWORK] ?: true,
            requireFrOrEnSub = prefs[SecureVault.KEY_REQUIRE_FR_OR_EN_SUB] ?: true,
            minResolution = prefs[SecureVault.KEY_MIN_RESOLUTION] ?: 480
        )
    }.shareIn(repoScope, SharingStarted.WhileSubscribed(5_000L), replay = 1)

    val addonsFlow: Flow<List<StremioAddonEntity>> = addonDao.observeAll()
        .shareIn(repoScope, SharingStarted.WhileSubscribed(5_000L), replay = 1)

    suspend fun getCurrentSettings(): AppSettings = settingsFlow.first()

    suspend fun ensureDefaultAddons() {
        val current = addonDao.observeAll().first()
        if (current.none { it.baseUrl == GemioDatabase.DEFAULT_TORRENTIO_URL }) {
            addonDao.upsert(
                StremioAddonEntity(
                    baseUrl = GemioDatabase.DEFAULT_TORRENTIO_URL,
                    name = "Torrentio (Officiel — sans clé)",
                    description = "Scraper principal interrogé en Option B souveraine (résolution directe via votre API TorBox).",
                    enabled = true,
                    isBuiltIn = true,
                    priorityOrder = 0
                )
            )
        }
    }

    suspend fun saveTorBoxApiKey(key: String) = vault.putSecret(SecureVault.KEY_TORBOX_API, key)
    suspend fun saveTmdbApiKey(key: String) = vault.putSecret(SecureVault.KEY_TMDB_API, key)

    suspend fun saveC411Config(apiKey: String, baseUrl: String, enabled: Boolean) {
        vault.putSecret(SecureVault.KEY_C411_API, apiKey)
        vault.putPlain(SecureVault.KEY_C411_URL, baseUrl.trim().ifBlank { "https://c411.org/api" })
        vault.putPlain(SecureVault.KEY_C411_ENABLED, enabled)
    }

    suspend fun saveTr4kerConfig(apiKey: String, baseUrl: String, enabled: Boolean) {
        vault.putSecret(SecureVault.KEY_TR4KER_API, apiKey)
        vault.putPlain(SecureVault.KEY_TR4KER_URL, baseUrl.trim().ifBlank { "https://tr4ker.net/api/torznab" })
        vault.putPlain(SecureVault.KEY_TR4KER_ENABLED, enabled)
    }

    suspend fun setPrivateFallbackOnly(fallbackOnly: Boolean) =
        vault.putPlain(SecureVault.KEY_PRIVATE_FALLBACK_ONLY, fallbackOnly)

    suspend fun setConfirmPrivateUncached(confirm: Boolean) =
        vault.putPlain(SecureVault.KEY_PRIVATE_CONFIRM_UNCACHED, confirm)

    suspend fun saveTraktClientConfig(clientId: String, clientSecret: String) {
        vault.putSecret(SecureVault.KEY_TRAKT_CLIENT_ID, clientId)
        vault.putSecret(SecureVault.KEY_TRAKT_CLIENT_SECRET, clientSecret)
    }

    suspend fun saveTraktTokens(accessToken: String, refreshToken: String, expiresAt: Long, username: String) {
        vault.putSecret(SecureVault.KEY_TRAKT_ACCESS_TOKEN, accessToken)
        vault.putSecret(SecureVault.KEY_TRAKT_REFRESH_TOKEN, refreshToken)
        vault.putPlain(SecureVault.KEY_TRAKT_EXPIRES_AT, expiresAt)
        vault.putPlain(SecureVault.KEY_TRAKT_USERNAME, username)
    }

    suspend fun disconnectTrakt() {
        vault.remove(SecureVault.KEY_TRAKT_ACCESS_TOKEN)
        vault.remove(SecureVault.KEY_TRAKT_REFRESH_TOKEN)
        vault.remove(SecureVault.KEY_TRAKT_EXPIRES_AT)
        vault.remove(SecureVault.KEY_TRAKT_USERNAME)
    }

    suspend fun setPlayerMode(mode: PlayerMode) = vault.putPlain(SecureVault.KEY_PLAYER_MODE, mode.name)
    suspend fun setExternalPlayerPackage(pkg: String) = vault.putPlain(SecureVault.KEY_EXTERNAL_PLAYER_PACKAGE, pkg)
    suspend fun setAutoQualityByNetwork(enabled: Boolean) = vault.putPlain(SecureVault.KEY_AUTO_QUALITY_BY_NETWORK, enabled)
    suspend fun setRequireFrOrEnSub(enabled: Boolean) = vault.putPlain(SecureVault.KEY_REQUIRE_FR_OR_EN_SUB, enabled)
    suspend fun setMinResolution(res: Int) = vault.putPlain(SecureVault.KEY_MIN_RESOLUTION, res)

    suspend fun addAddon(addon: StremioAddonEntity) = addonDao.upsert(addon)
    suspend fun toggleAddon(baseUrl: String, enabled: Boolean) = addonDao.setEnabled(baseUrl, enabled)
    suspend fun removeCustomAddon(baseUrl: String) = addonDao.deleteCustom(baseUrl)
}
