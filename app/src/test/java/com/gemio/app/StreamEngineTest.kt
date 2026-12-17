package com.gemio.app

import com.gemio.app.core.network.ConnectionKind
import com.gemio.app.core.network.NetworkProfile
import com.gemio.app.data.remote.AnimeMetadataClient
import com.gemio.app.data.remote.CatalogCurator
import com.gemio.app.data.remote.MoodGenreFilter
import com.gemio.app.data.remote.TorBoxApi
import com.gemio.app.domain.engine.ReleaseAvailabilityEvaluator
import com.gemio.app.domain.engine.ReleaseState
import com.gemio.app.domain.engine.SourceOrchestrator
import com.gemio.app.domain.engine.StreamParser
import com.gemio.app.domain.engine.StreamRanker
import com.gemio.app.domain.model.AppSettings
import com.gemio.app.domain.model.AudioVariant
import com.gemio.app.domain.model.EpisodeItem
import com.gemio.app.domain.model.MediaDetail
import com.gemio.app.domain.model.MediaItem
import com.gemio.app.domain.model.MediaType
import com.gemio.app.domain.model.ProviderFilter
import com.gemio.app.domain.model.SeasonSummary
import com.gemio.app.domain.model.SourceProvider
import com.gemio.app.domain.model.StreamFilterMode
import com.gemio.app.domain.model.TorBoxFile
import okhttp3.OkHttpClient
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalDate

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
            provider = SourceProvider.STREMIO_ADDON,
            providerBadge = "Addon Stremio",
            infoHash = "cccccccccccccccccccccccccccccccccccccccc"
        )
        assertEquals(480, unknown.resolution)
        assertEquals(AudioVariant.UNKNOWN, unknown.audio.variant)
        assertEquals("Non précisé", unknown.audio.formatted())
        assertEquals("Non précisé", unknown.subtitles.formatted())
    }

    @Test
    fun rankerAdaptsRecommendationToBandwidthAndPrioritizesDebridCache() {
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
        ).copy(isCachedOnAllDebrid = true)

        val uncached = StreamParser.parseStream(
            id = "uncached",
            rawTitle = "Movie.2024.1080p.BluRay.VFF.x265 💾 4.0 GB",
            provider = SourceProvider.TORRENTIO,
            providerBadge = "Torrentio",
            infoHash = "3333333333333333333333333333333333333333"
        ).copy(isCachedOnTorBox = false, isCachedOnAllDebrid = false)

        val mediumWifi = NetworkProfile(
            kind = ConnectionKind.WIFI,
            estimatedMbps = 18.0,
            recommendedMaxRes = 1080,
            recommendedMaxBitrateMbps = 11.7,
            summary = "Wi-Fi (~18 Mbps • idéal 1080p)"
        )

        val ranked = StreamRanker.rankAndFilter(
            rawSources = listOf(uncached, remux4k, hd1080),
            runtimeMinutes = 120,
            networkProfile = mediumWifi,
            settings = AppSettings(autoQualityByNetwork = true, requireFrOrEnSub = true, minResolution = 480),
            filterMode = StreamFilterMode.ALL_ELIGIBLE
        )

        assertEquals(3, ranked.size)
        assertEquals("hd1080", ranked.first().id)
        assertTrue(ranked.first().isRecommendedForNetwork)
        assertTrue(ranked.first().isCached)
        assertEquals("uncached", ranked.last().id)
    }

    @Test
    fun rankerEnforcesStrictResultCapsByProviderSelection() {
        val manySources = (1..40).map { i ->
            val provider = if (i <= 20) SourceProvider.TORRENTIO else SourceProvider.STREMIO_ADDON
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
            setOf(ProviderFilter.TORRENTIO)
        )
        assertEquals(10, single.size)

        // 2 sources sélectionnées -> max 15
        val two = StreamRanker.rankAndFilter(
            manySources, 110, wifi, settings, StreamFilterMode.ALL_ELIGIBLE,
            setOf(ProviderFilter.TORRENTIO, ProviderFilter.STREMIO_ADDON)
        )
        assertEquals(15, two.size)
    }

    @Test
    fun cinemetaSeasonSplitMapsKaijuNo8Episode13ToS02E01AndDropsPlaceholderSeasons() {
        val s1Videos = (1..12).joinToString(",") { ep ->
            """{"id":"tt21975436:1:$ep","season":1,"episode":$ep,"name":"Ep $ep","released":"2024-04-${"%02d".format(ep)}T14:00:00.000Z"}"""
        }
        val s2Videos = (1..11).joinToString(",") { ep ->
            """{"id":"tt21975436:2:$ep","season":2,"episode":$ep,"name":"S2 Ep $ep","released":"2025-07-${"%02d".format(ep)}T14:00:00.000Z"}"""
        }
        val placeholderS3 = """{"id":"tt21975436:3:1","season":3,"episode":1,"name":"Episode 1","released":null,"firstAired":null}"""
        val rawJson = """{"meta":{"id":"tt21975436","videos":[$s1Videos,$s2Videos,$placeholderS3]}}"""

        val parsed = AnimeMetadataClient.parseCinemetaSeriesJson("tt21975436", rawJson)
        assertNotNull(parsed)
        assertEquals(2, parsed!!.seasons.size)
        assertEquals(12, parsed.seasons[0].episodes.size)
        assertEquals(11, parsed.seasons[1].episodes.size)

        // L'épisode 12 reste S01E12 (pas d'offset nécessaire)
        assertNull(parsed.resolveOffset(1, 12, mapOf(1 to 23)))

        // L'épisode 13 (numérotation continue TMDB) bascule sur S02E01 (épisode cumulé 13)
        val ep13Target = parsed.resolveOffset(1, 13, mapOf(1 to 23))
        assertNotNull(ep13Target)
        assertEquals(2, ep13Target!!.season)
        assertEquals(1, ep13Target.episode)
        assertEquals(13, ep13Target.cumulativeEpisode)

        // L'épisode 23 bascule sur S02E11
        val ep23Target = parsed.resolveOffset(1, 23)
        assertNotNull(ep23Target)
        assertEquals(2, ep23Target!!.season)
        assertEquals(11, ep23Target.episode)

        val epItem = EpisodeItem(
            seasonNumber = 2,
            episodeNumber = 1,
            name = "Arme Kaiju",
            overview = "",
            absoluteEpisodeNumber = 13,
            tmdbSeasonNumber = 1,
            tmdbEpisodeNumber = 13
        )
        assertEquals("S02E01", epItem.code)
        assertEquals("S02E01 · Ép. 13", epItem.cardCode)
    }

    @Test
    fun animeParserDistinguishesFrenchMultiAudioFromEnglishDualAudioMultiSubs() {
        val frenchMulti = StreamParser.parseStream(
            id = "varyg",
            rawTitle = "Kaiju No 8 S02E01 Kaiju Weapon 1080p CR WEB-DL MULTi AAC2.0 H 264-VARYG\n👤 22 💾 1.51 GB ⚙️ NyaaSi\nDubbed / Multi Audio / Multi Subs / 🇬🇧 / 🇫🇷",
            provider = SourceProvider.TORRENTIO,
            providerBadge = "Torrentio",
            infoHash = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
            isAnime = true
        )
        assertEquals(AudioVariant.VF_MULTI, frenchMulti.audio.variant)
        assertTrue(frenchMulti.audio.isFrenchAudio)
        assertTrue(frenchMulti.subtitles.hasFrench)

        val eraiMultiSub = StreamParser.parseStream(
            id = "erai",
            rawTitle = "[Erai-raws] Kaijuu 8 Gou 2nd Season - 01 [1080p CR WEBRip HEVC EAC3][MultiSub].mkv\n👤 31 💾 654.62 MB ⚙️ NyaaSi\nMulti Subs / 🇬🇧 / 🇪🇸 / 🇫🇷 / 🇩🇪",
            provider = SourceProvider.TORRENTIO,
            providerBadge = "Torrentio",
            infoHash = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
            isAnime = true
        )
        assertEquals(AudioVariant.VO_JP, eraiMultiSub.audio.variant)
        assertFalse(eraiMultiSub.audio.isFrenchAudio)
        assertTrue(eraiMultiSub.subtitles.hasFrench)

        val judasDualAudio = StreamParser.parseStream(
            id = "judas",
            rawTitle = "[Judas] Kaijuu 8-gou (Season 2) [1080p][HEVC x265 10bit][Dual-Audio][Multi-Subs] (Batch)\n👤 137 💾 330.11 MB ⚙️ NyaaSi\nDubbed / Multi Subs / Dual Audio / 🇬🇧 / 🇪🇸 / 🇫🇷 / 🇩🇪",
            provider = SourceProvider.TORRENTIO,
            providerBadge = "Torrentio",
            infoHash = "cccccccccccccccccccccccccccccccccccccccc",
            isAnime = true
        )
        assertFalse(judasDualAudio.audio.isFrenchAudio)
        assertTrue(judasDualAudio.subtitles.hasFrench)
    }

    @Test
    fun debridFileSelectorHandlesMultiSeasonAnimePacksCorrectly() {
        val torBoxApi = TorBoxApi(OkHttpClient())
        val multiSeasonPack = listOf(
            TorBoxFile(1, "Kaijuu 8 Gou S01/[Group] Kaijuu 8 Gou - 01.mkv", "[Group] Kaijuu 8 Gou - 01.mkv", 800_000_000L),
            TorBoxFile(2, "Kaijuu 8 Gou S01/[Group] Kaijuu 8 Gou - 12.mkv", "[Group] Kaijuu 8 Gou - 12.mkv", 810_000_000L),
            TorBoxFile(3, "Kaijuu 8 Gou S02/[Group] Kaijuu 8 Gou - 01.mkv", "[Group] Kaijuu 8 Gou - 01.mkv", 850_000_000L),
            TorBoxFile(4, "Kaijuu 8 Gou S02/[Group] Kaijuu 8 Gou - 02.mkv", "[Group] Kaijuu 8 Gou - 02.mkv", 820_000_000L)
        )
        val picked = torBoxApi.selectBestVideoFile(
            files = multiSeasonPack,
            preferredFileIdx = null,
            preferredFileName = null,
            season = 2,
            episode = 1
        )
        assertNotNull(picked)
        assertEquals(3, picked!!.id)
    }

    @Test
    fun parserFixesDtsHdHdr10PlusDdPlusAndSizeBoundaryFalsePositives() {
        // DTS-HD ne doit pas être interprété comme résolution 720p ("HD")
        assertEquals(0, StreamParser.parseResolution("Movie.2020.BluRay.DTS-HD.MA"))
        assertEquals(720, StreamParser.parseResolution("Movie 2020 HD x264"))

        // HDR10+ suivi d'un espace ou d'un point
        val hdrPlus = StreamParser.parseStream(
            id = "hdrp",
            rawTitle = "Movie.2020.2160p.HDR10+.HEVC.DD+ 5.1",
            provider = SourceProvider.TORRENTIO,
            providerBadge = "Torrentio"
        )
        assertEquals("HDR10+", hdrPlus.hdrTag)
        assertEquals("DD+", hdrPlus.audio.codec)

        // "2 Gone" ne doit pas être lu comme "2 Go"
        assertEquals(0L, StreamParser.parseSizeBytes("Episode 2 Gone Girl"))
        assertEquals((1.5 * 1_073_741_824.0).toLong(), StreamParser.parseSizeBytes("💾 1.5 GB"))
    }

    @Test
    fun catalogCuratorRotatesSeedsAndMapsMoodsAccurately() {
        val (seed0, label0) = CatalogCurator.computeTimeSeed(manualOffset = 0, nowMillis = 1_700_000_000_000L, hourOfDay = 21)
        val (seed1, label1) = CatalogCurator.computeTimeSeed(manualOffset = 1, nowMillis = 1_700_000_000_000L, hourOfDay = 21)
        assertEquals("Sélection du soir", label0)
        assertEquals("Sélection du soir · Tirage #2", label1)
        assertTrue(seed0 != seed1)

        val base = (1..12).toList()
        val shuffled0 = CatalogCurator.seededShuffle(base, seed0)
        val shuffled1 = CatalogCurator.seededShuffle(base, seed1)
        assertEquals(base.toSet(), shuffled0.toSet())
        assertTrue(shuffled0 != shuffled1)

        assertEquals("28", CatalogCurator.mapMoodToTmdbGenres(MoodGenreFilter.ACTION, MediaType.MOVIE))
        assertEquals("10759", CatalogCurator.mapMoodToTmdbGenres(MoodGenreFilter.ACTION, MediaType.ANIME))
        assertEquals("10765", CatalogCurator.mapMoodToTmdbGenres(MoodGenreFilter.SCIFI, MediaType.TV))
        assertNull(CatalogCurator.mapMoodToTmdbGenres(MoodGenreFilter.ANY, MediaType.MOVIE))
    }

    @Test
    fun nextEpisodeResolverComputesTransitionsAndKeepsSameProvider() {
        val detail = MediaDetail(
            item = MediaItem(id = 304, mediaType = MediaType.ANIME, title = "Kaiju No. 8"),
            seasons = listOf(
                SeasonSummary(1, "Saison 1", 12),
                SeasonSummary(2, "Saison 2", 11)
            )
        )
        assertEquals(SourceOrchestrator.NextEpisodeTarget(1, 6), SourceOrchestrator.computeNextEpisodeTarget(detail, 1, 5))
        assertEquals(SourceOrchestrator.NextEpisodeTarget(2, 1), SourceOrchestrator.computeNextEpisodeTarget(detail, 1, 12))
        assertNull(SourceOrchestrator.computeNextEpisodeTarget(detail, 2, 11))

        val cur = StreamParser.parseStream(
            id = "cur",
            rawTitle = "[SubsPlease] Kaiju No. 8 - 01 (1080p) VOSTFR",
            provider = SourceProvider.TORRENTIO,
            providerBadge = "Torrentio",
            isAnime = true
        )
        val otherProvider = StreamParser.parseStream(
            id = "other",
            rawTitle = "[SubsPlease] Kaiju No. 8 - 02 (1080p) VOSTFR",
            provider = SourceProvider.STREMIO_ADDON,
            providerBadge = "Comet",
            isAnime = true
        )
        val sameProvider = StreamParser.parseStream(
            id = "same",
            rawTitle = "[SubsPlease] Kaiju No. 8 - 02 (1080p) VOSTFR",
            provider = SourceProvider.TORRENTIO,
            providerBadge = "Torrentio",
            isAnime = true
        )
        assertNull(SourceOrchestrator.pickBestSameProviderSource(listOf(otherProvider), cur))
        assertEquals("same", SourceOrchestrator.pickBestSameProviderSource(listOf(otherProvider, sameProvider), cur)?.id)
    }

    @Test
    fun releaseAvailabilityDetectsUnreleasedRecentAndQualityWarnings() {
        val today = LocalDate.of(2026, 12, 17)

        val futureAnime = MediaDetail(
            item = MediaItem(
                id = 10,
                mediaType = MediaType.ANIME,
                title = "Future Anime",
                releaseYear = "2027",
                releaseDate = "2027-04-05"
            ),
            status = "Planned"
        )
        val animeRel = ReleaseAvailabilityEvaluator.evaluateTitle(futureAnime, today)
        assertEquals(ReleaseState.NOT_YET_RELEASED, animeRel.state)
        assertEquals("Cet animé n’est pas encore sorti", animeRel.bannerTitle)
        assertEquals("5 avril 2027", animeRel.formattedDateFr)

        val recentMovie = MediaDetail(
            item = MediaItem(
                id = 11,
                mediaType = MediaType.MOVIE,
                title = "Blockbuster Cinéma",
                releaseYear = "2026",
                releaseDate = "2026-11-25"
            ),
            status = "Released"
        )
        val movieRel = ReleaseAvailabilityEvaluator.evaluateTitle(recentMovie, today)
        assertEquals(ReleaseState.RECENTLY_RELEASED, movieRel.state)
        assertTrue(movieRel.emptySourcesTitle.orEmpty().contains("sorti récemment"))

        val hdts = StreamParser.parseStream(
            id = "cam1",
            rawTitle = "Blockbuster.2026.FRENCH.HDTS.XviD-TEAM",
            provider = SourceProvider.TORRENTIO,
            providerBadge = "Torrentio"
        )
        assertEquals(0, hdts.resolution)
        val warn = ReleaseAvailabilityEvaluator.buildRecentQualityWarning(movieRel, MediaType.MOVIE, listOf(hdts))
        assertNotNull(warn)
        assertTrue(warn!!.body.contains("SD / Cam"))

        val cleanHd = StreamParser.parseStream(
            id = "hd1",
            rawTitle = "Blockbuster.2026.MULTI.VFF.1080p.WEB-DL.H265",
            provider = SourceProvider.TORRENTIO,
            providerBadge = "Torrentio"
        )
        assertNull(ReleaseAvailabilityEvaluator.buildRecentQualityWarning(movieRel, MediaType.MOVIE, listOf(cleanHd)))

        val futureEp = EpisodeItem(
            seasonNumber = 1,
            episodeNumber = 8,
            name = "Épisode 8",
            overview = "",
            airDate = "2026-12-28"
        )
        val parentShow = MediaDetail(
            item = MediaItem(id = 12, mediaType = MediaType.TV, title = "Série", releaseDate = "2026-10-01"),
            status = "Returning Series"
        )
        val epRel = ReleaseAvailabilityEvaluator.evaluateEpisode(futureEp, parentShow, today)
        assertEquals(ReleaseState.NOT_YET_RELEASED, epRel.state)
        assertEquals("Cet épisode n’est pas encore diffusé", epRel.bannerTitle)
    }
}
