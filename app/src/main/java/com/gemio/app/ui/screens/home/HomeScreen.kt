package com.gemio.app.ui.screens.home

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
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Settings
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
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
import com.gemio.app.domain.model.MediaItem
import com.gemio.app.domain.model.MediaType
import com.gemio.app.ui.components.ContinueWatchingCard
import com.gemio.app.ui.components.PosterCard
import com.gemio.app.ui.theme.ContentSurfaceCard
import com.gemio.app.ui.theme.GemioColors
import com.gemio.app.ui.theme.GlassVariant
import com.gemio.app.ui.theme.LiquidGlassButton
import com.gemio.app.ui.theme.LiquidGlassOrb
import com.gemio.app.ui.theme.LocalHazeState
import com.gemio.app.ui.theme.glassPaddingForTv
import dev.chrisbanes.haze.hazeSource
import dev.chrisbanes.haze.rememberHazeState
import kotlinx.coroutines.async
import kotlinx.coroutines.launch

private val HeroTopScrim = Brush.verticalGradient(
    colors = listOf(Color(0x99000000), Color.Transparent)
)

private val HeroBottomScrim = Brush.verticalGradient(
    colors = listOf(Color.Transparent, Color(0x66000000), Color(0xE0000000), GemioColors.DeepVoid)
)

