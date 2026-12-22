package com.gemio.app.ui.components

import androidx.activity.compose.BackHandler
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.BookmarkBorder
import androidx.compose.material.icons.rounded.Casino
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Settings
import androidx.compose.material.icons.rounded.Star
import androidx.compose.material.icons.rounded.Tune
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.scale
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import coil3.compose.AsyncImage
import coil3.request.ImageRequest
import coil3.request.crossfade
import com.gemio.app.AppContainer
import com.gemio.app.core.database.FavoriteEntity
import com.gemio.app.data.remote.CatalogCategory
import com.gemio.app.data.remote.DiscoveryStyleFilter
import com.gemio.app.data.remote.EraFilter
import com.gemio.app.data.remote.MoodGenreFilter
import com.gemio.app.data.remote.RecommendationFilters
import com.gemio.app.domain.model.MediaItem
import com.gemio.app.domain.model.MediaType
import com.gemio.app.domain.model.TastePreferences
import com.gemio.app.ui.theme.GemioColors
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

private enum class RecommenderMode { SURPRISE, FILTERED }
private enum class FilteredStep { CONFIGURE, RESULT }
private enum class RevealStage { IDLE, THINKING, REVEALED }

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun RecommendSheet(
    open: Boolean,
    container: AppContainer,
    onDismiss: () -> Unit,
    onOpenDetail: (Int, MediaType) -> Unit,
    onOpenSettings: () -> Unit
) {
    if (!open) return

    val haptic = LocalHapticFeedback.current
    val settings by container.settingsRepository.settingsFlow.collectAsStateWithLifecycle(initialValue = null)
    val recentProgress by container.database.watchProgressDao().observeRecent()
        .collectAsStateWithLifecycle(initialValue = emptyList())
    val favorites by container.database.favoriteDao().observeAll()
        .collectAsStateWithLifecycle(initialValue = emptyList())

    val watchedKeys = remember(recentProgress) {
        recentProgress.map { "${it.mediaType}:${it.tmdbId}" }.toSet()
    }
    val favoriteKeys = remember(favorites) {
        favorites.map { it.key }.toSet()
    }

    val scope = rememberCoroutineScope()
    val scrollState = rememberScrollState()
    var mode by remember { mutableStateOf(RecommenderMode.SURPRISE) }
    var filteredStep by remember { mutableStateOf(FilteredStep.CONFIGURE) }
    var filters by remember { mutableStateOf(RecommendationFilters()) }
    var currentPick by remember { mutableStateOf<MediaItem?>(null) }
    var pool by remember { mutableStateOf<List<MediaItem>>(emptyList()) }
    var revealStage by remember { mutableStateOf(RevealStage.IDLE) }
    var revealSeq by remember { mutableIntStateOf(0) }
    var error by remember { mutableStateOf<String?>(null) }
    val seenInSession = remember { mutableStateListOf<String>().apply { addAll(container.discoveryHistory.snapshot()) } }

    val tmdbKey = settings?.tmdbApiKey?.trim().orEmpty()
    val taste = settings?.tastePreferences ?: TastePreferences.DEFAULT
    val tasteSignature = remember(taste) { taste.signature() }

    LaunchedEffect(tasteSignature) {
        pool = emptyList()
        if (currentPick != null && !TastePreferences.isItemAllowed(currentPick!!, taste)) {
            currentPick = null
            revealStage = RevealStage.IDLE
        }
    }

    fun rollSuggestion(
        targetMode: RecommenderMode,
        targetFilters: RecommendationFilters,
        reusePool: List<MediaItem>? = null
    ) {
        if (tmdbKey.isBlank()) {
            currentPick = null
            error = null
            revealStage = RevealStage.IDLE
            return
        }

        val mySeq = ++revealSeq
        error = null
        revealStage = RevealStage.THINKING
        if (targetMode == RecommenderMode.FILTERED) {
            filteredStep = FilteredStep.RESULT
        }
        haptic.performHapticFeedback(HapticFeedbackType.LongPress)

        scope.launch {
            val startedAt = System.currentTimeMillis()
            var chosen: MediaItem? = null
            var nextPool: List<MediaItem> = emptyList()
            var errMsg: String? = null

            if (!reusePool.isNullOrEmpty()) {
                val nextIdx = reusePool.indexOfFirst { item ->
                    val k = "${item.mediaType.name}:${item.id}"
                    k !in seenInSession && k !in watchedKeys
                }
                if (nextIdx >= 0) {
                    chosen = reusePool[nextIdx]
                    nextPool = reusePool.filterIndexed { index, _ -> index != nextIdx }
                }
            }

            if (chosen == null) {
                runCatching {
                    // Jusqu'à 4 tirages de pages aléatoires pour trouver des titres jamais proposés
                    var fetched: List<MediaItem> = emptyList()
                    var fresh: List<MediaItem> = emptyList()
                    repeat(4) {
                        if (fresh.isNotEmpty()) return@repeat
                        fetched = container.catalogCurator.fetchRecommendationPool(
                            apiKey = tmdbKey,
                            filters = targetFilters,
                            surpriseMe = targetMode == RecommenderMode.SURPRISE,
                            taste = taste
                        )
                        fresh = fetched.filter { item ->
                            val k = "${item.mediaType.name}:${item.id}"
                            k !in seenInSession && k !in watchedKeys
                        }
                    }
                    fresh.ifEmpty { fetched }
                }.onSuccess { usable ->
                    if (usable.isEmpty()) {
                        errMsg = "Aucun titre trouvé avec ces critères. Essayez d’élargir un filtre."
                    } else {
                        chosen = usable.first()
                        nextPool = usable.drop(1)
                    }
                }.onFailure { err ->
                    errMsg = err.message ?: "Erreur lors de la recherche d’une idée"
                }
            }

            // Courte pause cinéma sobre (~680ms min) pour laisser la transition respirer
            val elapsed = System.currentTimeMillis() - startedAt
            val minThinkingMs = 680L
            if (elapsed < minThinkingMs) {
                delay(minThinkingMs - elapsed)
            }

            if (mySeq != revealSeq) return@launch

            if (errMsg != null || chosen == null) {
                currentPick = null
                pool = emptyList()
                error = errMsg
                revealStage = RevealStage.IDLE
            } else {
                val pickedKey = "${chosen!!.mediaType.name}:${chosen!!.id}"
                seenInSession += pickedKey
                container.discoveryHistory.add(pickedKey)
                currentPick = chosen
                pool = nextPool
                revealStage = RevealStage.REVEALED
                haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
            }
        }
    }

    LaunchedEffect(open, tmdbKey) {
        if (open && tmdbKey.isNotBlank() && currentPick == null && revealStage == RevealStage.IDLE && mode == RecommenderMode.SURPRISE) {
            rollSuggestion(RecommenderMode.SURPRISE, filters, null)
        }
    }

    fun toggleFavorite(item: MediaItem) {
        scope.launch {
            val key = item.uniqueKey
            if (key in favoriteKeys) {
                container.database.favoriteDao().deleteByKey(key)
            } else {
                container.database.favoriteDao().upsert(
                    FavoriteEntity(
                        key = key,
                        tmdbId = item.id,
                        mediaType = item.mediaType.name,
                        title = item.title,
                        posterPath = item.posterPath,
                        backdropPath = item.backdropPath,
                        year = item.releaseYear,
                        rating = item.voteAverage
                    )
                )
            }
        }
    }

    val isFilteredFullResult = mode == RecommenderMode.FILTERED && filteredStep == FilteredStep.RESULT

    fun handleBack() {
        if (isFilteredFullResult) {
            revealSeq++
            revealStage = RevealStage.IDLE
            filteredStep = FilteredStep.CONFIGURE
        } else {
            onDismiss()
        }
    }

    // Page complète plein écran (100 % hauteur + largeur)
    Dialog(
        onDismissRequest = onDismiss,
        properties = DialogProperties(
            usePlatformDefaultWidth = false,
            decorFitsSystemWindows = false
        )
    ) {
        BackHandler(onBack = ::handleBack)

        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(GemioColors.DeepVoid)
        ) {
            // Lueur cinéma très discrète en haut de l'écran
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(260.dp)
                    .background(
                        Brush.verticalGradient(
                            listOf(
                                GemioColors.NetflixRed.copy(alpha = 0.11f),
                                Color.Transparent
                            )
                        )
                    )
            )

            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .navigationBarsPadding()
            ) {
                // En-tête fixe de la page plein écran
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(Color(0xE60B0B0E))
                        .statusBarsPadding()
                        .padding(horizontal = 16.dp, vertical = 12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    Box(
                        modifier = Modifier
                            .size(38.dp)
                            .clip(CircleShape)
                            .background(Color(0x1CFFFFFF))
                            .clickable(onClick = ::handleBack),
                        contentAlignment = Alignment.Center
                    ) {
                        Icon(
                            Icons.AutoMirrored.Rounded.ArrowBack,
                            contentDescription = "Retour",
                            tint = Color.White,
                            modifier = Modifier.size(20.dp)
                        )
                    }
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = "Surprise",
                            color = Color.White,
                            fontSize = 19.sp,
                            fontWeight = FontWeight.ExtraBold
                        )
                        Text(
                            text = if (isFilteredFullResult) {
                                "Proposition selon vos filtres"
                            } else {
                                "Laissez le hasard choisir ou affinez vos critères"
                            },
                            color = GemioColors.TextMuted,
                            fontSize = 12.sp,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                }
                HorizontalDivider(color = Color(0x14FFFFFF), thickness = 1.dp)

                // Cas 1 : Mode filtré -> étape résultat plein écran (réflexion plein écran puis résultat + boutons en dessous)
                if (isFilteredFullResult && tmdbKey.isNotBlank()) {
                    when {
                        revealStage == RevealStage.THINKING -> {
                            Box(
                                modifier = Modifier
                                    .fillMaxSize()
                                    .padding(horizontal = 24.dp),
                                contentAlignment = Alignment.Center
                            ) {
                                ThinkingRevealStage(fullScreen = true)
                            }
                        }
                        error != null -> {
                            Column(
                                modifier = Modifier
                                    .fillMaxSize()
                                    .padding(horizontal = 20.dp, vertical = 24.dp),
                                verticalArrangement = Arrangement.Center,
                                horizontalAlignment = Alignment.CenterHorizontally
                            ) {
                                Box(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .clip(RoundedCornerShape(16.dp))
                                        .background(GemioColors.NetflixRed.copy(alpha = 0.14f))
                                        .border(1.dp, GemioColors.NetflixRed.copy(alpha = 0.35f), RoundedCornerShape(16.dp))
                                        .padding(18.dp)
                                ) {
                                    Text(
                                        text = error.orEmpty(),
                                        color = Color.White,
                                        fontSize = 14.sp,
                                        lineHeight = 20.sp,
                                        textAlign = TextAlign.Center,
                                        modifier = Modifier.fillMaxWidth()
                                    )
                                }
                                Spacer(Modifier.height(16.dp))
                                FilteredResultFooterActions(
                                    onReroll = {
                                        pool = emptyList()
                                        rollSuggestion(RecommenderMode.FILTERED, filters, null)
                                    },
                                    onEditFilters = {
                                        filteredStep = FilteredStep.CONFIGURE
                                    }
                                )
                            }
                        }
                        currentPick != null -> {
                            val pick = currentPick!!
                            Column(
                                modifier = Modifier
                                    .fillMaxSize()
                                    .verticalScroll(scrollState)
                                    .padding(horizontal = 16.dp, vertical = 20.dp),
                                verticalArrangement = Arrangement.spacedBy(16.dp, Alignment.CenterVertically)
                            ) {
                                RevealedSuggestionCard(
                                    item = pick,
                                    revealKey = revealSeq,
                                    isFav = pick.uniqueKey in favoriteKeys,
                                    showInlineReroll = false,
                                    onWatch = {
                                        onDismiss()
                                        onOpenDetail(pick.id, pick.mediaType)
                                    },
                                    onNext = {
                                        rollSuggestion(RecommenderMode.FILTERED, filters, pool)
                                    },
                                    onToggleFav = { toggleFavorite(pick) }
                                )

                                // Boutons dédiés sous le résultat : Relancer + Changer les filtres
                                FilteredResultFooterActions(
                                    onReroll = {
                                        rollSuggestion(RecommenderMode.FILTERED, filters, pool)
                                    },
                                    onEditFilters = {
                                        filteredStep = FilteredStep.CONFIGURE
                                    }
                                )
                            }
                        }
                    }
                } else {
                    // Cas 2 : Mode Surprends-moi (inchangé dans son principe) OU étape de choix des filtres
                    Column(
                        modifier = Modifier
                            .fillMaxSize()
                            .verticalScroll(scrollState)
                            .padding(horizontal = 16.dp, vertical = 16.dp),
                        verticalArrangement = Arrangement.spacedBy(16.dp)
                    ) {
                        // Sélecteur 2 modes : Sans idée vs Filtrer mon envie
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(14.dp))
                                .background(Color(0xFF14141A))
                                .border(1.dp, Color(0x16FFFFFF), RoundedCornerShape(14.dp))
                                .padding(4.dp),
                            horizontalArrangement = Arrangement.spacedBy(6.dp)
                        ) {
                            ModeToggleButton(
                                selected = mode == RecommenderMode.SURPRISE,
                                activeBg = GemioColors.NetflixRed,
                                activeFg = Color.White,
                                icon = Icons.Rounded.Casino,
                                label = "Surprends-moi",
                                modifier = Modifier.weight(1f),
                                onClick = {
                                    mode = RecommenderMode.SURPRISE
                                    filteredStep = FilteredStep.CONFIGURE
                                    pool = emptyList()
                                    rollSuggestion(RecommenderMode.SURPRISE, filters, null)
                                }
                            )
                            ModeToggleButton(
                                selected = mode == RecommenderMode.FILTERED,
                                activeBg = Color.White,
                                activeFg = Color.Black,
                                icon = Icons.Rounded.Tune,
                                label = "Filtrer mon envie",
                                modifier = Modifier.weight(1f),
                                onClick = {
                                    revealSeq++
                                    revealStage = RevealStage.IDLE
                                    mode = RecommenderMode.FILTERED
                                    filteredStep = FilteredStep.CONFIGURE
                                }
                            )
                        }

                        if (tmdbKey.isBlank()) {
                            Column(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(18.dp))
                                    .background(GemioColors.SurfaceElevated)
                                    .border(1.dp, Color(0x22FFFFFF), RoundedCornerShape(18.dp))
                                    .padding(18.dp),
                                verticalArrangement = Arrangement.spacedBy(10.dp)
                            ) {
                                Text(
                                    text = "Clé API TMDB requise",
                                    color = Color.White,
                                    fontWeight = FontWeight.Bold,
                                    fontSize = 16.sp
                                )
                                Text(
                                    text = "Configurez votre clé TMDB dans Réglages pour lancer des suggestions parmi des milliers de films, séries et animés.",
                                    color = GemioColors.TextSecondary,
                                    fontSize = 13.sp,
                                    lineHeight = 19.sp
                                )
                                Button(
                                    onClick = {
                                        onDismiss()
                                        onOpenSettings()
                                    },
                                    colors = ButtonDefaults.buttonColors(
                                        containerColor = Color.White,
                                        contentColor = Color.Black
                                    ),
                                    shape = RoundedCornerShape(10.dp)
                                ) {
                                    Icon(Icons.Rounded.Settings, contentDescription = null, modifier = Modifier.size(16.dp))
                                    Spacer(Modifier.width(6.dp))
                                    Text("Ouvrir les Réglages", fontWeight = FontWeight.Bold)
                                }
                            }
                        } else if (mode == RecommenderMode.FILTERED) {
                            // Étape 1 filtrée : uniquement les filtres + bouton de validation
                            Column(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(18.dp))
                                    .background(Color(0xFF14141A))
                                    .border(1.dp, Color(0x16FFFFFF), RoundedCornerShape(18.dp))
                                    .padding(16.dp),
                                verticalArrangement = Arrangement.spacedBy(14.dp)
                            ) {
                                Text(
                                    text = "Combinez librement : touchez plusieurs options dans chaque section.",
                                    color = GemioColors.TextMuted,
                                    fontSize = 12.sp
                                )
                                FilterSection("FORMAT") {
                                    CatalogCategory.entries.forEach { cat ->
                                        val label = if (cat == CatalogCategory.ALL) "Tout" else cat.label
                                        RecommendChip(
                                            label = label,
                                            selected = if (cat == CatalogCategory.ALL) filters.formats.isEmpty() else cat in filters.formats,
                                            onClick = {
                                                filters = filters.copy(
                                                    formats = if (cat == CatalogCategory.ALL) emptySet() else filters.formats.toggle(cat)
                                                )
                                            }
                                        )
                                    }
                                }

                                FilterSection("AMBIANCE & GENRE") {
                                    MoodGenreFilter.entries.forEach { mood ->
                                        RecommendChip(
                                            label = mood.label,
                                            selected = if (mood == MoodGenreFilter.ANY) filters.moods.isEmpty() else mood in filters.moods,
                                            onClick = {
                                                filters = filters.copy(
                                                    moods = if (mood == MoodGenreFilter.ANY) emptySet() else filters.moods.toggle(mood)
                                                )
                                            }
                                        )
                                    }
                                }

                                FilterSection("ÉPOQUE") {
                                    EraFilter.entries.forEach { era ->
                                        RecommendChip(
                                            label = era.label,
                                            selected = if (era == EraFilter.ANY) filters.eras.isEmpty() else era in filters.eras,
                                            onClick = {
                                                filters = filters.copy(
                                                    eras = if (era == EraFilter.ANY) emptySet() else filters.eras.toggle(era)
                                                )
                                            }
                                        )
                                    }
                                }

                                FilterSection("TYPE") {
                                    DiscoveryStyleFilter.entries.forEach { style ->
                                        RecommendChip(
                                            label = "${style.label} (${style.hint})",
                                            selected = style in filters.styles,
                                            onClick = { filters = filters.copy(styles = filters.styles.toggle(style)) }
                                        )
                                    }
                                }

                                Button(
                                    onClick = {
                                        pool = emptyList()
                                        rollSuggestion(RecommenderMode.FILTERED, filters, null)
                                    },
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(top = 4.dp),
                                    colors = ButtonDefaults.buttonColors(
                                        containerColor = GemioColors.NetflixRed,
                                        contentColor = Color.White
                                    ),
                                    shape = RoundedCornerShape(12.dp),
                                    contentPadding = PaddingValues(vertical = 14.dp)
                                ) {
                                    Icon(Icons.Rounded.AutoAwesome, contentDescription = null, modifier = Modifier.size(18.dp))
                                    Spacer(Modifier.width(8.dp))
                                    Text(
                                        text = "Lancer le tirage",
                                        fontWeight = FontWeight.ExtraBold,
                                        fontSize = 14.sp
                                    )
                                }
                            }
                        } else {
                            // Mode Surprends-moi (sans filtre)
                            when {
                                revealStage == RevealStage.THINKING -> {
                                    ThinkingRevealStage(fullScreen = false)
                                }
                                error != null -> {
                                    Box(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .clip(RoundedCornerShape(16.dp))
                                            .background(GemioColors.NetflixRed.copy(alpha = 0.14f))
                                            .border(1.dp, GemioColors.NetflixRed.copy(alpha = 0.35f), RoundedCornerShape(16.dp))
                                            .padding(16.dp)
                                    ) {
                                        Text(
                                            text = error.orEmpty(),
                                            color = Color.White,
                                            fontSize = 13.sp,
                                            lineHeight = 19.sp
                                        )
                                    }
                                }
                                currentPick != null -> {
                                    val pick = currentPick!!
                                    RevealedSuggestionCard(
                                        item = pick,
                                        revealKey = revealSeq,
                                        isFav = pick.uniqueKey in favoriteKeys,
                                        showInlineReroll = true,
                                        onWatch = {
                                            onDismiss()
                                            onOpenDetail(pick.id, pick.mediaType)
                                        },
                                        onNext = {
                                            rollSuggestion(RecommenderMode.SURPRISE, filters, pool)
                                        },
                                        onToggleFav = { toggleFavorite(pick) }
                                    )
                                }
                            }
                        }

                        Spacer(Modifier.height(24.dp))
                    }
                }
            }
        }
    }
}

