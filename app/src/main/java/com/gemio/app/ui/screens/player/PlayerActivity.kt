package com.gemio.app.ui.screens.player

import android.content.Context
import android.content.Intent
import android.content.pm.ActivityInfo
import android.content.res.Configuration
import android.media.audiofx.LoudnessEnhancer
import android.os.Bundle
import android.view.KeyEvent
import android.view.WindowManager
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.annotation.OptIn
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.Audiotrack
import androidx.compose.material.icons.rounded.Build
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.ErrorOutline
import androidx.compose.material.icons.rounded.Forward10
import androidx.compose.material.icons.rounded.GraphicEq
import androidx.compose.material.icons.rounded.Pause
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Replay10
import androidx.compose.material.icons.rounded.SkipNext
import androidx.compose.material.icons.rounded.Subtitles
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.lifecycle.lifecycleScope
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.TrackSelectionOverride
import androidx.media3.common.Tracks
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.DefaultDataSource
import androidx.media3.datasource.okhttp.OkHttpDataSource
import androidx.media3.exoplayer.DefaultRenderersFactory
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.ui.PlayerView
import com.gemio.app.AppContainer
import com.gemio.app.GemioApp
import com.gemio.app.core.database.WatchProgressEntity
import com.gemio.app.domain.engine.SourceOrchestrator
import com.gemio.app.domain.model.MediaType
import com.gemio.app.ui.theme.ContentSurfaceCard
import com.gemio.app.ui.theme.FluidGlassSheet
import com.gemio.app.ui.theme.GemioColors
import com.gemio.app.ui.theme.GemioTheme
import com.gemio.app.ui.theme.GlassVariant
import com.gemio.app.ui.theme.LiquidGlassButton
import com.gemio.app.ui.theme.LiquidGlassCard
import com.gemio.app.ui.theme.LiquidGlassOrb
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

class PlayerActivity : ComponentActivity() {

    companion object {
        private const val EXTRA_URL = "extra_url"
        private const val EXTRA_TITLE = "extra_title"
        private const val EXTRA_SUBTITLE = "extra_subtitle"
        private const val EXTRA_TMDB_ID = "extra_tmdb_id"
        private const val EXTRA_IMDB_ID = "extra_imdb_id"
        private const val EXTRA_MEDIA_TYPE = "extra_media_type"
        private const val EXTRA_POSTER = "extra_poster"
        private const val EXTRA_BACKDROP = "extra_backdrop"
        private const val EXTRA_SEASON = "extra_season"
        private const val EXTRA_EPISODE = "extra_episode"
        private const val EXTRA_TRAKT_SEASON = "extra_trakt_season"
        private const val EXTRA_TRAKT_EPISODE = "extra_trakt_episode"
        private const val EXTRA_START_POS = "extra_start_pos"
        private const val EXTRA_HASH = "extra_hash"
        private const val EXTRA_FILE_ID = "extra_file_id"

        fun createIntent(
            context: Context,
            streamUrl: String,
            title: String,
            subtitle: String? = null,
            tmdbId: Int = 0,
            imdbId: String? = null,
            mediaType: MediaType = MediaType.MOVIE,
            posterPath: String? = null,
            backdropPath: String? = null,
            season: Int? = null,
            episode: Int? = null,
            traktSeason: Int? = season,
            traktEpisode: Int? = episode,
            startPositionMs: Long = 0L,
            infoHash: String? = null,
            fileId: Int? = null
        ): Intent = Intent(context, PlayerActivity::class.java).apply {
            putExtra(EXTRA_URL, streamUrl)
            putExtra(EXTRA_TITLE, title)
            putExtra(EXTRA_SUBTITLE, subtitle)
            putExtra(EXTRA_TMDB_ID, tmdbId)
            putExtra(EXTRA_IMDB_ID, imdbId)
            putExtra(EXTRA_MEDIA_TYPE, mediaType.name)
            putExtra(EXTRA_POSTER, posterPath)
            putExtra(EXTRA_BACKDROP, backdropPath)
            if (season != null) putExtra(EXTRA_SEASON, season)
            if (episode != null) putExtra(EXTRA_EPISODE, episode)
            if (traktSeason != null) putExtra(EXTRA_TRAKT_SEASON, traktSeason)
            if (traktEpisode != null) putExtra(EXTRA_TRAKT_EPISODE, traktEpisode)
            putExtra(EXTRA_START_POS, startPositionMs)
            putExtra(EXTRA_HASH, infoHash)
            if (fileId != null) putExtra(EXTRA_FILE_ID, fileId)
        }
    }

    private var exoPlayer: ExoPlayer? = null
    private var loudnessEnhancer: LoudnessEnhancer? = null
    private var voiceBoostActive: Boolean = false
    private var showControlsTrigger: (() -> Unit)? = null

