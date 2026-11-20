package com.gemio.app.ui.screens.detail

import android.widget.Toast
import androidx.compose.foundation.background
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
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.Build
import androidx.compose.material.icons.rounded.Favorite
import androidx.compose.material.icons.rounded.FavoriteBorder
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.Shield
import androidx.compose.material.icons.rounded.Wifi
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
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
import com.gemio.app.ui.components.PrivateTrackerConfirmDialog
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

    var detail by remember { mutableStateOf<MediaDetail?>(null) }
    var loadingDetail by remember { mutableStateOf(true) }
    var detailError by remember { mutableStateOf<String?>(null) }

    var selectedSeason by remember { mutableIntStateOf(1) }
    var episodes by remember { mutableStateOf<List<EpisodeItem>>(emptyList()) }
    var selectedEpisode by remember { mutableStateOf<EpisodeItem?>(null) }

    var searchResult by remember { mutableStateOf<SourceSearchResult?>(null) }
    var filterMode by remember { mutableStateOf(StreamFilterMode.ALL_ELIGIBLE) }
    var selectedProviders by remember { mutableStateOf<Set<ProviderFilter>>(emptySet()) }
    var displayedSources by remember { mutableStateOf<List<StreamSource>>(emptyList()) }
    var searchingSources by remember { mutableStateOf(false) }

    var resolvingSourceId by remember { mutableStateOf<String?>(null) }
    var pendingPrivateConfirmSource by remember { mutableStateOf<StreamSource?>(null) }
    var lastResolvedPlayback by remember { mutableStateOf<ResolvedPlayback?>(null) }
    var fallbackDialogPlayback by remember { mutableStateOf<ResolvedPlayback?>(null) }
    var playbackError by remember { mutableStateOf<String?>(null) }

    val pad = glassPaddingForTv(isTv)

    fun runSourceSearch(
        currentDetail: MediaDetail,
        season: Int?,
        episode: Int?,
        includePrivate: Boolean = false
    ) {
        val currentSettings = settings ?: return
        scope.launch {
            searchingSources = true
            playbackError = null
            runCatching {
                container.sourceOrchestrator.searchSources(
                    detail = currentDetail,
                    settings = currentSettings,
                    season = season,
                    episode = episode,
                    includePrivateTrackersExplicitly = includePrivate,
                    filterMode = filterMode,
                    selectedProviders = selectedProviders
                )
            }.onSuccess { res ->
                searchResult = res
                displayedSources = res.rankedSources
            }.onFailure { err ->
                playbackError = err.message ?: "Erreur lors de la recherche des sources"
            }
            searchingSources = false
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
            val progressKey = if (curDetail.item.mediaType == MediaType.MOVIE) {
                "movie:${curDetail.item.id}"
            } else {
                "tv:${curDetail.item.id}:${selectedEpisode?.seasonNumber ?: 1}:${selectedEpisode?.episodeNumber ?: 1}"
            }
            val savedPos = container.database.watchProgressDao().getByKey(progressKey)?.positionMs ?: 0L

            when {
                forceInternal || curSettings.playerMode == PlayerMode.INTERNAL_MEDIA3 -> {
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
                        season = selectedEpisode?.seasonNumber,
                        episode = selectedEpisode?.episodeNumber,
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

    fun resolveAndPlay(source: StreamSource, bypassPrivateConfirm: Boolean = false) {
        val curSettings = settings ?: return
        val curDetail = detail ?: return
        if (source.provider.isPrivateTracker && !source.isCachedOnTorBox && curSettings.confirmBeforePrivateUncached && !bypassPrivateConfirm) {
            pendingPrivateConfirmSource = source
            return
        }
        scope.launch {
            resolvingSourceId = source.id
            playbackError = null
            val ep = selectedEpisode
            val fullTitle = curDetail.item.title
            val sub = ep?.let { "${it.code} · ${it.name}" }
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
                playbackError = err.message ?: "Impossible de préparer le flux TorBox"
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
                    subtitle = ep?.let { "${it.code} · ${it.name}" },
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

                // Saisons & Épisodes
                if (curDetail.seasons.isNotEmpty()) {
                    item(key = "seasons_episodes") {
                        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                            Text(
                                text = "Saisons & Épisodes",
                                fontWeight = FontWeight.Bold,
                                fontSize = 19.sp,
                                color = Color.White,
                                modifier = Modifier.padding(horizontal = pad)
                            )
                            LazyRow(
                                contentPadding = PaddingValues(horizontal = pad),
                                horizontalArrangement = Arrangement.spacedBy(8.dp)
                            ) {
                                items(curDetail.seasons, key = { it.seasonNumber }) { season ->
                                    LiquidGlassChip(
                                        label = season.name,
                                        selected = selectedSeason == season.seasonNumber,
                                        onClick = {
                                            selectedSeason = season.seasonNumber
                                            val key = settings?.tmdbApiKey.orEmpty()
                                            scope.launch {
                                                runCatching {
                                                    container.tmdbApi.getSeasonEpisodes(key, tmdbId, season.seasonNumber)
                                                }.onSuccess { eps ->
                                                    episodes = eps
                                                    selectedEpisode = eps.firstOrNull()
                                                    selectedEpisode?.let { ep ->
                                                        runSourceSearch(curDetail, ep.seasonNumber, ep.episodeNumber)
                                                    }
                                                }
                                            }
                                        }
                                    )
                                }
                            }
                            LazyRow(
                                contentPadding = PaddingValues(horizontal = pad),
                                horizontalArrangement = Arrangement.spacedBy(10.dp)
                            ) {
                                items(episodes, key = { "${it.seasonNumber}:${it.episodeNumber}" }) { ep ->
                                    val isSel = selectedEpisode?.episodeNumber == ep.episodeNumber &&
                                        selectedEpisode?.seasonNumber == ep.seasonNumber
                                    ContentSurfaceCard(
                                        onClick = {
                                            selectedEpisode = ep
                                            runSourceSearch(curDetail, ep.seasonNumber, ep.episodeNumber)
                                        },
                                        containerColor = if (isSel) GemioColors.SurfaceElevated else GemioColors.SurfaceGrouped,
                                        borderColor = if (isSel) Color.White else GemioColors.SubtleBorder,
                                        modifier = Modifier.width(216.dp),
                                        contentPadding = PaddingValues(13.dp),
                                        shape = RoundedCornerShape(14.dp)
                                    ) {
                                        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                            Text(
                                                text = ep.code,
                                                color = if (isSel) Color.White else GemioColors.TextMuted,
                                                fontSize = 12.sp,
                                                fontWeight = FontWeight.SemiBold
                                            )
                                            Text(
                                                text = ep.name,
                                                color = Color.White,
                                                fontWeight = FontWeight.SemiBold,
                                                fontSize = 14.sp,
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis
                                            )
                                        }
                                    }
                                }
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
                                if (res.privateTrackersQueried) {
                                    if (settings?.c411Enabled == true) add("C411 : ${res.c411Count}")
                                    if (settings?.tr4kerEnabled == true) add("Tr4ker : ${res.tr4kerCount}")
                                }
                            }
                            Text(
                                text = summaryParts.joinToString("  ·  "),
                                color = GemioColors.TextMuted,
                                fontSize = 12.sp,
                                modifier = Modifier.padding(horizontal = pad)
                            )
                        }

                        // Filtre multi-sélection par provenance (1 source = max 10, 2/3 ou toutes = max 15)
                        val availableProviders = buildList {
                            add(ProviderFilter.TORRENTIO)
                            if (settings?.c411Enabled == true && !settings?.c411ApiKey.isNullOrBlank()) {
                                add(ProviderFilter.C411)
                            }
                            if (settings?.tr4kerEnabled == true && !settings?.tr4kerApiKey.isNullOrBlank()) {
                                add(ProviderFilter.TR4KER)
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
                                            // Si l'utilisateur sélectionne C411 ou Tr4ker et qu'ils n'ont pas encore été interrogés, on lance la recherche
                                            val needsPrivateQuery = (pf == ProviderFilter.C411 || pf == ProviderFilter.TR4KER) &&
                                                !isSel &&
                                                searchResult?.privateTrackersQueried == false
                                            if (needsPrivateQuery) {
                                                runSourceSearch(
                                                    currentDetail = curDetail,
                                                    season = selectedEpisode?.seasonNumber,
                                                    episode = selectedEpisode?.episodeNumber,
                                                    includePrivate = true
                                                )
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

                        val res = searchResult
                        if (res != null && res.privateTrackersAvailable && !res.privateTrackersQueried) {
                            LiquidGlassButton(
                                onClick = {
                                    runSourceSearch(
                                        currentDetail = curDetail,
                                        season = selectedEpisode?.seasonNumber,
                                        episode = selectedEpisode?.episodeNumber,
                                        includePrivate = true
                                    )
                                },
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(horizontal = pad)
                            ) {
                                Icon(Icons.Rounded.Shield, contentDescription = null, tint = GemioColors.AmberWarn, modifier = Modifier.size(18.dp))
                                Text(
                                    "Chercher aussi sur vos trackers privés (C411 / Tr4ker)",
                                    color = Color.White,
                                    fontSize = 13.sp,
                                    fontWeight = FontWeight.Medium
                                )
                            }
                        } else if (res?.usedAutomaticPrivateFallback == true) {
                            Text(
                                text = "Aucune VF en cache sur Torrentio : recherche étendue automatiquement à vos trackers privés.",
                                color = GemioColors.AmberWarn,
                                fontSize = 12.sp,
                                modifier = Modifier.padding(horizontal = pad)
                            )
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
                                Text("Recherche sur Torrentio & vérification du cache TorBox…", color = GemioColors.TextSecondary, fontSize = 13.sp)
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
                                    "Essayez « Tout afficher » (certains vieux films ne précisent pas la langue dans le titre) ou lancez une recherche sur vos trackers privés.",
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

    pendingPrivateConfirmSource?.let { src ->
        PrivateTrackerConfirmDialog(
            source = src,
            onConfirm = {
                pendingPrivateConfirmSource = null
                resolveAndPlay(src, bypassPrivateConfirm = true)
            },
            onDismiss = { pendingPrivateConfirmSource = null }
        )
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