@Composable
private fun FilteredResultFooterActions(
    onReroll: () -> Unit,
    onEditFilters: () -> Unit
) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        Button(
            onClick = onReroll,
            modifier = Modifier.weight(1f),
            colors = ButtonDefaults.buttonColors(
                containerColor = GemioColors.NetflixRed,
                contentColor = Color.White
            ),
            shape = RoundedCornerShape(12.dp),
            contentPadding = PaddingValues(vertical = 13.dp)
        ) {
            Icon(Icons.Rounded.Refresh, contentDescription = null, modifier = Modifier.size(17.dp))
            Spacer(Modifier.width(6.dp))
            Text("Relancer", fontWeight = FontWeight.Bold, fontSize = 13.5.sp)
        }

        OutlinedButton(
            onClick = onEditFilters,
            modifier = Modifier.weight(1f),
            border = BorderStroke(1.dp, Color(0x2AFFFFFF)),
            colors = ButtonDefaults.outlinedButtonColors(
                containerColor = Color(0x14FFFFFF),
                contentColor = Color.White
            ),
            shape = RoundedCornerShape(12.dp),
            contentPadding = PaddingValues(vertical = 13.dp)
        ) {
            Icon(Icons.Rounded.Tune, contentDescription = null, modifier = Modifier.size(17.dp))
            Spacer(Modifier.width(6.dp))
            Text(
                "Modifier les filtres",
                fontWeight = FontWeight.SemiBold,
                fontSize = 13.sp,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
        }
    }
}

