package com.gemio.app.ui.navigation

import androidx.compose.animation.core.animateDpAsState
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
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Home
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.Settings
import androidx.compose.material.icons.rounded.VideoLibrary
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.navigation.NavType
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import androidx.navigation.navArgument
import com.gemio.app.AppContainer
import com.gemio.app.domain.model.MediaType
import com.gemio.app.ui.screens.detail.DetailScreen
import com.gemio.app.ui.screens.home.HomeScreen
import com.gemio.app.ui.screens.library.LibraryScreen
import com.gemio.app.ui.screens.search.SearchScreen
import com.gemio.app.ui.screens.settings.SettingsScreen
import com.gemio.app.ui.theme.AppleSprings
import com.gemio.app.ui.theme.BottomGlassScrollEdge
import com.gemio.app.ui.theme.GemioColors
import com.gemio.app.ui.theme.GlassVariant
import com.gemio.app.ui.theme.Ios26GlassSheen
import com.gemio.app.ui.theme.Ios26RegularGlassStyle
import com.gemio.app.ui.theme.Ios26SpecularRim
import com.gemio.app.ui.theme.LiquidGlassOrb
import com.gemio.app.ui.theme.LocalHazeState
import dev.chrisbanes.haze.hazeEffect
import dev.chrisbanes.haze.hazeSource
import dev.chrisbanes.haze.rememberHazeState

private data class NavDestination(
    val route: String,
    val label: String,
    val icon: ImageVector
)

private val primaryCapsuleTabs = listOf(
    NavDestination("home", "Explorer", Icons.Rounded.Home),
    NavDestination("library", "Biblio", Icons.Rounded.VideoLibrary),
    NavDestination("settings", "Réglages", Icons.Rounded.Settings)
)

private val allRailDestinations = listOf(
    NavDestination("home", "Explorer", Icons.Rounded.Home),
    NavDestination("search", "Recherche", Icons.Rounded.Search),
    NavDestination("library", "Biblio", Icons.Rounded.VideoLibrary),
    NavDestination("settings", "Réglages", Icons.Rounded.Settings)
)

@Composable
fun GemioRootShell(
    container: AppContainer,
    isTv: Boolean,
    isWideScreen: Boolean
) {
    val navController = rememberNavController()
    val backStack by navController.currentBackStackEntryAsState()
    val currentRoute = backStack?.destination?.route ?: "home"
    val showChrome = allRailDestinations.any { it.route == currentRoute }
    val hazeState = rememberHazeState()

    fun navigateTopLevel(route: String) {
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
            // Sidebar Liquid Glass (Tablette & Freebox Pop Android TV)
            if (useSideRail && showChrome) {
                Ios26LiquidGlassSideRail(
                    currentRoute = currentRoute,
                    isTv = isTv,
                    onSelect = ::navigateTopLevel
                )
            }

            Box(modifier = Modifier.weight(1f).fillMaxHeight()) {
                // Tout le contenu des écrans alimente le flou temps réel Haze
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
                            onOpenDetail = { id, type -> navController.navigate("detail/${type.name}/$id") },
                            onOpenSettings = { navigateTopLevel("settings") }
                        )
                    }
                    composable("search") {
                        SearchScreen(
                            container = container,
                            isTv = isTv,
                            onOpenDetail = { id, type -> navController.navigate("detail/${type.name}/$id") }
                        )
                    }
                    composable("library") {
                        LibraryScreen(
                            container = container,
                            isTv = isTv,
                            onOpenDetail = { id, type -> navController.navigate("detail/${type.name}/$id") }
                        )
                    }
                    composable("settings") {
                        SettingsScreen(
                            container = container,
                            isTv = isTv
                        )
                    }
                    // Transition spatiale symétrique (§7) : entre par la droite, ressort par la droite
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

                // Signature iOS 26 Smartphone :
                // Scroll Edge Fade + Pilule Liquid Glass (flou temps réel + indicateur glissant à ressort)
                // + Orbe circulaire Recherche détaché à droite !
                if (!useSideRail && showChrome) {
                    BottomGlassScrollEdge(modifier = Modifier.align(Alignment.BottomCenter))
                    Ios26FloatingTabBarRow(
                        currentRoute = currentRoute,
                        onSelect = ::navigateTopLevel,
                        modifier = Modifier
                            .align(Alignment.BottomCenter)
                            .navigationBarsPadding()
                            .padding(horizontal = 18.dp, vertical = 12.dp)
                    )
                }
            }
        }
    }
}

