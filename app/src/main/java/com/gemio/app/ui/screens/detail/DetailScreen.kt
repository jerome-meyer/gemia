package com.gemio.app.ui.screens.detail

import android.widget.Toast
import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.Bookmark
import androidx.compose.material.icons.rounded.BookmarkBorder
import androidx.compose.material.icons.rounded.Build
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.ExpandLess
import androidx.compose.material.icons.rounded.ExpandMore
import androidx.compose.material.icons.rounded.Info
import androidx.compose.material.icons.rounded.Movie
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Schedule
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.Star
import androidx.compose.material.icons.rounded.WarningAmber
import androidx.compose.material.icons.rounded.Wifi
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import coil3.compose.AsyncImage
import com.gemio.app.AppContainer
import com.gemio.app.core.database.FavoriteEntity
import com.gemio.app.data.player.ExternalPlayerHelper
import com.gemio.app.domain.engine.SourceSearchResult
import com.gemio.app.domain.engine.ReleaseAvailabilityEvaluator
import com.gemio.app.domain.engine.ReleaseState
import com.gemio.app.domain.engine.StreamRanker
import com.gemio.app.domain.model.EpisodeItem
import com.gemio.app.domain.model.MediaDetail
import com.gemio.app.domain.model.MediaType
import com.gemio.app.domain.model.PlayerMode
import com.gemio.app.domain.model.ProviderFilter
import com.gemio.app.domain.model.ResolvedPlayback
import com.gemio.app.domain.model.StreamFilterMode
import com.gemio.app.domain.model.StreamSource
import com.gemio.app.domain.model.TrailerVideo
import com.gemio.app.ui.components.StreamSourceCard
import com.gemio.app.ui.components.YoutubeTrailerCard
import com.gemio.app.ui.screens.player.FallbackPlayerDialog
import com.gemio.app.ui.screens.player.PlayerActivity
import com.gemio.app.ui.theme.ContentSurfaceCard
import com.gemio.app.ui.theme.GemioColors
import com.gemio.app.ui.theme.LiquidGlassButton
import com.gemio.app.ui.theme.LiquidGlassChip
import com.gemio.app.ui.theme.glassPaddingForTv
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch

private val DetailBackdropFade = Brush.verticalGradient(
    colors = listOf(Color(0x880B0B0E), Color(0x330B0B0E), Color(0xCC0B0B0E), GemioColors.DeepVoid)
)

