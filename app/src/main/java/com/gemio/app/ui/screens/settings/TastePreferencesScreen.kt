package com.gemio.app.ui.screens.settings

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsFocusedAsState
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
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Favorite
import androidx.compose.material.icons.rounded.Movie
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Tv
import androidx.compose.material.icons.rounded.VisibilityOff
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.scale
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.gemio.app.AppContainer
import com.gemio.app.domain.model.MediaType
import com.gemio.app.domain.model.TasteGenre
import com.gemio.app.domain.model.TastePreferences
import com.gemio.app.ui.theme.ContentSurfaceCard
import com.gemio.app.ui.theme.GemioColors
import com.gemio.app.ui.theme.SettingsSectionOverline
import com.gemio.app.ui.theme.glassPaddingForTv
import kotlinx.coroutines.launch

private data class CategoryTileMeta(
    val type: MediaType,
    val title: String,
    val subtitle: String,
    val icon: ImageVector
)

private val CATEGORY_TILES = listOf(
    CategoryTileMeta(MediaType.MOVIE, "Films", "Cinéma, blockbusters & classiques", Icons.Rounded.Movie),
    CategoryTileMeta(MediaType.TV, "Séries", "Séries TV & mini-séries", Icons.Rounded.Tv),
    CategoryTileMeta(MediaType.ANIME, "Animés", "Animation japonaise (Shōnen, Seinen…)", Icons.Rounded.AutoAwesome)
)

