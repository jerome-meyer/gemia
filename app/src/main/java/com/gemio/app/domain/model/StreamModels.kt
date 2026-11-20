package com.gemio.app.domain.model

enum class SourceProvider(
    val displayName: String,
    val isPrivateTracker: Boolean,
    val allowsOfflineDownload: Boolean
) {
    TORRENTIO("Torrentio", isPrivateTracker = false, allowsOfflineDownload = true),
    STREMIO_ADDON("Addon Stremio", isPrivateTracker = false, allowsOfflineDownload = false),
    C411_PRIVATE("C411 (Privé)", isPrivateTracker = true, allowsOfflineDownload = false),
    TR4KER_PRIVATE("Tr4ker (Privé)", isPrivateTracker = true, allowsOfflineDownload = false)
}

enum class AudioVariant(val priority: Int, val label: String) {
    VFF(100, "VFF / TrueFrench"),
    VF_MULTI(92, "MULTI (VF + VO)"),
    VF(88, "VF"),
    VFQ(80, "VFQ"),
    VO_JP(50, "VO Japonaise"),
    VO_EN(48, "VO Anglaise"),
    VO_OTHER(40, "VO"),
    UNKNOWN(10, "Non précisé")
}

data class AudioTrackInfo(
    val variant: AudioVariant,
    val flags: List<String>,
    val label: String,
    val codec: String? = null
) {
    val isFrenchAudio: Boolean
        get() = variant == AudioVariant.VFF ||
            variant == AudioVariant.VF_MULTI ||
            variant == AudioVariant.VF ||
            variant == AudioVariant.VFQ

    fun formatted(): String {
        if (variant == AudioVariant.UNKNOWN && flags.isEmpty()) {
            return if (codec != null) "Non précisé ($codec)" else "Non précisé"
        }
        val flagPart = if (flags.isNotEmpty()) "${flags.joinToString(" ")} " else ""
        val codecPart = if (!codec.isNullOrBlank()) " • $codec" else ""
        return "$flagPart$label$codecPart"
    }
}

data class SubtitleTrackInfo(
    val flags: List<String>,
    val label: String,
    val hasFrench: Boolean,
    val hasEnglish: Boolean,
    val isKnown: Boolean
) {
    fun formatted(): String {
        if (!isKnown && flags.isEmpty()) return "Non précisé"
        val flagPart = if (flags.isNotEmpty()) "${flags.joinToString(" ")} " else ""
        return "$flagPart$label".trim()
    }
}

data class StreamSource(
    val id: String,
    val rawTitle: String,
    val fileName: String?,
    val provider: SourceProvider,
    val providerBadge: String,
    val infoHash: String?,
    val magnetUrl: String? = null,
    val torrentFileUrl: String? = null,
    val directStreamUrl: String? = null,
    val fileIdx: Int? = null,
    val resolution: Int, // 2160, 1080, 720, 480, 0
    val hdrTag: String? = null, // DV, HDR10+, HDR10
    val videoCodec: String? = null, // HEVC, AV1, x264
    val sourceReleaseType: String? = null, // REMUX, BluRay, WEB-DL, HDTV
    val sizeBytes: Long = 0L,
    val seeders: Int = 0,
    val audio: AudioTrackInfo,
    val subtitles: SubtitleTrackInfo,
    val isCachedOnTorBox: Boolean = false,
    val isRecommendedForNetwork: Boolean = false,
    val estimatedBitrateMbps: Double? = null,
    val score: Int = 0
) {
    val resolutionLabel: String
        get() = when {
            resolution >= 2160 -> "4K"
            resolution >= 1080 -> "1080p"
            resolution >= 720 -> "720p"
            resolution >= 480 -> "480p"
            else -> "SD"
        }

    val formattedSize: String
        get() = when {
            sizeBytes <= 0L -> ""
            sizeBytes >= 1_073_741_824L -> "%.2f Go".format(sizeBytes / 1_073_741_824.0)
            else -> "%d Mo".format((sizeBytes / 1_048_576L).coerceAtLeast(1L))
        }

    /**
     * Téléchargement hors-ligne STRICTEMENT réservé aux sources Torrentio (TorBox public),
     * jamais sur les trackers privés à ratio.
     */
    val canDownloadOffline: Boolean
        get() = provider == SourceProvider.TORRENTIO && !provider.isPrivateTracker

    val matchesMinimumLanguageRule: Boolean
        get() = audio.isFrenchAudio || subtitles.hasFrench || subtitles.hasEnglish ||
            // Les trackers privés FR (C411 / Tr4ker) n'indiquent pas toujours "FRENCH" dans le nom
            (provider.isPrivateTracker && audio.variant == AudioVariant.UNKNOWN)
}

enum class ProviderFilter(val label: String) {
    TORRENTIO("Torrentio"),
    C411("C411"),
    TR4KER("Tr4ker");

    fun matches(provider: SourceProvider): Boolean = when (this) {
        TORRENTIO -> provider == SourceProvider.TORRENTIO || provider == SourceProvider.STREMIO_ADDON
        C411 -> provider == SourceProvider.C411_PRIVATE
        TR4KER -> provider == SourceProvider.TR4KER_PRIVATE
    }
}

enum class StreamFilterMode(val label: String) {
    ALL_ELIGIBLE("Recommandés"),
    FRENCH_AUDIO_ONLY("VF / VFF / MULTI"),
    VOSTFR_ONLY("VOSTFR"),
    CACHED_ONLY("En cache TorBox"),
    SHOW_EVERYTHING("Tout afficher")
}
