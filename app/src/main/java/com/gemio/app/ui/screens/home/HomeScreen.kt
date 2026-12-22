package com.gemio.app.ui.screens.home

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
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
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.BookmarkBorder
import androidx.compose.material.icons.rounded.Casino
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Info
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.Settings
import androidx.compose.material.icons.rounded.Shuffle
import androidx.compose.material.icons.rounded.Star
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import coil3.compose.AsyncImage
import coil3.request.ImageRequest
import coil3.request.crossfade
import com.gemio.app.AppContainer
import com.gemio.app.core.database.FavoriteEntity
import com.gemio.app.data.remote.CatalogCategory
import com.gemio.app.data.remote.DynamicCatalogPayload
import com.gemio.app.domain.model.MediaItem
import com.gemio.app.domain.model.MediaType
import com.gemio.app.domain.model.TastePreferences
import com.gemio.app.ui.components.ContinueWatchingCard
import com.gemio.app.ui.components.PosterCard
import com.gemio.app.ui.components.TopTenShelf
import com.gemio.app.ui.theme.GemioColors
import com.gemio.app.ui.theme.glassPaddingForTv
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

private val NetflixTopScrim = Brush.verticalGradient(
    colors = listOf(Color(0xEB0B0B0E), Color(0x8C0B0B0E), Color.Transparent)
)

private val NetflixBottomScrim = Brush.verticalGradient(
    colors = listOf(
        Color.Transparent,
        Color(0x550B0B0E),
        Color(0xDC0B0B0E),
        GemioColors.DeepVoid
    )
)

private val NetflixLeftScrim = Brush.horizontalGradient(
    colors = listOf(Color(0xB80B0B0E), Color(0x450B0B0E), Color.Transparent)
)