/**
 * Parcours de premier lancement en 2 étapes rapides :
 * 1) Ce que l'utilisateur ne veut pas voir (catégories + genres à masquer)
 * 2) Ce que l'utilisateur préfère (catégories + genres à mettre en avant sur l'accueil)
 * Entièrement navigable au tactile et à la télécommande D-Pad Android TV.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun TasteOnboardingOverlay(
    initialPreferences: TastePreferences,
    isTv: Boolean,
    onSaveAndFinish: (TastePreferences) -> Unit,
    onSkip: () -> Unit
) {
    var step by remember { mutableIntStateOf(1) }
    var draft by remember { mutableStateOf(initialPreferences.normalized()) }
    var guardrailMessage by remember { mutableStateOf<String?>(null) }
    val scrollState = rememberScrollState()
    val pad = glassPaddingForTv(isTv)

    BackHandler {
        if (step == 2) {
            step = 1
        } else {
            onSkip()
        }
    }

    fun toggleHiddenCategory(type: MediaType) {
        if (type in draft.hiddenCategories) {
            guardrailMessage = null
            draft = draft.copy(hiddenCategories = draft.hiddenCategories - type).normalized()
        } else {
            val nextHidden = draft.hiddenCategories + type
            if (nextHidden.size >= MediaType.entries.size) {
                guardrailMessage = "Gardez au moins une catégorie principale active."
                return
            }
            guardrailMessage = null
            draft = draft.copy(
                hiddenCategories = nextHidden,
                preferredCategories = draft.preferredCategories - type
            ).normalized()
        }
    }

    fun toggleHiddenGenre(genre: TasteGenre) {
        guardrailMessage = null
        val next = if (genre in draft.hiddenGenres) {
            draft.hiddenGenres - genre
        } else {
            draft.hiddenGenres + genre
        }
        draft = draft.copy(
            hiddenGenres = next,
            preferredGenres = draft.preferredGenres - next
        ).normalized()
    }

    fun togglePreferredCategory(type: MediaType) {
        guardrailMessage = null
        val next = if (type in draft.preferredCategories) {
            draft.preferredCategories - type
        } else {
            draft.preferredCategories + type
        }
        draft = draft.copy(preferredCategories = next).normalized()
    }

    fun togglePreferredGenre(genre: TasteGenre) {
        guardrailMessage = null
        val next = if (genre in draft.preferredGenres) {
            draft.preferredGenres - genre
        } else {
            draft.preferredGenres + genre
        }
        draft = draft.copy(preferredGenres = next).normalized()
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(GemioColors.DeepVoid)
    ) {
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .height(260.dp)
                .background(
                    Brush.verticalGradient(
                        listOf(GemioColors.NetflixRed.copy(alpha = 0.14f), Color.Transparent)
                    )
                )
        )

        Column(
            modifier = Modifier
                .fillMaxSize()
                .statusBarsPadding()
                .navigationBarsPadding()
        ) {
            // En-tête + indicateur d'étape + bouton Passer
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = pad, vertical = 14.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Text(
                        text = "GEMIO",
                        color = GemioColors.NetflixRed,
                        fontSize = 20.sp,
                        fontWeight = FontWeight.Black,
                        letterSpacing = 1.4.sp
                    )
                    Box(
                        modifier = Modifier
                            .clip(CircleShape)
                            .background(Color(0x1EFFFFFF))
                            .padding(horizontal = 10.dp, vertical = 4.dp)
                    ) {
                        Text(
                            text = "Étape $step / 2",
                            color = Color.White,
                            fontSize = 11.5.sp,
                            fontWeight = FontWeight.Bold
                        )
                    }
                }

                TasteActionButton(
                    label = "Passer",
                    primary = false,
                    onClick = onSkip
                )
            }

            HorizontalDivider(color = Color(0x14FFFFFF), thickness = 1.dp)

            Column(
                modifier = Modifier
                    .weight(1f)
                    .verticalScroll(scrollState)
                    .padding(horizontal = pad, vertical = 20.dp),
                verticalArrangement = Arrangement.spacedBy(20.dp)
            ) {
                if (step == 1) {
                    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text(
                            text = "Ce que vous ne voulez pas voir",
                            color = Color.White,
                            fontSize = if (isTv) 28.sp else 24.sp,
                            fontWeight = FontWeight.ExtraBold,
                            letterSpacing = (-0.5).sp
                        )
                        Text(
                            text = "Sélectionnez les catégories ou genres à masquer de l’accueil, des découvertes et de Surprise. Vous pourrez toujours les trouver via la Recherche ou modifier vos choix dans Réglages.",
                            color = GemioColors.TextSecondary,
                            fontSize = 13.5.sp,
                            lineHeight = 19.sp
                        )
                    }

                    if (guardrailMessage != null) {
                        Text(
                            text = guardrailMessage.orEmpty(),
                            color = GemioColors.NetflixRedSoft,
                            fontSize = 13.sp,
                            fontWeight = FontWeight.SemiBold
                        )
                    }

                    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        SettingsSectionOverline("Catégories principales à masquer")
                        CATEGORY_TILES.forEach { tile ->
                            TasteCategoryTile(
                                meta = tile,
                                selected = tile.type in draft.hiddenCategories,
                                mode = TasteSelectionMode.HIDE,
                                onClick = { toggleHiddenCategory(tile.type) }
                            )
                        }
                    }

                    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        SettingsSectionOverline("Genres à masquer (optionnel)")
                        FlowRow(
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                            verticalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            TasteGenre.entries.forEach { genre ->
                                TasteGenreChip(
                                    label = genre.label,
                                    selected = genre in draft.hiddenGenres,
                                    mode = TasteSelectionMode.HIDE,
                                    onClick = { toggleHiddenGenre(genre) }
                                )
                            }
                        }
                    }
                } else {
                    val visibleCats = CATEGORY_TILES.filter { it.type !in draft.hiddenCategories }
                    val visibleGenres = TasteGenre.entries.filter { it !in draft.hiddenGenres }

                    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text(
                            text = "Ce que vous préférez",
                            color = Color.White,
                            fontSize = if (isTv) 28.sp else 24.sp,
                            fontWeight = FontWeight.ExtraBold,
                            letterSpacing = (-0.5).sp
                        )
                        Text(
                            text = "Indiquez vos goûts favoris pour remonter en priorité les sélections correspondantes sur votre écran d’accueil.",
                            color = GemioColors.TextSecondary,
                            fontSize = 13.5.sp,
                            lineHeight = 19.sp
                        )
                    }

                    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        SettingsSectionOverline("Catégories préférées (optionnel)")
                        visibleCats.forEach { tile ->
                            TasteCategoryTile(
                                meta = tile,
                                selected = tile.type in draft.preferredCategories,
                                mode = TasteSelectionMode.PREFER,
                                onClick = { togglePreferredCategory(tile.type) }
                            )
                        }
                    }

                    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        SettingsSectionOverline("Genres préférés (optionnel)")
                        FlowRow(
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                            verticalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            visibleGenres.forEach { genre ->
                                TasteGenreChip(
                                    label = genre.label,
                                    selected = genre in draft.preferredGenres,
                                    mode = TasteSelectionMode.PREFER,
                                    onClick = { togglePreferredGenre(genre) }
                                )
                            }
                        }
                    }
                }

                Spacer(Modifier.height(8.dp))
            }

            HorizontalDivider(color = Color(0x14FFFFFF), thickness = 1.dp)

            // Barre de boutons bas
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(Color(0xE60B0B0E))
                    .padding(horizontal = pad, vertical = 14.dp),
                horizontalArrangement = Arrangement.spacedBy(12.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                if (step == 2) {
                    TasteActionButton(
                        label = "Retour",
                        primary = false,
                        onClick = { step = 1 }
                    )
                }
                Spacer(Modifier.weight(1f))
                if (step == 1) {
                    TasteActionButton(
                        label = "Suivant",
                        primary = true,
                        onClick = { step = 2 }
                    )
                } else {
                    TasteActionButton(
                        label = "Terminer",
                        primary = true,
                        onClick = { onSaveAndFinish(draft.normalized()) }
                    )
                }
            }
        }
    }
}

/**
 * Sous-page dédiée dans Réglages : « Goûts & Catégories ».
 * Permet de masquer/réactiver des catégories et genres, modifier ses favoris ou tout réinitialiser.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun TastePreferencesSettingsScreen(
    container: AppContainer,
    isTv: Boolean,
    onBack: () -> Unit
) {
    val scope = rememberCoroutineScope()
    val settingsOrNull by container.settingsRepository.settingsFlow.collectAsStateWithLifecycle(initialValue = null)
    val prefs = settingsOrNull?.tastePreferences ?: TastePreferences.DEFAULT
    var guardrailMessage by remember { mutableStateOf<String?>(null) }
    val scrollState = rememberScrollState()
    val pad = glassPaddingForTv(isTv)

    BackHandler(onBack = onBack)

    fun save(next: TastePreferences) {
        scope.launch {
            container.settingsRepository.saveTastePreferences(next, markOnboardingCompleted = true)
        }
    }

    fun toggleHiddenCategory(type: MediaType) {
        if (type in prefs.hiddenCategories) {
            guardrailMessage = null
            save(prefs.copy(hiddenCategories = prefs.hiddenCategories - type))
        } else {
            val nextHidden = prefs.hiddenCategories + type
            if (nextHidden.size >= MediaType.entries.size) {
                guardrailMessage = "Gardez au moins une catégorie principale active."
                return
            }
            guardrailMessage = null
            save(
                prefs.copy(
                    hiddenCategories = nextHidden,
                    preferredCategories = prefs.preferredCategories - type
                )
            )
        }
    }

    fun toggleHiddenGenre(genre: TasteGenre) {
        guardrailMessage = null
        val next = if (genre in prefs.hiddenGenres) prefs.hiddenGenres - genre else prefs.hiddenGenres + genre
        save(prefs.copy(hiddenGenres = next, preferredGenres = prefs.preferredGenres - next))
    }

    fun togglePreferredCategory(type: MediaType) {
        guardrailMessage = null
        val next = if (type in prefs.preferredCategories) {
            prefs.preferredCategories - type
        } else {
            prefs.preferredCategories + type
        }
        save(prefs.copy(preferredCategories = next, hiddenCategories = prefs.hiddenCategories - next))
    }

    fun togglePreferredGenre(genre: TasteGenre) {
        guardrailMessage = null
        val next = if (genre in prefs.preferredGenres) {
            prefs.preferredGenres - genre
        } else {
            prefs.preferredGenres + genre
        }
        save(prefs.copy(preferredGenres = next, hiddenGenres = prefs.hiddenGenres - next))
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
                .navigationBarsPadding()
        ) {
            // En-tête fixe avec Retour + Réinitialiser
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(Color(0xE60B0B0E))
                    .padding(horizontal = pad, vertical = 12.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                val backInteraction = remember { MutableInteractionSource() }
                val backFocused by backInteraction.collectIsFocusedAsState()
                Box(
                    modifier = Modifier
                        .size(40.dp)
                        .clip(CircleShape)
                        .background(if (backFocused) Color(0x38FFFFFF) else Color(0x1CFFFFFF))
                        .border(
                            width = if (backFocused) 2.dp else 0.dp,
                            color = if (backFocused) Color.White else Color.Transparent,
                            shape = CircleShape
                        )
                        .clickable(interactionSource = backInteraction, indication = null, onClick = onBack),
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
                        text = "Goûts & Catégories",
                        color = Color.White,
                        fontSize = 20.sp,
                        fontWeight = FontWeight.ExtraBold
                    )
                    Text(
                        text = prefs.summaryText(),
                        color = GemioColors.TextMuted,
                        fontSize = 12.sp
                    )
                }

                if (prefs.hasAnyCustomization) {
                    TasteActionButton(
                        label = "Réinitialiser",
                        primary = false,
                        icon = Icons.Rounded.Refresh,
                        onClick = {
                            guardrailMessage = null
                            scope.launch { container.settingsRepository.resetTastePreferences() }
                        }
                    )
                }
            }

            HorizontalDivider(color = Color(0x14FFFFFF), thickness = 1.dp)

            Column(
                modifier = Modifier
                    .weight(1f)
                    .verticalScroll(scrollState)
                    .padding(horizontal = pad, vertical = 18.dp),
                verticalArrangement = Arrangement.spacedBy(22.dp)
            ) {
                if (guardrailMessage != null) {
                    Text(
                        text = guardrailMessage.orEmpty(),
                        color = GemioColors.NetflixRedSoft,
                        fontSize = 13.sp,
                        fontWeight = FontWeight.SemiBold
                    )
                }

                // Section 1 : Masquer
                ContentSurfaceCard(shape = RoundedCornerShape(18.dp)) {
                    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        Text(
                            text = "Ce que vous ne voulez pas voir",
                            color = Color.White,
                            fontSize = 16.sp,
                            fontWeight = FontWeight.Bold
                        )
                        Text(
                            text = "Les catégories et genres masqués disparaissent de l’accueil, des découvertes et de Surprise (mais restent trouvables si vous tapez leur nom dans Recherche).",
                            color = GemioColors.TextSecondary,
                            fontSize = 12.5.sp,
                            lineHeight = 18.sp
                        )

                        SettingsSectionOverline("Catégories principales")
                        CATEGORY_TILES.forEach { tile ->
                            TasteCategoryTile(
                                meta = tile,
                                selected = tile.type in prefs.hiddenCategories,
                                mode = TasteSelectionMode.HIDE,
                                onClick = { toggleHiddenCategory(tile.type) }
                            )
                        }

                        Spacer(Modifier.height(4.dp))
                        SettingsSectionOverline("Genres à masquer")
                        FlowRow(
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                            verticalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            TasteGenre.entries.forEach { genre ->
                                TasteGenreChip(
                                    label = genre.label,
                                    selected = genre in prefs.hiddenGenres,
                                    mode = TasteSelectionMode.HIDE,
                                    onClick = { toggleHiddenGenre(genre) }
                                )
                            }
                        }
                    }
                }

                // Section 2 : Préférés
                val visibleCats = CATEGORY_TILES.filter { it.type !in prefs.hiddenCategories }
                val visibleGenres = TasteGenre.entries.filter { it !in prefs.hiddenGenres }
                ContentSurfaceCard(shape = RoundedCornerShape(18.dp)) {
                    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        Text(
                            text = "Ce que vous préférez",
                            color = Color.White,
                            fontSize = 16.sp,
                            fontWeight = FontWeight.Bold
                        )
                        Text(
                            text = "Les sélections correspondant à vos favoris sont remontées en priorité sur l’écran d’accueil.",
                            color = GemioColors.TextSecondary,
                            fontSize = 12.5.sp,
                            lineHeight = 18.sp
                        )

                        SettingsSectionOverline("Catégories préférées")
                        visibleCats.forEach { tile ->
                            TasteCategoryTile(
                                meta = tile,
                                selected = tile.type in prefs.preferredCategories,
                                mode = TasteSelectionMode.PREFER,
                                onClick = { togglePreferredCategory(tile.type) }
                            )
                        }

                        Spacer(Modifier.height(4.dp))
                        SettingsSectionOverline("Genres préférés")
                        FlowRow(
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                            verticalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            visibleGenres.forEach { genre ->
                                TasteGenreChip(
                                    label = genre.label,
                                    selected = genre in prefs.preferredGenres,
                                    mode = TasteSelectionMode.PREFER,
                                    onClick = { togglePreferredGenre(genre) }
                                )
                            }
                        }
                    }
                }

                Spacer(Modifier.height(24.dp))
            }
        }
    }
}

private enum class TasteSelectionMode { HIDE, PREFER }

@Composable
private fun TasteCategoryTile(
    meta: CategoryTileMeta,
    selected: Boolean,
    mode: TasteSelectionMode,
    onClick: () -> Unit
) {
    val interaction = remember { MutableInteractionSource() }
    val focused by interaction.collectIsFocusedAsState()
    val shape = RoundedCornerShape(14.dp)

    val accentColor = if (mode == TasteSelectionMode.HIDE) GemioColors.NetflixRed else GemioColors.EmeraldCache
    val bgColor = when {
        selected -> accentColor.copy(alpha = 0.20f)
        focused -> Color(0x28FFFFFF)
        else -> Color(0x12FFFFFF)
    }
    val borderColor = when {
        focused -> Color.White
        selected -> accentColor.copy(alpha = 0.85f)
        else -> Color(0x1CFFFFFF)
    }

    Row(
        modifier = Modifier
            .fillMaxWidth()
            .scale(if (focused) 1.015f else 1f)
            .clip(shape)
            .background(bgColor)
            .border(BorderStroke(if (focused) 2.dp else 1.dp, borderColor), shape)
            .clickable(interactionSource = interaction, indication = null, onClick = onClick)
            .padding(horizontal = 14.dp, vertical = 13.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        Box(
            modifier = Modifier
                .size(38.dp)
                .clip(RoundedCornerShape(10.dp))
                .background(if (selected) accentColor.copy(alpha = 0.28f) else Color(0x18FFFFFF)),
            contentAlignment = Alignment.Center
        ) {
            Icon(
                imageVector = meta.icon,
                contentDescription = null,
                tint = if (selected) Color.White else GemioColors.TextSecondary,
                modifier = Modifier.size(20.dp)
            )
        }

        Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(
                text = meta.title,
                color = Color.White,
                fontSize = 15.sp,
                fontWeight = FontWeight.Bold
            )
            Text(
                text = meta.subtitle,
                color = GemioColors.TextSecondary,
                fontSize = 12.sp
            )
        }

        if (selected) {
            Row(
                modifier = Modifier
                    .clip(CircleShape)
                    .background(accentColor)
                    .padding(horizontal = 10.dp, vertical = 5.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(4.dp)
            ) {
                Icon(
                    imageVector = if (mode == TasteSelectionMode.HIDE) Icons.Rounded.VisibilityOff else Icons.Rounded.Favorite,
                    contentDescription = null,
                    tint = Color.White,
                    modifier = Modifier.size(13.dp)
                )
                Text(
                    text = if (mode == TasteSelectionMode.HIDE) "Masqué" else "Préféré",
                    color = Color.White,
                    fontSize = 11.sp,
                    fontWeight = FontWeight.ExtraBold
                )
            }
        }
    }
}

@Composable
private fun TasteGenreChip(
    label: String,
    selected: Boolean,
    mode: TasteSelectionMode,
    onClick: () -> Unit
) {
    val interaction = remember { MutableInteractionSource() }
    val focused by interaction.collectIsFocusedAsState()
    val accentColor = if (mode == TasteSelectionMode.HIDE) GemioColors.NetflixRed else Color.White
    val bgColor = when {
        selected && mode == TasteSelectionMode.HIDE -> GemioColors.NetflixRed.copy(alpha = 0.28f)
        selected && mode == TasteSelectionMode.PREFER -> Color.White
        focused -> Color(0x2EFFFFFF)
        else -> Color(0x14FFFFFF)
    }
    val textColor = when {
        selected && mode == TasteSelectionMode.PREFER -> Color.Black
        selected || focused -> Color.White
        else -> Color(0xD6FFFFFF)
    }
    val borderColor = when {
        focused -> Color.White
        selected -> accentColor
        else -> Color(0x22FFFFFF)
    }

    Row(
        modifier = Modifier
            .scale(if (focused) 1.04f else 1f)
            .clip(CircleShape)
            .background(bgColor)
            .border(BorderStroke(if (focused) 2.dp else 1.dp, borderColor), CircleShape)
            .clickable(interactionSource = interaction, indication = null, onClick = onClick)
            .padding(horizontal = 13.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(5.dp)
    ) {
        if (selected) {
            Icon(
                imageVector = if (mode == TasteSelectionMode.HIDE) Icons.Rounded.VisibilityOff else Icons.Rounded.Check,
                contentDescription = null,
                tint = textColor,
                modifier = Modifier.size(14.dp)
            )
        }
        Text(
            text = label,
            color = textColor,
            fontSize = 13.sp,
            fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium
        )
    }
}

@Composable
private fun TasteActionButton(
    label: String,
    primary: Boolean,
    icon: ImageVector? = null,
    onClick: () -> Unit
) {
    val interaction = remember { MutableInteractionSource() }
    val focused by interaction.collectIsFocusedAsState()
    val shape = RoundedCornerShape(12.dp)
    val bg = when {
        primary -> if (focused) Color(0xFFF6121D) else GemioColors.NetflixRed
        focused -> Color(0x33FFFFFF)
        else -> Color(0x18FFFFFF)
    }
    val border = if (focused) Color.White else if (primary) Color.Transparent else Color(0x28FFFFFF)

    Row(
        modifier = Modifier
            .scale(if (focused) 1.04f else 1f)
            .clip(shape)
            .background(bg)
            .border(BorderStroke(if (focused) 2.dp else 1.dp, border), shape)
            .clickable(interactionSource = interaction, indication = null, onClick = onClick)
            .padding(horizontal = 16.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.Center
    ) {
        if (icon != null) {
            Icon(icon, contentDescription = null, tint = Color.White, modifier = Modifier.size(16.dp))
            Spacer(Modifier.width(6.dp))
        }
        Text(
            text = label,
            color = Color.White,
            fontSize = 13.5.sp,
            fontWeight = FontWeight.Bold
        )
    }
}
