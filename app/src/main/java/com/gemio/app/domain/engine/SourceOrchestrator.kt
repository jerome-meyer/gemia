package com.gemio.app.domain.engine

import com.gemio.app.core.database.StremioAddonDao
import com.gemio.app.core.network.BandwidthMonitor
import com.gemio.app.core.network.NetworkProfile
import com.gemio.app.data.remote.StremioAddonClient
import com.gemio.app.data.remote.TorBoxApi
import com.gemio.app.data.remote.TorznabClient
import com.gemio.app.domain.model.AppSettings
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
    val privateTrackersQueried: Boolean,
    val privateTrackersAvailable: Boolean,
    val usedAutomaticPrivateFallback: Boolean,
    val torrentioCount: Int = 0,
    val addonCount: Int = 0,
    val c411Count: Int = 0,
    val tr4kerCount: Int = 0
)

/**
 * Orchestre la recherche en cascade (Option B) :
 * 1) Torrentio (sans clé API) + Addons Stremio activés
 * 2) Vérification de cache instantané directement sur TorBox (checkcached)
 * 3) Fallback contrôlé vers les trackers privés (c411.org / tr4ker.net) UNIQUEMENT
 *    si nécessaire ou sur demande explicite, pour protéger le ratio.
 */
class SourceOrchestrator(
    private val stremioAddonClient: StremioAddonClient,
    private val stremioAddonDao: StremioAddonDao,
    private val torznabClient: TorznabClient,
    private val torBoxApi: TorBoxApi,
    private val bandwidthMonitor: BandwidthMonitor
) {

    suspend fun searchSources(
        detail: MediaDetail,
        settings: AppSettings,
        season: Int? = null,
        episode: Int? = null,
        includePrivateTrackersExplicitly: Boolean = false,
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

        // 2. Vérification du cache TorBox sur les sources publiques
        val publicWithCache = markTorBoxCache(publicStreams, settings.torBoxApiKey)

        // Vérifie si Torrentio/Addons ont déjà au moins une source VF/VFF/MULTI en cache TorBox
        val hasCachedPublicFrenchAudio = publicWithCache.any {
            it.audio.isFrenchAudio && it.isCachedOnTorBox
        }

        // 3. Décision de cascade anti-ratio pour les trackers privés
        val privateAvailable = settings.hasAnyPrivateTrackerConfigured
        val shouldQueryPrivate = privateAvailable && (
            includePrivateTrackersExplicitly ||
                !settings.privateTrackersFallbackOnly ||
                !hasCachedPublicFrenchAudio
            )

        val privateWithCache = if (shouldQueryPrivate) {
            val privateRaw = queryPrivateTrackers(detail, settings, season, episode)
            markTorBoxCache(privateRaw, settings.torBoxApiKey)
        } else {
            emptyList()
        }

        val combinedRaw = publicWithCache + privateWithCache
        val ranked = StreamRanker.rankAndFilter(
            rawSources = combinedRaw,
            runtimeMinutes = detail.runtimeMinutes,
            networkProfile = networkProfile,
            settings = settings,
            filterMode = filterMode,
            selectedProviders = selectedProviders
        )

        SourceSearchResult(
            allRawSources = combinedRaw,
            rankedSources = ranked,
            networkProfile = networkProfile,
            privateTrackersQueried = shouldQueryPrivate,
            privateTrackersAvailable = privateAvailable,
            usedAutomaticPrivateFallback = shouldQueryPrivate && !includePrivateTrackersExplicitly && settings.privateTrackersFallbackOnly,
            torrentioCount = combinedRaw.count { it.provider == SourceProvider.TORRENTIO },
            addonCount = combinedRaw.count { it.provider == SourceProvider.STREMIO_ADDON },
            c411Count = combinedRaw.count { it.provider == SourceProvider.C411_PRIVATE },
            tr4kerCount = combinedRaw.count { it.provider == SourceProvider.TR4KER_PRIVATE }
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
     * Résout un StreamSource en lien HTTPS CDN TorBox frais prêt pour la lecture ou le téléchargement.
     * Utilise seed=2 pour les trackers privés afin de respecter le ratio.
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
                source = source
            )
        }

        val apiKey = settings.torBoxApiKey
        if (apiKey.isBlank()) {
            error("Configurez votre clé API TorBox dans les Paramètres pour lancer la lecture.")
        }

        val seedMode = if (source.provider.isPrivateTracker) 2 else 1

        // Si le hash est déjà présent dans la liste TorBox de l'utilisateur, on le réutilise directement
        val existing = source.infoHash?.let { hash ->
            runCatching { torBoxApi.getMyTorrents(apiKey) }.getOrDefault(emptyList())
                .firstOrNull { it.hash.equals(hash, ignoreCase = true) && it.files.isNotEmpty() }
        }

        val torrentId = if (existing != null) {
            existing.id
        } else if (source.provider.isPrivateTracker && !source.torrentFileUrl.isNullOrBlank() && !source.isCachedOnTorBox) {
            // Tracker privé non caché : téléchargement du .torrent avec passkey puis envoi à TorBox (seed=2)
            val trackerApiKey = when (source.provider) {
                SourceProvider.C411_PRIVATE -> settings.c411ApiKey
                SourceProvider.TR4KER_PRIVATE -> settings.tr4kerApiKey
                else -> null
            }
            val torrentBytes = torznabClient.downloadTorrentBytes(source.torrentFileUrl, trackerApiKey)
            torBoxApi.createTorrentFromBytes(
                apiKey = apiKey,
                torrentBytes = torrentBytes,
                fileName = "${source.fileName ?: "release"}.torrent",
                seedMode = 2
            )
        } else {
            val magnet = source.magnetUrl
                ?: source.infoHash?.let { "magnet:?xt=urn:btih:$it" }
                ?: error("Source invalide : aucun hash ou magnet disponible.")
            torBoxApi.createTorrentFromMagnet(
                apiKey = apiKey,
                magnet = magnet,
                seedMode = seedMode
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
            source = source
        )
    }

    private suspend fun queryPrivateTrackers(
        detail: MediaDetail,
        settings: AppSettings,
        season: Int?,
        episode: Int?
    ): List<StreamSource> = coroutineScope {
        val jobs = buildList {
            if (settings.c411Enabled && settings.c411ApiKey.isNotBlank()) {
                add(async {
                    torznabClient.search(
                        baseUrl = settings.c411BaseUrl,
                        apiKey = settings.c411ApiKey,
                        provider = SourceProvider.C411_PRIVATE,
                        title = detail.item.title,
                        originalTitle = detail.item.originalTitle,
                        tmdbId = detail.item.id,
                        imdbId = detail.imdbId,
                        mediaType = detail.item.mediaType,
                        season = season,
                        episode = episode
                    )
                })
            }
            if (settings.tr4kerEnabled && settings.tr4kerApiKey.isNotBlank()) {
                add(async {
                    torznabClient.search(
                        baseUrl = settings.tr4kerBaseUrl,
                        apiKey = settings.tr4kerApiKey,
                        provider = SourceProvider.TR4KER_PRIVATE,
                        title = detail.item.title,
                        originalTitle = detail.item.originalTitle,
                        tmdbId = detail.item.id,
                        imdbId = detail.imdbId,
                        mediaType = detail.item.mediaType,
                        season = season,
                        episode = episode
                    )
                })
            }
        }
        jobs.awaitAll().flatten()
    }

    private suspend fun markTorBoxCache(
        sources: List<StreamSource>,
        torBoxApiKey: String
    ): List<StreamSource> {
        if (torBoxApiKey.isBlank() || sources.isEmpty()) return sources
        val hashes = sources.mapNotNull { it.infoHash }.distinct()
        if (hashes.isEmpty()) return sources
        val cachedHashes = torBoxApi.checkCached(torBoxApiKey, hashes)
        return sources.map { src ->
            val cached = src.infoHash != null && src.infoHash.lowercase() in cachedHashes
            src.copy(isCachedOnTorBox = cached)
        }
    }
}
