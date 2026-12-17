package com.gemio.app.domain.engine

import com.gemio.app.core.database.StremioAddonDao
import com.gemio.app.core.network.BandwidthMonitor
import com.gemio.app.core.network.NetworkProfile
import com.gemio.app.data.remote.AllDebridApi
import com.gemio.app.data.remote.StremioAddonClient
import com.gemio.app.data.remote.TorBoxApi
import com.gemio.app.domain.model.AppSettings
import com.gemio.app.domain.model.DebridProvider
import com.gemio.app.domain.model.MediaDetail
import com.gemio.app.domain.model.MediaType
import com.gemio.app.domain.model.ProviderFilter
import com.gemio.app.domain.model.ResolvedPlayback
import com.gemio.app.domain.model.SourceProvider
import com.gemio.app.domain.model.StreamFilterMode
import com.gemio.app.domain.model.StreamSource
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope

data class SourceSearchResult(
    val allRawSources: List<StreamSource>,
    val rankedSources: List<StreamSource>,
    val networkProfile: NetworkProfile,
    val torrentioCount: Int = 0,
    val addonCount: Int = 0
)

/**
 * Orchestre la recherche souveraine (Option B) :
 * 1) Torrentio (sans clé API) + Addons Stremio activés
 * 2) Vérification du cache en parallèle sur TorBox et/ou AllDebrid selon les clés configurées
 * 3) Résolution directe via le débrideur choisi (TorBox ou AllDebrid) avec bascule automatique si les deux sont configurés.
 */
