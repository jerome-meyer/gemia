package com.gemio.app.ui.components

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.BorderStroke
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
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Bookmark
import androidx.compose.material.icons.rounded.BookmarkBorder
import androidx.compose.material.icons.rounded.Casino
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.ExpandLess
import androidx.compose.material.icons.rounded.ExpandMore
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Settings
import androidx.compose.material.icons.rounded.Star
import androidx.compose.material.icons.rounded.Tune
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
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
import kotlinx.coroutines.launch

private enum class RecommenderMode { SURPRISE, FILTERED }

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
    var mode by remember { mutableStateOf(RecommenderMode.SURPRISE) }
    var filters by remember { mutableStateOf(RecommendationFilters()) }
    var filtersExpanded by remember { mutableStateOf(true) }
    var currentPick by remember { mutableStateOf<MediaItem?>(null) }
    var pool by remember { mutableStateOf<List<MediaItem>>(emptyList()) }
    var loading by remember { mutableStateOf(false) }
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
            return
        }
        if (!reusePool.isNullOrEmpty()) {
            val nextIdx = reusePool.indexOfFirst { item ->
                val k = "${item.mediaType.name}:${item.id}"
                k !in seenInSession && k !in watchedKeys
            }
            if (nextIdx >= 0) {
                val chosen = reusePool[nextIdx]
                seenInSession += "${chosen.mediaType.name}:${chosen.id}"
                currentPick = chosen
                pool = reusePool.filterIndexed { index, _ -> index != nextIdx }
                return
            }
        }

        scope.launch {
            loading = true
            error = null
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
                    currentPick = null
                    pool = emptyList()
                    error = "Aucun titre trouvé avec ces critères précis. Essayez d’élargir un filtre."
                } else {
                    val chosen = usable.first()
                    seenInSession += "${chosen.mediaType.name}:${chosen.id}"
                    currentPick = chosen
                    pool = usable.drop(1)
                }
            }.onFailure { err ->
                error = err.message ?: "Erreur lors de la recherche d’une idée"
            }
            loading = false
        }
    }

    LaunchedEffect(open, tmdbKey) {
        if (open && tmdbKey.isNotBlank() && currentPick == null && !loading) {
            rollSuggestion(mode, filters, null)
        }
    }

    fun updateFilters(next: RecommendationFilters) {
        filters = next
        pool = emptyList()
        rollSuggestion(RecommenderMode.FILTERED, next, null)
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

    Dialog(
        onDismissRequest = onDismiss,
        properties = DialogProperties(usePlatformDefaultWidth = false)
    ) {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(Color(0xC8000000))
                .clickable(onClick = onDismiss),
            contentAlignment = Alignment.BottomCenter
        ) {
            Surface(
                modifier = Modifier
                    .fillMaxWidth()
                    .fillMaxHeight(0.92f)
                    .clickable(enabled = false) {}
                    .navigationBarsPadding(),
                shape = RoundedCornerShape(topStart = 26.dp, topEnd = 26.dp),
                color = GemioColors.SurfaceGrouped,
                border = BorderStroke(1.dp, Color(0x22FFFFFF))
            ) {
                Column(modifier = Modifier.fillMaxSize()) {
                    // En-tête fixe de la modale
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .background(Color(0xF214141A))
                            .padding(horizontal = 18.dp, vertical = 14.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                        Box(
                            modifier = Modifier
                                .size(38.dp)
                                .clip(RoundedCornerShape(11.dp))
                                .background(GemioColors.NetflixRed),
                            contentAlignment = Alignment.Center
                        ) {
                            Icon(
                                Icons.Rounded.Casino,
                                contentDescription = null,
                                tint = Color.White,
                                modifier = Modifier.size(22.dp)
                            )
                        }
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = "Qu’est-ce qu’on regarde ?",
                                color = Color.White,
                                fontSize = 17.sp,
                                fontWeight = FontWeight.ExtraBold
                            )
                            Text(
                                text = "Au hasard en 1 clic ou filtré selon votre envie",
                                color = GemioColors.TextMuted,
                                fontSize = 12.sp
                            )
                        }
                        Box(
                            modifier = Modifier
                                .size(34.dp)
                                .clip(CircleShape)
                                .background(Color(0x1CFFFFFF))
                                .clickable(onClick = onDismiss),
                            contentAlignment = Alignment.Center
                        ) {
                            Icon(
                                Icons.Rounded.Close,
                                contentDescription = "Fermer",
                                tint = Color.White,
                                modifier = Modifier.size(18.dp)
                            )
                        }
                    }

                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(1.dp)
                            .background(Color(0x14FFFFFF))
                    )

                    Column(
                        modifier = Modifier
                            .fillMaxSize()
                            .verticalScroll(rememberScrollState())
                            .padding(horizontal = 16.dp, vertical = 16.dp),
                        verticalArrangement = Arrangement.spacedBy(14.dp)
                    ) {
                        // Sélecteur 2 modes : Sans idée vs Filtrer mon envie
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(16.dp))
                                .background(Color(0x73000000))
                                .border(1.dp, Color(0x14FFFFFF), RoundedCornerShape(16.dp))
                                .padding(5.dp),
                            horizontalArrangement = Arrangement.spacedBy(6.dp)
                        ) {
                            ModeToggleButton(
                                selected = mode == RecommenderMode.SURPRISE,
                                activeBg = GemioColors.NetflixRed,
                                activeFg = Color.White,
                                icon = Icons.Rounded.Casino,
                                label = "Sans idée · Surprends-moi",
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
                                    pool = emptyList()
                                    rollSuggestion(RecommenderMode.FILTERED, filters, null)
                                }
                            )
                        }

                        if (tmdbKey.isBlank()) {
                            Column(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(16.dp))
                                    .background(GemioColors.SurfaceElevated)
                                    .border(1.dp, Color(0x22FFFFFF), RoundedCornerShape(16.dp))
                                    .padding(16.dp),
                                verticalArrangement = Arrangement.spacedBy(10.dp)
                            ) {
                                Text(
                                    text = "Clé API TMDB requise",
                                    color = Color.White,
                                    fontWeight = FontWeight.Bold,
                                    fontSize = 15.sp
                                )
                                Text(
                                    text = "Configurez votre clé TMDB dans Réglages pour recevoir des recommandations personnalisées parmi des milliers de films, séries et animés.",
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
                            // Carte résultat toujours visible haut de page en mode Surprise, et juste au-dessus des filtres sur mobile
                            when {
                                loading -> {
                                    Box(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .height(220.dp)
                                            .clip(RoundedCornerShape(18.dp))
                                            .background(Color(0x66000000))
                                            .border(1.dp, Color(0x14FFFFFF), RoundedCornerShape(18.dp)),
                                        contentAlignment = Alignment.Center
                                    ) {
                                        Column(
                                            horizontalAlignment = Alignment.CenterHorizontally,
                                            verticalArrangement = Arrangement.spacedBy(10.dp)
                                        ) {
                                            CircularProgressIndicator(
                                                color = GemioColors.NetflixRed,
                                                strokeWidth = 3.dp,
                                                modifier = Modifier.size(30.dp)
                                            )
                                            Text(
                                                text = "Recherche d’une pépite adaptée…",
                                                color = GemioColors.TextSecondary,
                                                fontSize = 13.sp
                                            )
                                        }
                                    }
                                }
                                error != null -> {
                                    Box(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .clip(RoundedCornerShape(16.dp))
                                            .background(GemioColors.NetflixRed.copy(alpha = 0.16f))
                                            .border(1.dp, GemioColors.NetflixRed.copy(alpha = 0.4f), RoundedCornerShape(16.dp))
                                            .padding(14.dp)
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
                                    RecommendationResultCard(
                                        item = pick,
                                        isFav = pick.uniqueKey in favoriteKeys,
                                        onWatch = {
                                            onDismiss()
                                            onOpenDetail(pick.id, pick.mediaType)
                                        },
                                        onNext = { rollSuggestion(mode, filters, pool) },
                                        onToggleFav = { toggleFavorite(pick) }
                                    )
                                }
                            }

                            // Panneau de filtres (repliable) si mode Filtrer actif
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
                                        .background(Color(0x0AFFFFFF))
                                        .border(1.dp, Color(0x16FFFFFF), RoundedCornerShape(18.dp))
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
                                                text = if (activeCount > 0) "Critères de recherche ($activeCount actifs)" else "Affiner mes critères",
                                                color = Color.White,
                                                fontSize = 13.sp,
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
                                                        onClick = { updateFilters(filters.copy(format = cat)) }
                                                    )
                                                }
                                            }

                                            FilterSection("AMBIANCE & GENRE") {
                                                MoodGenreFilter.entries.forEach { mood ->
                                                    RecommendChip(
                                                        label = mood.label,
                                                        selected = filters.mood == mood,
                                                        onClick = { updateFilters(filters.copy(mood = mood)) }
                                                    )
                                                }
                                            }

                                            FilterSection("ÉPOQUE") {
                                                EraFilter.entries.forEach { era ->
                                                    RecommendChip(
                                                        label = era.label,
                                                        selected = filters.era == era,
                                                        onClick = { updateFilters(filters.copy(era = era)) }
                                                    )
                                                }
                                            }

                                            FilterSection("TYPE DE RECOMMANDATION") {
                                                DiscoveryStyleFilter.entries.forEach { style ->
                                                    RecommendChip(
                                                        label = "${style.label} (${style.hint})",
                                                        selected = filters.style == style,
                                                        onClick = { updateFilters(filters.copy(style = style)) }
                                                    )
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }

                        Spacer(Modifier.height(10.dp))
                    }
                }
            }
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
            .clip(RoundedCornerShape(12.dp))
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
            fontSize = 12.sp,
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

