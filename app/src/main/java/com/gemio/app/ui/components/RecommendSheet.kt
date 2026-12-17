package com.gemio.app.ui.components

import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedVisibility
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
import androidx.compose.material.icons.rounded.ExpandLess
import androidx.compose.material.icons.rounded.ExpandMore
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
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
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
import com.gemio.app.ui.theme.GemioColors
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlin.math.cos
import kotlin.math.sin

private enum class RecommenderMode { SURPRISE, FILTERED }
private enum class RevealStage { IDLE, SUMMONING, REVEALED }

private data class RarityTheme(
    val label: String,
    val primaryColor: Color,
    val glowColor: Color
)

private fun rarityForItem(item: MediaItem?): RarityTheme {
    val score = item?.voteAverage ?: 0.0
    return when {
        score >= 8.2 -> RarityTheme("LÉGENDAIRE", Color(0xFFF5C518), Color(0xFFFFD86B))
        score >= 7.5 -> RarityTheme("PÉPITE", Color(0xFFA855F7), Color(0xFFC084FC))
        else -> RarityTheme("SÉLECTION", GemioColors.NetflixRed, GemioColors.NetflixRedSoft)
    }
}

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
    var filters by remember { mutableStateOf(RecommendationFilters()) }
    var filtersDirty by remember { mutableStateOf(false) }
    var filtersExpanded by remember { mutableStateOf(true) }
    var currentPick by remember { mutableStateOf<MediaItem?>(null) }
    var pool by remember { mutableStateOf<List<MediaItem>>(emptyList()) }
    var revealStage by remember { mutableStateOf(RevealStage.IDLE) }
    var revealSeq by remember { mutableIntStateOf(0) }
    var error by remember { mutableStateOf<String?>(null) }
    val seenInSession = remember { mutableStateListOf<String>() }

    val tmdbKey = settings?.tmdbApiKey?.trim().orEmpty()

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
        revealStage = RevealStage.SUMMONING
        filtersDirty = false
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
                    container.catalogCurator.fetchRecommendationPool(
                        apiKey = tmdbKey,
                        filters = targetFilters,
                        surpriseMe = targetMode == RecommenderMode.SURPRISE
                    )
                }.onSuccess { fetched ->
                    val fresh = fetched.filter { item ->
                        val k = "${item.mediaType.name}:${item.id}"
                        k !in seenInSession && k !in watchedKeys
                    }
                    val usable = fresh.ifEmpty { fetched }
                    if (usable.isEmpty()) {
                        errMsg = "Aucun titre trouvé avec ces critères précis. Essayez d’élargir un filtre."
                    } else {
                        chosen = usable.first()
                        nextPool = usable.drop(1)
                    }
                }.onFailure { err ->
                    errMsg = err.message ?: "Erreur lors de la recherche d’une idée"
                }
            }

            // Laisse l'animation d'invocation respirer (~720ms min) façon mini pack-opening
            val elapsed = System.currentTimeMillis() - startedAt
            val minSummonMs = 740L
            if (elapsed < minSummonMs) {
                delay(minSummonMs - elapsed)
            }

            if (mySeq != revealSeq) return@launch

            if (errMsg != null || chosen == null) {
                currentPick = null
                pool = emptyList()
                error = errMsg
                revealStage = RevealStage.IDLE
            } else {
                seenInSession += "${chosen!!.mediaType.name}:${chosen!!.id}"
                currentPick = chosen
                pool = nextPool
                revealStage = RevealStage.REVEALED
                if (targetMode == RecommenderMode.FILTERED) {
                    filtersExpanded = false
                }
                haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
            }
        }
    }

    LaunchedEffect(open, tmdbKey) {
        if (open && tmdbKey.isNotBlank() && currentPick == null && revealStage == RevealStage.IDLE) {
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

    // Page complète plein écran (100 % hauteur + largeur)
    Dialog(
        onDismissRequest = onDismiss,
        properties = DialogProperties(
            usePlatformDefaultWidth = false,
            decorFitsSystemWindows = false
        )
    ) {
        BackHandler(onBack = onDismiss)

        val rarity = remember(currentPick) { rarityForItem(currentPick) }

        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(GemioColors.DeepVoid)
        ) {
            // Lueur ambiante cinéma subtile en arrière-plan qui change avec la rareté du tirage
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(340.dp)
                    .background(
                        Brush.verticalGradient(
                            listOf(
                                (if (revealStage == RevealStage.REVEALED) rarity.primaryColor else GemioColors.NetflixRed).copy(alpha = 0.22f),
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
                            .clickable(onClick = onDismiss),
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
                            text = "Laissez le hasard choisir ou affinez vos critères",
                            color = GemioColors.TextMuted,
                            fontSize = 12.sp,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                }
                HorizontalDivider(color = Color(0x16FFFFFF), thickness = 1.dp)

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
                            .border(1.dp, Color(0x18FFFFFF), RoundedCornerShape(14.dp))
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
                                mode = RecommenderMode.FILTERED
                                filtersExpanded = true
                                filtersDirty = true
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
                                text = "Configurez votre clé TMDB dans Réglages pour lancer des tirages parmi des milliers de films, séries et animés.",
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
                    } else {
                        // Panneau de filtres (ne relance PLUS le tirage au clic d'un filtre — bouton dédié !)
                        if (mode == RecommenderMode.FILTERED) {
                            val activeCount = listOf(
                                filters.format != CatalogCategory.ALL,
                                filters.mood != MoodGenreFilter.ANY,
                                filters.era != EraFilter.ANY,
                                filters.style != DiscoveryStyleFilter.BALANCED
                            ).count { it }

                            Column(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(18.dp))
                                    .background(Color(0xFF14141A))
                                    .border(1.dp, Color(0x1AFFFFFF), RoundedCornerShape(18.dp))
                                    .padding(14.dp),
                                verticalArrangement = Arrangement.spacedBy(12.dp)
                            ) {
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .clickable { filtersExpanded = !filtersExpanded },
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.SpaceBetween
                                ) {
                                    Row(
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                                    ) {
                                        Icon(
                                            Icons.Rounded.Tune,
                                            contentDescription = null,
                                            tint = GemioColors.NetflixRedSoft,
                                            modifier = Modifier.size(16.dp)
                                        )
                                        Text(
                                            text = if (activeCount > 0) "Mes critères ($activeCount actifs)" else "Choisir mes critères",
                                            color = Color.White,
                                            fontSize = 14.sp,
                                            fontWeight = FontWeight.Bold
                                        )
                                    }
                                    Icon(
                                        if (filtersExpanded) Icons.Rounded.ExpandLess else Icons.Rounded.ExpandMore,
                                        contentDescription = null,
                                        tint = GemioColors.TextSecondary,
                                        modifier = Modifier.size(20.dp)
                                    )
                                }

                                AnimatedVisibility(visible = filtersExpanded) {
                                    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                                        FilterSection("FORMAT") {
                                            CatalogCategory.entries.forEach { cat ->
                                                val label = if (cat == CatalogCategory.ALL) "Tout" else cat.label
                                                RecommendChip(
                                                    label = label,
                                                    selected = filters.format == cat,
                                                    onClick = {
                                                        filters = filters.copy(format = cat)
                                                        filtersDirty = true
                                                    }
                                                )
                                            }
                                        }

                                        FilterSection("AMBIANCE & GENRE") {
                                            MoodGenreFilter.entries.forEach { mood ->
                                                RecommendChip(
                                                    label = mood.label,
                                                    selected = filters.mood == mood,
                                                    onClick = {
                                                        filters = filters.copy(mood = mood)
                                                        filtersDirty = true
                                                    }
                                                )
                                            }
                                        }

                                        FilterSection("ÉPOQUE") {
                                            EraFilter.entries.forEach { era ->
                                                RecommendChip(
                                                    label = era.label,
                                                    selected = filters.era == era,
                                                    onClick = {
                                                        filters = filters.copy(era = era)
                                                        filtersDirty = true
                                                    }
                                                )
                                            }
                                        }

                                        FilterSection("TYPE") {
                                            DiscoveryStyleFilter.entries.forEach { style ->
                                                RecommendChip(
                                                    label = "${style.label} (${style.hint})",
                                                    selected = filters.style == style,
                                                    onClick = {
                                                        filters = filters.copy(style = style)
                                                        filtersDirty = true
                                                    }
                                                )
                                            }
                                        }
                                    }
                                }

                                // Bouton de validation manuel — le tirage ne se lance QUE quand l'utilisateur a fini !
                                Button(
                                    onClick = {
                                        pool = emptyList()
                                        rollSuggestion(RecommenderMode.FILTERED, filters, null)
                                    },
                                    enabled = revealStage != RevealStage.SUMMONING,
                                    modifier = Modifier.fillMaxWidth(),
                                    colors = ButtonDefaults.buttonColors(
                                        containerColor = GemioColors.NetflixRed,
                                        contentColor = Color.White
                                    ),
                                    shape = RoundedCornerShape(12.dp),
                                    contentPadding = PaddingValues(vertical = 13.dp)
                                ) {
                                    Icon(Icons.Rounded.AutoAwesome, contentDescription = null, modifier = Modifier.size(18.dp))
                                    Spacer(Modifier.width(8.dp))
                                    Text(
                                        text = if (filtersDirty || currentPick == null) {
                                            "Lancer le tirage"
                                        } else {
                                            "Relancer avec ces critères"
                                        },
                                        fontWeight = FontWeight.ExtraBold,
                                        fontSize = 14.sp
                                    )
                                }
                            }
                        }

                        // Zone centrale : Animation pack-opening / invocation OU carte révélée
                        when {
                            revealStage == RevealStage.SUMMONING -> {
                                PackOpeningSummonCard()
                            }
                            error != null -> {
                                Box(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .clip(RoundedCornerShape(16.dp))
                                        .background(GemioColors.NetflixRed.copy(alpha = 0.16f))
                                        .border(1.dp, GemioColors.NetflixRed.copy(alpha = 0.4f), RoundedCornerShape(16.dp))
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
                                RevealedPackCard(
                                    item = pick,
                                    revealKey = revealSeq,
                                    rarity = rarity,
                                    isFav = pick.uniqueKey in favoriteKeys,
                                    onWatch = {
                                        onDismiss()
                                        onOpenDetail(pick.id, pick.mediaType)
                                    },
                                    onNext = {
                                        rollSuggestion(
                                            targetMode = mode,
                                            targetFilters = filters,
                                            reusePool = if (filtersDirty) null else pool
                                        )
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

/**
 * Mini animation « pack opening / invocation » (sobre, ~0.75s) :
 * carte mystère au centre avec anneau lumineux rotatif, particules orbitales et halo pulsant.
 */
@Composable
private fun PackOpeningSummonCard() {
    val infinite = rememberInfiniteTransition(label = "pack_summon")
    val angle by infinite.animateFloat(
        initialValue = 0f,
        targetValue = 360f,
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = 1200, easing = LinearEasing),
            repeatMode = RepeatMode.Restart
        ),
        label = "summon_angle"
    )
    val pulse by infinite.animateFloat(
        initialValue = 0.92f,
        targetValue = 1.07f,
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = 520, easing = FastOutSlowInEasing),
            repeatMode = RepeatMode.Reverse
        ),
        label = "summon_pulse"
    )

    Box(
        modifier = Modifier
            .fillMaxWidth()
            .height(340.dp)
            .clip(RoundedCornerShape(22.dp))
            .background(
                Brush.radialGradient(
                    colors = listOf(Color(0x45E50914), Color(0xFF13131A), Color(0xFF0E0E14))
                )
            )
            .border(1.dp, Color(0x33FFFFFF), RoundedCornerShape(22.dp)),
        contentAlignment = Alignment.Center
    ) {
        Column(
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(16.dp)
        ) {
            Box(
                modifier = Modifier.size(164.dp),
                contentAlignment = Alignment.Center
            ) {
                Canvas(modifier = Modifier.fillMaxSize()) {
                    val radius = size.minDimension * 0.42f * pulse
                    rotate(degrees = angle) {
                        drawCircle(
                            brush = Brush.sweepGradient(
                                listOf(
                                    Color.Transparent,
                                    Color(0xFFE50914),
                                    Color(0xFFF5C518),
                                    Color.White,
                                    Color.Transparent
                                )
                            ),
                            radius = radius,
                            style = Stroke(width = 5f)
                        )
                    }
                    // 4 étincelles orbitales discrètes
                    for (i in 0 until 4) {
                        val rad = Math.toRadians((angle + i * 90f).toDouble())
                        val px = center.x + (radius * 1.08f * cos(rad)).toFloat()
                        val py = center.y + (radius * 1.08f * sin(rad)).toFloat()
                        drawCircle(
                            color = if (i % 2 == 0) Color(0xFFF5C518) else Color.White,
                            radius = if (i % 2 == 0) 5f else 3.5f,
                            center = Offset(px, py)
                        )
                    }
                }

                Box(
                    modifier = Modifier
                        .size(72.dp)
                        .scale(pulse)
                        .clip(RoundedCornerShape(18.dp))
                        .background(
                            Brush.linearGradient(listOf(GemioColors.NetflixRed, Color(0xFF9E0B14)))
                        )
                        .border(1.5.dp, Color(0x99FFFFFF), RoundedCornerShape(18.dp)),
                    contentAlignment = Alignment.Center
                ) {
                    Icon(
                        Icons.Rounded.AutoAwesome,
                        contentDescription = null,
                        tint = Color.White,
                        modifier = Modifier.size(34.dp)
                    )
                }
            }

            Column(
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(4.dp)
            ) {
                Text(
                    text = "Invocation en cours…",
                    color = Color.White,
                    fontSize = 15.sp,
                    fontWeight = FontWeight.ExtraBold,
                    letterSpacing = 0.3.sp
                )
                Text(
                    text = "Tirage d’une pépite sur mesure",
                    color = GemioColors.TextMuted,
                    fontSize = 12.sp,
                    textAlign = TextAlign.Center
                )
            }
        }
    }
}

@Composable
private fun RevealedPackCard(
    item: MediaItem,
    revealKey: Int,
    rarity: RarityTheme,
    isFav: Boolean,
    onWatch: () -> Unit,
    onNext: () -> Unit,
    onToggleFav: () -> Unit
) {
    var revealed by remember(revealKey) { mutableStateOf(false) }
    var flashAlpha by remember(revealKey) { mutableStateOf(0.85f) }

    LaunchedEffect(revealKey) {
        revealed = true
        delay(80)
        flashAlpha = 0f
    }

    val cardScale by animateFloatAsState(
        targetValue = if (revealed) 1f else 0.84f,
        animationSpec = spring(dampingRatio = 0.68f, stiffness = Spring.StiffnessMediumLow),
        label = "reveal_scale"
    )
    val cardRotY by animateFloatAsState(
        targetValue = if (revealed) 0f else -28f,
        animationSpec = spring(dampingRatio = 0.72f, stiffness = Spring.StiffnessMediumLow),
        label = "reveal_rotY"
    )
    val animatedFlash by animateFloatAsState(
        targetValue = flashAlpha,
        animationSpec = tween(durationMillis = 420, easing = FastOutSlowInEasing),
        label = "reveal_flash"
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
                cameraDistance = 16f * density
            }
            .clip(RoundedCornerShape(22.dp))
            .background(GemioColors.SurfaceElevated)
            .border(1.5.dp, rarity.primaryColor.copy(alpha = 0.65f), RoundedCornerShape(22.dp))
    ) {
        Column(modifier = Modifier.fillMaxWidth()) {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(220.dp)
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
                                listOf(Color(0x45000000), Color(0x701B1B22), GemioColors.SurfaceElevated)
                            )
                        )
                )

                // Badge rareté discret en haut à droite (LÉGENDAIRE / PÉPITE / SÉLECTION)
                Row(
                    modifier = Modifier
                        .align(Alignment.TopEnd)
                        .padding(12.dp)
                        .clip(CircleShape)
                        .background(Color(0xC80B0B0E))
                        .border(1.dp, rarity.primaryColor.copy(alpha = 0.75f), CircleShape)
                        .padding(horizontal = 10.dp, vertical = 4.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(4.dp)
                ) {
                    Icon(
                        Icons.Rounded.AutoAwesome,
                        contentDescription = null,
                        tint = rarity.glowColor,
                        modifier = Modifier.size(12.dp)
                    )
                    Text(
                        text = rarity.label,
                        color = rarity.glowColor,
                        fontSize = 10.sp,
                        fontWeight = FontWeight.ExtraBold,
                        letterSpacing = 0.7.sp
                    )
                }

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
                                .border(1.5.dp, rarity.primaryColor.copy(alpha = 0.65f), RoundedCornerShape(10.dp))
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
            }
        }

        // Flash lumineux de révélation qui s'estompe en 420ms
        if (animatedFlash > 0.01f) {
            Box(
                modifier = Modifier
                    .matchParentSize()
                    .alpha(animatedFlash)
                    .background(
                        Brush.radialGradient(
                            listOf(Color.White, rarity.glowColor.copy(alpha = 0.7f), Color.Transparent)
                        )
                    )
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