@Composable
fun HomeScreen(
    container: AppContainer,
    isTv: Boolean,
    scrollToTopTrigger: Int = 0,
    onOpenDetail: (Int, MediaType) -> Unit,
    onOpenSearch: () -> Unit,
    onOpenRecommender: () -> Unit,
    onOpenSettings: () -> Unit
) {
    val settings by container.settingsRepository.settingsFlow.collectAsStateWithLifecycle(initialValue = null)
    val recentProgress by container.database.watchProgressDao().observeRecent()
        .collectAsStateWithLifecycle(initialValue = emptyList())
    val favorites by container.database.favoriteDao().observeAll()
        .collectAsStateWithLifecycle(initialValue = emptyList())
    val favoriteKeys = remember(favorites) { favorites.map { it.key }.toSet() }

    val scope = rememberCoroutineScope()
    val listState = rememberLazyListState()

    LaunchedEffect(scrollToTopTrigger) {
        if (scrollToTopTrigger > 0 && (listState.firstVisibleItemIndex > 0 || listState.firstVisibleItemScrollOffset > 0)) {
            listState.animateScrollToItem(0)
        }
    }

    val showCompactHeader by remember {
        derivedStateOf {
            listState.firstVisibleItemIndex > 0 || listState.firstVisibleItemScrollOffset > 190
        }
    }
    val heroHeaderAlpha by animateFloatAsState(
        targetValue = if (showCompactHeader) 0f else 1f,
        animationSpec = tween(durationMillis = 220, easing = FastOutSlowInEasing),
        label = "hero_header_alpha"
    )

    val taste = settings?.tastePreferences ?: TastePreferences.DEFAULT
    val visibleCategories = remember(taste) { taste.visibleCatalogCategories() }

    var activeCategoryName by rememberSaveable { mutableStateOf(CatalogCategory.ALL.name) }
    val activeCategory = remember(activeCategoryName, taste) {
        val parsed = runCatching { CatalogCategory.valueOf(activeCategoryName) }.getOrDefault(CatalogCategory.ALL)
        taste.resolveActiveCatalogCategory(parsed)
    }
    LaunchedEffect(activeCategory) {
        if (activeCategoryName != activeCategory.name) {
            activeCategoryName = activeCategory.name
        }
    }
    var rotationOffset by rememberSaveable { mutableIntStateOf(0) }
    var heroIdx by remember { mutableIntStateOf(0) }
    var loading by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    val tmdbKey = settings?.tmdbApiKey?.trim().orEmpty()
    val tasteSignature = remember(taste) { taste.signature() }
    val cacheKey = remember(tmdbKey, activeCategory, rotationOffset, tasteSignature) {
        AppContainer.DynamicCatalogCacheKey(
            keySignature = tmdbKey.hashCode(),
            category = activeCategory,
            rotationOffset = rotationOffset,
            tasteSignature = tasteSignature
        )
    }
    var catalog by remember { mutableStateOf<DynamicCatalogPayload?>(null) }

    fun loadCatalog(forceRefresh: Boolean = false) {
        if (tmdbKey.isBlank()) return
        if (!forceRefresh) {
            container.cachedDynamicCatalogs[cacheKey]?.let { cached ->
                catalog = cached
                heroIdx = 0
                error = null
                return
            }
        }
        scope.launch {
            loading = true
            error = null
            runCatching {
                container.catalogCurator.loadDynamicCatalog(
                    apiKey = tmdbKey,
                    category = activeCategory,
                    manualOffset = rotationOffset,
                    taste = taste
                )
            }.onSuccess { payload ->
                container.cachedDynamicCatalogs[cacheKey] = payload
                catalog = payload
                heroIdx = 0
            }.onFailure { err ->
                error = err.message ?: "Impossible de charger le catalogue TMDB"
            }
            loading = false
        }
    }

    LaunchedEffect(cacheKey, tmdbKey) {
        if (tmdbKey.isNotBlank()) {
            loadCatalog(forceRefresh = false)
        }
    }

    val heroPool = catalog?.heroPool.orEmpty()
    val safeHeroIdx = if (heroPool.isNotEmpty()) heroIdx % heroPool.size else 0
    val heroItem = heroPool.getOrNull(safeHeroIdx)

    LaunchedEffect(heroPool.size, activeCategory, rotationOffset) {
        if (heroPool.size <= 1) return@LaunchedEffect
        while (true) {
            delay(9000L)
            heroIdx = (heroIdx + 1) % heroPool.size
        }
    }

    val heroRankInTopTen = remember(heroItem, catalog?.topTenToday) {
        val current = heroItem ?: return@remember null
        val list = catalog?.topTenToday ?: return@remember null
        val idx = list.indexOfFirst { it.id == current.id && it.mediaType == current.mediaType }
        if (idx >= 0) idx + 1 else null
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

    val horizontalPad = glassPaddingForTv(isTv)

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(GemioColors.DeepVoid)
    ) {
        LazyColumn(
            state = listState,
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(bottom = if (isTv) 44.dp else 104.dp),
            verticalArrangement = Arrangement.spacedBy(24.dp)
        ) {
            // 1. Billboard Hero plein écran style Netflix + Header GEMIO / Recherche / Propose-moi / Catégories
            if (heroItem != null) {
                item(key = "netflix_hero") {
                    NetflixHeroBillboard(
                        hero = heroItem,
                        heroPool = heroPool,
                        activeIndex = safeHeroIdx,
                        heroRankInTopTen = heroRankInTopTen,
                        activeCategory = activeCategory,
                        visibleCategories = visibleCategories,
                        headerAlpha = heroHeaderAlpha,
                        isFavorite = heroItem.uniqueKey in favoriteKeys,
                        horizontalPad = horizontalPad,
                        isTv = isTv,
                        onSelectCategory = { cat ->
                            activeCategoryName = cat.name
                            heroIdx = 0
                        },
                        onSelectSlide = { idx -> heroIdx = idx },
                        onOpenSearch = onOpenSearch,
                        onOpenRecommender = onOpenRecommender,
                        onOpenDetail = { onOpenDetail(heroItem.id, heroItem.mediaType) },
                        onToggleFavorite = { toggleFavorite(heroItem) }
                    )
                }
            } else {
                item(key = "netflix_header_plain") {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .alpha(heroHeaderAlpha)
                            .statusBarsPadding()
                            .padding(top = 10.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        NetflixTopBarRow(
                            horizontalPad = horizontalPad,
                            onLogoClick = { activeCategoryName = CatalogCategory.ALL.name },
                            onOpenSearch = onOpenSearch,
                            onOpenRecommender = onOpenRecommender
                        )
                        CategoryFilterPillsRow(
                            activeCategory = activeCategory,
                            visibleCategories = visibleCategories,
                            horizontalPad = horizontalPad,
                            onSelectCategory = { activeCategoryName = it.name }
                        )
                    }
                }
            }

            // 2. Carte configuration si clés TMDB ou débrideur absentes
            if (settings != null && (!settings!!.isTmdbConfigured || !settings!!.hasAnyDebridConfigured)) {
                item(key = "onboarding_card") {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = horizontalPad)
                            .clip(RoundedCornerShape(18.dp))
                            .background(
                                Brush.horizontalGradient(
                                    listOf(Color(0xFF1A1316), Color(0xFF16161E), Color(0xFF14141A))
                                )
                            )
                            .border(1.dp, GemioColors.NetflixRed.copy(alpha = 0.4f), RoundedCornerShape(18.dp))
                            .padding(16.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        Text(
                            text = "CONFIGURATION REQUISE",
                            color = GemioColors.NetflixRedSoft,
                            fontSize = 11.sp,
                            fontWeight = FontWeight.ExtraBold,
                            letterSpacing = 0.8.sp
                        )
                        Text(
                            text = "Connectez TMDB + TorBox ou AllDebrid pour débloquer le catalogue temps réel",
                            color = Color.White,
                            fontSize = 16.sp,
                            fontWeight = FontWeight.Bold
                        )
                        Text(
                            text = buildString {
                                append("Vos clés sont chiffrées localement (Android Keystore) :")
                                if (!settings!!.isTmdbConfigured) append("\n• Clé API TMDB (catalogue rotatif & recommandations)")
                                if (!settings!!.hasAnyDebridConfigured) append("\n• Clé API TorBox et/ou AllDebrid")
                            },
                            color = GemioColors.TextSecondary,
                            fontSize = 13.sp,
                            lineHeight = 19.sp
                        )
                        Button(
                            onClick = onOpenSettings,
                            colors = ButtonDefaults.buttonColors(
                                containerColor = Color.White,
                                contentColor = Color.Black
                            ),
                            shape = RoundedCornerShape(10.dp)
                        ) {
                            Icon(Icons.Rounded.Settings, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(6.dp))
                            Text("Configurer mes clés", fontWeight = FontWeight.ExtraBold)
                        }
                    }
                }
            }

            if (error != null) {
                item(key = "error_banner") {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = horizontalPad)
                            .clip(RoundedCornerShape(14.dp))
                            .background(GemioColors.NetflixRed.copy(alpha = 0.16f))
                            .border(1.dp, GemioColors.NetflixRed.copy(alpha = 0.4f), RoundedCornerShape(14.dp))
                            .padding(14.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Text(
                            text = error.orEmpty(),
                            color = Color(0xFFFFB4B8),
                            fontSize = 13.sp
                        )
                        OutlinedButton(
                            onClick = { loadCatalog(forceRefresh = true) },
                            border = BorderStroke(1.dp, Color(0x38FFFFFF)),
                            shape = RoundedCornerShape(8.dp)
                        ) {
                            Text("Réessayer", color = Color.White, fontWeight = FontWeight.SemiBold)
                        }
                    }
                }
            }

            // 3. Bandeau compact « Pas d'idée ? » + Rotation dynamique du catalogue
            if (tmdbKey.isNotBlank()) {
                item(key = "dynamic_rotation_bar") {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = horizontalPad)
                            .clip(RoundedCornerShape(16.dp))
                            .background(GemioColors.SurfaceGrouped)
                            .border(1.dp, Color(0x16FFFFFF), RoundedCornerShape(16.dp))
                            .padding(horizontal = 14.dp, vertical = 12.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            Box(
                                modifier = Modifier
                                    .size(34.dp)
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(GemioColors.NetflixRed.copy(alpha = 0.18f))
                                    .border(1.dp, GemioColors.NetflixRed.copy(alpha = 0.35f), RoundedCornerShape(10.dp)),
                                contentAlignment = Alignment.Center
                            ) {
                                Icon(
                                    Icons.Rounded.Casino,
                                    contentDescription = null,
                                    tint = GemioColors.NetflixRedSoft,
                                    modifier = Modifier.size(18.dp)
                                )
                            }
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = "Pas d’idée ce soir ?",
                                    color = Color.White,
                                    fontSize = 14.sp,
                                    fontWeight = FontWeight.Bold,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis
                                )
                                Text(
                                    text = catalog?.rotationLabel ?: "Catalogue dynamique",
                                    color = GemioColors.TextMuted,
                                    fontSize = 11.sp,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis
                                )
                            }
                        }

                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            OutlinedButton(
                                onClick = { rotationOffset += 1 },
                                enabled = !loading,
                                modifier = Modifier.weight(1f),
                                border = BorderStroke(1.dp, Color(0x22FFFFFF)),
                                colors = ButtonDefaults.outlinedButtonColors(
                                    containerColor = Color(0x14FFFFFF),
                                    contentColor = Color.White
                                ),
                                shape = RoundedCornerShape(10.dp),
                                contentPadding = PaddingValues(horizontal = 10.dp, vertical = 9.dp)
                            ) {
                                if (loading) {
                                    CircularProgressIndicator(
                                        color = Color.White,
                                        strokeWidth = 2.dp,
                                        modifier = Modifier.size(14.dp)
                                    )
                                } else {
                                    Icon(Icons.Rounded.Shuffle, contentDescription = null, modifier = Modifier.size(15.dp))
                                }
                                Spacer(Modifier.width(5.dp))
                                Text(
                                    text = "Renouveler",
                                    fontWeight = FontWeight.SemiBold,
                                    fontSize = 12.sp,
                                    maxLines = 1
                                )
                            }

                            Button(
                                onClick = onOpenRecommender,
                                modifier = Modifier.weight(1f),
                                colors = ButtonDefaults.buttonColors(
                                    containerColor = GemioColors.NetflixRed,
                                    contentColor = Color.White
                                ),
                                shape = RoundedCornerShape(10.dp),
                                contentPadding = PaddingValues(horizontal = 10.dp, vertical = 9.dp)
                            ) {
                                Icon(Icons.Rounded.Casino, contentDescription = null, modifier = Modifier.size(15.dp))
                                Spacer(Modifier.width(5.dp))
                                Text(
                                    text = "Propose-moi",
                                    fontWeight = FontWeight.ExtraBold,
                                    fontSize = 12.sp,
                                    maxLines = 1
                                )
                            }
                        }
                    }
                }
            }

            if (loading && catalog == null) {
                item(key = "initial_loading") {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(vertical = 44.dp),
                        contentAlignment = Alignment.Center
                    ) {
                        CircularProgressIndicator(color = GemioColors.NetflixRed, strokeWidth = 3.dp)
                    }
                }
            }

            // 4. Reprendre la lecture
            if (recentProgress.isNotEmpty()) {
                item(key = "continue_watching") {
                    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        SectionHeader("Reprendre avec votre profil", null, horizontalPad)
                        LazyRow(
                            contentPadding = PaddingValues(horizontal = horizontalPad),
                            horizontalArrangement = Arrangement.spacedBy(12.dp)
                        ) {
                            items(recentProgress, key = { it.key }) { entry ->
                                ContinueWatchingCard(
                                    entry = entry,
                                    isTv = isTv,
                                    onRemove = {
                                        scope.launch {
                                            container.database.watchProgressDao()
                                                .deleteByMedia(entry.mediaType, entry.tmdbId)
                                        }
                                    },
                                    onClick = { onOpenDetail(entry.tmdbId, MediaType.fromKey(entry.mediaType)) }
                                )
                            }
                        }
                    }
                }
            }

            // 5. Top 10 monumental façon Netflix
            val topTen = catalog?.topTenToday.orEmpty()
            if (topTen.isNotEmpty()) {
                item(key = "top_ten_${activeCategory.name}_${catalog?.seedUsed}") {
                    TopTenShelf(
                        title = activeCategory.topTenTitle,
                        subtitle = "Mis à jour quotidiennement selon l’audience mondiale",
                        items = topTen,
                        horizontalPad = horizontalPad,
                        isTv = isTv,
                        onOpenDetail = onOpenDetail
                    )
                }
            }

            // 6. Collections éditoriales dynamiques rotatives
            val shelves = catalog?.shelves.orEmpty()
            items(
                items = shelves,
                key = { shelf -> "${shelf.id}:${catalog?.seedUsed}" }
            ) { shelf ->
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    SectionHeader(shelf.title, shelf.subtitle, horizontalPad)
                    LazyRow(
                        contentPadding = PaddingValues(horizontal = horizontalPad),
                        horizontalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                        items(shelf.items, key = { "${shelf.id}:${it.uniqueKey}" }) { media ->
                            PosterCard(
                                item = media,
                                width = if (isTv) 154.dp else 128.dp,
                                onClick = { onOpenDetail(media.id, media.mediaType) }
                            )
                        }
                    }
                }
            }
        }

        // Header simplifié sticky qui apparaît avec une transition fluide au scroll
        AnimatedVisibility(
            visible = showCompactHeader,
            enter = fadeIn(tween(240, easing = FastOutSlowInEasing)) +
                slideInVertically(tween(260, easing = FastOutSlowInEasing)) { -it / 2 },
            exit = fadeOut(tween(180, easing = FastOutSlowInEasing)) +
                slideOutVertically(tween(200, easing = FastOutSlowInEasing)) { -it / 2 },
            modifier = Modifier.align(Alignment.TopCenter)
        ) {
            CompactStickyHomeHeader(
                activeCategory = activeCategory,
                visibleCategories = visibleCategories,
                horizontalPad = horizontalPad,
                onScrollTop = {
                    scope.launch { listState.animateScrollToItem(0) }
                },
                onSelectCategory = { cat ->
                    activeCategoryName = cat.name
                    heroIdx = 0
                    scope.launch { listState.animateScrollToItem(0) }
                },
                onOpenSearch = onOpenSearch
            )
        }
    }
}