@Composable
private fun RecommendationResultCard(
    item: MediaItem,
    isFav: Boolean,
    onWatch: () -> Unit,
    onNext: () -> Unit,
    onToggleFav: () -> Unit
) {
    val context = LocalContext.current
    val backdropUrl = item.backdropUrl ?: item.posterUrl
    val posterUrl = item.posterUrl

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(18.dp))
            .background(GemioColors.SurfaceElevated)
            .border(1.dp, Color(0x20FFFFFF), RoundedCornerShape(18.dp))
    ) {
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .height(190.dp)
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
                            listOf(Color.Transparent, Color(0x801B1B22), GemioColors.SurfaceElevated)
                        )
                    )
            )

            Row(
                modifier = Modifier
                    .align(Alignment.BottomStart)
                    .fillMaxWidth()
                    .padding(horizontal = 14.dp, vertical = 10.dp),
                verticalAlignment = Alignment.Bottom,
                horizontalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                if (!posterUrl.isNullOrBlank()) {
                    AsyncImage(
                        model = ImageRequest.Builder(context).data(posterUrl).crossfade(true).build(),
                        contentDescription = item.title,
                        contentScale = ContentScale.Crop,
                        modifier = Modifier
                            .width(68.dp)
                            .height(100.dp)
                            .clip(RoundedCornerShape(8.dp))
                            .border(1.dp, Color(0x33FFFFFF), RoundedCornerShape(8.dp))
                    )
                }

                Column(
                    modifier = Modifier.weight(1f),
                    verticalArrangement = Arrangement.spacedBy(4.dp)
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
                                color = Color(0xD9FFFFFF),
                                fontSize = 12.sp,
                                fontWeight = FontWeight.SemiBold
                            )
                        }
                        if (item.voteAverage > 0.0) {
                            Row(
                                modifier = Modifier
                                    .clip(RoundedCornerShape(5.dp))
                                    .background(Color(0x99000000))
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
                        fontSize = 20.sp,
                        lineHeight = 24.sp,
                        fontWeight = FontWeight.ExtraBold,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis
                    )
                }
            }
        }

        Column(
            modifier = Modifier.padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Text(
                text = item.overview.ifBlank {
                    "Ouvrez la fiche pour consulter les détails et les sources disponibles."
                },
                color = GemioColors.TextSecondary,
                fontSize = 13.sp,
                lineHeight = 19.sp,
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
                contentPadding = PaddingValues(vertical = 12.dp)
            ) {
                Icon(Icons.Rounded.PlayArrow, contentDescription = null, modifier = Modifier.size(20.dp))
                Spacer(Modifier.width(6.dp))
                Text("Voir les sources & Regarder", fontWeight = FontWeight.ExtraBold, fontSize = 14.sp)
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
                    contentPadding = PaddingValues(vertical = 10.dp)
                ) {
                    Icon(Icons.Rounded.Refresh, contentDescription = null, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(6.dp))
                    Text("Autre idée", fontWeight = FontWeight.Bold, fontSize = 13.sp)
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
                    contentPadding = PaddingValues(vertical = 10.dp)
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
}
