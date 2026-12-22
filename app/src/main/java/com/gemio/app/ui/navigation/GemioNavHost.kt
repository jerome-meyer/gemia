package com.gemio.app.ui.navigation

import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsFocusedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Bookmark
import androidx.compose.material.icons.rounded.Casino
import androidx.compose.material.icons.rounded.Home
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.Settings
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import com.gemio.app.BuildConfig
import com.gemio.app.data.remote.AppUpdateInfo
import com.gemio.app.data.remote.AppUpdater
import com.gemio.app.ui.components.UpdateDialog
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.navigation.NavType
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import androidx.navigation.navArgument
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.gemio.app.AppContainer
import com.gemio.app.domain.model.MediaType
import com.gemio.app.ui.components.RecommendSheet
import com.gemio.app.ui.screens.detail.DetailScreen
import com.gemio.app.ui.screens.home.HomeScreen
import com.gemio.app.ui.screens.library.LibraryScreen
import com.gemio.app.ui.screens.search.SearchScreen
import com.gemio.app.ui.screens.settings.SettingsScreen
import com.gemio.app.ui.screens.settings.TasteOnboardingOverlay
import com.gemio.app.ui.screens.settings.TastePreferencesSettingsScreen
import com.gemio.app.ui.theme.AppleSprings
import com.gemio.app.ui.theme.GemioColors
import com.gemio.app.ui.theme.LocalHazeState
import dev.chrisbanes.haze.hazeSource
import dev.chrisbanes.haze.rememberHazeState

private data class NavDestination(
    val route: String,
    val label: String,
    val icon: ImageVector,
    val isAccentAction: Boolean = false
)

private val phoneBottomDestinations = listOf(
    NavDestination("home", "Accueil", Icons.Rounded.Home),
    NavDestination("search", "Recherche", Icons.Rounded.Search),
    NavDestination("recommend", "Surprise", Icons.Rounded.Casino, isAccentAction = true),
    NavDestination("library", "Ma Liste", Icons.Rounded.Bookmark),
    NavDestination("settings", "Réglages", Icons.Rounded.Settings)
)

private val topLevelRoutes = setOf("home", "search", "library", "settings")