    @OptIn(UnstableApi::class)
    private fun applyVoiceBoost(sessionId: Int, enabled: Boolean) {
        voiceBoostActive = enabled
        runCatching {
            loudnessEnhancer?.release()
            loudnessEnhancer = null
            if (enabled && sessionId != C.AUDIO_SESSION_ID_UNSET && sessionId != 0) {
                loudnessEnhancer = LoudnessEnhancer(sessionId).apply {
                    setTargetGain(750)
                    setEnabled(true)
                }
            }
        }
    }

    @OptIn(UnstableApi::class)
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val isTv = (resources.configuration.uiMode and Configuration.UI_MODE_TYPE_MASK) == Configuration.UI_MODE_TYPE_TELEVISION
        if (!isTv) {
            requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
        }
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        hideSystemBars()

        val initialStreamUrl = intent.getStringExtra(EXTRA_URL).orEmpty()
        val title = intent.getStringExtra(EXTRA_TITLE) ?: "Lecture Gemio"
        val initialSubtitle = intent.getStringExtra(EXTRA_SUBTITLE)
        val tmdbId = intent.getIntExtra(EXTRA_TMDB_ID, 0)
        val imdbId = intent.getStringExtra(EXTRA_IMDB_ID)
        val mediaType = MediaType.fromKey(intent.getStringExtra(EXTRA_MEDIA_TYPE) ?: MediaType.MOVIE.name)
        val posterPath = intent.getStringExtra(EXTRA_POSTER)
        val backdropPath = intent.getStringExtra(EXTRA_BACKDROP)
        val initialSeason = if (intent.hasExtra(EXTRA_SEASON)) intent.getIntExtra(EXTRA_SEASON, 1) else null
        val initialEpisode = if (intent.hasExtra(EXTRA_EPISODE)) intent.getIntExtra(EXTRA_EPISODE, 1) else null
        val initialTraktSeason = if (intent.hasExtra(EXTRA_TRAKT_SEASON)) intent.getIntExtra(EXTRA_TRAKT_SEASON, initialSeason ?: 1) else initialSeason
        val initialTraktEpisode = if (intent.hasExtra(EXTRA_TRAKT_EPISODE)) intent.getIntExtra(EXTRA_TRAKT_EPISODE, initialEpisode ?: 1) else initialEpisode
        val startPositionMs = intent.getLongExtra(EXTRA_START_POS, 0L)
        val initialInfoHash = intent.getStringExtra(EXTRA_HASH)
        val initialFileId = if (intent.hasExtra(EXTRA_FILE_ID)) intent.getIntExtra(EXTRA_FILE_ID, -1) else null

        val container = (application as GemioApp).container
        val launchCtx = container.activePlaybackContext?.takeIf { it.detail.item.id == tmdbId }

        val activeStreamUrlState = mutableStateOf(initialStreamUrl)
        val activeSubtitleState = mutableStateOf(initialSubtitle)
        val activeSeasonState = mutableStateOf(initialSeason)
        val activeEpisodeState = mutableStateOf(initialEpisode)
        val activeTraktSeasonState = mutableStateOf(initialTraktSeason)
        val activeTraktEpisodeState = mutableStateOf(initialTraktEpisode)
        val activeInfoHashState = mutableStateOf(initialInfoHash ?: launchCtx?.infoHash)
        val activeFileIdState = mutableStateOf(initialFileId ?: launchCtx?.fileId)
        val activeTorrentIdState = mutableStateOf(launchCtx?.torrentId)
        val activeSourceState = mutableStateOf(launchCtx?.source)
        val activeDebridProviderState = mutableStateOf(launchCtx?.debridProvider)
        val resolvingNextState = mutableStateOf(false)

        // Media3 + Jellyfin FFmpeg decoders (EXTENSION_RENDERER_MODE_PREFER pour AC3/EAC3/DTS/TrueHD/FLAC)
        val renderersFactory = DefaultRenderersFactory(this)
            .setExtensionRendererMode(DefaultRenderersFactory.EXTENSION_RENDERER_MODE_PREFER)
        val httpFactory = OkHttpDataSource.Factory(container.streamingOkHttpClient)
        val dataSourceFactory = DefaultDataSource.Factory(this, httpFactory)

        val player = ExoPlayer.Builder(this, renderersFactory)
            .setMediaSourceFactory(DefaultMediaSourceFactory(dataSourceFactory))
            .build()
            .apply {
                val trackParams = trackSelectionParameters.buildUpon()
                    .setPreferredAudioLanguages("fre", "fra", "fr", "eng", "en", "jpn", "ja")
                    .setPreferredTextLanguages("fre", "fra", "fr", "eng", "en")
                    .build()
                trackSelectionParameters = trackParams
                addListener(object : Player.Listener {
                    override fun onAudioSessionIdChanged(audioSessionId: Int) {
                        if (voiceBoostActive) {
                            applyVoiceBoost(audioSessionId, true)
                        }
                    }
                })
                if (startPositionMs > 5_000L) {
                    var resumeChecked = false
                    addListener(object : Player.Listener {
                        override fun onPlaybackStateChanged(playbackState: Int) {
                            if (playbackState == Player.STATE_READY && !resumeChecked) {
                                resumeChecked = true
                                val d = this@apply.duration
                                if (d > 0L && startPositionMs >= (d * 0.95).toLong()) {
                                    this@apply.seekTo(0L)
                                }
                            }
                        }
                    })
                }
                setMediaItem(MediaItem.fromUri(initialStreamUrl))
                prepare()
                if (startPositionMs > 5_000L) {
                    seekTo(startPositionMs)
                }
                playWhenReady = true
            }
        exoPlayer = player