@Composable
private fun CompactStickyHomeHeader(
    activeCategory: CatalogCategory,
    visibleCategories: List<CatalogCategory>,
    horizontalPad: Dp,
    onScrollTop: () -> Unit,
    onSelectCategory: (CatalogCategory) -> Unit,
    onOpenSearch: () -> Unit
) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .background(Color(0xF20B0B0E))
            .statusBarsPadding()
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = horizontalPad, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Text(
                text = "GEMIO",
                color = GemioColors.NetflixRed,
                fontSize = 18.sp,
                fontWeight = FontWeight.Black,
                letterSpacing = 1.2.sp,
                modifier = Modifier.clickable(onClick = onScrollTop)
            )

            LazyRow(
                modifier = Modifier.weight(1f),
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                if (visibleCategories.size > 1) {
                    items(visibleCategories) { cat ->
                        val selected = cat == activeCategory
                        Box(
                            modifier = Modifier
                                .clip(CircleShape)
                                .background(if (selected) Color.White else Color(0x1AFFFFFF))
                                .clickable { onSelectCategory(cat) }
                                .padding(horizontal = 11.dp, vertical = 5.dp)
                        ) {
                            Text(
                                text = cat.label,
                                color = if (selected) Color.Black else Color(0xD6FFFFFF),
                                fontSize = 11.5.sp,
                                fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium,
                                maxLines = 1
                            )
                        }
                    }
                }
            }

            Box(
                modifier = Modifier
                    .size(34.dp)
                    .clip(CircleShape)
                    .background(Color(0x1AFFFFFF))
                    .border(1.dp, Color(0x1EFFFFFF), CircleShape)
                    .clickable(onClick = onOpenSearch),
                contentAlignment = Alignment.Center
            ) {
                Icon(
                    imageVector = Icons.Rounded.Search,
                    contentDescription = "Rechercher",
                    tint = Color.White,
                    modifier = Modifier.size(17.dp)
                )
            }
        }
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .height(1.dp)
                .background(Color(0x18FFFFFF))
        )
    }
}