@Composable
fun GemioRootShell(
    container: AppContainer,
    isTv: Boolean,
    isWideScreen: Boolean
) {
    val navController = rememberNavController()
    val backStack by navController.currentBackStackEntryAsState()
    val currentRoute = backStack?.destination?.route ?: "home"
    val showChrome = currentRoute in topLevelRoutes
    val hazeState = rememberHazeState()
    var recommenderOpen by remember { mutableStateOf(false) }
    val scrollToTopTriggers = remember { mutableStateMapOf<String, Int>() }

    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val settings by container.settingsRepository.settingsFlow.collectAsStateWithLifecycle(initialValue = null)
    var availableUpdate by remember { mutableStateOf<AppUpdateInfo?>(null) }
    var updateDownloading by remember { mutableStateOf(false) }
    var updateProgress by remember { mutableStateOf<Int?>(null) }
    var updateError by remember { mutableStateOf<String?>(null) }

    // Vérification silencieuse d'une mise à jour APK au lancement
    LaunchedEffect(Unit) {
        delay(2000)
        runCatching {
            AppUpdater.checkAndroidUpdate(container.okHttpClient, BuildConfig.VERSION_NAME)
        }.onSuccess { info ->
            if (info != null) availableUpdate = info
        }
    }

    fun navigateTopLevel(route: String) {
        if (route == "recommend") {
            recommenderOpen = true
            return
        }
        // Chaque clic sur la barre de navigation remonte la page cible tout en haut
        scrollToTopTriggers[route] = (scrollToTopTriggers[route] ?: 0) + 1
        val activeRoute = navController.currentDestination?.route
        if (activeRoute == route) return
        if (route == "home") {
            val popped = navController.popBackStack("home", inclusive = false)
            if (!popped) {
                navController.navigate("home") {
                    launchSingleTop = true
                }
            }
            return
        }
        navController.navigate(route) {
            popUpTo("home") {
                inclusive = false
                saveState = true
            }
            launchSingleTop = true
            restoreState = true
        }
    }

    val useSideRail = isTv || isWideScreen

    CompositionLocalProvider(LocalHazeState provides hazeState) {
        Row(
            modifier = Modifier
                .fillMaxSize()
                .background(GemioColors.DeepVoid)
        ) {
            if (useSideRail && showChrome) {
                NetflixSideRail(
                    currentRoute = currentRoute,
                    recommenderOpen = recommenderOpen,
                    isTv = isTv,
                    onSelect = ::navigateTopLevel
                )
            }

            Box(modifier = Modifier.weight(1f).fillMaxHeight()) {
                NavHost(
                    navController = navController,
                    startDestination = "home",
                    enterTransition = { fadeIn(tween(180)) },
                    exitTransition = { fadeOut(tween(140)) },
                    modifier = Modifier
                        .fillMaxSize()
                        .hazeSource(state = hazeState)
                ) {
                    composable("home") {
                        HomeScreen(
                            container = container,
                            isTv = isTv,
                            scrollToTopTrigger = scrollToTopTriggers["home"] ?: 0,
                            onOpenDetail = { id, type -> navController.navigate("detail/${type.name}/$id") },
                            onOpenSearch = {
                                container.focusSearchOnOpen = true
                                navigateTopLevel("search")
                            },
                            onOpenRecommender = { recommenderOpen = true },
                            onOpenSettings = { navigateTopLevel("settings") }
                        )
                    }
                    composable("search") {
                        SearchScreen(
                            container = container,
                            isTv = isTv,
                            scrollToTopTrigger = scrollToTopTriggers["search"] ?: 0,
                            onOpenDetail = { id, type -> navController.navigate("detail/${type.name}/$id") },
                            onOpenRecommender = { recommenderOpen = true }
                        )
                    }
                    composable("library") {
                        LibraryScreen(
                            container = container,
                            isTv = isTv,
                            scrollToTopTrigger = scrollToTopTriggers["library"] ?: 0,
                            onOpenDetail = { id, type -> navController.navigate("detail/${type.name}/$id") }
                        )
                    }
                    composable("settings") {
                        SettingsScreen(
                            container = container,
                            isTv = isTv,
                            scrollToTopTrigger = scrollToTopTriggers["settings"] ?: 0,
                            onOpenTastePreferences = { navController.navigate("taste_settings") },
                            onUpdateFound = { info ->
                                updateError = null
                                updateDownloading = false
                                updateProgress = null
                                availableUpdate = info
                            }
                        )
                    }
                    composable("taste_settings") {
                        TastePreferencesSettingsScreen(
                            container = container,
                            isTv = isTv,
                            onBack = { navController.popBackStack() }
                        )
                    }
                    composable(
                        route = "detail/{mediaType}/{tmdbId}",
                        arguments = listOf(
                            navArgument("mediaType") { type = NavType.StringType },
                            navArgument("tmdbId") { type = NavType.IntType }
                        ),
                        enterTransition = {
                            slideInHorizontally(animationSpec = AppleSprings.spatial()) { it / 3 } + fadeIn(tween(200))
                        },
                        exitTransition = {
                            slideOutHorizontally(animationSpec = AppleSprings.spatial()) { it / 3 } + fadeOut(tween(180))
                        },
                        popEnterTransition = {
                            slideInHorizontally(animationSpec = AppleSprings.spatial()) { -it / 5 } + fadeIn(tween(200))
                        },
                        popExitTransition = {
                            slideOutHorizontally(animationSpec = AppleSprings.spatial()) { it / 3 } + fadeOut(tween(180))
                        }
                    ) { entry ->
                        val typeName = entry.arguments?.getString("mediaType") ?: MediaType.MOVIE.name
                        val tmdbId = entry.arguments?.getInt("tmdbId") ?: 0
                        DetailScreen(
                            container = container,
                            tmdbId = tmdbId,
                            mediaType = MediaType.fromKey(typeName),
                            isTv = isTv,
                            onBack = { navController.popBackStack() }
                        )
                    }
                }

                // Barre de navigation inférieure style Netflix (identique à la version Web mobile)
                if (!useSideRail && showChrome) {
                    NetflixMobileBottomBar(
                        currentRoute = currentRoute,
                        recommenderOpen = recommenderOpen,
                        onSelect = { route ->
                            if (route == "search") {
                                container.focusSearchOnOpen = true
                            }
                            navigateTopLevel(route)
                        },
                        modifier = Modifier.align(Alignment.BottomCenter)
                    )
                }
            }
        }

        // Modale « Propose-moi un film / série / animé » accessible depuis toute l'app
        RecommendSheet(
            open = recommenderOpen,
            container = container,
            onDismiss = { recommenderOpen = false },
            onOpenDetail = { id, type -> navController.navigate("detail/${type.name}/$id") },
            onOpenSettings = { navigateTopLevel("settings") }
        )

        // Parcours de premier lancement (Goûts & Catégories) affiché une seule fois
        val currentSettings = settings
        if (currentSettings != null && !currentSettings.hasCompletedTasteOnboarding) {
            TasteOnboardingOverlay(
                initialPreferences = currentSettings.tastePreferences,
                isTv = isTv,
                onSaveAndFinish = { prefs ->
                    scope.launch {
                        container.settingsRepository.saveTastePreferences(prefs, markOnboardingCompleted = true)
                    }
                },
                onSkip = {
                    scope.launch {
                        container.settingsRepository.completeTasteOnboarding()
                    }
                }
            )
        }

        availableUpdate?.let { update ->
            UpdateDialog(
                update = update,
                downloading = updateDownloading,
                progressPercent = updateProgress,
                errorMessage = updateError,
                onInstall = {
                    if (updateDownloading) return@UpdateDialog
                    updateDownloading = true
                    updateProgress = 0
                    updateError = null
                    scope.launch {
                        val res = AppUpdater.downloadAndInstallApk(
                            context = context,
                            httpClient = container.okHttpClient,
                            update = update,
                            onProgress = { pct -> updateProgress = pct }
                        )
                        updateDownloading = false
                        res.onFailure { err ->
                            updateError = err.message ?: "Échec du téléchargement de la mise à jour"
                        }
                    }
                },
                onLater = {
                    if (!updateDownloading) availableUpdate = null
                }
            )
        }
    }
}