        fun saveProgress(scrobbleAction: String? = null) {
            if (tmdbId <= 0) return
            val pos = player.currentPosition.coerceAtLeast(0L)
            val dur = player.duration.coerceAtLeast(0L)
            val curSeason = activeSeasonState.value
            val curEpisode = activeEpisodeState.value
            val curTraktSeason = activeTraktSeasonState.value
            val curTraktEpisode = activeTraktEpisodeState.value
            val curSubtitle = activeSubtitleState.value
            val curInfoHash = activeInfoHashState.value
            val curFileId = activeFileIdState.value
            val key = if (mediaType == MediaType.MOVIE) {
                "movie:$tmdbId"
            } else {
                "tv:$tmdbId:${curSeason ?: 1}:${curEpisode ?: 1}"
            }
            lifecycleScope.launch(Dispatchers.IO) {
                container.database.watchProgressDao().upsert(
                    WatchProgressEntity(
                        key = key,
                        tmdbId = tmdbId,
                        imdbId = imdbId,
                        mediaType = mediaType.name,
                        title = title,
                        subtitle = curSubtitle,
                        posterPath = posterPath,
                        backdropPath = backdropPath,
                        season = curSeason,
                        episode = curEpisode,
                        positionMs = pos,
                        durationMs = dur,
                        lastInfoHash = curInfoHash,
                        lastFileId = curFileId,
                        updatedAt = System.currentTimeMillis()
                    )
                )
                if (scrobbleAction != null && dur > 0L) {
                    val settings = container.settingsRepository.getCurrentSettings()
                    if (settings.isTraktConnected) {
                        val pct = ((pos.toFloat() / dur.toFloat()) * 100f).coerceIn(0f, 100f)
                        var activeToken = settings.traktAccessToken
                        val nowMs = System.currentTimeMillis()
                        val isExpiredSoon = settings.traktExpiresAt in 1L..(nowMs + 60_000L)

                        suspend fun tryRefreshToken(): String? {
                            if (settings.traktRefreshToken.isBlank() || settings.traktClientSecret.isBlank()) return null
                            val refreshed = container.traktApi.refreshAccessToken(
                                clientId = settings.traktClientId,
                                clientSecret = settings.traktClientSecret,
                                refreshToken = settings.traktRefreshToken
                            ).getOrNull() ?: return null
                            container.settingsRepository.saveTraktTokens(
                                accessToken = refreshed.accessToken,
                                refreshToken = refreshed.refreshToken,
                                expiresAt = (refreshed.createdAt + refreshed.expiresIn) * 1000L,
                                username = settings.traktUsername
                            )
                            return refreshed.accessToken
                        }

                        if (isExpiredSoon) {
                            tryRefreshToken()?.let { activeToken = it }
                        }

                        val status = container.traktApi.scrobble(
                            clientId = settings.traktClientId,
                            accessToken = activeToken,
                            action = scrobbleAction,
                            mediaType = mediaType,
                            tmdbId = tmdbId,
                            season = curTraktSeason,
                            episode = curTraktEpisode,
                            progressPercent = pct
                        )
                        if (status == 401 && !isExpiredSoon) {
                            tryRefreshToken()?.let { freshToken ->
                                container.traktApi.scrobble(
                                    clientId = settings.traktClientId,
                                    accessToken = freshToken,
                                    action = scrobbleAction,
                                    mediaType = mediaType,
                                    tmdbId = tmdbId,
                                    season = curTraktSeason,
                                    episode = curTraktEpisode,
                                    progressPercent = pct
                                )
                            }
                        }
                    }
                }
            }
        }

