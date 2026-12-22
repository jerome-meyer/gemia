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
    val allDebridApiKey: String = "",
    val preferredDebrid: DebridProvider = DebridProvider.TORBOX,
    val tmdbApiKey: String = "",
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
    val minResolution: Int = 480,
    val tastePreferences: TastePreferences = TastePreferences.DEFAULT,
    val hasCompletedTasteOnboarding: Boolean = false
) {
    val isTorBoxConfigured: Boolean get() = torBoxApiKey.isNotBlank()
    val isAllDebridConfigured: Boolean get() = allDebridApiKey.isNotBlank()
    val hasAnyDebridConfigured: Boolean get() = isTorBoxConfigured || isAllDebridConfigured
    val isTmdbConfigured: Boolean get() = tmdbApiKey.isNotBlank()
    val isTraktConnected: Boolean get() = traktAccessToken.isNotBlank()
}

data class TraktDeviceCode(
    val deviceCode: String,
    val userCode: String,
    val verificationUrl: String,
    val expiresIn: Int,
    val interval: Int
)