@Composable
fun HomeScreen(
    container: AppContainer,
    isTv: Boolean,
    onOpenDetail: (Int, MediaType) -> Unit,
    onOpenSettings: () -> Unit
) {
    val settings by container.settingsRepository.settingsFlow.collectAsStateWithLifecycle(initialValue = null)
    val recentProgress by container.database.watchProgressDao().observeRecent().collectAsStateWithLifecycle(initialValue = emptyList())
    val scope = rememberCoroutineScope()

    var loading by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var trendingMovies by remember { mutableStateOf<List<MediaItem>>(emptyList()) }
    var trendingTv by remember { mutableStateOf<List<MediaItem>>(emptyList()) }
    var popularAnime by remember { mutableStateOf<List<MediaItem>>(emptyList()) }
    var topMovies by remember { mutableStateOf<List<MediaItem>>(emptyList()) }

    fun loadCatalog(tmdbKey: String) {
        if (tmdbKey.isBlank()) return
        scope.launch {
            loading = true
            error = null
            runCatching {
                val m = async { container.tmdbApi.getTrendingMovies(tmdbKey) }
                val t = async { container.tmdbApi.getTrendingTv(tmdbKey) }
                val a = async { container.tmdbApi.getPopularAnime(tmdbKey) }
                val top = async { container.tmdbApi.getTopRatedMovies(tmdbKey) }
                trendingMovies = m.await()
                trendingTv = t.await()
                popularAnime = a.await()
                topMovies = top.await()
            }.onFailure { err ->
                error = err.message ?: "Impossible de charger le catalogue TMDB"
            }
            loading = false
        }
    }

    LaunchedEffect(settings?.tmdbApiKey) {
        val key = settings?.tmdbApiKey.orEmpty()
        if (key.isNotBlank() && trendingMovies.isEmpty()) {
            loadCatalog(key)
        }
    }

    val heroItem = trendingMovies.firstOrNull() ?: trendingTv.firstOrNull()
    val horizontalPad = glassPaddingForTv(isTv)

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(GemioColors.DeepVoid)
    ) {
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(bottom = if (isTv) 44.dp else 118.dp),
            verticalArrangement = Arrangement.spacedBy(28.dp)
        ) {
            // Hero plein écran immersif style Apple TV+ (en-tête épuré : titre + orbe Actualiser uniquement)
            if (heroItem != null) {
                item(key = "hero_${heroItem.uniqueKey}") {
                    ImmersiveHeroHeader(
                        item = heroItem,
                        horizontalPad = horizontalPad,
                        isTv = isTv,
                        onRefresh = { loadCatalog(settings?.tmdbApiKey.orEmpty()) },
                        onOpen = { onOpenDetail(heroItem.id, heroItem.mediaType) }
                    )
                }
            } else {
                // En-tête sobre si aucun catalogue chargé
                item(key = "header_plain") {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .statusBarsPadding()
                            .padding(start = horizontalPad, end = horizontalPad, top = 16.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            text = "Gemio",
                            fontSize = 32.sp,
                            fontWeight = FontWeight.Bold,
                            letterSpacing = (-0.6).sp,
                            color = Color.White
                        )
                        if (settings?.isTmdbConfigured == true) {
                            LiquidGlassOrb(
                                onClick = { loadCatalog(settings?.tmdbApiKey.orEmpty()) },
                                size = 42.dp
                            ) {
                                Icon(Icons.Rounded.Refresh, contentDescription = "Actualiser", tint = Color.White, modifier = Modifier.size(20.dp))
                            }
                        }
                    }
                }
            }

            // Carte d'accueil sobre si ni TorBox/AllDebrid ni TMDB ne sont encore configurés
            if (settings != null && (!settings!!.isTmdbConfigured || !settings!!.hasAnyDebridConfigured)) {
                item(key = "onboarding_card") {
                    ContentSurfaceCard(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = horizontalPad),
                        containerColor = GemioColors.SurfaceGrouped
                    ) {
                        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                            Text(
                                text = "Bienvenue sur Gemio",
                                fontSize = 20.sp,
                                fontWeight = FontWeight.Bold,
                                color = Color.White
                            )
                            Text(
                                text = buildString {
                                    append("Configurez vos clés personnelles dans Réglages (stockage chiffré Android Keystore) :")
                                    if (!settings!!.hasAnyDebridConfigured) append("\n• Clé API TorBox et/ou AllDebrid (Option B souveraine)")
                                    if (!settings!!.isTmdbConfigured) append("\n• Clé API TMDB (catalogue Films, Séries & Animés)")
                                    append("\n• Facultatif : Trakt, Addons Stremio")
                                },
                                fontSize = 14.sp,
                                lineHeight = 20.sp,
                                color = GemioColors.TextSecondary
                            )
                            LiquidGlassButton(
                                onClick = onOpenSettings,
                                primary = true,
                                accentColor = Color.White
                            ) {
                                Icon(Icons.Rounded.Settings, contentDescription = null, tint = Color.Black)
                                Text("Configurer Gemio", color = Color.Black, fontWeight = FontWeight.SemiBold)
                            }
                        }
                    }
                }
            }

            if (loading) {
                item(key = "loading") {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(vertical = 36.dp),
                        contentAlignment = Alignment.Center
                    ) {
                        CircularProgressIndicator(color = Color.White, strokeWidth = 2.5.dp)
                    }
                }
            }

            if (error != null) {
                item(key = "error") {
                    ContentSurfaceCard(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = horizontalPad),
                        borderColor = GemioColors.RoseDanger.copy(alpha = 0.45f)
                    ) {
                        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                            Text("Impossible de charger le catalogue", color = GemioColors.RoseDanger, fontWeight = FontWeight.SemiBold, fontSize = 16.sp)
                            Text(error.orEmpty(), color = GemioColors.TextSecondary, fontSize = 14.sp)
                            LiquidGlassButton(onClick = { loadCatalog(settings?.tmdbApiKey.orEmpty()) }) {
                                Text("Réessayer", color = Color.White)
                            }
                        }
                    }
                }
            }

            // Reprendre la lecture
            if (recentProgress.isNotEmpty()) {
                item(key = "continue_watching") {
                    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        SectionHeader("Reprendre la lecture", horizontalPad)
                        LazyRow(
                            contentPadding = PaddingValues(horizontal = horizontalPad),
                            horizontalArrangement = Arrangement.spacedBy(14.dp)
                        ) {
                            items(recentProgress, key = { it.key }) { entry ->
                                ContinueWatchingCard(
                                    entry = entry,
                                    onClick = { onOpenDetail(entry.tmdbId, MediaType.fromKey(entry.mediaType)) }
                                )
                            }
                        }
                    }
                }
            }

            if (trendingMovies.isNotEmpty()) {
                item(key = "row_movies") {
                    MediaRowSection(
                        title = "Films du moment",
                        items = trendingMovies,
                        horizontalPad = horizontalPad,
                        isTv = isTv,
                        onOpenDetail = onOpenDetail
                    )
                }
            }

            if (trendingTv.isNotEmpty()) {
                item(key = "row_tv") {
                    MediaRowSection(
                        title = "Séries tendances",
                        items = trendingTv,
                        horizontalPad = horizontalPad,
                        isTv = isTv,
                        onOpenDetail = onOpenDetail
                    )
                }
            }

            if (popularAnime.isNotEmpty()) {
                item(key = "row_anime") {
                    MediaRowSection(
                        title = "Animés populaires",
                        items = popularAnime,
                        horizontalPad = horizontalPad,
                        isTv = isTv,
                        onOpenDetail = onOpenDetail
                    )
                }
            }

            if (topMovies.isNotEmpty()) {
                item(key = "row_top") {
                    MediaRowSection(
                        title = "Grands classiques",
                        items = topMovies,
                        horizontalPad = horizontalPad,
                        isTv = isTv,
                        onOpenDetail = onOpenDetail
                    )
                }
            }
        }
    }
}

