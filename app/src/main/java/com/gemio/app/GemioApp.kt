package com.gemio.app

import android.app.Application
import com.gemio.app.core.database.GemioDatabase
import com.gemio.app.core.network.BandwidthMonitor
import com.gemio.app.core.network.NetworkModule
import com.gemio.app.core.security.SecureVault
import com.gemio.app.data.remote.AllDebridApi
import com.gemio.app.data.remote.AnimeMetadataClient
import com.gemio.app.data.remote.CatalogCategory
import com.gemio.app.data.remote.CatalogCurator
import com.gemio.app.data.remote.DynamicCatalogPayload
import com.gemio.app.data.remote.StremioAddonClient
import com.gemio.app.data.remote.TmdbApi
import com.gemio.app.data.remote.TorBoxApi
import com.gemio.app.data.remote.TraktApi
import com.gemio.app.data.repository.GemioDownloadManager
import com.gemio.app.data.repository.SettingsRepository
import com.gemio.app.domain.engine.SourceOrchestrator
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import okhttp3.OkHttpClient

class AppContainer(private val app: Application) {
    val okHttpClient: OkHttpClient = NetworkModule.createOkHttpClient()
    val streamingOkHttpClient: OkHttpClient = NetworkModule.createStreamingOkHttpClient()
    val secureVault: SecureVault = SecureVault(app)
    val database: GemioDatabase = GemioDatabase.create(app)
    val bandwidthMonitor: BandwidthMonitor = BandwidthMonitor(app)

    val animeMetadataClient: AnimeMetadataClient = AnimeMetadataClient(okHttpClient)
    val tmdbApi: TmdbApi = TmdbApi(okHttpClient, animeMetadataClient)
    val catalogCurator: CatalogCurator = CatalogCurator(tmdbApi)
    val discoveryHistory: com.gemio.app.data.repository.DiscoveryHistoryStore = com.gemio.app.data.repository.DiscoveryHistoryStore(app)
    val torBoxApi: TorBoxApi = TorBoxApi(okHttpClient)
    val allDebridApi: AllDebridApi = AllDebridApi(okHttpClient)
    val stremioAddonClient: StremioAddonClient = StremioAddonClient(okHttpClient, animeMetadataClient)
    val traktApi: TraktApi = TraktApi(okHttpClient)

    val settingsRepository: SettingsRepository = SettingsRepository(
        vault = secureVault,
        addonDao = database.stremioAddonDao()
    )

    val sourceOrchestrator: SourceOrchestrator = SourceOrchestrator(
        stremioAddonClient = stremioAddonClient,
        stremioAddonDao = database.stremioAddonDao(),
        torBoxApi = torBoxApi,
        allDebridApi = allDebridApi,
        bandwidthMonitor = bandwidthMonitor
    )

    val downloadManager: GemioDownloadManager = GemioDownloadManager(
        context = app,
        downloadDao = database.downloadDao()
    )

    data class DynamicCatalogCacheKey(
        val keySignature: Int,
        val category: CatalogCategory,
        val rotationOffset: Int,
        val tasteSignature: Int = 0
    )

    // Cache mémoire léger pour le catalogue dynamique rotatif (évite de recharger TMDB à chaque retour d'onglet)
    val cachedDynamicCatalogs: MutableMap<DynamicCatalogCacheKey, DynamicCatalogPayload> =
        java.util.concurrent.ConcurrentHashMap()

    @Volatile
    var cachedDiscoverShelves: List<Pair<String, List<com.gemio.app.domain.model.MediaItem>>> = emptyList()

    @Volatile
    var focusSearchOnOpen: Boolean = false

    data class PlaybackLaunchContext(
        val detail: com.gemio.app.domain.model.MediaDetail,
        val source: com.gemio.app.domain.model.StreamSource,
        val torrentId: Int?,
        val fileId: Int?,
        val infoHash: String?,
        val debridProvider: com.gemio.app.domain.model.DebridProvider
    )

    data class PendingEpisodeFallback(
        val tmdbId: Int,
        val season: Int,
        val episode: Int,
        val notice: String
    )

    @Volatile
    var activePlaybackContext: PlaybackLaunchContext? = null

    @Volatile
    var pendingEpisodeFallback: PendingEpisodeFallback? = null
}

class GemioApp : Application() {
    lateinit var container: AppContainer
        private set

    private val appScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    override fun onCreate() {
        super.onCreate()
        container = AppContainer(this)
        appScope.launch {
            container.settingsRepository.ensureDefaultAddons()
        }
    }
}