@Composable
private fun Ios26FloatingTabBarRow(
    currentRoute: String,
    onSelect: (String) -> Unit,
    modifier: Modifier = Modifier
) {
    val hazeState = LocalHazeState.current
    val haptic = LocalHapticFeedback.current
    val selectedIdx = primaryCapsuleTabs.indexOfFirst { it.route == currentRoute }
    val isSearchActive = currentRoute == "search"

    Row(
        modifier = modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        // Pilule Liquid Glass principale (Explorer / Biblio / Réglages)
        BoxWithConstraints(
            modifier = Modifier
                .weight(1f)
                .height(62.dp)
                .shadow(22.dp, CircleShape, ambientColor = Color.Black, spotColor = Color.Black)
                .clip(CircleShape)
                .then(
                    if (hazeState != null) {
                        Modifier.hazeEffect(state = hazeState, style = Ios26RegularGlassStyle)
                    } else {
                        Modifier.background(GemioColors.GlassBase)
                    }
                )
                .background(Ios26GlassSheen)
                .border(BorderStroke(0.9.dp, Ios26SpecularRim), CircleShape)
                .padding(5.dp)
        ) {
            val tabWidth = maxWidth / primaryCapsuleTabs.size

            // Bulle interne glissante à ressort physique (phase layout, zéro recomposition)
            if (selectedIdx >= 0) {
                val indicatorOffset by animateDpAsState(
                    targetValue = tabWidth * selectedIdx,
                    animationSpec = AppleSprings.momentum(),
                    label = "ios26_tab_pill_offset"
                )
                Box(
                    modifier = Modifier
                        .offset { IntOffset(indicatorOffset.roundToPx(), 0) }
                        .width(tabWidth)
                        .fillMaxHeight()
                        .clip(CircleShape)
                        .background(Color(0x2BFFFFFF))
                        .border(0.75.dp, Color(0x52FFFFFF), CircleShape)
                )
            }

            Row(
                modifier = Modifier.fillMaxSize(),
                verticalAlignment = Alignment.CenterVertically
            ) {
                primaryCapsuleTabs.forEach { dest ->
                    val selected = currentRoute == dest.route
                    val interactionSource = remember { MutableInteractionSource() }
                    Column(
                        modifier = Modifier
                            .weight(1f)
                            .fillMaxHeight()
                            .clip(CircleShape)
                            .clickable(interactionSource = interactionSource, indication = null) {
                                haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                onSelect(dest.route)
                            },
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(2.dp, Alignment.CenterVertically)
                    ) {
                        Icon(
                            imageVector = dest.icon,
                            contentDescription = dest.label,
                            tint = if (selected) Color.White else GemioColors.TextSecondary,
                            modifier = Modifier.size(21.dp)
                        )
                        Text(
                            text = dest.label,
                            color = if (selected) Color.White else GemioColors.TextSecondary,
                            fontSize = 11.sp,
                            fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
                            maxLines = 1
                        )
                    }
                }
            }
        }

        // Orbe circulaire Recherche détaché (signature iOS 26)
        LiquidGlassOrb(
            onClick = { onSelect("search") },
            size = 62.dp,
            selected = isSearchActive,
            variant = GlassVariant.REGULAR
        ) {
            Icon(
                imageVector = Icons.Rounded.Search,
                contentDescription = "Rechercher",
                tint = if (isSearchActive) Color.Black else Color.White,
                modifier = Modifier.size(25.dp)
            )
        }
    }
}

@Composable
private fun Ios26LiquidGlassSideRail(
    currentRoute: String,
    isTv: Boolean,
    onSelect: (String) -> Unit
) {
    val hazeState = LocalHazeState.current
    val haptic = LocalHapticFeedback.current
    val shape = RoundedCornerShape(28.dp)

    Column(
        modifier = Modifier
            .fillMaxHeight()
            .width(if (isTv) 128.dp else 94.dp)
            .padding(12.dp)
            .shadow(18.dp, shape, ambientColor = Color.Black, spotColor = Color.Black)
            .clip(shape)
            .then(
                if (hazeState != null) {
                    Modifier.hazeEffect(state = hazeState, style = Ios26RegularGlassStyle)
                } else {
                    Modifier.background(GemioColors.GlassBase)
                }
            )
            .background(Ios26GlassSheen)
            .border(BorderStroke(0.9.dp, Ios26SpecularRim), shape)
            .padding(vertical = 22.dp, horizontal = 8.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp, Alignment.CenterVertically),
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        Text(
            text = "Gemio",
            color = Color.White,
            fontWeight = FontWeight.Bold,
            fontSize = 16.sp,
            letterSpacing = (-0.3).sp,
            modifier = Modifier.padding(bottom = 14.dp)
        )
        allRailDestinations.forEach { dest ->
            val selected = currentRoute == dest.route
            val interactionSource = remember { MutableInteractionSource() }
            val focused by interactionSource.collectIsFocusedAsState()
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .defaultMinSize(minHeight = 56.dp)
                    .clip(RoundedCornerShape(16.dp))
                    .background(
                        when {
                            focused -> Color(0x38FFFFFF)
                            selected -> Color(0x26FFFFFF)
                            else -> Color.Transparent
                        }
                    )
                    .border(
                        width = if (focused) 2.dp else if (selected) 0.75.dp else 0.dp,
                        color = if (focused) Color.White else if (selected) Color(0x4DFFFFFF) else Color.Transparent,
                        shape = RoundedCornerShape(16.dp)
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
                    tint = if (selected || focused) Color.White else GemioColors.TextSecondary,
                    modifier = Modifier.size(22.dp)
                )
                Text(
                    text = dest.label,
                    color = if (selected || focused) Color.White else GemioColors.TextSecondary,
                    fontSize = 11.sp,
                    fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium
                )
            }
        }
    }
}
