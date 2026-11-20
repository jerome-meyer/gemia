package com.gemio.app.domain.model

enum class PlayerMode(val label: String, val description: String) {
    INTERNAL_MEDIA3("Lecteur intégré Gemio (Media3 + FFmpeg)", "Contrôles Liquid Glass, reprise auto et pistes intégrées"),
    ASK_EACH_TIME("Demander à chaque lecture", "Choisir entre Gemio et vos lecteurs installés"),
    EXTERNAL_FIXED("Lecteur tiers par défaut", "Ouvrir directement dans l'application choisie")
}

data class ExternalPlayerInfo(
    val packageName: String,
    val displayName: String,
    val isInstalled: Boolean,
    val isRecommended: Boolean = false,
    val tagline: String = ""
)

data class AppSettings(
    val torBoxApiKey: String = "",
    val tmdbApiKey: String = "",
    val c411ApiKey: String = "",
    val c411BaseUrl: String = "https://c411.org/api",
    val c411Enabled: Boolean = false,
    val tr4kerApiKey: String = "",
    val tr4kerBaseUrl: String = "https://tr4ker.net/api/torznab",
    val tr4kerEnabled: Boolean = false,
    val privateTrackersFallbackOnly: Boolean = true,
    val confirmBeforePrivateUncached: Boolean = true,
    val traktClientId: String = "",
    val traktClientSecret: String = "",
    val traktAccessToken: String = "",
    val traktRefreshToken: String = "",
    val traktExpiresAt: Long = 0L,
    val traktUsername: String = "",
    val playerMode: PlayerMode = PlayerMode.INTERNAL_MEDIA3,
    val externalPlayerPackage: String = "",
    val autoQualityByNetwork: Boolean = true,
    val requireFrOrEnSub: Boolean = true,
    val minResolution: Int = 480
) {
    val isTorBoxConfigured: Boolean get() = torBoxApiKey.isNotBlank()
    val isTmdbConfigured: Boolean get() = tmdbApiKey.isNotBlank()
    val isTraktConnected: Boolean get() = traktAccessToken.isNotBlank()
    val hasAnyPrivateTrackerConfigured: Boolean
        get() = (c411Enabled && c411ApiKey.isNotBlank()) || (tr4kerEnabled && tr4kerApiKey.isNotBlank())
}

data class TraktDeviceCode(
    val deviceCode: String,
    val userCode: String,
    val verificationUrl: String,
    val expiresIn: Int,
    val interval: Int
)
