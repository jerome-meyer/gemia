package com.gemio.app.ui.screens.detail

import android.widget.Toast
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
import androidx.compose.material.icons.rounded.Build
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.ExpandLess
import androidx.compose.material.icons.rounded.ExpandMore
import androidx.compose.material.icons.rounded.Favorite
import androidx.compose.material.icons.rounded.FavoriteBorder
import androidx.compose.material.icons.rounded.Info
import androidx.compose.material.icons.rounded.Movie
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.Wifi
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.lifecycle.compose.LifecycleResumeEffect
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
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import coil3.compose.AsyncImage
import com.gemio.app.AppContainer
import com.gemio.app.core.database.FavoriteEntity
import com.gemio.app.data.player.ExternalPlayerHelper
import com.gemio.app.domain.engine.SourceSearchResult
import com.gemio.app.domain.model.EpisodeItem
import com.gemio.app.domain.model.MediaDetail
import com.gemio.app.domain.model.MediaType
import com.gemio.app.domain.model.PlayerMode
import com.gemio.app.domain.model.ProviderFilter
import com.gemio.app.domain.model.ResolvedPlayback
import com.gemio.app.domain.model.StreamFilterMode
import com.gemio.app.domain.model.StreamSource
import com.gemio.app.ui.components.StreamSourceCard
import com.gemio.app.ui.screens.player.FallbackPlayerDialog
import com.gemio.app.ui.screens.player.PlayerActivity
import com.gemio.app.ui.theme.ContentSurfaceCard
import com.gemio.app.ui.theme.GemioColors
import com.gemio.app.ui.theme.GlassVariant
import com.gemio.app.ui.theme.LiquidGlassButton
import com.gemio.app.ui.theme.LiquidGlassChip
import com.gemio.app.ui.theme.LiquidGlassOrb
import com.gemio.app.ui.theme.LocalHazeState
import com.gemio.app.ui.theme.glassPaddingForTv
import dev.chrisbanes.haze.hazeSource
import dev.chrisbanes.haze.rememberHazeState
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch

