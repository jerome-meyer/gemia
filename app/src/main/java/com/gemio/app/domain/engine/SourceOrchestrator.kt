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
}