        fun playNextEpisodeWithSameProvider() {
            val curDetail = launchCtx?.detail ?: return
            val curSource = activeSourceState.value ?: return
            val curDebrid = activeDebridProviderState.value ?: return
            val nextTarget = SourceOrchestrator.computeNextEpisodeTarget(
                detail = curDetail,
                currentSeason = activeSeasonState.value,
                currentEpisode = activeEpisodeState.value
            ) ?: return
            if (resolvingNextState.value) return

            saveProgress("stop")
            resolvingNextState.value = true

            lifecycleScope.launch {
                val settings = container.settingsRepository.getCurrentSettings()
                val nextEpMeta = runCatching {
                    if (settings.tmdbApiKey.isNotBlank()) {
                        container.tmdbApi.getSeasonEpisodes(settings.tmdbApiKey, tmdbId, nextTarget.season)
                            .firstOrNull { it.episodeNumber == nextTarget.episode }
                    } else null
                }.getOrNull()

                val resolvedNext = container.sourceOrchestrator.resolveNextEpisodeSameProvider(
                    detail = curDetail,
                    currentSource = curSource,
                    currentTorrentId = activeTorrentIdState.value,
                    currentFileId = activeFileIdState.value,
                    currentInfoHash = activeInfoHashState.value,
                    currentDebridProvider = curDebrid,
                    nextSeason = nextTarget.season,
                    nextEpisode = nextTarget.episode,
                    nextEpisodeTitle = nextEpMeta?.name,
                    settings = settings
                )

                resolvingNextState.value = false

                if (resolvedNext != null) {
                    activeStreamUrlState.value = resolvedNext.streamUrl
                    activeSubtitleState.value = resolvedNext.subtitle
                    activeSeasonState.value = nextTarget.season
                    activeEpisodeState.value = nextTarget.episode
                    activeTraktSeasonState.value = nextEpMeta?.tmdbSeasonNumber ?: nextTarget.season
                    activeTraktEpisodeState.value = nextEpMeta?.tmdbEpisodeNumber ?: nextTarget.episode
                    activeInfoHashState.value = resolvedNext.infoHash
                    activeFileIdState.value = resolvedNext.fileId
                    activeTorrentIdState.value = resolvedNext.torrentId
                    activeSourceState.value = resolvedNext.source
                    activeDebridProviderState.value = resolvedNext.debridProvider

                    player.setMediaItem(MediaItem.fromUri(resolvedNext.streamUrl))
                    player.prepare()
                    player.seekTo(0L)
                    player.playWhenReady = true
                } else {
                    container.pendingEpisodeFallback = AppContainer.PendingEpisodeFallback(
                        tmdbId = tmdbId,
                        season = nextTarget.season,
                        episode = nextTarget.episode,
                        notice = "Aucune source trouvée chez ${curSource.providerBadge} pour ${nextTarget.code} — choisissez votre source ci-dessous."
                    )
                    finish()
                }
            }
        }

        val voiceBoostState = mutableStateOf(false)

        setContent {
            GemioTheme {
                val curStreamUrl by activeStreamUrlState
                val curSubtitle by activeSubtitleState
                val curSeason by activeSeasonState
                val curEpisode by activeEpisodeState
                val isResolvingNext by resolvingNextState
                val isVoiceBoost by voiceBoostState
                val nextTarget = remember(launchCtx?.detail, curSeason, curEpisode) {
                    SourceOrchestrator.computeNextEpisodeTarget(launchCtx?.detail, curSeason, curEpisode)
                }

                GemioPlayerScreen(
                    player = player,
                    streamUrl = curStreamUrl,
                    title = title,
                    subtitle = curSubtitle,
                    nextEpisodeLabel = nextTarget?.code,
                    resolvingNextEpisode = isResolvingNext,
                    voiceBoostEnabled = isVoiceBoost,
                    onToggleVoiceBoost = {
                        val next = !voiceBoostState.value
                        voiceBoostState.value = next
                        applyVoiceBoost(player.audioSessionId, next)
                    },
                    onPlayNextEpisode = if (nextTarget != null && launchCtx != null) {
                        { playNextEpisodeWithSameProvider() }
                    } else null,
                    onRegisterShowControls = { showControlsTrigger = it },
                    onPersistProgress = { action -> saveProgress(action) },
                    onBack = {
                        saveProgress("stop")
                        finish()
                    }
                )
            }
        }
    }

    override fun onKeyDown(keyCode: Int, event: KeyEvent?): Boolean {
        val player = exoPlayer
        if (player != null) {
            when (keyCode) {
                KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE, KeyEvent.KEYCODE_HEADSETHOOK -> {
                    if (player.isPlaying) player.pause() else player.play()
                    showControlsTrigger?.invoke()
                    return true
                }
                KeyEvent.KEYCODE_MEDIA_PLAY -> {
                    player.play()
                    showControlsTrigger?.invoke()
                    return true
                }
                KeyEvent.KEYCODE_MEDIA_PAUSE -> {
                    player.pause()
                    showControlsTrigger?.invoke()
                    return true
                }
                KeyEvent.KEYCODE_MEDIA_FAST_FORWARD -> {
                    val max = player.duration.takeIf { it > 0L } ?: Long.MAX_VALUE
                    player.seekTo((player.currentPosition + 10_000L).coerceAtMost(max))
                    showControlsTrigger?.invoke()
                    return true
                }
                KeyEvent.KEYCODE_MEDIA_REWIND -> {
                    player.seekTo((player.currentPosition - 10_000L).coerceAtLeast(0L))
                    showControlsTrigger?.invoke()
                    return true
                }
                KeyEvent.KEYCODE_DPAD_CENTER,
                KeyEvent.KEYCODE_DPAD_RIGHT,
                KeyEvent.KEYCODE_DPAD_LEFT,
                KeyEvent.KEYCODE_DPAD_UP,
                KeyEvent.KEYCODE_DPAD_DOWN -> {
                    showControlsTrigger?.invoke()
                }
            }
        }
        return super.onKeyDown(keyCode, event)
    }

    override fun onPause() {
        super.onPause()
        exoPlayer?.pause()
    }

    override fun onDestroy() {
        showControlsTrigger = null
        runCatching { loudnessEnhancer?.release() }
        loudnessEnhancer = null
        exoPlayer?.release()
        exoPlayer = null
        super.onDestroy()
    }

    private fun hideSystemBars() {
        WindowCompat.setDecorFitsSystemWindows(window, false)
        val controller = WindowCompat.getInsetsController(window, window.decorView)
        controller.systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        controller.hide(WindowInsetsCompat.Type.systemBars())
    }
}