@Composable
private fun NetflixTopBarRow(
    horizontalPad: Dp,
    onLogoClick: () -> Unit,
    onOpenSearch: () -> Unit,
    onOpenRecommender: () -> Unit
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = horizontalPad),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        // Wordmark cinéma GEMIO rouge Netflix
        Text(
            text = "GEMIO",
            color = GemioColors.NetflixRed,
            fontSize = 26.sp,
            fontWeight = FontWeight.Black,
            letterSpacing = 1.6.sp,
            modifier = Modifier.clickable(onClick = onLogoClick)
        )

        // Barre de recherche en haut (toujours accessible en 1 tap)
        Row(
            modifier = Modifier
                .weight(1f)
                .height(40.dp)
                .clip(CircleShape)
                .background(Color(0x990D0D12))
                .border(1.dp, Color(0x28FFFFFF), CircleShape)
                .clickable(onClick = onOpenSearch)
                .padding(horizontal = 13.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            Icon(
                imageVector = Icons.Rounded.Search,
                contentDescription = "Rechercher",
                tint = Color(0xB3FFFFFF),
                modifier = Modifier.size(18.dp)
            )
            Text(
                text = "Rechercher…",
                color = Color(0x88FFFFFF),
                fontSize = 13.sp,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
        }

        // Bouton rond rouge « Propose-moi »
        Box(
            modifier = Modifier
                .size(40.dp)
                .clip(CircleShape)
                .background(GemioColors.NetflixRed)
                .clickable(onClick = onOpenRecommender),
            contentAlignment = Alignment.Center
        ) {
            Icon(
                imageVector = Icons.Rounded.Casino,
                contentDescription = "Propose-moi un titre",
                tint = Color.White,
                modifier = Modifier.size(20.dp)
            )
        }
    }
}