/**
 * Animation de réflexion sobre et cinématographique (~0,7 s) :
 * anneau fin blanc/rouge discret autour d'une pastille verre sombre, sans effets gaming.
 */
@Composable
private fun ThinkingRevealStage(fullScreen: Boolean) {
    val infinite = rememberInfiniteTransition(label = "cinema_thinking")
    val angle by infinite.animateFloat(
        initialValue = 0f,
        targetValue = 360f,
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = 1350, easing = LinearEasing),
            repeatMode = RepeatMode.Restart
        ),
        label = "thinking_angle"
    )
    val pulse by infinite.animateFloat(
        initialValue = 0.96f,
        targetValue = 1.04f,
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = 700, easing = FastOutSlowInEasing),
            repeatMode = RepeatMode.Reverse
        ),
        label = "thinking_pulse"
    )

    val containerModifier = if (fullScreen) {
        Modifier.fillMaxWidth()
    } else {
        Modifier
            .fillMaxWidth()
            .height(330.dp)
            .clip(RoundedCornerShape(22.dp))
            .background(Color(0xFF13131A))
            .border(1.dp, Color(0x16FFFFFF), RoundedCornerShape(22.dp))
    }

    Box(
        modifier = containerModifier,
        contentAlignment = Alignment.Center
    ) {
        Column(
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(18.dp)
        ) {
            Box(
                modifier = Modifier.size(118.dp),
                contentAlignment = Alignment.Center
            ) {
                Canvas(modifier = Modifier.fillMaxSize()) {
                    val radius = size.minDimension * 0.45f
                    drawCircle(
                        color = Color(0x1AFFFFFF),
                        radius = radius,
                        style = Stroke(width = 3f)
                    )
                    rotate(degrees = angle) {
                        drawCircle(
                            brush = Brush.sweepGradient(
                                listOf(
                                    Color.Transparent,
                                    Color.Transparent,
                                    Color(0x99FFFFFF),
                                    GemioColors.NetflixRed,
                                    Color.Transparent
                                )
                            ),
                            radius = radius,
                            style = Stroke(width = 3.5f, cap = StrokeCap.Round)
                        )
                    }
                }

                Box(
                    modifier = Modifier
                        .size(56.dp)
                        .scale(pulse)
                        .clip(CircleShape)
                        .background(Color(0xFF1A1A23))
                        .border(1.dp, Color(0x28FFFFFF), CircleShape),
                    contentAlignment = Alignment.Center
                ) {
                    Icon(
                        Icons.Rounded.AutoAwesome,
                        contentDescription = null,
                        tint = Color.White.copy(alpha = 0.92f),
                        modifier = Modifier.size(24.dp)
                    )
                }
            }

            Column(
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(4.dp)
            ) {
                Text(
                    text = "Réflexion en cours…",
                    color = Color.White,
                    fontSize = 16.sp,
                    fontWeight = FontWeight.Bold,
                    letterSpacing = 0.2.sp
                )
                Text(
                    text = "Recherche d’un titre sur mesure",
                    color = GemioColors.TextMuted,
                    fontSize = 12.5.sp,
                    textAlign = TextAlign.Center
                )
            }
        }
    }
}