@Composable
private fun GemioPlayerScreen(
    player: ExoPlayer,
    streamUrl: String,
    title: String,
    subtitle: String?,
    nextEpisodeLabel: String?,
    resolvingNextEpisode: Boolean,
    voiceBoostEnabled: Boolean,
    onToggleVoiceBoost: () -> Unit,
    onPlayNextEpisode: (() -> Unit)?,
    onRegisterShowControls: (() -> Unit) -> Unit,
    onPersistProgress: (String?) -> Unit,
    onBack: () -> Unit
) {
    var isPlaying by remember { mutableStateOf(player.isPlaying) }
    var isBuffering by remember { mutableStateOf(true) }
    var positionMs by remember { mutableLongStateOf(0L) }
    var scrubPositionMs by remember { mutableStateOf<Long?>(null) }
    var durationMs by remember { mutableLongStateOf(0L) }
    var controlsVisible by remember { mutableStateOf(true) }
    var errorMessage by remember { mutableStateOf<String?>(null) }
    var showFallbackDialog by remember { mutableStateOf(false) }
    var showTracksDialog by remember { mutableStateOf(false) }
    var currentTracks by remember { mutableStateOf<Tracks>(Tracks.EMPTY) }
    var lastInteraction by remember { mutableLongStateOf(System.currentTimeMillis()) }
    var playbackEnded by remember { mutableStateOf(false) }

    LaunchedEffect(streamUrl) {
        errorMessage = null
        playbackEnded = false
    }

    fun touchControls() {
        controlsVisible = true
        lastInteraction = System.currentTimeMillis()
    }

    LaunchedEffect(Unit) {
        onRegisterShowControls { touchControls() }
    }

    DisposableEffect(player) {
        val listener = object : Player.Listener {
            override fun onIsPlayingChanged(playing: Boolean) {
                isPlaying = playing
                onPersistProgress(if (playing) "start" else "pause")
            }

            override fun onPlaybackStateChanged(playbackState: Int) {
                isBuffering = playbackState == Player.STATE_BUFFERING
                if (playbackState == Player.STATE_READY) {
                    durationMs = player.duration.coerceAtLeast(0L)
                    errorMessage = null
                } else if (playbackState == Player.STATE_ENDED) {
                    playbackEnded = true
                    onPersistProgress("stop")
                }
            }

            override fun onTracksChanged(tracks: Tracks) {
                currentTracks = tracks
            }

            override fun onPlayerError(error: PlaybackException) {
                errorMessage = error.localizedMessage ?: "Erreur de décodage (${error.errorCodeName})"
                controlsVisible = true
            }
        }
        player.addListener(listener)
        onDispose { player.removeListener(listener) }
    }

    // Mise à jour position + auto-masquage HUD + sauvegarde périodique
    LaunchedEffect(player) {
        var tick = 0
        while (true) {
            positionMs = player.currentPosition.coerceAtLeast(0L)
            durationMs = player.duration.coerceAtLeast(0L)
            if (controlsVisible && isPlaying && !showFallbackDialog && !showTracksDialog && errorMessage == null) {
                if (System.currentTimeMillis() - lastInteraction > 4200L) {
                    controlsVisible = false
                }
            }
            tick++
            if (tick % 10 == 0 && isPlaying) {
                onPersistProgress(null)
            }
            delay(500)
        }
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(Color.Black)
            .clickable(
                interactionSource = remember { MutableInteractionSource() },
                indication = null
            ) {
                if (controlsVisible) controlsVisible = false else touchControls()
            }
    ) {
        AndroidView(
            factory = { ctx ->
                PlayerView(ctx).apply {
                    this.player = player
                    useController = false
                    keepScreenOn = true
                }
            },
            modifier = Modifier.fillMaxSize()
        )

        if (isBuffering && errorMessage == null) {
            CircularProgressIndicator(
                color = GemioColors.CyanGlow,
                modifier = Modifier.align(Alignment.Center)
            )
        }

        // Panneau d'erreur avec bouton direct "Ça ne marche pas ? Essayer une autre application"
        if (errorMessage != null) {
            LiquidGlassCard(
                tintColor = GemioColors.GlassElevated,
                accentBorderColor = GemioColors.RoseDanger,
                modifier = Modifier
                    .align(Alignment.Center)
                    .fillMaxWidth(0.76f)
            ) {
                Column(
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Icon(
                        Icons.Rounded.ErrorOutline,
                        contentDescription = null,
                        tint = GemioColors.RoseDanger,
                        modifier = Modifier.size(38.dp)
                    )
                    Text(
                        text = "Impossible de lire ce flux dans le lecteur intégré",
                        color = GemioColors.TextPrimary,
                        fontWeight = FontWeight.Bold,
                        fontSize = 16.sp
                    )
                    Text(
                        text = errorMessage.orEmpty(),
                        color = GemioColors.TextSecondary,
                        fontSize = 12.sp
                    )
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        LiquidGlassButton(
                            onClick = { showFallbackDialog = true },
                            primary = true
                        ) {
                            Icon(Icons.Rounded.Build, contentDescription = null, tint = GemioColors.DeepVoid)
                            Text(
                                "Ça ne marche pas ? Essayer une autre app",
                                color = GemioColors.DeepVoid,
                                fontWeight = FontWeight.Bold
                            )
                        }
                        LiquidGlassButton(onClick = onBack) {
                            Text("Retour", color = GemioColors.TextPrimary)
                        }
                    }
                }
            }
        }

        // Bouton flottant style Netflix en fin d'épisode (visible même quand le HUD est masqué)
        val isNearEnd = playbackEnded || (durationMs > 120_000L && (durationMs - positionMs <= 65_000L || positionMs.toFloat() / durationMs.toFloat() >= 0.92f))
        if (isNearEnd && nextEpisodeLabel != null && onPlayNextEpisode != null && errorMessage == null && !controlsVisible) {
            LiquidGlassButton(
                onClick = { if (!resolvingNextEpisode) onPlayNextEpisode() },
                primary = true,
                accentColor = Color.White,
                contentPadding = PaddingValues(horizontal = 18.dp, vertical = 12.dp),
                modifier = Modifier
                    .align(Alignment.BottomEnd)
                    .padding(end = 28.dp, bottom = 28.dp)
            ) {
                if (resolvingNextEpisode) {
                    CircularProgressIndicator(
                        color = Color.Black,
                        strokeWidth = 2.dp,
                        modifier = Modifier.size(18.dp)
                    )
                } else {
                    Icon(Icons.Rounded.SkipNext, contentDescription = null, tint = Color.Black, modifier = Modifier.size(20.dp))
                }
                Text(
                    text = if (resolvingNextEpisode) "Recherche même fournisseur…" else "Épisode suivant · $nextEpisodeLabel",
                    color = Color.Black,
                    fontSize = 14.sp,
                    fontWeight = FontWeight.ExtraBold
                )
            }
        }

        // HUD Liquid Glass
        AnimatedVisibility(
            visible = controlsVisible && errorMessage == null,
            enter = fadeIn(),
            exit = fadeOut(),
            modifier = Modifier.fillMaxSize()
        ) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(
                        Brush.verticalGradient(
                            listOf(Color(0x99000000), Color(0x1E000000), Color(0xB8000000))
                        )
                    )
                    .padding(horizontal = 24.dp, vertical = 18.dp)
            ) {
                // Barre supérieure : Retour, Titre, Pistes Audio/ST, et "Ça ne marche pas ?"
                Row(
                    modifier = Modifier
                        .align(Alignment.TopCenter)
                        .fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    LiquidGlassOrb(
                        onClick = onBack,
                        size = 46.dp,
                        variant = GlassVariant.CLEAR
                    ) {
                        Icon(Icons.AutoMirrored.Rounded.ArrowBack, contentDescription = "Retour", tint = Color.White)
                    }
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = title,
                            color = Color.White,
                            fontWeight = FontWeight.Bold,
                            fontSize = 17.sp,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                        if (!subtitle.isNullOrBlank()) {
                            Text(
                                text = subtitle,
                                color = GemioColors.TextSecondary,
                                fontSize = 12.sp,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis
                            )
                        }
                    }
                    if (nextEpisodeLabel != null && onPlayNextEpisode != null) {
                        LiquidGlassButton(
                            onClick = {
                                if (!resolvingNextEpisode) {
                                    touchControls()
                                    onPlayNextEpisode()
                                }
                            },
                            primary = true,
                            accentColor = Color.White,
                            contentPadding = PaddingValues(horizontal = 14.dp, vertical = 10.dp)
                        ) {
                            if (resolvingNextEpisode) {
                                CircularProgressIndicator(
                                    color = Color.Black,
                                    strokeWidth = 2.dp,
                                    modifier = Modifier.size(16.dp)
                                )
                            } else {
                                Icon(Icons.Rounded.SkipNext, contentDescription = "Épisode suivant", tint = Color.Black, modifier = Modifier.size(18.dp))
                            }
                            Text(
                                text = if (resolvingNextEpisode) "Chargement…" else "Ép. suivant · $nextEpisodeLabel",
                                color = Color.Black,
                                fontSize = 13.sp,
                                fontWeight = FontWeight.ExtraBold
                            )
                        }
                    }
                    LiquidGlassButton(
                        onClick = {
                            touchControls()
                            onToggleVoiceBoost()
                        },
                        glassOverMedia = true,
                        contentPadding = PaddingValues(horizontal = 14.dp, vertical = 10.dp)
                    ) {
                        Icon(
                            Icons.Rounded.GraphicEq,
                            contentDescription = "Boost voix",
                            tint = if (voiceBoostEnabled) Color(0xFF30D158) else Color.White,
                            modifier = Modifier.size(18.dp)
                        )
                        Text(
                            text = if (voiceBoostEnabled) "Voix ON" else "Voix",
                            color = if (voiceBoostEnabled) Color(0xFF30D158) else Color.White,
                            fontSize = 13.sp,
                            fontWeight = if (voiceBoostEnabled) FontWeight.Bold else FontWeight.Medium
                        )
                    }
                    LiquidGlassButton(
                        onClick = {
                            touchControls()
                            showTracksDialog = true
                        },
                        glassOverMedia = true,
                        contentPadding = PaddingValues(horizontal = 14.dp, vertical = 10.dp)
                    ) {
                        Icon(Icons.Rounded.Subtitles, contentDescription = "Audio & Sous-titres", tint = Color.White, modifier = Modifier.size(18.dp))
                        Text("Audio / ST", color = Color.White, fontSize = 13.sp, fontWeight = FontWeight.Medium)
                    }
                    LiquidGlassButton(
                        onClick = {
                            player.pause()
                            showFallbackDialog = true
                        },
                        glassOverMedia = true,
                        contentPadding = PaddingValues(horizontal = 14.dp, vertical = 10.dp)
                    ) {
                        Icon(Icons.Rounded.Build, contentDescription = null, tint = GemioColors.AmberWarn, modifier = Modifier.size(18.dp))
                        Text("Ça ne marche pas ?", color = Color.White, fontSize = 13.sp, fontWeight = FontWeight.Medium)
                    }
                }

                // Contrôles centraux iOS 26 Clear Liquid Glass Orbs : -10s / Play-Pause / +10s
                Row(
                    modifier = Modifier.align(Alignment.Center),
                    horizontalArrangement = Arrangement.spacedBy(28.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    LiquidGlassOrb(
                        onClick = {
                            touchControls()
                            player.seekTo((player.currentPosition - 10_000L).coerceAtLeast(0L))
                        },
                        size = 58.dp,
                        variant = GlassVariant.CLEAR
                    ) {
                        Icon(Icons.Rounded.Replay10, contentDescription = "-10s", tint = Color.White, modifier = Modifier.size(30.dp))
                    }
                    LiquidGlassOrb(
                        onClick = {
                            touchControls()
                            if (player.isPlaying) player.pause() else player.play()
                        },
                        size = 76.dp,
                        selected = true,
                        variant = GlassVariant.CLEAR
                    ) {
                        Icon(
                            imageVector = if (isPlaying) Icons.Rounded.Pause else Icons.Rounded.PlayArrow,
                            contentDescription = if (isPlaying) "Pause" else "Lecture",
                            tint = Color.Black,
                            modifier = Modifier.size(38.dp)
                        )
                    }
                    LiquidGlassOrb(
                        onClick = {
                            touchControls()
                            val max = player.duration.takeIf { it > 0L } ?: Long.MAX_VALUE
                            player.seekTo((player.currentPosition + 10_000L).coerceAtMost(max))
                        },
                        size = 58.dp,
                        variant = GlassVariant.CLEAR
                    ) {
                        Icon(Icons.Rounded.Forward10, contentDescription = "+10s", tint = Color.White, modifier = Modifier.size(30.dp))
                    }
                }

                // Barre inférieure Clear Liquid Glass : progression
                LiquidGlassCard(
                    modifier = Modifier
                        .align(Alignment.BottomCenter)
                        .fillMaxWidth(),
                    variant = GlassVariant.CLEAR,
                    shape = RoundedCornerShape(20.dp),
                    contentPadding = PaddingValues(horizontal = 18.dp, vertical = 10.dp)
                ) {
                    Column {
                        val safeDuration = durationMs.coerceAtLeast(1L)
                        val displayedPositionMs = scrubPositionMs ?: positionMs
                        Slider(
                            value = displayedPositionMs.coerceIn(0L, safeDuration).toFloat(),
                            enabled = durationMs > 0L,
                            onValueChange = { newVal ->
                                touchControls()
                                scrubPositionMs = newVal.toLong()
                            },
                            onValueChangeFinished = {
                                val target = scrubPositionMs
                                if (target != null) {
                                    player.seekTo(target)
                                    positionMs = target
                                }
                                scrubPositionMs = null
                            },
                            valueRange = 0f..safeDuration.toFloat(),
                            colors = SliderDefaults.colors(
                                thumbColor = Color.White,
                                activeTrackColor = Color.White,
                                inactiveTrackColor = Color(0x44FFFFFF)
                            ),
                            modifier = Modifier.fillMaxWidth()
                        )
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            Text(formatTime(displayedPositionMs), color = GemioColors.TextPrimary, fontSize = 12.sp)
                            Text(formatTime(durationMs), color = GemioColors.TextSecondary, fontSize = 12.sp)
                        }
                    }
                }
            }
        }
    }

    if (showFallbackDialog) {
        FallbackPlayerDialog(
            streamUrl = streamUrl,
            title = title,
            startPositionMs = positionMs,
            onDismiss = { showFallbackDialog = false }
        )
    }

    if (showTracksDialog) {
        TrackSelectorDialog(
            player = player,
            tracks = currentTracks,
            onDismiss = { showTracksDialog = false }
        )
    }
}

