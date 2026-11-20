package com.gemio.app

import android.app.Application
import com.gemio.app.core.database.GemioDatabase
import com.gemio.app.core.network.BandwidthMonitor
import com.gemio.app.core.network.NetworkModule
import com.gemio.app.core.security.SecureVault
import com.gemio.app.data.remote.StremioAddonClient
import com.gemio.app.data.remote.TmdbApi
import com.gemio.app.data.remote.TorBoxApi
import com.gemio.app.data.remote.TorznabClient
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

    val tmdbApi: TmdbApi = TmdbApi(okHttpClient)
    val torBoxApi: TorBoxApi = TorBoxApi(okHttpClient)
    val stremioAddonClient: StremioAddonClient = StremioAddonClient(okHttpClient)
    val torznabClient: TorznabClient = TorznabClient(okHttpClient)
    val traktApi: TraktApi = TraktApi(okHttpClient)

    val settingsRepository: SettingsRepository = SettingsRepository(
        vault = secureVault,
        addonDao = database.stremioAddonDao()
    )

    val sourceOrchestrator: SourceOrchestrator = SourceOrchestrator(
        stremioAddonClient = stremioAddonClient,
        stremioAddonDao = database.stremioAddonDao(),
        torznabClient = torznabClient,
        torBoxApi = torBoxApi,
        bandwidthMonitor = bandwidthMonitor
    )

    val downloadManager: GemioDownloadManager = GemioDownloadManager(
        context = app,
        downloadDao = database.downloadDao()
    )

    // Cache mémoire léger pour les bandes de découverte (évite de recharger TMDB à chaque retour sur Recherche)
    @Volatile
    var cachedDiscoverShelves: List<Pair<String, List<com.gemio.app.domain.model.MediaItem>>> = emptyList()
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