@Composable
private fun CategoryFilterPillsRow(
    activeCategory: CatalogCategory,
    visibleCategories: List<CatalogCategory>,
    horizontalPad: Dp,
    onSelectCategory: (CatalogCategory) -> Unit
) {
    if (visibleCategories.size <= 1) return
    LazyRow(
        contentPadding = PaddingValues(horizontal = horizontalPad),
        horizontalArrangement = Arrangement.spacedBy(8.dp)
    ) {
        items(visibleCategories) { cat ->
            val selected = cat == activeCategory
            Box(
                modifier = Modifier
                    .clip(CircleShape)
                    .background(if (selected) Color.White else Color(0x6616161F))
                    .border(
                        width = 1.dp,
                        color = if (selected) Color.White else Color(0x26FFFFFF),
                        shape = CircleShape
                    )
                    .clickable { onSelectCategory(cat) }
                    .padding(horizontal = 15.dp, vertical = 6.dp)
            ) {
                Text(
                    text = cat.label,
                    color = if (selected) Color.Black else Color(0xDBFFFFFF),
                    fontSize = 13.sp,
                    fontWeight = if (selected) FontWeight.Bold else FontWeight.SemiBold
                )
            }
        }
    }
}

@Composable
private fun NetflixHeroBillboard(
    hero: MediaItem,
    heroPool: List<MediaItem>,
    activeIndex: Int,
    heroRankInTopTen: Int?,
    activeCategory: CatalogCategory,
    visibleCategories: List<CatalogCategory>,
    headerAlpha: Float,
    isFavorite: Boolean,
    horizontalPad: Dp,
    isTv: Boolean,
    onSelectCategory: (CatalogCategory) -> Unit,
    onSelectSlide: (Int) -> Unit,
    onOpenSearch: () -> Unit,
    onOpenRecommender: () -> Unit,
    onOpenDetail: () -> Unit,
    onToggleFavorite: () -> Unit
) {
    val context = LocalContext.current
    val backdropUrl = hero.backdropUrl ?: hero.posterUrl
    val request = remember(backdropUrl) {
        if (backdropUrl.isNullOrBlank()) null
        else ImageRequest.Builder(context).data(backdropUrl).crossfade(true).build()
    }

    Box(
        modifier = Modifier
            .fillMaxWidth()
            .height(if (isTv) 470.dp else 520.dp)
            .background(Color(0xFF0E0E13))
    ) {
        if (request != null) {
            AsyncImage(
                model = request,
                contentDescription = hero.title,
                contentScale = ContentScale.Crop,
                modifier = Modifier.fillMaxSize()
            )
        }

        // Vignettes cinéma Netflix (haut + bas + gauche)
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .height(170.dp)
                .background(NetflixTopScrim)
        )
        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(NetflixLeftScrim)
        )
        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(NetflixBottomScrim)
        )

        // Header fixe visuellement au sommet du Hero (s'estompe doucement quand le header compact apparaît)
        Column(
            modifier = Modifier
                .align(Alignment.TopCenter)
                .fillMaxWidth()
                .alpha(headerAlpha)
                .statusBarsPadding()
                .padding(top = 10.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            NetflixTopBarRow(
                horizontalPad = horizontalPad,
                onLogoClick = { onSelectCategory(visibleCategories.first()) },
                onOpenSearch = onOpenSearch,
                onOpenRecommender = onOpenRecommender
            )
            CategoryFilterPillsRow(
                activeCategory = activeCategory,
                visibleCategories = visibleCategories,
                horizontalPad = horizontalPad,
                onSelectCategory = onSelectCategory
            )
        }

        // Contenu éditorial Hero en bas
        Column(
            modifier = Modifier
                .align(Alignment.BottomStart)
                .fillMaxWidth()
                .padding(horizontal = horizontalPad, vertical = 12.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            // Badges TOP 10 + Type + Année + Note
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                if (heroRankInTopTen != null) {
                    Box(
                        modifier = Modifier
                            .clip(RoundedCornerShape(4.dp))
                            .background(GemioColors.NetflixRed)
                            .padding(horizontal = 7.dp, vertical = 3.dp)
                    ) {
                        Text(
                            text = "TOP 10 · N° $heroRankInTopTen AUJOURD’HUI",
                            color = Color.White,
                            fontSize = 10.sp,
                            fontWeight = FontWeight.ExtraBold,
                            letterSpacing = 0.4.sp
                        )
                    }
                }
                Box(
                    modifier = Modifier
                        .clip(RoundedCornerShape(4.dp))
                        .background(Color(0x28FFFFFF))
                        .padding(horizontal = 7.dp, vertical = 3.dp)
                ) {
                    Text(
                        text = hero.mediaType.labelFr,
                        color = Color.White,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.Bold
                    )
                }
                if (!hero.releaseYear.isNullOrBlank()) {
                    Text(
                        text = hero.releaseYear,
                        color = Color(0xD9FFFFFF),
                        fontSize = 12.sp,
                        fontWeight = FontWeight.SemiBold
                    )
                }
                if (hero.voteAverage > 0.0) {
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
                            text = "%.1f".format(hero.voteAverage),
                            color = Color.White,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Bold
                        )
                    }
                }
            }

            Text(
                text = hero.title,
                color = Color.White,
                fontSize = if (isTv) 36.sp else 30.sp,
                lineHeight = if (isTv) 40.sp else 34.sp,
                fontWeight = FontWeight.ExtraBold,
                letterSpacing = (-0.6).sp,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis
            )

            if (hero.overview.isNotBlank()) {
                Text(
                    text = hero.overview,
                    color = Color(0xD1FFFFFF),
                    fontSize = 14.sp,
                    lineHeight = 20.sp,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis
                )
            }

            // Boutons Netflix : Lecture + Sources & Infos + Ma Liste
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Button(
                    onClick = onOpenDetail,
                    colors = ButtonDefaults.buttonColors(
                        containerColor = Color.White,
                        contentColor = Color.Black
                    ),
                    shape = RoundedCornerShape(8.dp),
                    contentPadding = PaddingValues(horizontal = 18.dp, vertical = 11.dp)
                ) {
                    Icon(Icons.Rounded.PlayArrow, contentDescription = null, modifier = Modifier.size(20.dp))
                    Spacer(Modifier.width(4.dp))
                    Text("Lecture", fontWeight = FontWeight.ExtraBold, fontSize = 14.sp)
                }

                OutlinedButton(
                    onClick = onOpenDetail,
                    border = BorderStroke(1.dp, Color(0x26FFFFFF)),
                    colors = ButtonDefaults.outlinedButtonColors(
                        containerColor = Color(0x33FFFFFF),
                        contentColor = Color.White
                    ),
                    shape = RoundedCornerShape(8.dp),
                    contentPadding = PaddingValues(horizontal = 14.dp, vertical = 11.dp)
                ) {
                    Icon(Icons.Rounded.Info, contentDescription = null, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.width(5.dp))
                    Text("Infos", fontWeight = FontWeight.Bold, fontSize = 14.sp)
                }

                OutlinedButton(
                    onClick = onToggleFavorite,
                    border = BorderStroke(1.dp, Color(0x2BFFFFFF)),
                    colors = ButtonDefaults.outlinedButtonColors(
                        containerColor = Color(0x8C000000),
                        contentColor = Color.White
                    ),
                    shape = RoundedCornerShape(8.dp),
                    contentPadding = PaddingValues(horizontal = 13.dp, vertical = 11.dp)
                ) {
                    Icon(
                        if (isFavorite) Icons.Rounded.Check else Icons.Rounded.BookmarkBorder,
                        contentDescription = null,
                        tint = if (isFavorite) GemioColors.EmeraldCache else Color.White,
                        modifier = Modifier.size(18.dp)
                    )
                    Spacer(Modifier.width(4.dp))
                    Text(
                        if (isFavorite) "Ma Liste" else "+ Ma Liste",
                        fontWeight = FontWeight.SemiBold,
                        fontSize = 13.sp,
                        maxLines = 1
                    )
                }
            }

            // Indicateurs de carrousel Netflix
            if (heroPool.size > 1) {
                Row(
                    modifier = Modifier.padding(top = 4.dp),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    heroPool.forEachIndexed { idx, _ ->
                        val active = idx == activeIndex
                        Box(
                            modifier = Modifier
                                .height(4.dp)
                                .width(if (active) 26.dp else 10.dp)
                                .clip(CircleShape)
                                .background(if (active) GemioColors.NetflixRed else Color(0x55FFFFFF))
                                .clickable { onSelectSlide(idx) }
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun SectionHeader(title: String, subtitle: String?, horizontalPad: Dp) {
    Column(
        modifier = Modifier.padding(horizontal = horizontalPad),
        verticalArrangement = Arrangement.spacedBy(2.dp)
    ) {
        Text(
            text = title,
            fontSize = 19.sp,
            fontWeight = FontWeight.Bold,
            letterSpacing = (-0.25).sp,
            color = Color.White
        )
        if (!subtitle.isNullOrBlank()) {
            Text(
                text = subtitle,
                fontSize = 12.sp,
                color = GemioColors.TextMuted
            )
        }
    }
}