@Composable
private fun TrackSelectorDialog(
    player: ExoPlayer,
    tracks: Tracks,
    onDismiss: () -> Unit
) {
    val audioGroups = tracks.groups.filter { it.type == C.TRACK_TYPE_AUDIO }
    val textGroups = tracks.groups.filter { it.type == C.TRACK_TYPE_TEXT }

    FluidGlassSheet(onDismiss = onDismiss) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState()),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text("Pistes Audio & Sous-titres", fontWeight = FontWeight.Bold, fontSize = 20.sp, letterSpacing = (-0.3).sp, color = Color.White)
                LiquidGlassOrb(onClick = onDismiss, size = 38.dp) {
                    Icon(Icons.Rounded.Close, contentDescription = "Fermer", tint = Color.White)
                }
            }

                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    Icon(Icons.Rounded.Audiotrack, contentDescription = null, tint = GemioColors.CyanGlow, modifier = Modifier.size(18.dp))
                    Text("Bande son", color = GemioColors.CyanGlow, fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
                }

                if (audioGroups.isEmpty()) {
                    Text("Aucune piste audio alternative détectée", color = GemioColors.TextMuted, fontSize = 12.sp)
                } else {
                    audioGroups.forEachIndexed { idx, group ->
                        val fmt = group.getTrackFormat(0)
                        val label = listOfNotNull(
                            fmt.language?.uppercase(),
                            fmt.label,
                            fmt.codecs?.take(12)
                        ).joinToString(" • ").ifBlank { "Piste audio ${idx + 1}" }
                        val selected = group.isSelected
                        ContentSurfaceCard(
                            onClick = {
                                player.trackSelectionParameters = player.trackSelectionParameters.buildUpon()
                                    .setOverrideForType(TrackSelectionOverride(group.mediaTrackGroup, 0))
                                    .build()
                                onDismiss()
                            },
                            contentPadding = PaddingValues(13.dp),
                            shape = RoundedCornerShape(14.dp),
                            borderColor = if (selected) Color.White else GemioColors.SubtleBorder,
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Text(label, color = Color.White, fontSize = 14.sp)
                                if (selected) Icon(Icons.Rounded.Check, contentDescription = null, tint = Color.White)
                            }
                        }
                    }
                }

                Spacer(Modifier.height(4.dp))
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    Icon(Icons.Rounded.Subtitles, contentDescription = null, tint = GemioColors.TextSecondary, modifier = Modifier.size(18.dp))
                    Text("Sous-titres", color = Color.White, fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
                }

                ContentSurfaceCard(
                    onClick = {
                        player.trackSelectionParameters = player.trackSelectionParameters.buildUpon()
                            .setTrackTypeDisabled(C.TRACK_TYPE_TEXT, true)
                            .build()
                        onDismiss()
                    },
                    contentPadding = PaddingValues(13.dp),
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text("Désactiver les sous-titres", color = GemioColors.TextSecondary, fontSize = 14.sp)
                }

                textGroups.forEachIndexed { idx, group ->
                    val fmt = group.getTrackFormat(0)
                    val label = listOfNotNull(fmt.language?.uppercase(), fmt.label)
                        .joinToString(" · ")
                        .ifBlank { "Sous-titres ${idx + 1}" }
                    val selected = group.isSelected
                    ContentSurfaceCard(
                        onClick = {
                            player.trackSelectionParameters = player.trackSelectionParameters.buildUpon()
                                .setTrackTypeDisabled(C.TRACK_TYPE_TEXT, false)
                                .setOverrideForType(TrackSelectionOverride(group.mediaTrackGroup, 0))
                                .build()
                            onDismiss()
                        },
                        contentPadding = PaddingValues(13.dp),
                        shape = RoundedCornerShape(14.dp),
                        borderColor = if (selected) Color.White else GemioColors.SubtleBorder,
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text(label, color = Color.White, fontSize = 14.sp)
                            if (selected) Icon(Icons.Rounded.Check, contentDescription = null, tint = Color.White)
                        }
                    }
                }
            }
        }
    }

private fun formatTime(ms: Long): String {
    val totalSeconds = (ms / 1000L).coerceAtLeast(0L)
    val hours = totalSeconds / 3600
    val minutes = (totalSeconds % 3600) / 60
    val seconds = totalSeconds % 60
    return if (hours > 0) {
        "%d:%02d:%02d".format(hours, minutes, seconds)
    } else {
        "%02d:%02d".format(minutes, seconds)
    }
}