@Composable
private fun ImmersiveHeroHeader(
    item: MediaItem,
    horizontalPad: Dp,
    isTv: Boolean,
    onRefresh: () -> Unit,
    onOpen: () -> Unit
) {
    val context = LocalContext.current
    val backdropUrl = item.backdropUrl
    val heroHazeState = rememberHazeState()
    val request = remember(backdropUrl) {
        if (backdropUrl.isNullOrBlank()) null
        else ImageRequest.Builder(context).data(backdropUrl).crossfade(true).build()
    }

    Box(
        modifier = Modifier
            .fillMaxWidth()
            .height(if (isTv) 430.dp else 460.dp)
    ) {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .hazeSource(state = heroHazeState)
        ) {
            if (request != null) {
                AsyncImage(
                    model = request,
                    contentDescription = item.title,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier.fillMaxSize()
                )
            }
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(130.dp)
                    .background(HeroTopScrim)
            )
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(HeroBottomScrim)
            )
        }

        // En-tête épuré iOS 26 : Gemio à gauche, simple orbe Actualiser à droite (sans popup réseau encombrante)
        CompositionLocalProvider(LocalHazeState provides heroHazeState) {
            Row(
                modifier = Modifier
                    .align(Alignment.TopCenter)
                    .fillMaxWidth()
                    .statusBarsPadding()
                    .padding(horizontal = horizontalPad, vertical = 12.dp),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = "Gemio",
                    fontSize = 28.sp,
                    fontWeight = FontWeight.Bold,
                    letterSpacing = (-0.7).sp,
                    color = Color.White
                )

                LiquidGlassOrb(
                    onClick = onRefresh,
                    size = 42.dp,
                    variant = GlassVariant.CLEAR
                ) {
                    Icon(Icons.Rounded.Refresh, contentDescription = "Actualiser", tint = Color.White, modifier = Modifier.size(19.dp))
                }
            }
        }

        // Contenu Hero en bas : typographie cinéma épurée + 1 seul CTA proéminent blanc pur
        Column(
            modifier = Modifier
                .align(Alignment.BottomStart)
                .fillMaxWidth()
                .padding(horizontal = horizontalPad, vertical = 14.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            val meta = listOfNotNull(
                "À la une",
                item.mediaType.labelFr,
                item.releaseYear,
                if (item.voteAverage > 0) "★ %.1f".format(item.voteAverage) else null
            ).joinToString(" · ")
            Text(
                text = meta.uppercase(),
                color = GemioColors.TextSecondary,
                fontSize = 11.sp,
                fontWeight = FontWeight.SemiBold,
                letterSpacing = 0.8.sp
            )
            Text(
                text = item.title,
                fontSize = if (isTv) 34.sp else 28.sp,
                lineHeight = if (isTv) 40.sp else 33.sp,
                fontWeight = FontWeight.Bold,
                letterSpacing = (-0.5).sp,
                color = Color.White,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis
            )
            if (item.overview.isNotBlank()) {
                Text(
                    text = item.overview,
                    fontSize = 14.sp,
                    lineHeight = 19.sp,
                    color = GemioColors.TextSecondary,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis
                )
            }
            Spacer(Modifier.height(4.dp))
            LiquidGlassButton(
                onClick = onOpen,
                primary = true,
                accentColor = Color.White,
                contentPadding = PaddingValues(horizontal = 22.dp, vertical = 12.dp)
            ) {
                Icon(Icons.Rounded.PlayArrow, contentDescription = null, tint = Color.Black, modifier = Modifier.size(20.dp))
                Text("Voir les sources", color = Color.Black, fontWeight = FontWeight.SemiBold, fontSize = 15.sp)
            }
        }
    }
}

@Composable
private fun SectionHeader(title: String, horizontalPad: Dp) {
    Text(
        text = title,
        fontSize = 20.sp,
        fontWeight = FontWeight.Bold,
        letterSpacing = (-0.25).sp,
        color = Color.White,
        modifier = Modifier.padding(horizontal = horizontalPad)
    )
}

@Composable
private fun MediaRowSection(
    title: String,
    items: List<MediaItem>,
    horizontalPad: Dp,
    isTv: Boolean,
    onOpenDetail: (Int, MediaType) -> Unit
) {
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        SectionHeader(title, horizontalPad)
        LazyRow(
            contentPadding = PaddingValues(horizontal = horizontalPad),
            horizontalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            items(items, key = { it.uniqueKey }) { media ->
                PosterCard(
                    item = media,
                    width = if (isTv) 156.dp else 130.dp,
                    onClick = { onOpenDetail(media.id, media.mediaType) }
                )
            }
        }
    }
}