@Composable
private fun RevealedSuggestionCard(
    item: MediaItem,
    revealKey: Int,
    isFav: Boolean,
    showInlineReroll: Boolean,
    onWatch: () -> Unit,
    onNext: () -> Unit,
    onToggleFav: () -> Unit
) {
    var revealed by remember(revealKey) { mutableStateOf(false) }
    var sheenAlpha by remember(revealKey) { mutableStateOf(0.22f) }

    LaunchedEffect(revealKey) {
        revealed = true
        delay(60)
        sheenAlpha = 0f
    }

    val cardScale by animateFloatAsState(
        targetValue = if (revealed) 1f else 0.93f,
        animationSpec = spring(dampingRatio = 0.82f, stiffness = Spring.StiffnessMediumLow),
        label = "reveal_scale"
    )
    val cardRotY by animateFloatAsState(
        targetValue = if (revealed) 0f else -8f,
        animationSpec = spring(dampingRatio = 0.85f, stiffness = Spring.StiffnessMediumLow),
        label = "reveal_rotY"
    )
    val animatedSheen by animateFloatAsState(
        targetValue = sheenAlpha,
        animationSpec = tween(durationMillis = 360, easing = FastOutSlowInEasing),
        label = "reveal_sheen"
    )

    val context = LocalContext.current
    val backdropUrl = item.backdropUrl ?: item.posterUrl
    val posterUrl = item.posterUrl

    Box(
        modifier = Modifier
            .fillMaxWidth()
            .graphicsLayer {
                scaleX = cardScale
                scaleY = cardScale
                rotationY = cardRotY
                cameraDistance = 18f * density
            }
            .clip(RoundedCornerShape(22.dp))
            .background(GemioColors.SurfaceElevated)
            .border(1.dp, Color(0x22FFFFFF), RoundedCornerShape(22.dp))
    ) {
        Column(modifier = Modifier.fillMaxWidth()) {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(230.dp)
                    .background(GemioColors.Midnight)
            ) {
                if (!backdropUrl.isNullOrBlank()) {
                    AsyncImage(
                        model = ImageRequest.Builder(context).data(backdropUrl).crossfade(true).build(),
                        contentDescription = item.title,
                        contentScale = ContentScale.Crop,
                        modifier = Modifier.fillMaxSize()
                    )
                }
                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .background(
                            Brush.verticalGradient(
                                listOf(Color(0x38000000), Color(0x6E1B1B22), GemioColors.SurfaceElevated)
                            )
                        )
                )

                Row(
                    modifier = Modifier
                        .align(Alignment.BottomStart)
                        .fillMaxWidth()
                        .padding(horizontal = 16.dp, vertical = 12.dp),
                    verticalAlignment = Alignment.Bottom,
                    horizontalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    if (!posterUrl.isNullOrBlank()) {
                        AsyncImage(
                            model = ImageRequest.Builder(context).data(posterUrl).crossfade(true).build(),
                            contentDescription = item.title,
                            contentScale = ContentScale.Crop,
                            modifier = Modifier
                                .width(76.dp)
                                .height(112.dp)
                                .clip(RoundedCornerShape(10.dp))
                                .border(1.dp, Color(0x30FFFFFF), RoundedCornerShape(10.dp))
                        )
                    }

                    Column(
                        modifier = Modifier.weight(1f),
                        verticalArrangement = Arrangement.spacedBy(5.dp)
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(6.dp)
                        ) {
                            Box(
                                modifier = Modifier
                                    .clip(RoundedCornerShape(5.dp))
                                    .background(GemioColors.NetflixRed)
                                    .padding(horizontal = 7.dp, vertical = 2.dp)
                            ) {
                                Text(
                                    text = item.mediaType.labelFr,
                                    color = Color.White,
                                    fontSize = 11.sp,
                                    fontWeight = FontWeight.Bold
                                )
                            }
                            if (!item.releaseYear.isNullOrBlank()) {
                                Text(
                                    text = item.releaseYear,
                                    color = Color(0xE0FFFFFF),
                                    fontSize = 12.sp,
                                    fontWeight = FontWeight.SemiBold
                                )
                            }
                            if (item.voteAverage > 0.0) {
                                Row(
                                    modifier = Modifier
                                        .clip(RoundedCornerShape(5.dp))
                                        .background(Color(0xA6000000))
                                        .padding(horizontal = 6.dp, vertical = 2.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(3.dp)
                                ) {
                                    Icon(
                                        Icons.Rounded.Star,
                                        contentDescription = null,
                                        tint = GemioColors.AmberWarn,
                                        modifier = Modifier.size(11.dp)
                                    )
                                    Text(
                                        text = "%.1f".format(item.voteAverage),
                                        color = Color.White,
                                        fontSize = 11.sp,
                                        fontWeight = FontWeight.Bold
                                    )
                                }
                            }
                        }

                        Text(
                            text = item.title,
                            color = Color.White,
                            fontSize = 21.sp,
                            lineHeight = 25.sp,
                            fontWeight = FontWeight.ExtraBold,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                }
            }

            Column(
                modifier = Modifier.padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                Text(
                    text = item.overview.ifBlank {
                        "Ouvrez la fiche pour consulter les détails, les épisodes et les sources disponibles."
                    },
                    color = GemioColors.TextSecondary,
                    fontSize = 13.5.sp,
                    lineHeight = 20.sp,
                    maxLines = 4,
                    overflow = TextOverflow.Ellipsis
                )

                Button(
                    onClick = onWatch,
                    modifier = Modifier.fillMaxWidth(),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = Color.White,
                        contentColor = Color.Black
                    ),
                    shape = RoundedCornerShape(10.dp),
                    contentPadding = PaddingValues(vertical = 13.dp)
                ) {
                    Icon(Icons.Rounded.PlayArrow, contentDescription = null, modifier = Modifier.size(20.dp))
                    Spacer(Modifier.width(6.dp))
                    Text("Ouvrir la fiche", fontWeight = FontWeight.ExtraBold, fontSize = 14.sp)
                }

                if (showInlineReroll) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        OutlinedButton(
                            onClick = onNext,
                            modifier = Modifier.weight(1f),
                            border = BorderStroke(1.dp, Color(0x28FFFFFF)),
                            colors = ButtonDefaults.outlinedButtonColors(
                                containerColor = Color(0x1CFFFFFF),
                                contentColor = Color.White
                            ),
                            shape = RoundedCornerShape(10.dp),
                            contentPadding = PaddingValues(vertical = 11.dp)
                        ) {
                            Icon(Icons.Rounded.Refresh, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(6.dp))
                            Text("Relancer", fontWeight = FontWeight.Bold, fontSize = 13.sp)
                        }

                        OutlinedButton(
                            onClick = onToggleFav,
                            modifier = Modifier.weight(1f),
                            border = BorderStroke(1.dp, Color(0x24FFFFFF)),
                            colors = ButtonDefaults.outlinedButtonColors(
                                containerColor = Color(0x12FFFFFF),
                                contentColor = Color.White
                            ),
                            shape = RoundedCornerShape(10.dp),
                            contentPadding = PaddingValues(vertical = 11.dp)
                        ) {
                            Icon(
                                if (isFav) Icons.Rounded.Check else Icons.Rounded.BookmarkBorder,
                                contentDescription = null,
                                tint = if (isFav) GemioColors.EmeraldCache else Color.White,
                                modifier = Modifier.size(16.dp)
                            )
                            Spacer(Modifier.width(6.dp))
                            Text(
                                if (isFav) "Ma Liste" else "+ Ma Liste",
                                fontWeight = FontWeight.SemiBold,
                                fontSize = 13.sp
                            )
                        }
                    }
                } else {
                    OutlinedButton(
                        onClick = onToggleFav,
                        modifier = Modifier.fillMaxWidth(),
                        border = BorderStroke(1.dp, Color(0x24FFFFFF)),
                        colors = ButtonDefaults.outlinedButtonColors(
                            containerColor = Color(0x10FFFFFF),
                            contentColor = Color.White
                        ),
                        shape = RoundedCornerShape(10.dp),
                        contentPadding = PaddingValues(vertical = 11.dp)
                    ) {
                        Icon(
                            if (isFav) Icons.Rounded.Check else Icons.Rounded.BookmarkBorder,
                            contentDescription = null,
                            tint = if (isFav) GemioColors.EmeraldCache else Color.White,
                            modifier = Modifier.size(16.dp)
                        )
                        Spacer(Modifier.width(6.dp))
                        Text(
                            if (isFav) "Dans Ma Liste" else "Ajouter à Ma Liste",
                            fontWeight = FontWeight.SemiBold,
                            fontSize = 13.sp
                        )
                    }
                }
            }
        }

        // Léger reflet lumineux neutre à l'ouverture
        if (animatedSheen > 0.005f) {
            Box(
                modifier = Modifier
                    .matchParentSize()
                    .alpha(animatedSheen)
                    .background(Color.White)
            )
        }
    }
}

