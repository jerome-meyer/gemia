package com.gemio.app.ui.screens.search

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
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.grid.rememberLazyGridState
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Casino
import androidx.compose.material.icons.rounded.Clear
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.ui.draw.clip
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.gemio.app.AppContainer
import com.gemio.app.domain.model.MediaItem
import com.gemio.app.domain.model.MediaType
import com.gemio.app.domain.model.TastePreferences
import com.gemio.app.ui.components.PosterCard
import com.gemio.app.ui.theme.GemioColors
import com.gemio.app.ui.theme.LiquidGlassChip
import com.gemio.app.ui.theme.LiquidGlassTextField
import com.gemio.app.ui.theme.glassPaddingForTv
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay

@Composable
fun SearchScreen(
    container: AppContainer,
    isTv: Boolean,
    scrollToTopTrigger: Int = 0,
    onOpenDetail: (Int, MediaType) -> Unit,
    onOpenRecommender: () -> Unit = {}
) {
    val settings by container.settingsRepository.settingsFlow.collectAsStateWithLifecycle(initialValue = null)
    var query by remember { mutableStateOf("") }
    var selectedType by remember { mutableStateOf<MediaType?>(null) }
    var results by remember { mutableStateOf<List<MediaItem>>(emptyList()) }
    var isLoading by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    var discoverShelves by remember { mutableStateOf(container.cachedDiscoverShelves) }
    var loadingDiscover by remember { mutableStateOf(false) }
    val searchFocusRequester = remember { FocusRequester() }
    val resultsGridState = rememberLazyGridState()
    val discoverListState = rememberLazyListState()

    LaunchedEffect(scrollToTopTrigger) {
        if (scrollToTopTrigger > 0) {
            if (resultsGridState.firstVisibleItemIndex > 0 || resultsGridState.firstVisibleItemScrollOffset > 0) {
                resultsGridState.animateScrollToItem(0)
            }
            if (discoverListState.firstVisibleItemIndex > 0 || discoverListState.firstVisibleItemScrollOffset > 0) {
                discoverListState.animateScrollToItem(0)
            }
        }
    }

    LaunchedEffect(Unit) {
        if (container.focusSearchOnOpen) {
            container.focusSearchOnOpen = false
            delay(120)
            runCatching { searchFocusRequester.requestFocus() }
        }
    }

    val pad = glassPaddingForTv(isTv)

    // Chargement des bandes découverte style Netflix via TMDB (mises en cache mémoire)
    LaunchedEffect(settings?.tmdbApiKey) {
        val key = settings?.tmdbApiKey.orEmpty()
        if (key.isBlank() || discoverShelves.isNotEmpty()) return@LaunchedEffect
        loadingDiscover = true
        runCatching {
            coroutineScope {
                val trendingAll = async { runCatching { container.tmdbApi.getTrendingAll(key) }.getOrDefault(emptyList()) }
                val nowPlaying = async { runCatching { container.tmdbApi.getNowPlayingMovies(key) }.getOrDefault(emptyList()) }
                val movies = async { runCatching { container.tmdbApi.getTrendingMovies(key) }.getOrDefault(emptyList()) }
                val series = async { runCatching { container.tmdbApi.getTrendingTv(key) }.getOrDefault(emptyList()) }
                val anime = async { runCatching { container.tmdbApi.getPopularAnime(key) }.getOrDefault(emptyList()) }
                val masterpieces = async { runCatching { container.tmdbApi.getMasterpieceMovies(key) }.getOrDefault(emptyList()) }
                val classics = async { runCatching { container.tmdbApi.getClassicMovies(key) }.getOrDefault(emptyList()) }
                val actionSciFi = async { runCatching { container.tmdbApi.getMoviesByGenre(key, "28,878") }.getOrDefault(emptyList()) }
                val thrillers = async { runCatching { container.tmdbApi.getMoviesByGenre(key, "53,9648") }.getOrDefault(emptyList()) }
                val comedies = async { runCatching { container.tmdbApi.getMoviesByGenre(key, "35") }.getOrDefault(emptyList()) }

                listOf(
                    "Populaires cette semaine" to trendingAll.await(),
                    "Nouveautés" to nowPlaying.await(),
                    "Films populaires" to movies.await(),
                    "Séries du moment" to series.await(),
                    "Animés incontournables" to anime.await(),
                    "Les 10/10 & Chefs-d'œuvre" to masterpieces.await(),
                    "Grands classiques" to classics.await(),
                    "Action & Science-Fiction" to actionSciFi.await(),
                    "Thrillers & Mystère" to thrillers.await(),
                    "Comédies" to comedies.await()
                ).filter { it.second.isNotEmpty() }
            }
        }.onSuccess { shelves ->
            container.cachedDiscoverShelves = shelves
            discoverShelves = shelves
        }
        loadingDiscover = false
    }

    LaunchedEffect(query, settings?.tmdbApiKey) {
        val key = settings?.tmdbApiKey.orEmpty()
        if (query.trim().length < 2) {
            results = emptyList()
            error = null
            return@LaunchedEffect
        }
        if (key.isBlank()) {
            error = "Configurez votre clé API TMDB dans Réglages pour rechercher."
            return@LaunchedEffect
        }
        delay(300)
        isLoading = true
        error = null
        runCatching {
            container.tmdbApi.searchMulti(key, query)
        }.onSuccess {
            results = it
        }.onFailure {
            error = it.message ?: "Erreur de recherche"
        }
        isLoading = false
    }

    val taste = settings?.tastePreferences ?: TastePreferences.DEFAULT

    val filteredResults = remember(results, selectedType) {
        if (selectedType == null) results else results.filter { it.mediaType == selectedType }
    }

    val filteredShelves = remember(discoverShelves, selectedType, taste) {
        discoverShelves.mapNotNull { (title, items) ->
            val allowed = items.filter { item ->
                TastePreferences.isItemAllowed(item, taste) &&
                    (selectedType == null || item.mediaType == selectedType)
            }
            if (allowed.isEmpty()) null else title to allowed
        }
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(GemioColors.DeepVoid)
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .statusBarsPadding()
                .padding(top = if (isTv) 20.dp else 14.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            Column(
                modifier = Modifier.padding(horizontal = pad),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(
                        text = "Rechercher",
                        fontSize = 30.sp,
                        fontWeight = FontWeight.ExtraBold,
                        letterSpacing = (-0.6).sp,
                        color = Color.White
                    )
                    Row(
                        modifier = Modifier
                            .clip(CircleShape)
                            .background(GemioColors.NetflixRed)
                            .clickable(onClick = onOpenRecommender)
                            .padding(horizontal = 13.dp, vertical = 7.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        Icon(
                            Icons.Rounded.Casino,
                            contentDescription = null,
                            tint = Color.White,
                            modifier = Modifier.size(15.dp)
                        )
                        Text(
                            text = "Propose-moi",
                            color = Color.White,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Bold
                        )
                    }
                }

                LiquidGlassTextField(
                    value = query,
                    onValueChange = { query = it },
                    placeholder = "Rechercher un titre…",
                    leadingIcon = {
                        Icon(
                            Icons.Rounded.Search,
                            contentDescription = null,
                            tint = GemioColors.TextSecondary
                        )
                    },
                    trailingIcon = {
                        if (query.isNotEmpty()) {
                            IconButton(onClick = { query = "" }) {
                                Icon(Icons.Rounded.Clear, contentDescription = "Effacer", tint = GemioColors.TextSecondary)
                            }
                        }
                    },
                    modifier = Modifier
                        .fillMaxWidth()
                        .focusRequester(searchFocusRequester)
                )

                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    LiquidGlassChip("Tout", selected = selectedType == null, onClick = { selectedType = null })
                    LiquidGlassChip("Films", selected = selectedType == MediaType.MOVIE, onClick = { selectedType = MediaType.MOVIE })
                    LiquidGlassChip("Séries", selected = selectedType == MediaType.TV, onClick = { selectedType = MediaType.TV })
                    LiquidGlassChip("Animés", selected = selectedType == MediaType.ANIME, onClick = { selectedType = MediaType.ANIME })
                }
            }

            when {
                // Mode recherche active
                query.trim().length >= 2 -> {
                    when {
                        isLoading -> {
                            Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                                CircularProgressIndicator(color = Color.White, strokeWidth = 2.5.dp)
                            }
                        }
                        error != null -> {
                            Box(Modifier.fillMaxSize().padding(horizontal = pad), contentAlignment = Alignment.Center) {
                                Text(error.orEmpty(), color = GemioColors.RoseDanger, fontSize = 14.sp)
                            }
                        }
                        filteredResults.isEmpty() -> {
                            Box(Modifier.fillMaxSize().padding(horizontal = pad), contentAlignment = Alignment.Center) {
                                Column(
                                    horizontalAlignment = Alignment.CenterHorizontally,
                                    verticalArrangement = Arrangement.spacedBy(10.dp),
                                    modifier = Modifier
                                        .clip(RoundedCornerShape(18.dp))
                                        .background(GemioColors.SurfaceGrouped)
                                        .border(BorderStroke(1.dp, Color(0x18FFFFFF)), RoundedCornerShape(18.dp))
                                        .padding(20.dp)
                                ) {
                                    Text(
                                        text = "Aucun résultat pour « ${query.trim()} »",
                                        color = Color.White,
                                        fontSize = 15.sp,
                                        fontWeight = FontWeight.Bold
                                    )
                                    Text(
                                        text = "Laissez Gemio vous proposer un film, une série ou un animé.",
                                        color = GemioColors.TextSecondary,
                                        fontSize = 13.sp
                                    )
                                    Button(
                                        onClick = onOpenRecommender,
                                        colors = ButtonDefaults.buttonColors(
                                            containerColor = GemioColors.NetflixRed,
                                            contentColor = Color.White
                                        ),
                                        shape = RoundedCornerShape(10.dp)
                                    ) {
                                        Icon(Icons.Rounded.Casino, contentDescription = null, modifier = Modifier.size(16.dp))
                                        Spacer(Modifier.width(6.dp))
                                        Text("Propose-moi un titre", fontWeight = FontWeight.Bold)
                                    }
                                }
                            }
                        }
                        else -> {
                            LazyVerticalGrid(
                                state = resultsGridState,
                                columns = GridCells.Adaptive(minSize = if (isTv) 150.dp else 118.dp),
                                contentPadding = PaddingValues(
                                    start = pad,
                                    end = pad,
                                    bottom = if (isTv) 24.dp else 118.dp
                                ),
                                horizontalArrangement = Arrangement.spacedBy(14.dp),
                                verticalArrangement = Arrangement.spacedBy(18.dp),
                                modifier = Modifier.fillMaxSize()
                            ) {
                                items(filteredResults, key = { it.uniqueKey }) { item ->
                                    PosterCard(
                                        item = item,
                                        onClick = { onOpenDetail(item.id, item.mediaType) }
                                    )
                                }
                            }
                        }
                    }
                }
                // Mode découverte façon Netflix (bandes thématiques TMDB)
                loadingDiscover && filteredShelves.isEmpty() -> {
                    Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                        CircularProgressIndicator(color = Color.White, strokeWidth = 2.5.dp)
                    }
                }
                filteredShelves.isEmpty() -> {
                    Box(Modifier.fillMaxSize().padding(horizontal = pad), contentAlignment = Alignment.Center) {
                        Text(
                            "Configurez votre clé API TMDB dans Réglages pour explorer les catégories et rechercher.",
                            color = GemioColors.TextMuted,
                            fontSize = 14.sp
                        )
                    }
                }
                else -> {
                    LazyColumn(
                        state = discoverListState,
                        contentPadding = PaddingValues(bottom = if (isTv) 32.dp else 122.dp),
                        verticalArrangement = Arrangement.spacedBy(24.dp),
                        modifier = Modifier.fillMaxSize()
                    ) {
                        items(filteredShelves, key = { it.first }) { (shelfTitle, shelfItems) ->
                            Column(verticalArrangement = Arrangement.spacedBy(11.dp)) {
                                Text(
                                    text = shelfTitle,
                                    fontSize = 19.sp,
                                    fontWeight = FontWeight.Bold,
                                    letterSpacing = (-0.25).sp,
                                    color = Color.White,
                                    modifier = Modifier.padding(horizontal = pad)
                                )
                                LazyRow(
                                    contentPadding = PaddingValues(horizontal = pad),
                                    horizontalArrangement = Arrangement.spacedBy(13.dp)
                                ) {
                                    items(shelfItems, key = { "${shelfTitle}_${it.uniqueKey}" }) { item ->
                                        PosterCard(
                                            item = item,
                                            width = if (isTv) 148.dp else 124.dp,
                                            onClick = { onOpenDetail(item.id, item.mediaType) }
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
}