@Composable
private fun NetflixMobileBottomBar(
    currentRoute: String,
    recommenderOpen: Boolean,
    onSelect: (String) -> Unit,
    modifier: Modifier = Modifier
) {
    val haptic = LocalHapticFeedback.current
    Column(
        modifier = modifier
            .fillMaxWidth()
            .background(Color(0xF50B0B0E))
            .navigationBarsPadding()
    ) {
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .height(1.dp)
                .background(Color(0x16FFFFFF))
        )
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 6.dp, vertical = 6.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            phoneBottomDestinations.forEach { dest ->
                val selected = if (dest.isAccentAction) {
                    recommenderOpen
                } else {
                    !recommenderOpen && currentRoute == dest.route
                }
                val tint = if (selected) Color.White else Color(0x88FFFFFF)
                val interactionSource = remember { MutableInteractionSource() }
                Column(
                    modifier = Modifier
                        .weight(1f)
                        .defaultMinSize(minHeight = 50.dp)
                        .clip(RoundedCornerShape(12.dp))
                        .clickable(interactionSource = interactionSource, indication = null) {
                            haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                            onSelect(dest.route)
                        }
                        .padding(vertical = 4.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(2.dp, Alignment.CenterVertically)
                ) {
                    Icon(
                        imageVector = dest.icon,
                        contentDescription = dest.label,
                        tint = tint,
                        modifier = Modifier.size(22.dp)
                    )
                    Text(
                        text = dest.label,
                        color = tint,
                        fontSize = 10.sp,
                        fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium,
                        maxLines = 1
                    )
                }
            }
        }
    }
}

@Composable
private fun NetflixSideRail(
    currentRoute: String,
    recommenderOpen: Boolean,
    isTv: Boolean,
    onSelect: (String) -> Unit
) {
    val haptic = LocalHapticFeedback.current
    val shape = RoundedCornerShape(24.dp)

    Column(
        modifier = Modifier
            .fillMaxHeight()
            .width(if (isTv) 128.dp else 94.dp)
            .padding(12.dp)
            .clip(shape)
            .background(GemioColors.SurfaceGrouped)
            .border(BorderStroke(1.dp, Color(0x18FFFFFF)), shape)
            .padding(vertical = 22.dp, horizontal = 8.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp, Alignment.CenterVertically),
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        Text(
            text = "GEMIO",
            color = GemioColors.NetflixRed,
            fontWeight = FontWeight.Black,
            fontSize = 18.sp,
            letterSpacing = 1.4.sp,
            modifier = Modifier.padding(bottom = 14.dp)
        )
        phoneBottomDestinations.forEach { dest ->
            val selected = if (dest.isAccentAction) {
                recommenderOpen
            } else {
                !recommenderOpen && currentRoute == dest.route
            }
            val interactionSource = remember { MutableInteractionSource() }
            val focused by interactionSource.collectIsFocusedAsState()
            val tint = if (selected || focused) Color.White else GemioColors.TextSecondary
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .defaultMinSize(minHeight = 56.dp)
                    .clip(RoundedCornerShape(14.dp))
                    .background(
                        when {
                            focused -> Color(0x33FFFFFF)
                            selected -> Color(0x20FFFFFF)
                            else -> Color.Transparent
                        }
                    )
                    .border(
                        width = if (focused) 2.dp else if (selected) 1.dp else 0.dp,
                        color = if (focused) Color.White else if (selected) GemioColors.NetflixRed else Color.Transparent,
                        shape = RoundedCornerShape(14.dp)
                    )
                    .clickable(interactionSource = interactionSource, indication = null) {
                        haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                        onSelect(dest.route)
                    }
                    .padding(vertical = 10.dp, horizontal = 6.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(4.dp, Alignment.CenterVertically)
            ) {
                Icon(
                    imageVector = dest.icon,
                    contentDescription = dest.label,
                    tint = tint,
                    modifier = Modifier.size(22.dp)
                )
                Text(
                    text = dest.label,
                    color = tint,
                    fontSize = 11.sp,
                    fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium
                )
            }
        }
    }
}
