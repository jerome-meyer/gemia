package com.gemio.app

import com.gemio.app.core.network.ConnectionKind
import com.gemio.app.core.network.NetworkProfile
import com.gemio.app.domain.engine.StreamParser
import com.gemio.app.domain.engine.StreamRanker
import com.gemio.app.domain.model.AppSettings
import com.gemio.app.domain.model.AudioVariant
import com.gemio.app.domain.model.SourceProvider
import com.gemio.app.domain.model.StreamFilterMode
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class StreamEngineTest {

    @Test
    fun parserSeparatesAudioAndSubtitlesAccurately() {
        val vff = StreamParser.parseStream(
            id = "1",
            rawTitle = "Dune.Part.Two.2024.2160p.UHD.BluRay.DV.HDR10.MULTI.VFF.Atmos.HEVC\n👤 84 💾 22.5 GB 🇫🇷 🇬🇧",
            provider = SourceProvider.TORRENTIO,
            providerBadge = "Torrentio",
            infoHash = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
        )
        assertEquals(2160, vff.resolution)
        assertEquals(AudioVariant.VFF, vff.audio.variant)
        assertTrue(vff.audio.isFrenchAudio)
        assertEquals("ATMOS", vff.audio.codec)
        assertTrue(vff.subtitles.hasFrench)
        assertTrue(vff.canDownloadOffline)

        val vostfr = StreamParser.parseStream(
            id = "2",
            rawTitle = "Shingeki.no.Kyojin.S01E01.1080p.WEB-DL.VOSTFR.x264 💾 1.4 GB",
            provider = SourceProvider.TORRENTIO,
            providerBadge = "Torrentio",
            infoHash = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
            isAnime = true
        )
        assertEquals(1080, vostfr.resolution)
        assertFalse(vostfr.audio.isFrenchAudio)
        assertEquals(AudioVariant.VO_JP, vostfr.audio.variant)
        assertTrue(vostfr.subtitles.hasFrench)
        assertTrue(vostfr.matchesMinimumLanguageRule)

        val unknown = StreamParser.parseStream(
            id = "3",
            rawTitle = "Old.Classic.Movie.1965.480p.DVDRip.x264 💾 700 MB",
            provider = SourceProvider.C411_PRIVATE,
            providerBadge = "C411 (Privé)",
            infoHash = "cccccccccccccccccccccccccccccccccccccccc"
        )
        assertEquals(480, unknown.resolution)
        assertEquals(AudioVariant.UNKNOWN, unknown.audio.variant)
        assertEquals("Non précisé", unknown.audio.formatted())
        assertEquals("Non précisé", unknown.subtitles.formatted())
        assertFalse(unknown.canDownloadOffline) // Tracker privé : téléchargement hors-ligne bloqué !
    }

    @Test
    fun rankerAdaptsRecommendationToBandwidthAndProtectsPrivateRatio() {
        val remux4k = StreamParser.parseStream(
            id = "remux",
            rawTitle = "Movie.2024.2160p.REMUX.VFF.HEVC 💾 65 GB",
            provider = SourceProvider.TORRENTIO,
            providerBadge = "Torrentio",
            infoHash = "1111111111111111111111111111111111111111"
        ).copy(isCachedOnTorBox = true)

        val hd1080 = StreamParser.parseStream(
            id = "hd1080",
            rawTitle = "Movie.2024.1080p.WEB-DL.VFF.x265 💾 3.5 GB",
            provider = SourceProvider.TORRENTIO,
            providerBadge = "Torrentio",
            infoHash = "2222222222222222222222222222222222222222"
        ).copy(isCachedOnTorBox = true)

        val privateUncached = StreamParser.parseStream(
            id = "c411",
            rawTitle = "Movie.2024.1080p.BluRay.VFF.x265 💾 4.0 GB",
            provider = SourceProvider.C411_PRIVATE,
            providerBadge = "C411 (Privé)",
            infoHash = "3333333333333333333333333333333333333333"
        ).copy(isCachedOnTorBox = false)

        val mediumWifi = NetworkProfile(
            kind = ConnectionKind.WIFI,
            estimatedMbps = 18.0,
            recommendedMaxRes = 1080,
            recommendedMaxBitrateMbps = 11.7,
            summary = "Wi-Fi (~18 Mbps • idéal 1080p)"
        )

        val ranked = StreamRanker.rankAndFilter(
            rawSources = listOf(privateUncached, remux4k, hd1080),
            runtimeMinutes = 120,
            networkProfile = mediumWifi,
            settings = AppSettings(autoQualityByNetwork = true, requireFrOrEnSub = true, minResolution = 480),
            filterMode = StreamFilterMode.ALL_ELIGIBLE
        )

        assertEquals(3, ranked.size)
        // Le 1080p fluide Torrentio doit passer devant le 4K Remux trop lourd et devant le privé non caché
        assertEquals("hd1080", ranked.first().id)
        assertTrue(ranked.first().isRecommendedForNetwork)
        assertEquals("c411", ranked.last().id)
        assertFalse(ranked.last().canDownloadOffline)
    }

    @Test
    fun rankerEnforcesStrictResultCapsByProviderSelection() {
        val manySources = (1..40).map { i ->
            val provider = when {
                i <= 20 -> SourceProvider.TORRENTIO
                i <= 30 -> SourceProvider.C411_PRIVATE
                else -> SourceProvider.TR4KER_PRIVATE
            }
            StreamParser.parseStream(
                id = "src_$i",
                rawTitle = "Film.2024.1080p.WEB-DL.VFF.x265 $i GB",
                provider = provider,
                providerBadge = provider.displayName,
                infoHash = "%040d".format(i)
            ).copy(isCachedOnTorBox = true)
        }

        val wifi = NetworkProfile(ConnectionKind.WIFI, 50.0, 2160, 30.0, "Wi-Fi")
        val settings = AppSettings()

        // Sans filtre de source (toutes mélangées) -> max 15
        val mixed = StreamRanker.rankAndFilter(manySources, 110, wifi, settings, StreamFilterMode.ALL_ELIGIBLE, emptySet())
        assertEquals(15, mixed.size)

        // 1 seule source sélectionnée -> max 10
        val single = StreamRanker.rankAndFilter(
            manySources, 110, wifi, settings, StreamFilterMode.ALL_ELIGIBLE,
            setOf(com.gemio.app.domain.model.ProviderFilter.TORRENTIO)
        )
        assertEquals(10, single.size)

        // 2 sources sélectionnées -> max 15
        val two = StreamRanker.rankAndFilter(
            manySources, 110, wifi, settings, StreamFilterMode.ALL_ELIGIBLE,
            setOf(com.gemio.app.domain.model.ProviderFilter.TORRENTIO, com.gemio.app.domain.model.ProviderFilter.C411)
        )
        assertEquals(15, two.size)
    }
}