@Composable
fun DetailScreen(
    container: AppContainer,
    tmdbId: Int,
    mediaType: MediaType,
    isTv: Boolean,
    onBack: () -> Unit
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val settings by container.settingsRepository.settingsFlow.collectAsStateWithLifecycle(initialValue = null)
    val favKey = "${mediaType.tmdbPath}:$tmdbId"
    val isFavorite by container.database.favoriteDao().observeIsFavorite(favKey).collectAsStateWithLifecycle(initialValue = false)
    val recentProgress by container.database.watchProgressDao().observeRecent().collectAsStateWithLifecycle(initialValue = emptyList())

    val episodeProgressMap = remember(recentProgress, tmdbId) {
        recentProgress
            .filter { it.tmdbId == tmdbId && it.season != null && it.episode != null }
            .associateBy { "${it.season}:${it.episode}" }
    }
    val latestShowProgress = remember(recentProgress, tmdbId) {
        recentProgress
            .filter { it.tmdbId == tmdbId && it.season != null && it.episode != null }
            .maxByOrNull { it.updatedAt }
    }

    var detail by remember { mutableStateOf<MediaDetail?>(null) }
    var loadingDetail by remember { mutableStateOf(true) }
    var detailError by remember { mutableStateOf<String?>(null) }

    var selectedSeason by remember { mutableIntStateOf(1) }
    var episodes by remember { mutableStateOf<List<EpisodeItem>>(emptyList()) }
    var loadingEpisodes by remember { mutableStateOf(false) }
    var selectedEpisode by remember { mutableStateOf<EpisodeItem?>(null) }
    var trailer by remember { mutableStateOf<TrailerVideo?>(null) }
    var seasonDropdownExpanded by remember { mutableStateOf(false) }
    var overviewExpanded by remember { mutableStateOf(false) }

    // Vue 2 dédiée « Sources » : ne s'affiche QUE lorsqu'on clique sur un épisode ou sur « Voir les sources » d'un film
    var showSourcesPage by remember { mutableStateOf(false) }
    var fallbackNotice by remember { mutableStateOf<String?>(null) }

    var searchResult by remember { mutableStateOf<SourceSearchResult?>(null) }
    var filterMode by remember { mutableStateOf(StreamFilterMode.ALL_ELIGIBLE) }
    var selectedProviders by remember { mutableStateOf<Set<ProviderFilter>>(emptySet()) }
    var displayedSources by remember { mutableStateOf<List<StreamSource>>(emptyList()) }
    var searchingSources by remember { mutableStateOf(false) }
    var sourceSearchJob by remember { mutableStateOf<Job?>(null) }
    var seasonLoadJob by remember { mutableStateOf<Job?>(null) }

    var resolvingSourceId by remember { mutableStateOf<String?>(null) }
    var lastResolvedPlayback by remember { mutableStateOf<ResolvedPlayback?>(null) }
    var fallbackDialogPlayback by remember { mutableStateOf<ResolvedPlayback?>(null) }
    var playbackError by remember { mutableStateOf<String?>(null) }

    val pad = glassPaddingForTv(isTv)

    // Le bouton Retour système ferme d'abord la page Sources pour revenir aux épisodes
    BackHandler(enabled = showSourcesPage) {
        sourceSearchJob?.cancel()
        showSourcesPage = false
    }

    fun runSourceSearch(
        currentDetail: MediaDetail,
        season: Int?,
        episode: Int?
    ) {
        val currentSettings = settings ?: return
        sourceSearchJob?.cancel()
        val job = scope.launch {
            searchingSources = true
            playbackError = null
            searchResult = null
            displayedSources = emptyList()
            lastResolvedPlayback = null
            runCatching {
                container.sourceOrchestrator.searchSources(
                    detail = currentDetail,
                    settings = currentSettings,
                    season = season,
                    episode = episode,
                    filterMode = filterMode,
                    selectedProviders = selectedProviders
                )
            }.onSuccess { res ->
                searchResult = res
                displayedSources = res.rankedSources
                searchingSources = false
            }.onFailure { err ->
                if (err is CancellationException) throw err
                playbackError = err.message ?: "Erreur lors de la recherche des sources"
                searchingSources = false
            }
        }
        sourceSearchJob = job
    }

    fun openSourcesForEpisode(curDetail: MediaDetail, ep: EpisodeItem) {
        selectedEpisode = ep
        fallbackNotice = null
        showSourcesPage = true
        val rel = ReleaseAvailabilityEvaluator.evaluateEpisode(ep, curDetail)
        if (rel.state == ReleaseState.NOT_YET_RELEASED) {
            sourceSearchJob?.cancel()
            searchingSources = false
            searchResult = null
            displayedSources = emptyList()
            return
        }
        runSourceSearch(curDetail, ep.seasonNumber, ep.episodeNumber)
    }

    fun openSourcesForMovie(curDetail: MediaDetail) {
        selectedEpisode = null
        fallbackNotice = null
        showSourcesPage = true
        val rel = ReleaseAvailabilityEvaluator.evaluateTitle(curDetail)
        if (rel.state == ReleaseState.NOT_YET_RELEASED) {
            sourceSearchJob?.cancel()
            searchingSources = false
            searchResult = null
            displayedSources = emptyList()
            return
        }
        runSourceSearch(curDetail, null, null)
    }

    fun loadSeason(seasonNumber: Int, tmdbKey: String, autoSelectEpisode: Int? = null, openSourcesForSelected: Boolean = false) {
        val curDetail = detail
        seasonLoadJob?.cancel()
        seasonLoadJob = scope.launch {
            loadingEpisodes = true
            runCatching {
                container.tmdbApi.getSeasonEpisodes(tmdbKey, tmdbId, seasonNumber)
            }.onSuccess { eps ->
                episodes = eps
                val chosen = if (autoSelectEpisode != null) {
                    eps.firstOrNull { it.episodeNumber == autoSelectEpisode } ?: eps.firstOrNull()
                } else {
                    eps.firstOrNull()
                }
                selectedEpisode = chosen
                if (openSourcesForSelected && curDetail != null && chosen != null) {
                    showSourcesPage = true
                    runSourceSearch(curDetail, chosen.seasonNumber, chosen.episodeNumber)
                }
            }.onFailure { err ->
                if (err is CancellationException) throw err
            }
            loadingEpisodes = false
        }
    }

    LaunchedEffect(tmdbId, mediaType, settings?.tmdbApiKey) {
        val key = settings?.tmdbApiKey.orEmpty()
        if (key.isBlank()) {
            detailError = "Configurez votre clé API TMDB dans Réglages."
            loadingDetail = false
            return@LaunchedEffect
        }
        loadingDetail = true
        detailError = null
        runCatching {
            container.tmdbApi.getDetail(key, tmdbId, mediaType)
        }.onSuccess { loaded ->
            detail = loaded
            if (loaded.item.mediaType != MediaType.MOVIE && loaded.seasons.isNotEmpty()) {
                val desiredSeason = latestShowProgress?.season?.takeIf { sNum ->
                    loaded.seasons.any { it.seasonNumber == sNum }
                } ?: loaded.seasons.first().seasonNumber
                selectedSeason = desiredSeason
                loadingEpisodes = true
                runCatching {
                    container.tmdbApi.getSeasonEpisodes(key, tmdbId, desiredSeason)
                }.onSuccess { eps ->
                    episodes = eps
                    val resumeEp = latestShowProgress?.takeIf { it.season == desiredSeason }?.episode
                    selectedEpisode = eps.firstOrNull { it.episodeNumber == resumeEp } ?: eps.firstOrNull()
                }
                loadingEpisodes = false
            }
        }.onFailure { err ->
            detailError = err.message ?: "Impossible de charger la fiche"
        }
        loadingDetail = false
    }

    // Bande-annonce YouTube intégrée (film ou par saison pour séries / animés)
    LaunchedEffect(detail, selectedSeason, settings?.tmdbApiKey) {
        val curDetail = detail ?: return@LaunchedEffect
        val key = settings?.tmdbApiKey.orEmpty()
        if (key.isBlank()) {
            trailer = null
            return@LaunchedEffect
        }
        trailer = null
        val targetSeason = if (curDetail.item.mediaType == MediaType.MOVIE) null else selectedSeason
        trailer = runCatching {
            container.tmdbApi.getTrailerVideo(
                apiKey = key,
                tmdbId = curDetail.item.id,
                mediaType = curDetail.item.mediaType,
                seasonNumber = targetSeason
            )
        }.getOrNull()
    }

    // Au retour du lecteur : si « Épisode suivant » n'a pas trouvé le même fournisseur, ouvre directement la page Sources de l'épisode suivant
    LifecycleResumeEffect(detail, settings?.tmdbApiKey) {
        val pending = container.pendingEpisodeFallback
        val curDetail = detail
        if (pending != null && pending.tmdbId == tmdbId && curDetail != null) {
            container.pendingEpisodeFallback = null
            fallbackNotice = pending.notice
            val key = settings?.tmdbApiKey.orEmpty()
            if (selectedSeason != pending.season && key.isNotBlank()) {
                selectedSeason = pending.season
                loadSeason(
                    seasonNumber = pending.season,
                    tmdbKey = key,
                    autoSelectEpisode = pending.episode,
                    openSourcesForSelected = true
                )
            } else {
                val targetEp = episodes.firstOrNull { it.episodeNumber == pending.episode }
                if (targetEp != null) selectedEpisode = targetEp
                showSourcesPage = true
                runSourceSearch(curDetail, pending.season, pending.episode)
            }
        }
        onPauseOrDispose { }
    }

    LaunchedEffect(filterMode, selectedProviders, searchResult) {
        val res = searchResult ?: return@LaunchedEffect
        val curSettings = settings ?: return@LaunchedEffect
        val curDetail = detail ?: return@LaunchedEffect
        displayedSources = container.sourceOrchestrator.applyFilter(
            rawSources = res.allRawSources,
            runtimeMinutes = selectedEpisode?.runtimeMinutes ?: curDetail.runtimeMinutes,
            settings = curSettings,
            filterMode = filterMode,
            selectedProviders = selectedProviders
        )
    }

    fun launchResolved(playback: ResolvedPlayback, forceInternal: Boolean = false) {
        val curSettings = settings ?: return
        val curDetail = detail ?: return
        lastResolvedPlayback = playback

        scope.launch {
            val ep = selectedEpisode
            val savedPos = if (curDetail.item.mediaType == MediaType.MOVIE) {
                container.database.watchProgressDao().getByKey("movie:${curDetail.item.id}")?.positionMs ?: 0L
            } else {
                val primaryKey = "tv:${curDetail.item.id}:${ep?.seasonNumber ?: 1}:${ep?.episodeNumber ?: 1}"
                val legacyTmdbKey = ep?.let { "tv:${curDetail.item.id}:${it.tmdbSeasonNumber}:${it.tmdbEpisodeNumber}" }
                container.database.watchProgressDao().getByKey(primaryKey)?.positionMs
                    ?: legacyTmdbKey?.takeIf { it != primaryKey }?.let { container.database.watchProgressDao().getByKey(it)?.positionMs }
                    ?: 0L
            }

            when {
                forceInternal || curSettings.playerMode == PlayerMode.INTERNAL_MEDIA3 -> {
                    container.activePlaybackContext = AppContainer.PlaybackLaunchContext(
                        detail = curDetail,
                        source = playback.source,
                        torrentId = playback.torrentId,
                        fileId = playback.fileId,
                        infoHash = playback.infoHash,
                        debridProvider = playback.debridProvider
                    )
                    val intent = PlayerActivity.createIntent(
                        context = context,
                        streamUrl = playback.streamUrl,
                        title = playback.title,
                        subtitle = playback.subtitle,
                        tmdbId = curDetail.item.id,
                        imdbId = curDetail.imdbId,
                        mediaType = curDetail.item.mediaType,
                        posterPath = curDetail.item.posterPath,
                        backdropPath = curDetail.item.backdropPath,
                        season = ep?.seasonNumber,
                        episode = ep?.episodeNumber,
                        traktSeason = ep?.tmdbSeasonNumber,
                        traktEpisode = ep?.tmdbEpisodeNumber,
                        startPositionMs = savedPos,
                        infoHash = playback.infoHash,
                        fileId = playback.fileId
                    )
                    context.startActivity(intent)
                }
                curSettings.playerMode == PlayerMode.ASK_EACH_TIME -> {
                    fallbackDialogPlayback = playback
                }
                curSettings.playerMode == PlayerMode.EXTERNAL_FIXED -> {
                    ExternalPlayerHelper.launchExternalPlayer(
                        context = context,
                        streamUrlOrFilePath = playback.streamUrl,
                        title = playback.title,
                        packageName = curSettings.externalPlayerPackage.takeIf { it.isNotBlank() },
                        startPositionMs = savedPos
                    ).onFailure {
                        fallbackDialogPlayback = playback
                    }
                }
            }
        }
    }

    fun resolveAndPlay(source: StreamSource) {
        val curSettings = settings ?: return
        val curDetail = detail ?: return
        scope.launch {
            resolvingSourceId = source.id
            playbackError = null
            val ep = selectedEpisode
            val fullTitle = curDetail.item.title
            val sub = ep?.let { "${it.cardCode} · ${it.name}" }
            runCatching {
                container.sourceOrchestrator.resolvePlayback(
                    source = source,
                    title = fullTitle,
                    subtitle = sub,
                    settings = curSettings,
                    season = ep?.seasonNumber,
                    episode = ep?.episodeNumber
                )
            }.onSuccess { resolved ->
                launchResolved(resolved)
            }.onFailure { err ->
                playbackError = err.message ?: "Impossible de préparer le flux via TorBox / AllDebrid"
            }
            resolvingSourceId = null
        }
    }

    fun resolveAndDownload(source: StreamSource) {
        val curSettings = settings ?: return
        val curDetail = detail ?: return
        if (!source.canDownloadOffline) {
            Toast.makeText(context, "Téléchargement réservé aux sources Torrentio (TorBox).", Toast.LENGTH_LONG).show()
            return
        }
        scope.launch {
            resolvingSourceId = source.id
            val ep = selectedEpisode
            runCatching {
                val resolved = container.sourceOrchestrator.resolvePlayback(
                    source = source,
                    title = curDetail.item.title,
                    subtitle = ep?.let { "${it.cardCode} · ${it.name}" },
                    settings = curSettings,
                    season = ep?.seasonNumber,
                    episode = ep?.episodeNumber
                )
                container.downloadManager.enqueueTorrentioDownload(
                    tmdbId = curDetail.item.id,
                    posterPath = curDetail.item.posterPath,
                    playback = resolved
                ).getOrThrow()
            }.onSuccess {
                Toast.makeText(context, "Téléchargement lancé (voir Biblio → Hors-ligne)", Toast.LENGTH_LONG).show()
            }.onFailure { err ->
                Toast.makeText(context, err.message ?: "Erreur téléchargement", Toast.LENGTH_LONG).show()
            }
            resolvingSourceId = null
        }
    }

    fun toggleFavorite(curDetail: MediaDetail) {
        scope.launch {
            if (isFavorite) {
                container.database.favoriteDao().deleteByKey(favKey)
            } else {
                container.database.favoriteDao().upsert(
                    FavoriteEntity(
                        key = favKey,
                        tmdbId = curDetail.item.id,
                        mediaType = curDetail.item.mediaType.name,
                        title = curDetail.item.title,
                        posterPath = curDetail.item.posterPath,
                        backdropPath = curDetail.item.backdropPath,
                        year = curDetail.item.releaseYear,
                        rating = curDetail.item.voteAverage
                    )
                )
            }
        }
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(GemioColors.DeepVoid)
    ) {
        when {
            loadingDetail -> {
                Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    CircularProgressIndicator(color = GemioColors.NetflixRed, strokeWidth = 3.dp)
                }
            }
            detailError != null || detail == null -> {
                Column(
                    modifier = Modifier
                        .fillMaxSize()
                        .padding(pad),
                    verticalArrangement = Arrangement.Center,
                    horizontalAlignment = Alignment.CenterHorizontally
                ) {
                    Text(detailError ?: "Contenu introuvable", color = GemioColors.RoseDanger, fontSize = 15.sp)
                    Spacer(Modifier.height(16.dp))
                    LiquidGlassButton(onClick = onBack) {
                        Text("Retour", color = Color.White)
                    }
                }
            }
            else -> {
                val curDetail = detail!!
                AnimatedContent(
                    targetState = showSourcesPage,
                    transitionSpec = {
                        if (targetState) {
                            (slideInHorizontally { it / 3 } + fadeIn()) togetherWith (slideOutHorizontally { -it / 5 } + fadeOut())
                        } else {
                            (slideInHorizontally { -it / 3 } + fadeIn()) togetherWith (slideOutHorizontally { it / 3 } + fadeOut())
                        }
                    },
                    label = "detail_sources_transition"
                ) { viewingSources ->
                    if (!viewingSources) {
                        // =========================================================
                        // VUE 1 : FICHE NETFLIX PURE (Titre, Image, Description, Épisodes)
                        // =========================================================
                        Box(modifier = Modifier.fillMaxSize()) {
                            LazyColumn(
                                modifier = Modifier.fillMaxSize(),
                                contentPadding = PaddingValues(bottom = if (isTv) 44.dp else 48.dp)
                            ) {
                                // 1. Backdrop cinéma propre
                                item(key = "detail_hero") {
                                    Box(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .height(if (isTv) 320.dp else 270.dp)
                                            .background(Color(0xFF101015))
                                    ) {
                                        val heroUrl = curDetail.item.backdropUrl ?: curDetail.item.posterUrl
                                        if (!heroUrl.isNullOrBlank()) {
                                            AsyncImage(
                                                model = heroUrl,
                                                contentDescription = curDetail.item.title,
                                                contentScale = ContentScale.Crop,
                                                modifier = Modifier.fillMaxSize()
                                            )
                                        }
                                        Box(
                                            modifier = Modifier
                                                .fillMaxSize()
                                                .background(DetailBackdropFade)
                                        )
                                    }
                                }

                            // 2. Titre, métadonnées, CTA Lecture + Ma Liste, Synopsis (façon Netflix mobile)
                            item(key = "detail_info") {
                                Column(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(horizontal = pad),
                                    verticalArrangement = Arrangement.spacedBy(10.dp)
                                ) {
                                    Text(
                                        text = curDetail.item.title,
                                        fontSize = 26.sp,
                                        lineHeight = 31.sp,
                                        fontWeight = FontWeight.ExtraBold,
                                        letterSpacing = (-0.5).sp,
                                        color = Color.White
                                    )

                                    Row(
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                                    ) {
                                        Box(
                                            modifier = Modifier
                                                .clip(RoundedCornerShape(4.dp))
                                                .background(GemioColors.NetflixRed)
                                                .padding(horizontal = 6.dp, vertical = 2.dp)
                                        ) {
                                            Text(
                                                text = curDetail.item.mediaType.labelFr.uppercase(),
                                                color = Color.White,
                                                fontSize = 10.sp,
                                                fontWeight = FontWeight.ExtraBold
                                            )
                                        }
                                        if (!curDetail.item.releaseYear.isNullOrBlank()) {
                                            Text(
                                                text = curDetail.item.releaseYear,
                                                color = GemioColors.TextSecondary,
                                                fontSize = 13.sp,
                                                fontWeight = FontWeight.Medium
                                            )
                                        }
                                        if (curDetail.seasons.isNotEmpty()) {
                                            val count = curDetail.seasons.size
                                            Text(
                                                text = "$count saison${if (count > 1) "s" else ""}",
                                                color = GemioColors.TextSecondary,
                                                fontSize = 13.sp
                                            )
                                        } else if (curDetail.runtimeMinutes != null && curDetail.runtimeMinutes > 0) {
                                            Text(
                                                text = "${curDetail.runtimeMinutes} min",
                                                color = GemioColors.TextSecondary,
                                                fontSize = 13.sp
                                            )
                                        }
                                        if (curDetail.item.voteAverage > 0.0) {
                                            Row(
                                                verticalAlignment = Alignment.CenterVertically,
                                                horizontalArrangement = Arrangement.spacedBy(3.dp)
                                            ) {
                                                Icon(
                                                    Icons.Rounded.Star,
                                                    contentDescription = null,
                                                    tint = GemioColors.AmberWarn,
                                                    modifier = Modifier.size(13.dp)
                                                )
                                                Text(
                                                    text = "%.1f".format(curDetail.item.voteAverage),
                                                    color = Color.White,
                                                    fontSize = 13.sp,
                                                    fontWeight = FontWeight.Bold
                                                )
                                            }
                                        }
                                    }

                                    if (curDetail.genres.isNotEmpty()) {
                                        Text(
                                            text = curDetail.genres.joinToString(" · "),
                                            color = GemioColors.TextMuted,
                                            fontSize = 12.sp
                                        )
                                    }

                                    // Bouton principal blanc pleine largeur façon Netflix (ou bandeau "Pas encore sorti")
                                    val titleRelease = remember(curDetail) {
                                        ReleaseAvailabilityEvaluator.evaluateTitle(curDetail)
                                    }
                                    val isMovie = curDetail.item.mediaType == MediaType.MOVIE
                                    val primaryEp = selectedEpisode ?: episodes.firstOrNull()
                                    val hasResume = !isMovie && latestShowProgress != null
                                    val primaryLabel = when {
                                        isMovie -> "Voir les sources · Lecture"
                                        primaryEp != null && hasResume -> "Reprendre ${primaryEp.code}"
                                        primaryEp != null -> "Regarder ${primaryEp.code}"
                                        else -> "Voir les sources"
                                    }

                                    Row(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .padding(top = 4.dp),
                                        horizontalArrangement = Arrangement.spacedBy(10.dp)
                                    ) {
                                        if (titleRelease.state == ReleaseState.NOT_YET_RELEASED) {
                                            Row(
                                                modifier = Modifier
                                                    .weight(1f)
                                                    .clip(RoundedCornerShape(8.dp))
                                                    .background(Color(0x1EFFFFFF))
                                                    .border(1.dp, Color(0x28FFFFFF), RoundedCornerShape(8.dp))
                                                    .padding(horizontal = 12.dp, vertical = 12.dp),
                                                verticalAlignment = Alignment.CenterVertically,
                                                horizontalArrangement = Arrangement.spacedBy(6.dp, Alignment.CenterHorizontally)
                                            ) {
                                                Icon(
                                                    Icons.Rounded.Schedule,
                                                    contentDescription = null,
                                                    tint = GemioColors.AmberWarn,
                                                    modifier = Modifier.size(18.dp)
                                                )
                                                Text(
                                                    text = titleRelease.formattedDateFr?.let { "Sortie le $it" }
                                                        ?: "Pas encore sorti",
                                                    color = Color.White,
                                                    fontWeight = FontWeight.Bold,
                                                    fontSize = 13.sp,
                                                    maxLines = 1,
                                                    overflow = TextOverflow.Ellipsis
                                                )
                                            }
                                        } else {
                                            Button(
                                                onClick = {
                                                    if (isMovie) {
                                                        openSourcesForMovie(curDetail)
                                                    } else if (primaryEp != null) {
                                                        openSourcesForEpisode(curDetail, primaryEp)
                                                    }
                                                },
                                                enabled = isMovie || primaryEp != null,
                                                modifier = Modifier.weight(1f),
                                                colors = ButtonDefaults.buttonColors(
                                                    containerColor = Color.White,
                                                    contentColor = Color.Black
                                                ),
                                                shape = RoundedCornerShape(8.dp),
                                                contentPadding = PaddingValues(vertical = 12.dp)
                                            ) {
                                                Icon(Icons.Rounded.PlayArrow, contentDescription = null, modifier = Modifier.size(21.dp))
                                                Spacer(Modifier.width(5.dp))
                                                Text(
                                                    text = primaryLabel,
                                                    fontWeight = FontWeight.ExtraBold,
                                                    fontSize = 14.sp,
                                                    maxLines = 1,
                                                    overflow = TextOverflow.Ellipsis
                                                )
                                            }
                                        }

                                        OutlinedButton(
                                            onClick = { toggleFavorite(curDetail) },
                                            border = BorderStroke(1.dp, Color(0x28FFFFFF)),
                                            colors = ButtonDefaults.outlinedButtonColors(
                                                containerColor = Color(0x16FFFFFF),
                                                contentColor = Color.White
                                            ),
                                            shape = RoundedCornerShape(8.dp),
                                            contentPadding = PaddingValues(horizontal = 14.dp, vertical = 12.dp)
                                        ) {
                                            Icon(
                                                imageVector = if (isFavorite) Icons.Rounded.Check else Icons.Rounded.BookmarkBorder,
                                                contentDescription = null,
                                                tint = if (isFavorite) GemioColors.EmeraldCache else Color.White,
                                                modifier = Modifier.size(18.dp)
                                            )
                                            Spacer(Modifier.width(5.dp))
                                            Text(
                                                text = if (isFavorite) "Ma Liste" else "+ Liste",
                                                fontWeight = FontWeight.SemiBold,
                                                fontSize = 13.sp
                                            )
                                        }
                                    }

                                    // Bandeau explicatif clair si le titre n'est pas encore sorti
                                    if (titleRelease.state == ReleaseState.NOT_YET_RELEASED) {
                                        Row(
                                            modifier = Modifier
                                                .fillMaxWidth()
                                                .padding(top = 4.dp)
                                                .clip(RoundedCornerShape(14.dp))
                                                .background(Color(0xFF16161F))
                                                .border(1.dp, Color(0x24FFFFFF), RoundedCornerShape(14.dp))
                                                .padding(horizontal = 14.dp, vertical = 12.dp),
                                            verticalAlignment = Alignment.Top,
                                            horizontalArrangement = Arrangement.spacedBy(10.dp)
                                        ) {
                                            Icon(
                                                Icons.Rounded.Schedule,
                                                contentDescription = null,
                                                tint = GemioColors.AmberWarn,
                                                modifier = Modifier
                                                    .padding(top = 2.dp)
                                                    .size(19.dp)
                                            )
                                            Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
                                                Text(
                                                    text = titleRelease.bannerTitle.orEmpty(),
                                                    color = Color.White,
                                                    fontWeight = FontWeight.Bold,
                                                    fontSize = 14.sp
                                                )
                                                Text(
                                                    text = titleRelease.bannerSubtitle.orEmpty(),
                                                    color = GemioColors.TextSecondary,
                                                    fontSize = 12.5.sp,
                                                    lineHeight = 18.sp
                                                )
                                            }
                                        }
                                    }

                                    if (curDetail.item.overview.isNotBlank()) {
                                        Text(
                                            text = curDetail.item.overview,
                                            color = Color(0xD6FFFFFF),
                                            fontSize = 14.sp,
                                            lineHeight = 20.sp,
                                            maxLines = if (overviewExpanded) Int.MAX_VALUE else 4,
                                            overflow = TextOverflow.Ellipsis,
                                            modifier = Modifier
                                                .padding(top = 4.dp)
                                                .clickable { overviewExpanded = !overviewExpanded }
                                        )
                                    }
                                }
                            }

                            // 2b. Bande-annonce YouTube intégrée pour les films (avant la page Sources)
                            if (curDetail.item.mediaType == MediaType.MOVIE && trailer != null) {
                                item(key = "movie_trailer_${trailer!!.youtubeKey}") {
                                    Column(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .padding(top = 20.dp)
                                    ) {
                                        HorizontalDivider(color = Color(0x18FFFFFF), thickness = 1.dp)
                                        Spacer(Modifier.height(16.dp))
                                        YoutubeTrailerCard(
                                            trailer = trailer!!,
                                            sectionLabel = "Bande-annonce",
                                            fallbackBackdropUrl = curDetail.item.backdropUrl,
                                            modifier = Modifier.padding(horizontal = pad)
                                        )
                                    }
                                }
                            }

                            // 3. Section Épisodes pure façon Netflix (UNIQUEMENT pour Séries & Animés)
                            if (curDetail.seasons.isNotEmpty()) {
                                item(key = "episodes_section_header") {
                                    Column(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .padding(top = 22.dp)
                                    ) {
                                        HorizontalDivider(color = Color(0x18FFFFFF), thickness = 1.dp)
                                        Spacer(Modifier.height(16.dp))

                                        Row(
                                            modifier = Modifier
                                                .fillMaxWidth()
                                                .padding(horizontal = pad),
                                            horizontalArrangement = Arrangement.SpaceBetween,
                                            verticalAlignment = Alignment.CenterVertically
                                        ) {
                                            if (curDetail.seasons.size > 1) {
                                                Box {
                                                    Row(
                                                        modifier = Modifier
                                                            .clip(RoundedCornerShape(8.dp))
                                                            .background(GemioColors.SurfaceElevated)
                                                            .border(1.dp, Color(0x24FFFFFF), RoundedCornerShape(8.dp))
                                                            .clickable { seasonDropdownExpanded = true }
                                                            .padding(horizontal = 14.dp, vertical = 9.dp),
                                                        verticalAlignment = Alignment.CenterVertically,
                                                        horizontalArrangement = Arrangement.spacedBy(6.dp)
                                                    ) {
                                                        Text(
                                                            text = "Saison $selectedSeason",
                                                            color = Color.White,
                                                            fontSize = 14.sp,
                                                            fontWeight = FontWeight.Bold
                                                        )
                                                        Icon(
                                                            imageVector = if (seasonDropdownExpanded) Icons.Rounded.ExpandLess else Icons.Rounded.ExpandMore,
                                                            contentDescription = "Changer de saison",
                                                            tint = Color.White,
                                                            modifier = Modifier.size(18.dp)
                                                        )
                                                    }

                                                    DropdownMenu(
                                                        expanded = seasonDropdownExpanded,
                                                        onDismissRequest = { seasonDropdownExpanded = false },
                                                        modifier = Modifier.background(GemioColors.SurfaceElevated)
                                                    ) {
                                                        curDetail.seasons.forEach { season ->
                                                            val isCur = season.seasonNumber == selectedSeason
                                                            DropdownMenuItem(
                                                                text = {
                                                                    Row(
                                                                        modifier = Modifier.fillMaxWidth(),
                                                                        horizontalArrangement = Arrangement.SpaceBetween,
                                                                        verticalAlignment = Alignment.CenterVertically
                                                                    ) {
                                                                        Text(
                                                                            text = "Saison ${season.seasonNumber}",
                                                                            color = if (isCur) GemioColors.NetflixRedSoft else Color.White,
                                                                            fontWeight = if (isCur) FontWeight.ExtraBold else FontWeight.Medium,
                                                                            fontSize = 14.sp
                                                                        )
                                                                        Spacer(Modifier.width(16.dp))
                                                                        Text(
                                                                            text = "${season.episodeCount} ép.",
                                                                            color = GemioColors.TextMuted,
                                                                            fontSize = 12.sp
                                                                        )
                                                                    }
                                                                },
                                                                onClick = {
                                                                    seasonDropdownExpanded = false
                                                                    if (season.seasonNumber != selectedSeason) {
                                                                        selectedSeason = season.seasonNumber
                                                                        val key = settings?.tmdbApiKey.orEmpty()
                                                                        if (key.isNotBlank()) {
                                                                            loadSeason(season.seasonNumber, key)
                                                                        }
                                                                    }
                                                                }
                                                            )
                                                        }
                                                    }
                                                }
                                            } else {
                                                Text(
                                                    text = "Épisodes",
                                                    color = Color.White,
                                                    fontSize = 17.sp,
                                                    fontWeight = FontWeight.Bold
                                                )
                                            }

                                            Text(
                                                text = "${episodes.size} épisode${if (episodes.size > 1) "s" else ""}",
                                                color = GemioColors.TextMuted,
                                                fontSize = 12.sp
                                            )
                                        }
                                        Spacer(Modifier.height(8.dp))
                                    }
                                }

                                // Bande-annonce YouTube intégrée de la saison (ou unique saison) visible avant d'ouvrir les sources
                                val seasonTrailer = trailer
                                if (seasonTrailer != null) {
                                    item(key = "season_trailer_${selectedSeason}_${seasonTrailer.youtubeKey}") {
                                        YoutubeTrailerCard(
                                            trailer = seasonTrailer,
                                            sectionLabel = if (curDetail.seasons.size > 1 && seasonTrailer.isSeasonSpecific) {
                                                "Bande-annonce · Saison $selectedSeason"
                                            } else {
                                                "Bande-annonce"
                                            },
                                            fallbackBackdropUrl = curDetail.item.backdropUrl,
                                            modifier = Modifier.padding(horizontal = pad, vertical = 10.dp)
                                        )
                                    }
                                }

                                if (loadingEpisodes) {
                                    item(key = "episodes_loading") {
                                        Box(
                                            modifier = Modifier
                                                .fillMaxWidth()
                                                .padding(vertical = 32.dp),
                                            contentAlignment = Alignment.Center
                                        ) {
                                            CircularProgressIndicator(
                                                color = GemioColors.NetflixRed,
                                                strokeWidth = 2.5.dp,
                                                modifier = Modifier.size(28.dp)
                                            )
                                        }
                                    }
                                } else {
                                    items(
                                        items = episodes,
                                        key = { ep -> "netflix_ep_${ep.seasonNumber}_${ep.episodeNumber}" }
                                    ) { ep ->
                                        val prog = episodeProgressMap["${ep.seasonNumber}:${ep.episodeNumber}"]
                                        val ratio = if (prog != null && prog.durationMs > 0L) {
                                            (prog.positionMs.toFloat() / prog.durationMs.toFloat()).coerceIn(0.03f, 1f)
                                        } else 0f
                                        val isWatched = ratio >= 0.9f

                                        // Vrai design d'épisode Netflix Mobile :
                                        // Haut = miniature 16:9 + Titre (2 lignes) + durée
                                        // Bas = synopsis pleine largeur qui respire proprement !
                                        Column(
                                            modifier = Modifier
                                                .fillMaxWidth()
                                                .clickable { openSourcesForEpisode(curDetail, ep) }
                                                .padding(horizontal = pad, vertical = 12.dp),
                                            verticalArrangement = Arrangement.spacedBy(8.dp)
                                        ) {
                                            Row(
                                                modifier = Modifier.fillMaxWidth(),
                                                verticalAlignment = Alignment.CenterVertically,
                                                horizontalArrangement = Arrangement.spacedBy(12.dp)
                                            ) {
                                                Box(
                                                    modifier = Modifier
                                                        .width(128.dp)
                                                        .aspectRatio(16f / 9f)
                                                        .clip(RoundedCornerShape(8.dp))
                                                        .background(
                                                            Brush.linearGradient(
                                                                listOf(Color(0xFF1F202B), Color(0xFF13131A))
                                                            )
                                                        )
                                                ) {
                                                    val thumbUrl = ep.stillUrl ?: curDetail.item.backdropUrl
                                                    if (!thumbUrl.isNullOrBlank()) {
                                                        AsyncImage(
                                                            model = thumbUrl,
                                                            contentDescription = ep.name,
                                                            contentScale = ContentScale.Crop,
                                                            alpha = if (ep.stillUrl != null) 1f else 0.42f,
                                                            modifier = Modifier.fillMaxSize()
                                                        )
                                                    }

                                                    // Bouton Play discret centré façon Netflix (jamais superposé à une autre icône)
                                                    Box(
                                                        modifier = Modifier
                                                            .align(Alignment.Center)
                                                            .size(32.dp)
                                                            .clip(CircleShape)
                                                            .background(Color(0x99000000))
                                                            .border(1.5.dp, Color(0xCCFFFFFF), CircleShape),
                                                        contentAlignment = Alignment.Center
                                                    ) {
                                                        Icon(
                                                            Icons.Rounded.PlayArrow,
                                                            contentDescription = null,
                                                            tint = Color.White,
                                                            modifier = Modifier.size(19.dp)
                                                        )
                                                    }

                                                    if (isWatched) {
                                                        Box(
                                                            modifier = Modifier
                                                                .align(Alignment.TopEnd)
                                                                .padding(5.dp)
                                                                .size(18.dp)
                                                                .clip(CircleShape)
                                                                .background(GemioColors.EmeraldCache),
                                                            contentAlignment = Alignment.Center
                                                        ) {
                                                            Icon(
                                                                Icons.Rounded.Check,
                                                                contentDescription = "Vu",
                                                                tint = Color.Black,
                                                                modifier = Modifier.size(12.dp)
                                                            )
                                                        }
                                                    } else if (ratio > 0f) {
                                                        Box(
                                                            modifier = Modifier
                                                                .align(Alignment.BottomCenter)
                                                                .fillMaxWidth()
                                                                .height(3.dp)
                                                                .background(Color(0x45FFFFFF))
                                                        ) {
                                                            Box(
                                                                modifier = Modifier
                                                                    .fillMaxHeight()
                                                                    .fillMaxWidth(ratio)
                                                                    .background(GemioColors.NetflixRed)
                                                            )
                                                        }
                                                    }
                                                }

                                                Column(
                                                    modifier = Modifier.weight(1f),
                                                    verticalArrangement = Arrangement.spacedBy(4.dp)
                                                ) {
                                                    val alreadyNumbered = ep.name.trim().matches(
                                                        Regex("""^[ÉéEe]pisode\s*0?${ep.episodeNumber}\b.*""")
                                                    )
                                                    Text(
                                                        text = if (alreadyNumbered) ep.name else "${ep.episodeNumber}. ${ep.name}",
                                                        color = Color.White,
                                                        fontWeight = FontWeight.Bold,
                                                        fontSize = 14.sp,
                                                        lineHeight = 19.sp,
                                                        maxLines = 2,
                                                        overflow = TextOverflow.Ellipsis
                                                    )
                                                    val isFutureEp = ReleaseAvailabilityEvaluator.isFutureIsoDate(ep.airDate)
                                                    val epMeta = listOfNotNull(
                                                        if (isFutureEp) {
                                                            ReleaseAvailabilityEvaluator.formatIsoDateFr(ep.airDate, shortMonth = true)
                                                                ?.let { "Sort le $it" } ?: "À venir"
                                                        } else {
                                                            ep.runtimeMinutes?.takeIf { it > 0 }?.let { "${it} min" }
                                                        },
                                                        if (ep.absoluteEpisodeNumber != null && ep.absoluteEpisodeNumber != ep.episodeNumber) {
                                                            "Ép. ${ep.absoluteEpisodeNumber}"
                                                        } else null
                                                    ).joinToString(" · ")
                                                    if (epMeta.isNotBlank()) {
                                                        Text(
                                                            text = epMeta,
                                                            color = if (isFutureEp) GemioColors.AmberWarn else GemioColors.TextMuted,
                                                            fontSize = 12.sp,
                                                            fontWeight = if (isFutureEp) FontWeight.SemiBold else FontWeight.Normal
                                                        )
                                                    }
                                                }
                                            }

                                            if (ep.overview.isNotBlank()) {
                                                Text(
                                                    text = ep.overview,
                                                    color = Color(0xB8EBEBF5),
                                                    fontSize = 13.sp,
                                                    lineHeight = 18.sp,
                                                    maxLines = 3,
                                                    overflow = TextOverflow.Ellipsis
                                                )
                                            }
                                        }

                                        HorizontalDivider(
                                            color = Color(0x12FFFFFF),
                                            thickness = 1.dp,
                                            modifier = Modifier.padding(horizontal = pad)
                                        )
                                    }
                                }
                            }
                        }

                            // Barre supérieure fixe avec dégradé protecteur sous la barre d'état (empêche le texte de passer sous l'heure)
                            Box(
                                modifier = Modifier
                                    .align(Alignment.TopCenter)
                                    .fillMaxWidth()
                                    .background(
                                        Brush.verticalGradient(
                                            listOf(
                                                Color(0xF50B0B0E),
                                                Color(0xC00B0B0E),
                                                Color.Transparent
                                            )
                                        )
                                    )
                                    .statusBarsPadding()
                                    .padding(horizontal = pad, vertical = 10.dp)
                            ) {
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Box(
                                        modifier = Modifier
                                            .size(38.dp)
                                            .clip(CircleShape)
                                            .background(Color(0xA6000000))
                                            .border(1.dp, Color(0x28FFFFFF), CircleShape)
                                            .clickable(onClick = onBack),
                                        contentAlignment = Alignment.Center
                                    ) {
                                        Icon(
                                            Icons.AutoMirrored.Rounded.ArrowBack,
                                            contentDescription = "Retour",
                                            tint = Color.White,
                                            modifier = Modifier.size(19.dp)
                                        )
                                    }

                                    Box(
                                        modifier = Modifier
                                            .size(38.dp)
                                            .clip(CircleShape)
                                            .background(Color(0xA6000000))
                                            .border(1.dp, Color(0x28FFFFFF), CircleShape)
                                            .clickable { toggleFavorite(curDetail) },
                                        contentAlignment = Alignment.Center
                                    ) {
                                        Icon(
                                            imageVector = if (isFavorite) Icons.Rounded.Bookmark else Icons.Rounded.BookmarkBorder,
                                            contentDescription = if (isFavorite) "Retirer de ma liste" else "Ajouter à ma liste",
                                            tint = if (isFavorite) GemioColors.NetflixRedSoft else Color.White,
                                            modifier = Modifier.size(19.dp)
                                        )
                                    }
                                }
                            }
                        }
                    } else {
                        // =========================================================
                        // VUE 2 : PAGE DÉDIÉE « SOURCES » (s'ouvre au clic sur un épisode / film)
                        // =========================================================
                        val activeEp = selectedEpisode
                        Column(
                            modifier = Modifier
                                .fillMaxSize()
                                .background(GemioColors.DeepVoid)
                        ) {
                            // En-tête fixe propre de la page Sources
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .background(Color(0xFA0B0B0E))
                                    .statusBarsPadding()
                                    .padding(horizontal = pad, vertical = 12.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(12.dp)
                            ) {
                                Box(
                                    modifier = Modifier
                                        .size(38.dp)
                                        .clip(CircleShape)
                                        .background(Color(0x1CFFFFFF))
                                        .clickable {
                                            sourceSearchJob?.cancel()
                                            showSourcesPage = false
                                        },
                                    contentAlignment = Alignment.Center
                                ) {
                                    Icon(
                                        Icons.AutoMirrored.Rounded.ArrowBack,
                                        contentDescription = "Retour aux épisodes",
                                        tint = Color.White,
                                        modifier = Modifier.size(20.dp)
                                    )
                                }

                                Column(modifier = Modifier.weight(1f)) {
                                    Text(
                                        text = curDetail.item.title,
                                        color = Color.White,
                                        fontSize = 16.sp,
                                        fontWeight = FontWeight.ExtraBold,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                    Text(
                                        text = activeEp?.let { "${it.cardCode} · ${it.name}" }
                                            ?: listOfNotNull("Sources disponibles", curDetail.item.releaseYear).joinToString(" · "),
                                        color = GemioColors.TextSecondary,
                                        fontSize = 12.sp,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                }

                                Box(
                                    modifier = Modifier
                                        .size(38.dp)
                                        .clip(CircleShape)
                                        .background(Color(0x18FFFFFF))
                                        .clickable(enabled = !searchingSources) {
                                            runSourceSearch(
                                                curDetail,
                                                activeEp?.seasonNumber,
                                                activeEp?.episodeNumber
                                            )
                                        },
                                    contentAlignment = Alignment.Center
                                ) {
                                    Icon(
                                        Icons.Rounded.Refresh,
                                        contentDescription = "Actualiser les sources",
                                        tint = Color.White,
                                        modifier = Modifier.size(19.dp)
                                    )
                                }
                            }
                            HorizontalDivider(color = Color(0x16FFFFFF), thickness = 1.dp)

                            val activeRelease = remember(curDetail, activeEp) {
                                if (curDetail.item.mediaType == MediaType.MOVIE) {
                                    ReleaseAvailabilityEvaluator.evaluateTitle(curDetail)
                                } else {
                                    ReleaseAvailabilityEvaluator.evaluateEpisode(activeEp, curDetail)
                                }
                            }
                            val qualityWarning = remember(activeRelease, curDetail.item.mediaType, displayedSources) {
                                ReleaseAvailabilityEvaluator.buildRecentQualityWarning(
                                    availability = activeRelease,
                                    mediaType = curDetail.item.mediaType,
                                    displayedSources = displayedSources
                                )
                            }

                            LazyColumn(
                                modifier = Modifier.fillMaxSize(),
                                contentPadding = PaddingValues(top = 14.dp, bottom = if (isTv) 44.dp else 56.dp),
                                verticalArrangement = Arrangement.spacedBy(12.dp)
                            ) {
                                if (fallbackNotice != null) {
                                    item(key = "sources_fallback_notice") {
                                        Row(
                                            modifier = Modifier
                                                .fillMaxWidth()
                                                .padding(horizontal = pad)
                                                .clip(RoundedCornerShape(14.dp))
                                                .background(GemioColors.NetflixRed.copy(alpha = 0.16f))
                                                .border(1.dp, GemioColors.NetflixRed.copy(alpha = 0.4f), RoundedCornerShape(14.dp))
                                                .padding(horizontal = 14.dp, vertical = 12.dp),
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.spacedBy(10.dp)
                                        ) {
                                            Icon(
                                                Icons.Rounded.Info,
                                                contentDescription = null,
                                                tint = GemioColors.NetflixRedSoft,
                                                modifier = Modifier.size(18.dp)
                                            )
                                            Text(
                                                text = fallbackNotice.orEmpty(),
                                                color = Color.White,
                                                fontSize = 13.sp,
                                                lineHeight = 18.sp,
                                                modifier = Modifier.weight(1f)
                                            )
                                            Text(
                                                text = "OK",
                                                color = GemioColors.TextSecondary,
                                                fontSize = 12.sp,
                                                fontWeight = FontWeight.Bold,
                                                modifier = Modifier.clickable { fallbackNotice = null }
                                            )
                                        }
                                    }
                                }

                                // Résumé réseau + compteurs + filtres
                                item(key = "sources_controls") {
                                    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                                        searchResult?.let { res ->
                                            val maxCap = StreamRanker.maxResultsFor(selectedProviders)
                                            Row(
                                                modifier = Modifier
                                                    .fillMaxWidth()
                                                    .padding(horizontal = pad),
                                                horizontalArrangement = Arrangement.SpaceBetween,
                                                verticalAlignment = Alignment.CenterVertically
                                            ) {
                                                Text(
                                                    text = "${displayedSources.size} sources (max $maxCap) · Torrentio : ${res.torrentioCount}" +
                                                        if (res.addonCount > 0) " · Addons : ${res.addonCount}" else "",
                                                    color = GemioColors.TextMuted,
                                                    fontSize = 12.sp
                                                )
                                                Row(
                                                    verticalAlignment = Alignment.CenterVertically,
                                                    horizontalArrangement = Arrangement.spacedBy(4.dp)
                                                ) {
                                                    Icon(Icons.Rounded.Wifi, contentDescription = null, tint = GemioColors.TextMuted, modifier = Modifier.size(13.dp))
                                                    Text(res.networkProfile.summary, color = GemioColors.TextMuted, fontSize = 11.sp)
                                                }
                                            }
                                        }

                                        val availableProviders = buildList {
                                            add(ProviderFilter.TORRENTIO)
                                            if ((searchResult?.addonCount ?: 0) > 0) {
                                                add(ProviderFilter.STREMIO_ADDON)
                                            }
                                        }
                                        if (availableProviders.size > 1) {
                                            LazyRow(
                                                contentPadding = PaddingValues(horizontal = pad),
                                                horizontalArrangement = Arrangement.spacedBy(8.dp)
                                            ) {
                                                item(key = "provider_all") {
                                                    LiquidGlassChip(
                                                        label = "Toutes sources (15)",
                                                        selected = selectedProviders.isEmpty(),
                                                        onClick = { selectedProviders = emptySet() }
                                                    )
                                                }
                                                items(availableProviders, key = { it.name }) { pf ->
                                                    val isSel = pf in selectedProviders
                                                    LiquidGlassChip(
                                                        label = pf.label,
                                                        selected = isSel,
                                                        onClick = {
                                                            selectedProviders = if (isSel) {
                                                                selectedProviders - pf
                                                            } else {
                                                                selectedProviders + pf
                                                            }
                                                        }
                                                    )
                                                }
                                            }
                                        }

                                        LazyRow(
                                            contentPadding = PaddingValues(horizontal = pad),
                                            horizontalArrangement = Arrangement.spacedBy(8.dp)
                                        ) {
                                            items(StreamFilterMode.entries, key = { it.name }) { mode ->
                                                LiquidGlassChip(
                                                    label = mode.label,
                                                    selected = filterMode == mode,
                                                    onClick = { filterMode = mode }
                                                )
                                            }
                                        }

                                        if (lastResolvedPlayback != null) {
                                            LiquidGlassButton(
                                                onClick = { fallbackDialogPlayback = lastResolvedPlayback },
                                                modifier = Modifier
                                                    .fillMaxWidth()
                                                    .padding(horizontal = pad)
                                            ) {
                                                Icon(Icons.Rounded.Build, contentDescription = null, tint = GemioColors.AmberWarn, modifier = Modifier.size(18.dp))
                                                Text(
                                                    "Ça ne marche pas ? Essayer une autre app (VLC, Nova…)",
                                                    color = Color.White,
                                                    fontSize = 13.sp,
                                                    fontWeight = FontWeight.Medium
                                                )
                                            }
                                        }

                                        if (playbackError != null) {
                                            ContentSurfaceCard(
                                                borderColor = GemioColors.RoseDanger.copy(alpha = 0.5f),
                                                contentPadding = PaddingValues(13.dp),
                                                modifier = Modifier
                                                    .fillMaxWidth()
                                                    .padding(horizontal = pad)
                                            ) {
                                                Text(playbackError.orEmpty(), color = GemioColors.RoseDanger, fontSize = 13.sp)
                                            }
                                        }
                                    }
                                }

                                // Liste des sources (ou messages dédiés si non sorti / sorti récemment)
                                if (activeRelease.state == ReleaseState.NOT_YET_RELEASED) {
                                    item(key = "sources_not_released") {
                                        ContentSurfaceCard(
                                            modifier = Modifier
                                                .fillMaxWidth()
                                                .padding(horizontal = pad)
                                        ) {
                                            Column(
                                                modifier = Modifier.fillMaxWidth(),
                                                horizontalAlignment = Alignment.CenterHorizontally,
                                                verticalArrangement = Arrangement.spacedBy(10.dp)
                                            ) {
                                                Icon(
                                                    Icons.Rounded.Schedule,
                                                    contentDescription = null,
                                                    tint = GemioColors.AmberWarn,
                                                    modifier = Modifier.size(34.dp)
                                                )
                                                Text(
                                                    text = activeRelease.emptySourcesTitle.orEmpty(),
                                                    fontWeight = FontWeight.Bold,
                                                    fontSize = 16.sp,
                                                    color = Color.White
                                                )
                                                Text(
                                                    text = activeRelease.emptySourcesBody.orEmpty(),
                                                    color = GemioColors.TextSecondary,
                                                    fontSize = 13.sp,
                                                    lineHeight = 19.sp
                                                )
                                            }
                                        }
                                    }
                                } else if (searchingSources) {
                                    item(key = "sources_loading") {
                                        Box(
                                            modifier = Modifier
                                                .fillMaxWidth()
                                                .padding(vertical = 48.dp),
                                            contentAlignment = Alignment.Center
                                        ) {
                                            Column(
                                                horizontalAlignment = Alignment.CenterHorizontally,
                                                verticalArrangement = Arrangement.spacedBy(12.dp)
                                            ) {
                                                CircularProgressIndicator(color = GemioColors.NetflixRed, strokeWidth = 3.dp)
                                                Text(
                                                    "Recherche des sources & vérification du cache…",
                                                    color = GemioColors.TextSecondary,
                                                    fontSize = 13.sp
                                                )
                                            }
                                        }
                                    }
                                } else if (displayedSources.isEmpty()) {
                                    item(key = "sources_empty") {
                                        if (activeRelease.state == ReleaseState.RECENTLY_RELEASED) {
                                            ContentSurfaceCard(
                                                borderColor = GemioColors.AmberWarn.copy(alpha = 0.35f),
                                                modifier = Modifier
                                                    .fillMaxWidth()
                                                    .padding(horizontal = pad)
                                            ) {
                                                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                                                    Row(
                                                        verticalAlignment = Alignment.CenterVertically,
                                                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                                                    ) {
                                                        Icon(
                                                            Icons.Rounded.Schedule,
                                                            contentDescription = null,
                                                            tint = GemioColors.AmberWarn,
                                                            modifier = Modifier.size(20.dp)
                                                        )
                                                        Text(
                                                            text = activeRelease.emptySourcesTitle.orEmpty(),
                                                            fontWeight = FontWeight.Bold,
                                                            fontSize = 15.sp,
                                                            color = Color.White
                                                        )
                                                    }
                                                    Text(
                                                        text = activeRelease.emptySourcesBody.orEmpty(),
                                                        color = GemioColors.TextSecondary,
                                                        fontSize = 13.sp,
                                                        lineHeight = 19.sp
                                                    )
                                                    val rawCount = searchResult?.allRawSources?.size ?: 0
                                                    if (rawCount > 0 && filterMode != StreamFilterMode.SHOW_EVERYTHING) {
                                                        LiquidGlassButton(onClick = { filterMode = StreamFilterMode.SHOW_EVERYTHING }) {
                                                            Icon(Icons.Rounded.Search, contentDescription = null, tint = Color.White, modifier = Modifier.size(17.dp))
                                                            Text("Voir toutes les pistes ($rawCount)", color = Color.White, fontSize = 13.sp)
                                                        }
                                                    }
                                                }
                                            }
                                        } else {
                                            ContentSurfaceCard(
                                                modifier = Modifier
                                                    .fillMaxWidth()
                                                    .padding(horizontal = pad)
                                            ) {
                                                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                                                    Text("Aucune source pour ce filtre", fontWeight = FontWeight.SemiBold, fontSize = 15.sp, color = Color.White)
                                                    Text(
                                                        "Essayez « Tout afficher » (certains titres ne précisent pas la langue dans le nom de fichier).",
                                                        color = GemioColors.TextSecondary,
                                                        fontSize = 13.sp,
                                                        lineHeight = 19.sp
                                                    )
                                                    LiquidGlassButton(onClick = { filterMode = StreamFilterMode.SHOW_EVERYTHING }) {
                                                        Icon(Icons.Rounded.Search, contentDescription = null, tint = Color.White, modifier = Modifier.size(17.dp))
                                                        Text("Tout afficher", color = Color.White, fontSize = 13.sp)
                                                    }
                                                }
                                            }
                                        }
                                    }
                                } else {
                                    if (qualityWarning != null) {
                                        item(key = "sources_recent_quality_warning") {
                                            Row(
                                                modifier = Modifier
                                                    .fillMaxWidth()
                                                    .padding(horizontal = pad)
                                                    .clip(RoundedCornerShape(14.dp))
                                                    .background(GemioColors.AmberWarn.copy(alpha = 0.11f))
                                                    .border(1.dp, GemioColors.AmberWarn.copy(alpha = 0.35f), RoundedCornerShape(14.dp))
                                                    .padding(horizontal = 14.dp, vertical = 12.dp),
                                                verticalAlignment = Alignment.Top,
                                                horizontalArrangement = Arrangement.spacedBy(10.dp)
                                            ) {
                                                Icon(
                                                    Icons.Rounded.WarningAmber,
                                                    contentDescription = null,
                                                    tint = GemioColors.AmberWarn,
                                                    modifier = Modifier
                                                        .padding(top = 2.dp)
                                                        .size(19.dp)
                                                )
                                                Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
                                                    Text(
                                                        text = qualityWarning.title,
                                                        color = Color(0xFFFFE07D),
                                                        fontWeight = FontWeight.Bold,
                                                        fontSize = 13.5.sp
                                                    )
                                                    Text(
                                                        text = qualityWarning.body,
                                                        color = Color(0xCCFFFFFF),
                                                        fontSize = 12.5.sp,
                                                        lineHeight = 18.sp
                                                    )
                                                }
                                            }
                                        }
                                    }
                                    items(displayedSources, key = { it.id }) { source ->
                                        StreamSourceCard(
                                            source = source,
                                            isResolving = resolvingSourceId == source.id,
                                            onPlay = { resolveAndPlay(source) },
                                            modifier = Modifier.padding(horizontal = pad),
                                            onDownloadOffline = if (source.canDownloadOffline) {
                                                { resolveAndDownload(source) }
                                            } else null
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    fallbackDialogPlayback?.let { pb ->
        FallbackPlayerDialog(
            streamUrl = pb.streamUrl,
            title = pb.title,
            onDismiss = { fallbackDialogPlayback = null },
            onUseInternalPlayer = { launchResolved(pb, forceInternal = true) }
        )
    }
}