private val DetailBackdropFade = Brush.verticalGradient(
    colors = listOf(Color(0x66000000), Color(0x44000000), Color(0xDD000000), GemioColors.DeepVoid)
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

    var detail by remember { mutableStateOf<MediaDetail?>(null) }
    var loadingDetail by remember { mutableStateOf(true) }
    var detailError by remember { mutableStateOf<String?>(null) }

    var selectedSeason by remember { mutableIntStateOf(1) }
    var episodes by remember { mutableStateOf<List<EpisodeItem>>(emptyList()) }
    var selectedEpisode by remember { mutableStateOf<EpisodeItem?>(null) }
    var seasonDropdownExpanded by remember { mutableStateOf(false) }
    var showAllEpisodes by remember { mutableStateOf(false) }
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
            if (loaded.item.mediaType == MediaType.MOVIE) {
                runSourceSearch(loaded, null, null)
            } else {
                val firstSeason = loaded.seasons.firstOrNull()?.seasonNumber ?: 1
                selectedSeason = firstSeason
                runCatching {
                    container.tmdbApi.getSeasonEpisodes(key, tmdbId, firstSeason)
                }.onSuccess { eps ->
                    episodes = eps
                    val firstEp = eps.firstOrNull()
                    selectedEpisode = firstEp
                    if (firstEp != null) {
                        runSourceSearch(loaded, firstEp.seasonNumber, firstEp.episodeNumber)
                    }
                }
            }
        }.onFailure { err ->
            detailError = err.message ?: "Impossible de charger la fiche"
        }
        loadingDetail = false
    }

    // Au retour du lecteur : si « Épisode suivant » n'a pas trouvé le même fournisseur, bascule directement sur l'épisode suivant
    LifecycleResumeEffect(detail, settings?.tmdbApiKey) {
        val pending = container.pendingEpisodeFallback
        val curDetail = detail
        if (pending != null && pending.tmdbId == tmdbId && curDetail != null) {
            container.pendingEpisodeFallback = null
            fallbackNotice = pending.notice
            val key = settings?.tmdbApiKey.orEmpty()
            if (selectedSeason != pending.season && key.isNotBlank()) {
                selectedSeason = pending.season
                showAllEpisodes = false
                seasonLoadJob?.cancel()
                seasonLoadJob = scope.launch {
                    runCatching {
                        container.tmdbApi.getSeasonEpisodes(key, tmdbId, pending.season)
                    }.onSuccess { eps ->
                        episodes = eps
                        val targetEp = eps.firstOrNull { it.episodeNumber == pending.episode } ?: eps.firstOrNull()
                        selectedEpisode = targetEp
                        targetEp?.let { runSourceSearch(curDetail, it.seasonNumber, it.episodeNumber) }
                    }
                }
            } else {
                val targetEp = episodes.firstOrNull { it.episodeNumber == pending.episode }
                if (targetEp != null) {
                    selectedEpisode = targetEp
                }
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

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(GemioColors.DeepVoid)
    ) {
        if (loadingDetail) {
            Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                CircularProgressIndicator(color = Color.White, strokeWidth = 2.5.dp)
            }
        } else if (detailError != null || detail == null) {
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
        } else {
            val curDetail = detail!!
            LazyColumn(
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(bottom = if (isTv) 44.dp else 56.dp),
                verticalArrangement = Arrangement.spacedBy(18.dp)
            ) {
                // En-tête cinéma immersif + orbes circulaires iOS 26 Liquid Glass flottants (Retour / Ma Liste)
                item(key = "detail_hero") {
                    val detailHazeState = rememberHazeState()
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(if (isTv) 330.dp else 315.dp)
                    ) {
                        Box(
                            modifier = Modifier
                                .fillMaxSize()
                                .hazeSource(state = detailHazeState)
                        ) {
                            if (!curDetail.item.backdropUrl.isNullOrBlank()) {
                                AsyncImage(
                                    model = curDetail.item.backdropUrl,
                                    contentDescription = curDetail.item.title,
                                    contentScale = ContentScale.Crop,
                                    modifier = Modifier.fillMaxSize()
                                )
                            }
                            Box(modifier = Modifier.fillMaxSize().background(DetailBackdropFade))
                        }

                        // Orbes circulaires Clear Liquid Glass temps réel (signature iOS 26)
                        androidx.compose.runtime.CompositionLocalProvider(LocalHazeState provides detailHazeState) {
                            Row(
                                modifier = Modifier
                                    .align(Alignment.TopCenter)
                                    .fillMaxWidth()
                                    .statusBarsPadding()
                                    .padding(horizontal = pad, vertical = 12.dp),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                LiquidGlassOrb(
                                    onClick = onBack,
                                    size = 46.dp,
                                    variant = GlassVariant.CLEAR
                                ) {
                                    Icon(
                                        Icons.AutoMirrored.Rounded.ArrowBack,
                                        contentDescription = "Retour",
                                        tint = Color.White,
                                        modifier = Modifier.size(22.dp)
                                    )
                                }

                                LiquidGlassOrb(
                                    onClick = {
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
                                    },
                                    size = 46.dp,
                                    variant = GlassVariant.CLEAR
                                ) {
                                    Icon(
                                        imageVector = if (isFavorite) Icons.Rounded.Favorite else Icons.Rounded.FavoriteBorder,
                                        contentDescription = if (isFavorite) "Retirer de ma liste" else "Ajouter à ma liste",
                                        tint = if (isFavorite) GemioColors.RoseDanger else Color.White,
                                        modifier = Modifier.size(22.dp)
                                    )
                                }
                            }
                        }

                        // Titre + Poster posé en bas du backdrop
                        Row(
                            modifier = Modifier
                                .align(Alignment.BottomStart)
                                .fillMaxWidth()
                                .padding(horizontal = pad, vertical = 8.dp),
                            horizontalArrangement = Arrangement.spacedBy(16.dp),
                            verticalAlignment = Alignment.Bottom
                        ) {
                            if (!curDetail.item.posterUrl.isNullOrBlank()) {
                                AsyncImage(
                                    model = curDetail.item.posterUrl,
                                    contentDescription = curDetail.item.title,
                                    contentScale = ContentScale.Crop,
                                    modifier = Modifier
                                        .width(96.dp)
                                        .height(144.dp)
                                        .clip(RoundedCornerShape(12.dp))
                                        .background(GemioColors.SurfaceGrouped)
                                )
                            }
                            Column(
                                modifier = Modifier.weight(1f),
                                verticalArrangement = Arrangement.spacedBy(5.dp)
                            ) {
                                Text(
                                    text = curDetail.item.title,
                                    fontSize = 24.sp,
                                    lineHeight = 29.sp,
                                    fontWeight = FontWeight.Bold,
                                    letterSpacing = (-0.4).sp,
                                    color = Color.White,
                                    maxLines = 2,
                                    overflow = TextOverflow.Ellipsis
                                )
                                val metaLine = listOfNotNull(
                                    curDetail.item.mediaType.labelFr,
                                    curDetail.item.releaseYear,
                                    curDetail.runtimeMinutes?.let { "${it} min" },
                                    if (curDetail.item.voteAverage > 0) "★ %.1f".format(curDetail.item.voteAverage) else null
                                ).joinToString(" · ")
                                Text(metaLine, color = GemioColors.TextSecondary, fontSize = 13.sp, fontWeight = FontWeight.Medium)
                                if (curDetail.genres.isNotEmpty()) {
                                    Text(
                                        text = curDetail.genres.joinToString(" · "),
                                        color = GemioColors.TextMuted,
                                        fontSize = 12.sp,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                }
                            }
                        }
                    }
                }

                // Synopsis épuré
                if (curDetail.item.overview.isNotBlank()) {
                    item(key = "detail_overview") {
                        Text(
                            text = curDetail.item.overview,
                            color = GemioColors.TextSecondary,
                            fontSize = 14.sp,
                            lineHeight = 21.sp,
                            modifier = Modifier.padding(horizontal = pad)
                        )
                    }
                }

                // Notification contextuelle (retour depuis « Épisode suivant » si même fournisseur indisponible)
                if (fallbackNotice != null) {
                    item(key = "next_ep_fallback_notice") {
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

                // Saisons (menu déroulant) & Épisodes (liste verticale façon Netflix)
                if (curDetail.seasons.isNotEmpty()) {
                    item(key = "seasons_header") {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(horizontal = pad),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Column {
                                Text(
                                    text = "Épisodes",
                                    fontWeight = FontWeight.ExtraBold,
                                    fontSize = 20.sp,
                                    color = Color.White
                                )
                                Text(
                                    text = selectedEpisode?.let {
                                        "${episodes.size} ép. · Sélectionné : ${it.cardCode}"
                                    } ?: "Saison $selectedSeason",
                                    color = GemioColors.TextMuted,
                                    fontSize = 12.sp
                                )
                            }

                            if (curDetail.seasons.size > 1) {
                                Box {
                                    val activeSeasonObj = curDetail.seasons.firstOrNull { it.seasonNumber == selectedSeason }
                                    Row(
                                        modifier = Modifier
                                            .clip(RoundedCornerShape(12.dp))
                                            .background(GemioColors.SurfaceElevated)
                                            .border(1.dp, Color(0x28FFFFFF), RoundedCornerShape(12.dp))
                                            .clickable { seasonDropdownExpanded = true }
                                            .padding(horizontal = 14.dp, vertical = 9.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(6.dp)
                                    ) {
                                        Text(
                                            text = "Saison $selectedSeason" + (activeSeasonObj?.let { " (${it.episodeCount} ép.)" } ?: ""),
                                            color = Color.White,
                                            fontSize = 13.sp,
                                            fontWeight = FontWeight.Bold
                                        )
                                        Icon(
                                            imageVector = if (seasonDropdownExpanded) Icons.Rounded.ExpandLess else Icons.Rounded.ExpandMore,
                                            contentDescription = "Choisir une saison",
                                            tint = GemioColors.TextSecondary,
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
                                                        showAllEpisodes = false
                                                        val key = settings?.tmdbApiKey.orEmpty()
                                                        seasonLoadJob?.cancel()
                                                        seasonLoadJob = scope.launch {
                                                            runCatching {
                                                                container.tmdbApi.getSeasonEpisodes(key, tmdbId, season.seasonNumber)
                                                            }.onSuccess { eps ->
                                                                episodes = eps
                                                                selectedEpisode = eps.firstOrNull()
                                                                selectedEpisode?.let { ep ->
                                                                    runSourceSearch(curDetail, ep.seasonNumber, ep.episodeNumber)
                                                                }
                                                            }.onFailure { err ->
                                                                if (err is CancellationException) throw err
                                                            }
                                                        }
                                                    }
                                                }
                                            )
                                        }
                                    }
                                }
                            } else {
                                Box(
                                    modifier = Modifier
                                        .clip(RoundedCornerShape(10.dp))
                                        .background(Color(0x16FFFFFF))
                                        .border(1.dp, Color(0x20FFFFFF), RoundedCornerShape(10.dp))
                                        .padding(horizontal = 12.dp, vertical = 6.dp)
                                ) {
                                    Text(
                                        text = "Saison ${curDetail.seasons.first().seasonNumber}",
                                        color = GemioColors.TextSecondary,
                                        fontSize = 12.sp,
                                        fontWeight = FontWeight.SemiBold
                                    )
                                }
                            }
                        }
                    }

                    val maxCollapsed = 6
                    val visibleEpisodes = if (showAllEpisodes || episodes.size <= maxCollapsed) {
                        episodes
                    } else {
                        val firstChunk = episodes.take(maxCollapsed)
                        val activeEp = selectedEpisode
                        if (activeEp != null && firstChunk.none { it.episodeNumber == activeEp.episodeNumber }) {
                            firstChunk + activeEp
                        } else {
                            firstChunk
                        }
                    }

                    items(
                        items = visibleEpisodes,
                        key = { ep -> "ep_row_${ep.seasonNumber}_${ep.episodeNumber}" }
                    ) { ep ->
                        val isSel = selectedEpisode?.episodeNumber == ep.episodeNumber &&
                            selectedEpisode?.seasonNumber == ep.seasonNumber
                        val prog = episodeProgressMap["${ep.seasonNumber}:${ep.episodeNumber}"]
                        val ratio = if (prog != null && prog.durationMs > 0L) {
                            (prog.positionMs.toFloat() / prog.durationMs.toFloat()).coerceIn(0.03f, 1f)
                        } else 0f
                        val isWatched = ratio >= 0.9f

                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(horizontal = pad)
                                .clip(RoundedCornerShape(14.dp))
                                .background(if (isSel) Color(0xFF1D151A) else GemioColors.SurfaceGrouped)
                                .border(
                                    width = if (isSel) 1.5.dp else 0.75.dp,
                                    color = if (isSel) GemioColors.NetflixRed else Color(0x16FFFFFF),
                                    shape = RoundedCornerShape(14.dp)
                                )
                                .clickable {
                                    selectedEpisode = ep
                                    fallbackNotice = null
                                    runSourceSearch(curDetail, ep.seasonNumber, ep.episodeNumber)
                                }
                                .padding(10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(12.dp)
                        ) {
                            // Vignette 16:9 façon Netflix
                            Box(
                                modifier = Modifier
                                    .width(126.dp)
                                    .aspectRatio(16f / 9f)
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(GemioColors.SurfaceElevated)
                            ) {
                                if (!ep.stillUrl.isNullOrBlank()) {
                                    AsyncImage(
                                        model = ep.stillUrl,
                                        contentDescription = ep.name,
                                        contentScale = ContentScale.Crop,
                                        modifier = Modifier.fillMaxSize()
                                    )
                                } else {
                                    Icon(
                                        Icons.Rounded.Movie,
                                        contentDescription = null,
                                        tint = Color(0x50FFFFFF),
                                        modifier = Modifier.align(Alignment.Center).size(24.dp)
                                    )
                                }

                                Box(
                                    modifier = Modifier
                                        .align(Alignment.Center)
                                        .size(30.dp)
                                        .clip(CircleShape)
                                        .background(if (isSel) GemioColors.NetflixRed else Color(0x99000000))
                                        .border(1.dp, Color(0x4DFFFFFF), CircleShape),
                                    contentAlignment = Alignment.Center
                                ) {
                                    Icon(
                                        Icons.Rounded.PlayArrow,
                                        contentDescription = null,
                                        tint = Color.White,
                                        modifier = Modifier.size(18.dp)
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
                                            .padding(horizontal = 6.dp, vertical = 5.dp)
                                            .height(3.dp)
                                            .clip(CircleShape)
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
                                verticalArrangement = Arrangement.spacedBy(3.dp)
                            ) {
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Text(
                                        text = if (ep.absoluteEpisodeNumber != null && ep.absoluteEpisodeNumber != ep.episodeNumber) {
                                            ep.cardCode
                                        } else {
                                            "Épisode ${ep.episodeNumber}"
                                        },
                                        color = if (isSel) GemioColors.NetflixRedSoft else GemioColors.TextMuted,
                                        fontSize = 11.sp,
                                        fontWeight = FontWeight.Bold
                                    )
                                    if (ep.runtimeMinutes != null && ep.runtimeMinutes > 0) {
                                        Text(
                                            text = "${ep.runtimeMinutes} min",
                                            color = GemioColors.TextMuted,
                                            fontSize = 11.sp
                                        )
                                    }
                                }
                                Text(
                                    text = ep.name,
                                    color = Color.White,
                                    fontWeight = FontWeight.Bold,
                                    fontSize = 14.sp,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis
                                )
                                if (ep.overview.isNotBlank()) {
                                    Text(
                                        text = ep.overview,
                                        color = GemioColors.TextSecondary,
                                        fontSize = 12.sp,
                                        lineHeight = 16.sp,
                                        maxLines = 2,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                }
                            }
                        }
                    }

                    if (episodes.size > maxCollapsed) {
                        item(key = "episodes_toggle_more") {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(horizontal = pad)
                                    .clip(RoundedCornerShape(12.dp))
                                    .background(Color(0x12FFFFFF))
                                    .border(BorderStroke(1.dp, Color(0x1CFFFFFF)), RoundedCornerShape(12.dp))
                                    .clickable { showAllEpisodes = !showAllEpisodes }
                                    .padding(vertical = 10.dp),
                                horizontalArrangement = Arrangement.spacedBy(6.dp, Alignment.CenterHorizontally),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Icon(
                                    imageVector = if (showAllEpisodes) Icons.Rounded.ExpandLess else Icons.Rounded.ExpandMore,
                                    contentDescription = null,
                                    tint = Color.White,
                                    modifier = Modifier.size(18.dp)
                                )
                                Text(
                                    text = if (showAllEpisodes) "Réduire la liste" else "Afficher les ${episodes.size} épisodes",
                                    color = Color.White,
                                    fontSize = 13.sp,
                                    fontWeight = FontWeight.SemiBold
                                )
                            }
                        }
                    }
                }

                // En-tête Sources + Compteurs + Réseau + Filtres + Boutons Secours & Trackers privés
                item(key = "sources_header") {
                    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(horizontal = pad),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text(
                                text = selectedEpisode?.let { "Sources · ${it.code}" } ?: "Sources",
                                fontSize = 20.sp,
                                fontWeight = FontWeight.Bold,
                                color = Color.White
                            )
                            searchResult?.networkProfile?.let { net ->
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(5.dp)
                                ) {
                                    Icon(Icons.Rounded.Wifi, contentDescription = null, tint = GemioColors.TextSecondary, modifier = Modifier.size(14.dp))
                                    Text(net.summary, color = GemioColors.TextSecondary, fontSize = 12.sp)
                                }
                            }
                        }

                        searchResult?.let { res ->
                            val maxCap = com.gemio.app.domain.engine.StreamRanker.maxResultsFor(selectedProviders)
                            val summaryParts = buildList {
                                add("${displayedSources.size} affichées (max $maxCap)")
                                add("Torrentio : ${res.torrentioCount}")
                                if (res.addonCount > 0) add("Addons : ${res.addonCount}")
                            }
                            Text(
                                text = summaryParts.joinToString("  ·  "),
                                color = GemioColors.TextMuted,
                                fontSize = 12.sp,
                                modifier = Modifier.padding(horizontal = pad)
                            )
                        }

                        // Filtre multi-sélection par provenance si des addons personnalisés sont présents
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
                                    "Ça ne marche pas ? Essayer une autre application (VLC, Nova…)",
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

                // Liste des sources
                if (searchingSources) {
                    item(key = "sources_loading") {
                        Box(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(vertical = 32.dp),
                            contentAlignment = Alignment.Center
                        ) {
                            Column(
                                horizontalAlignment = Alignment.CenterHorizontally,
                                verticalArrangement = Arrangement.spacedBy(12.dp)
                            ) {
                                CircularProgressIndicator(color = Color.White, strokeWidth = 2.5.dp)
                                Text("Recherche sur Torrentio & vérification du cache TorBox / AllDebrid…", color = GemioColors.TextSecondary, fontSize = 13.sp)
                            }
                        }
                    }
                } else if (displayedSources.isEmpty()) {
                    item(key = "sources_empty") {
                        ContentSurfaceCard(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(horizontal = pad)
                        ) {
                            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                                Text("Aucune source pour ce filtre", fontWeight = FontWeight.SemiBold, fontSize = 15.sp, color = Color.White)
                                Text(
                                    "Essayez « Tout afficher » (certains vieux films ne précisent pas la langue dans le titre).",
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
                } else {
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

    fallbackDialogPlayback?.let { pb ->
        FallbackPlayerDialog(
            streamUrl = pb.streamUrl,
            title = pb.title,
            onDismiss = { fallbackDialogPlayback = null },
            onUseInternalPlayer = { launchResolved(pb, forceInternal = true) }
        )
    }
}