@Composable
private fun ModeToggleButton(
    selected: Boolean,
    activeBg: Color,
    activeFg: Color,
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    label: String,
    modifier: Modifier = Modifier,
    onClick: () -> Unit
) {
    Row(
        modifier = modifier
            .clip(RoundedCornerShape(10.dp))
            .background(if (selected) activeBg else Color.Transparent)
            .clickable(onClick = onClick)
            .padding(horizontal = 8.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(6.dp, Alignment.CenterHorizontally)
    ) {
        Icon(
            imageVector = icon,
            contentDescription = null,
            tint = if (selected) activeFg else GemioColors.TextSecondary,
            modifier = Modifier.size(16.dp)
        )
        Text(
            text = label,
            color = if (selected) activeFg else GemioColors.TextSecondary,
            fontSize = 13.sp,
            fontWeight = FontWeight.Bold,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis
        )
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun FilterSection(
    title: String,
    content: @Composable () -> Unit
) {
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text(
            text = title,
            color = GemioColors.TextMuted,
            fontSize = 11.sp,
            fontWeight = FontWeight.Bold,
            letterSpacing = 0.6.sp
        )
        FlowRow(
            horizontalArrangement = Arrangement.spacedBy(6.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp)
        ) {
            content()
        }
    }
}

@Composable
private fun RecommendChip(
    label: String,
    selected: Boolean,
    onClick: () -> Unit
) {
    Box(
        modifier = Modifier
            .clip(CircleShape)
            .background(if (selected) GemioColors.NetflixRed else Color(0x14FFFFFF))
            .border(
                width = 1.dp,
                color = if (selected) GemioColors.NetflixRed else Color(0x18FFFFFF),
                shape = CircleShape
            )
            .clickable(onClick = onClick)
            .padding(horizontal = 11.dp, vertical = 6.dp)
    ) {
        Text(
            text = label,
            color = if (selected) Color.White else GemioColors.TextSecondary,
            fontSize = 12.sp,
            fontWeight = FontWeight.SemiBold
        )
    }
}

private fun <T> Set<T>.toggle(item: T): Set<T> = if (item in this) this - item else this + item