class SourceOrchestrator(
    private val stremioAddonClient: StremioAddonClient,
    private val stremioAddonDao: StremioAddonDao,
    private val torBoxApi: TorBoxApi,
    private val allDebridApi: AllDebridApi,
    private val bandwidthMonitor: BandwidthMonitor
) {

    suspend fun searchSources(
        detail: MediaDetail,
        settings: AppSettings,
        season: Int? = null,
        episode: Int? = null,
        filterMode: StreamFilterMode = StreamFilterMode.ALL_ELIGIBLE,
        selectedProviders: Set<ProviderFilter> = emptySet()
    ): SourceSearchResult = coroutineScope {
        val networkProfile = bandwidthMonitor.getCurrentProfile()
        val enabledAddons = stremioAddonDao.getEnabled()
        val imdbId = detail.imdbId

        // 1. Interrogation parallèle de Torrentio + Addons Stremio activés
        val publicStreams = if (!imdbId.isNullOrBlank()) {
            enabledAddons.map { addon ->
                async {
                    stremioAddonClient.fetchStreams(
                        addon = addon,
                        mediaType = detail.item.mediaType,
                        imdbId = imdbId,
                        season = season,
                        episode = episode
                    )
                }
            }.awaitAll().flatten()
        } else {
            emptyList()
        }

        // 2. Vérification parallèle du cache sur TorBox et AllDebrid
        val streamsWithCache = markDebridCache(
            sources = publicStreams,
            torBoxApiKey = settings.torBoxApiKey,
            allDebridApiKey = settings.allDebridApiKey
        )

        val ranked = StreamRanker.rankAndFilter(
            rawSources = streamsWithCache,
            runtimeMinutes = detail.runtimeMinutes,
            networkProfile = networkProfile,
            settings = settings,
            filterMode = filterMode,
            selectedProviders = selectedProviders
        )

        SourceSearchResult(
            allRawSources = streamsWithCache,
            rankedSources = ranked,
            networkProfile = networkProfile,
            torrentioCount = streamsWithCache.count { it.provider == SourceProvider.TORRENTIO },
            addonCount = streamsWithCache.count { it.provider == SourceProvider.STREMIO_ADDON }
        )
    }

    fun applyFilter(
        rawSources: List<StreamSource>,
        runtimeMinutes: Int?,
        settings: AppSettings,
        filterMode: StreamFilterMode,
        selectedProviders: Set<ProviderFilter> = emptySet()
    ): List<StreamSource> {
        return StreamRanker.rankAndFilter(
            rawSources = rawSources,
            runtimeMinutes = runtimeMinutes,
            networkProfile = bandwidthMonitor.getCurrentProfile(),
            settings = settings,
            filterMode = filterMode,
            selectedProviders = selectedProviders
        )
    }

    /**
     * Résout un StreamSource en lien HTTPS CDN frais via TorBox ou AllDebrid.
     */
    suspend fun resolvePlayback(
        source: StreamSource,
        title: String,
        subtitle: String?,
        settings: AppSettings,
        season: Int? = null,
        episode: Int? = null
    ): ResolvedPlayback {
        // Cas d'un addon Stremio qui renvoie déjà un lien direct HTTPS
        if (!source.directStreamUrl.isNullOrBlank() && source.infoHash.isNullOrBlank()) {
            return ResolvedPlayback(
                streamUrl = source.directStreamUrl,
                title = title,
                subtitle = subtitle,
                isFromCache = true,
                debridProvider = settings.preferredDebrid,
                source = source
            )
        }

        val hasTorBox = settings.isTorBoxConfigured
        val hasAllDebrid = settings.isAllDebridConfigured
        if (!hasTorBox && !hasAllDebrid) {
            error("Configurez votre clé API TorBox ou AllDebrid dans Réglages pour lancer la lecture.")
        }

        // Ordre intelligent : priorise le service où le flux est déjà en cache, sinon le service préféré
        val providerOrder = buildList {
            when {
                source.isCachedOnTorBox && !source.isCachedOnAllDebrid && hasTorBox -> {
                    add(DebridProvider.TORBOX)
                    if (hasAllDebrid) add(DebridProvider.ALLDEBRID)
                }
                source.isCachedOnAllDebrid && !source.isCachedOnTorBox && hasAllDebrid -> {
                    add(DebridProvider.ALLDEBRID)
                    if (hasTorBox) add(DebridProvider.TORBOX)
                }
                settings.preferredDebrid == DebridProvider.ALLDEBRID -> {
                    if (hasAllDebrid) add(DebridProvider.ALLDEBRID)
                    if (hasTorBox) add(DebridProvider.TORBOX)
                }
                else -> {
                    if (hasTorBox) add(DebridProvider.TORBOX)
                    if (hasAllDebrid) add(DebridProvider.ALLDEBRID)
                }
            }
        }

        val effectiveSeason = source.resolvedSeason ?: season
        val effectiveEpisode = source.resolvedEpisode ?: episode
        var lastError: Throwable? = null
        for (provider in providerOrder) {
            val attempt = runCatching {
                when (provider) {
                    DebridProvider.TORBOX -> resolveWithTorBox(source, title, subtitle, settings.torBoxApiKey, effectiveSeason, effectiveEpisode)
                    DebridProvider.ALLDEBRID -> resolveWithAllDebrid(source, title, subtitle, settings.allDebridApiKey, effectiveSeason, effectiveEpisode)
                }
            }
            if (attempt.isSuccess) return attempt.getOrThrow()
            lastError = attempt.exceptionOrNull()
        }

        throw lastError ?: IllegalStateException("Impossible de résoudre le flux via TorBox / AllDebrid.")
    }

    private suspend fun resolveWithTorBox(
        source: StreamSource,
        title: String,
        subtitle: String?,
        apiKey: String,
        season: Int?,
        episode: Int?
    ): ResolvedPlayback {
        val existing = source.infoHash?.let { hash ->
            runCatching { torBoxApi.getMyTorrents(apiKey) }.getOrDefault(emptyList())
                .firstOrNull { it.hash.equals(hash, ignoreCase = true) && it.files.isNotEmpty() }
        }

        val torrentId = if (existing != null) {
            existing.id
        } else {
            val magnet = source.magnetUrl
                ?: source.infoHash?.let { "magnet:?xt=urn:btih:$it" }
                ?: error("Source invalide : aucun hash ou magnet disponible.")
            torBoxApi.createTorrentFromMagnet(
                apiKey = apiKey,
                magnet = magnet,
                seedMode = 1
            )
        }

        val (resolvedTorrentId, resolvedFileId, directUrl) = torBoxApi.resolveStreamUrlForTorrent(
            apiKey = apiKey,
            torrentId = torrentId,
            preferredFileIdx = source.fileIdx,
            preferredFileName = source.fileName,
            season = season,
            episode = episode
        )

        return ResolvedPlayback(
            streamUrl = directUrl,
            title = title,
            subtitle = subtitle,
            torrentId = resolvedTorrentId,
            fileId = resolvedFileId,
            infoHash = source.infoHash,
            isFromCache = source.isCachedOnTorBox || existing != null,
            debridProvider = DebridProvider.TORBOX,
            source = source
        )
    }

    private suspend fun resolveWithAllDebrid(
        source: StreamSource,
        title: String,
        subtitle: String?,
        apiKey: String,
        season: Int?,
        episode: Int?
    ): ResolvedPlayback {
        val existing = source.infoHash?.let { hash ->
            runCatching { allDebridApi.getMyMagnets(apiKey) }.getOrDefault(emptyList())
                .firstOrNull { it.hash.equals(hash, ignoreCase = true) && it.cached }
        }

        val magnetId = if (existing != null) {
            existing.id
        } else {
            val magnet = source.magnetUrl
                ?: source.infoHash?.let { "magnet:?xt=urn:btih:$it" }
                ?: error("Source invalide : aucun hash ou magnet disponible.")
            allDebridApi.uploadMagnet(apiKey, magnet)
        }

        val (resolvedMagnetId, resolvedFileId, directUrl) = allDebridApi.resolveStreamUrlForMagnet(
            apiKey = apiKey,
            magnetId = magnetId,
            preferredFileIdx = source.fileIdx,
            preferredFileName = source.fileName,
            season = season,
            episode = episode
        )

        return ResolvedPlayback(
            streamUrl = directUrl,
            title = title,
            subtitle = subtitle,
            torrentId = resolvedMagnetId,
            fileId = resolvedFileId,
            infoHash = source.infoHash,
            isFromCache = source.isCachedOnAllDebrid || existing != null,
            debridProvider = DebridProvider.ALLDEBRID,
            source = source
        )
    }

    private suspend fun markDebridCache(
        sources: List<StreamSource>,
        torBoxApiKey: String,
        allDebridApiKey: String
    ): List<StreamSource> = coroutineScope {
        if (sources.isEmpty()) return@coroutineScope sources
        val hashes = sources.mapNotNull { it.infoHash }.distinct()
        if (hashes.isEmpty()) return@coroutineScope sources

        val torBoxJob = async {
            if (torBoxApiKey.isNotBlank()) torBoxApi.checkCached(torBoxApiKey, hashes) else emptySet()
        }
        val allDebridJob = async {
            if (allDebridApiKey.isNotBlank()) allDebridApi.checkCached(allDebridApiKey, hashes) else emptySet()
        }

        val torBoxCached = torBoxJob.await()
        val allDebridCached = allDebridJob.await()

        sources.map { src ->
            val h = src.infoHash?.lowercase()
            src.copy(
                isCachedOnTorBox = h != null && h in torBoxCached,
                isCachedOnAllDebrid = h != null && h in allDebridCached
            )
        }
    }

    data class NextEpisodeTarget(
        val season: Int,
        val episode: Int
    ) {
        val code: String get() = "S%02dE%02d".format(season, episode)
    }

    suspend fun resolveNextEpisodeSameProvider(
        detail: MediaDetail,
        currentSource: StreamSource,
        currentTorrentId: Int?,
        currentFileId: Int?,
        currentInfoHash: String?,
        currentDebridProvider: DebridProvider,
        nextSeason: Int,
        nextEpisode: Int,
        nextEpisodeTitle: String?,
        settings: AppSettings
    ): ResolvedPlayback? {
        val epCode = "S%02dE%02d".format(nextSeason, nextEpisode)
        val subtitle = if (!nextEpisodeTitle.isNullOrBlank()) "$epCode · $nextEpisodeTitle" else epCode

        // 1. Vérifie d'abord si le pack déjà présent sur TorBox ou AllDebrid contient l'épisode suivant
        if (currentTorrentId != null) {
            val packHit = when (currentDebridProvider) {
                DebridProvider.TORBOX -> if (settings.torBoxApiKey.isNotBlank()) {
                    runCatching {
                        torBoxApi.resolveNextEpisodeInSamePack(
                            apiKey = settings.torBoxApiKey,
                            torrentId = currentTorrentId,
                            currentFileId = currentFileId,
                            nextSeason = nextSeason,
                            nextEpisode = nextEpisode
                        )
                    }.getOrNull()
                } else null
                DebridProvider.ALLDEBRID -> if (settings.allDebridApiKey.isNotBlank()) {
                    runCatching {
                        allDebridApi.resolveNextEpisodeInSamePack(
                            apiKey = settings.allDebridApiKey,
                            magnetId = currentTorrentId,
                            currentFileId = currentFileId,
                            nextSeason = nextSeason,
                            nextEpisode = nextEpisode
                        )
                    }.getOrNull()
                } else null
            }
            if (packHit != null) {
                return ResolvedPlayback(
                    streamUrl = packHit.third,
                    title = detail.item.title,
                    subtitle = subtitle,
                    torrentId = packHit.first,
                    fileId = packHit.second,
                    infoHash = currentInfoHash,
                    isFromCache = true,
                    debridProvider = currentDebridProvider,
                    source = currentSource
                )
            }
        }

        // 2. Sinon recherche les sources de l'épisode suivant et garde le même fournisseur / même team
        val searchRes = runCatching {
            searchSources(
                detail = detail,
                settings = settings,
                season = nextSeason,
                episode = nextEpisode,
                filterMode = StreamFilterMode.ALL_ELIGIBLE
            )
        }.getOrNull() ?: return null

        val pool = searchRes.rankedSources.ifEmpty { searchRes.allRawSources }
        val sameProviderBest = pickBestSameProviderSource(pool, currentSource) ?: return null

        return runCatching {
            resolvePlayback(
                source = sameProviderBest,
                title = detail.item.title,
                subtitle = subtitle,
                settings = settings,
                season = nextSeason,
                episode = nextEpisode
            )
        }.getOrNull()
    }

    companion object {
        fun computeNextEpisodeTarget(
            detail: MediaDetail?,
            currentSeason: Int?,
            currentEpisode: Int?
        ): NextEpisodeTarget? {
            if (detail == null || detail.item.mediaType == MediaType.MOVIE || currentSeason == null || currentEpisode == null) {
                return null
            }
            val seasons = detail.seasons.filter { it.seasonNumber > 0 && it.episodeCount > 0 }
            if (seasons.isEmpty()) return null

            val curSeasonObj = seasons.firstOrNull { it.seasonNumber == currentSeason }
            if (curSeasonObj != null && currentEpisode < curSeasonObj.episodeCount) {
                return NextEpisodeTarget(currentSeason, currentEpisode + 1)
            }

            val nextSeasonObj = seasons
                .filter { it.seasonNumber > currentSeason }
                .minByOrNull { it.seasonNumber }
            if (nextSeasonObj != null) {
                return NextEpisodeTarget(nextSeasonObj.seasonNumber, 1)
            }
            return null
        }

        private fun extractReleaseSignature(source: StreamSource): String? {
            val sample = (source.fileName ?: source.rawTitle.lineSequence().firstOrNull().orEmpty()).trim()
            val bracket = Regex("""^\[([^\]]{2,24})]""").find(sample)?.groupValues?.getOrNull(1)?.trim()?.lowercase()
            if (!bracket.isNullOrBlank()) return bracket
            return Regex("""-([A-Za-z0-9]{2,18})(?:\.[a-z0-9]{2,4})?$""").find(sample)?.groupValues?.getOrNull(1)?.lowercase()
        }

        fun pickBestSameProviderSource(
            candidates: List<StreamSource>,
            currentSource: StreamSource
        ): StreamSource? {
            val targetBadge = currentSource.providerBadge.trim().lowercase()
            val sameProvider = candidates.filter { c ->
                c.provider == currentSource.provider &&
                    (targetBadge.isBlank() || c.providerBadge.trim().lowercase() == targetBadge)
            }
            if (sameProvider.isEmpty()) return null

            val currentSig = extractReleaseSignature(currentSource)
            return sameProvider.maxByOrNull { cand ->
                var score = cand.score
                if (cand.isCached) score += 900
                val candSig = extractReleaseSignature(cand)
                if (currentSig != null && candSig != null && currentSig == candSig) score += 700
                if (cand.audio.isFrenchAudio == currentSource.audio.isFrenchAudio) score += 320
                if (cand.audio.variant == currentSource.audio.variant) score += 180
                if (cand.resolution == currentSource.resolution) score += 160
                if (cand.subtitles.hasFrench == currentSource.subtitles.hasFrench) score += 100
                score
            }
        }
    }
}
