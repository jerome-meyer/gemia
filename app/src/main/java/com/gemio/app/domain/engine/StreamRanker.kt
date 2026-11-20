package com.gemio.app.domain.engine

import com.gemio.app.core.network.NetworkProfile
import com.gemio.app.domain.model.AppSettings
import com.gemio.app.domain.model.AudioVariant
import com.gemio.app.domain.model.ProviderFilter
import com.gemio.app.domain.model.StreamFilterMode
import com.gemio.app.domain.model.StreamSource

/**
 * Classe, filtre, limite et recommande les sources selon :
 * 1. La protection ratio (Torrentio/Addons avant Trackers Privés non cachés)
 * 2. Le cache instantané TorBox
 * 3. La hiérarchie langue : VFF > MULTI-FR > VF > VFQ > VOSTFR > VOSTA (minimum obligatoire si activé)
 * 4. La qualité adaptée au débit internet (autorisant 480p minimum pour les vieux contenus)
 * 5. Les plafonds stricts d'affichage :
 *    - 1 source sélectionnée -> max 10 résultats
 *    - 2 sources ou 3 / sans filtre source -> max 15 résultats
 */
object StreamRanker {

    fun maxResultsFor(selectedProviders: Set<ProviderFilter>): Int = when (selectedProviders.size) {
        1 -> 10
        else -> 15 // 0 (toutes mélangées), 2, ou 3 sources -> 15 max
    }

    fun rankAndFilter(
        rawSources: List<StreamSource>,
        runtimeMinutes: Int?,
        networkProfile: NetworkProfile,
        settings: AppSettings,
        filterMode: StreamFilterMode = StreamFilterMode.ALL_ELIGIBLE,
        selectedProviders: Set<ProviderFilter> = emptySet()
    ): List<StreamSource> {
        val durationSeconds = ((runtimeMinutes ?: 105).coerceAtLeast(15)) * 60.0

        // 1. Dédoublonnage intelligent par infoHash (en gardant la source non-privée / la mieux renseignée)
        val deduplicated = rawSources
            .groupBy { it.infoHash ?: it.id }
            .values
            .map { group ->
                group.sortedWith(
                    compareByDescending<StreamSource> { !it.provider.isPrivateTracker }
                        .thenByDescending { it.isCachedOnTorBox }
                        .thenByDescending { it.audio.variant.priority }
                        .thenByDescending { if (it.subtitles.isKnown) 1 else 0 }
                ).first()
            }

        // 2. Calcul du bitrate estimé et du score pour chaque flux
        val scored = deduplicated.map { source ->
            val bitrateMbps = if (source.sizeBytes > 0L) {
                (source.sizeBytes * 8.0) / durationSeconds / 1_000_000.0
            } else {
                estimateBitrateFromResolution(source.resolution)
            }

            val fitsNetwork = bitrateMbps <= networkProfile.recommendedMaxBitrateMbps
            val score = computeScore(source, bitrateMbps, fitsNetwork, settings)

            source.copy(
                estimatedBitrateMbps = bitrateMbps,
                score = score
            )
        }

        // 3. Filtrage par provenance (multi-sélection) + filtre langue/cache
        val filtered = scored.filter { source ->
            val providerOk = selectedProviders.isEmpty() || selectedProviders.any { it.matches(source.provider) }
            if (!providerOk) return@filter false

            val meetsMinRes = source.resolution == 0 || source.resolution >= settings.minResolution
            when (filterMode) {
                StreamFilterMode.SHOW_EVERYTHING -> true
                StreamFilterMode.CACHED_ONLY -> source.isCachedOnTorBox && meetsMinRes
                StreamFilterMode.FRENCH_AUDIO_ONLY -> source.audio.isFrenchAudio && meetsMinRes
                StreamFilterMode.VOSTFR_ONLY -> source.subtitles.hasFrench && meetsMinRes
                StreamFilterMode.ALL_ELIGIBLE -> {
                    val langOk = if (settings.requireFrOrEnSub) {
                        source.matchesMinimumLanguageRule
                    } else {
                        true
                    }
                    meetsMinRes && langOk
                }
            }
        }

        // 4. Tri décroissant + application du plafond strict (10 si 1 source, 15 si 2/3 ou mélangées)
        val maxLimit = maxResultsFor(selectedProviders)
        val sorted = filtered.sortedByDescending { it.score }.take(maxLimit)

        // 5. Identification du meilleur flux adapté à la connexion ("Recommandé")
        if (!settings.autoQualityByNetwork || sorted.isEmpty()) return sorted

        val bestRecommendedId = sorted.firstOrNull { src ->
            val br = src.estimatedBitrateMbps ?: 10.0
            br <= networkProfile.recommendedMaxBitrateMbps &&
                src.resolution <= networkProfile.recommendedMaxRes &&
                (!src.provider.isPrivateTracker || src.isCachedOnTorBox)
        }?.id ?: sorted.firstOrNull()?.id

        return sorted.map { src ->
            src.copy(isRecommendedForNetwork = src.id == bestRecommendedId)
        }
    }

    private fun computeScore(
        source: StreamSource,
        bitrateMbps: Double,
        fitsNetwork: Boolean,
        settings: AppSettings
    ): Int {
        var score = 0

        // Priorité anti-ratio : Torrentio & Addons publics avant trackers privés
        score += if (!source.provider.isPrivateTracker) {
            250
        } else if (source.isCachedOnTorBox) {
            210 // En cache sur TorBox = 0 impact ratio
        } else {
            50 // Tracker privé non caché : en dernier recours
        }

        // Cache TorBox instantané
        if (source.isCachedOnTorBox) score += 300

        // Hiérarchie linguistique stricte
        score += when (source.audio.variant) {
            AudioVariant.VFF -> 260
            AudioVariant.VF_MULTI -> 240
            AudioVariant.VF -> 230
            AudioVariant.VFQ -> 205
            else -> when {
                source.subtitles.hasFrench -> 175 // VOSTFR
                source.subtitles.hasEnglish -> 130 // VOSTA minimum
                else -> 20
            }
        }

        // Bonus résolution (meilleure qualité priorisée, 480p autorisé)
        score += when {
            source.resolution >= 2160 -> 140
            source.resolution >= 1080 -> 115
            source.resolution >= 720 -> 80
            source.resolution >= 480 -> 45
            else -> 10
        }

        // Bonus HDR / Codec moderne
        if (source.hdrTag != null) score += 12
        if (source.videoCodec == "HEVC" || source.videoCodec == "AV1") score += 8

        // Adaptation au débit réseau
        if (settings.autoQualityByNetwork) {
            if (fitsNetwork) {
                score += 95
            } else {
                // Pénalité proportionnelle au dépassement du débit dispo
                score -= 70
            }
        }

        // Santé du torrent (utile si non caché)
        score += (source.seeders.coerceAtMost(100) / 5)

        return score
    }

    private fun estimateBitrateFromResolution(resolution: Int): Double = when {
        resolution >= 2160 -> 28.0
        resolution >= 1080 -> 10.0
        resolution >= 720 -> 4.5
        resolution >= 480 -> 2.0
        else -> 3.0
    }
}
