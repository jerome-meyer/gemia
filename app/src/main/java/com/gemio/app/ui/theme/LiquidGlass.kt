package com.gemio.app.ui.theme

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsFocusedAsState
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import dev.chrisbanes.haze.HazeState
import dev.chrisbanes.haze.HazeStyle
import dev.chrisbanes.haze.HazeTint
import dev.chrisbanes.haze.hazeEffect

/**
 * HazeState partagé par l'application pour que la barre iOS 26 Liquid Glass, l'orbe Recherche,
 * les contrôles flottants et les feuilles floutent en temps réel le contenu qui défile derrière eux.
 */
val LocalHazeState = compositionLocalOf<HazeState?> { null }

enum class GlassVariant {
    /** Regular Liquid Glass : flou 28dp + teinte sombre équilibrée pour les barres & feuilles. */
    REGULAR,
    /** Clear Liquid Glass : flou 18dp + haute transparence pour les contrôles flottants sur média/vidéo. */
    CLEAR
}

val Ios26RegularGlassStyle = HazeStyle(
    backgroundColor = Color(0xFF141722),
    tints = listOf(HazeTint(Color(0x8A151824))),
    blurRadius = 28.dp,
    noiseFactor = 0.05f
)

val Ios26ClearGlassStyle = HazeStyle(
    backgroundColor = Color(0xFF10131C),
    tints = listOf(HazeTint(Color(0x4710131D))),
    blurRadius = 18.dp,
    noiseFactor = 0.04f
)

// Reflet spéculaire supérieur iOS 26 : simule la lumière qui accroche la tranche du verre liquide
val Ios26SpecularRim = Brush.verticalGradient(
    colors = listOf(
        Color(0x8CFFFFFF),
        Color(0x28FFFFFF),
        Color(0x12FFFFFF),
        Color(0x3DFFFFFF)
    )
)

val Ios26GlassSheen = Brush.verticalGradient(
    colors = listOf(
        Color(0x30FFFFFF),
        Color(0x0AFFFFFF),
        Color.Transparent,
        Color(0x10FFFFFF)
    )
)

private val ConcentricCardRim = Brush.verticalGradient(
    colors = listOf(Color(0x30FFFFFF), Color(0x10FFFFFF), Color(0x0AFFFFFF))
)

private val TvFocusBorder = Brush.linearGradient(
    colors = listOf(Color.White, GemioColors.CyanGlow, Color.White)
)

private val BottomScrollEdgeFade = Brush.verticalGradient(
    colors = listOf(Color.Transparent, Color(0x6606070B), Color(0xBF06070B))
)

/**
 * Surface iOS 26 Couche Contenu (concentric squircle sombre avec arête supérieure lumineuse discrète) :
 * - Réponse immédiate au pointer-down (scale 0.975f via AppleSprings.pressDown)
 * - Zéro flou inutile sur les listes défilantes pour garder 120 FPS constants
 */
@Composable
fun ContentSurfaceCard(
    modifier: Modifier = Modifier,
    shape: Shape = RoundedCornerShape(22.dp),
    containerColor: Color = GemioColors.SurfaceGrouped,
    borderColor: Color? = null,
    onClick: (() -> Unit)? = null,
    contentPadding: PaddingValues = PaddingValues(16.dp),
    content: @Composable BoxScope.() -> Unit
) {
    val restingBorder = remember(borderColor) {
        if (borderColor != null) BorderStroke(1.dp, borderColor)
        else BorderStroke(0.75.dp, ConcentricCardRim)
    }

    if (onClick != null) {
        val interactionSource = remember { MutableInteractionSource() }
        val isFocused by interactionSource.collectIsFocusedAsState()
        val isPressed by interactionSource.collectIsPressedAsState()
        val scale by animateFloatAsState(
            targetValue = when {
                isPressed -> 0.975f
                isFocused -> 1.025f
                else -> 1f
            },
            animationSpec = if (isPressed) AppleSprings.pressDown() else AppleSprings.smooth(),
            label = "content_card_scale"
        )

        Box(
            modifier = modifier
                .graphicsLayer {
                    scaleX = scale
                    scaleY = scale
                }
                .clip(shape)
                .background(if (isPressed) GemioColors.SurfaceInteractive else containerColor)
                .border(if (isFocused) BorderStroke(2.dp, TvFocusBorder) else restingBorder, shape)
                .clickable(interactionSource = interactionSource, indication = null, onClick = onClick)
                .padding(contentPadding),
            content = content
        )
    } else {
        Box(
            modifier = modifier
                .clip(shape)
                .background(containerColor)
                .border(restingBorder, shape)
                .padding(contentPadding),
            content = content
        )
    }
}

/**
 * Véritable surface iOS 26 Liquid Glass avec flou d'arrière-plan temps réel (`HazeState`),
 * grain dépoli subtil, reflet spéculaire sur la tranche supérieure et ombre douce.
 */
@Composable
fun LiquidGlassCard(
    modifier: Modifier = Modifier,
    shape: Shape = RoundedCornerShape(26.dp),
    variant: GlassVariant = GlassVariant.REGULAR,
    tintColor: Color? = null,
    accentBorderColor: Color? = null,
    onClick: (() -> Unit)? = null,
    contentPadding: PaddingValues = PaddingValues(16.dp),
    content: @Composable BoxScope.() -> Unit
) {
    val hazeState = LocalHazeState.current
    val style = remember(variant, tintColor) {
        if (tintColor != null) {
            HazeStyle(
                backgroundColor = Color(0xFF141722),
                tints = listOf(HazeTint(tintColor)),
                blurRadius = if (variant == GlassVariant.CLEAR) 18.dp else 28.dp,
                noiseFactor = 0.05f
            )
        } else if (variant == GlassVariant.CLEAR) {
            Ios26ClearGlassStyle
        } else {
            Ios26RegularGlassStyle
        }
    }
    val restingBorder = remember(accentBorderColor) {
        if (accentBorderColor != null) BorderStroke(1.dp, accentBorderColor.copy(alpha = 0.65f))
        else BorderStroke(0.85.dp, Ios26SpecularRim)
    }

    val blurMod = if (hazeState != null) {
        Modifier.hazeEffect(state = hazeState, style = style)
    } else {
        Modifier.background(tintColor ?: if (variant == GlassVariant.CLEAR) GemioColors.GlassClear else GemioColors.GlassBase)
    }

    if (onClick != null) {
        val interactionSource = remember { MutableInteractionSource() }
        val isFocused by interactionSource.collectIsFocusedAsState()
        val isPressed by interactionSource.collectIsPressedAsState()
        val scale by animateFloatAsState(
            targetValue = when {
                isPressed -> 0.96f
                isFocused -> 1.03f
                else -> 1f
            },
            animationSpec = if (isPressed) AppleSprings.pressDown() else AppleSprings.momentum(),
            label = "glass_card_scale"
        )
        Box(
            modifier = modifier
                .graphicsLayer {
                    scaleX = scale
                    scaleY = scale
                }
                .shadow(14.dp, shape, ambientColor = Color.Black, spotColor = Color.Black)
                .clip(shape)
                .then(blurMod)
                .background(Ios26GlassSheen)
                .border(if (isFocused) BorderStroke(2.dp, TvFocusBorder) else restingBorder, shape)
                .clickable(interactionSource = interactionSource, indication = null, onClick = onClick)
                .padding(contentPadding),
            content = content
        )
    } else {
        Box(
            modifier = modifier
                .shadow(14.dp, shape, ambientColor = Color.Black, spotColor = Color.Black)
                .clip(shape)
                .then(blurMod)
                .background(Ios26GlassSheen)
                .border(restingBorder, shape)
                .padding(contentPadding),
            content = content
        )
    }
}

/**
 * Orbe circulaire iOS 26 Liquid Glass (46–60dp rond parfait) :
 * utilisé pour le bouton Retour, Favori, Actualiser, et l'orbe Recherche détaché.
 */
@Composable
fun LiquidGlassOrb(
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    size: Dp = 46.dp,
    selected: Boolean = false,
    variant: GlassVariant = GlassVariant.CLEAR,
    content: @Composable BoxScope.() -> Unit
) {
    val hazeState = LocalHazeState.current
    val haptic = LocalHapticFeedback.current
    val interactionSource = remember { MutableInteractionSource() }
    val isFocused by interactionSource.collectIsFocusedAsState()
    val isPressed by interactionSource.collectIsPressedAsState()
    val scale by animateFloatAsState(
        targetValue = when {
            isPressed -> 0.91f
            isFocused -> 1.08f
            else -> 1f
        },
        animationSpec = if (isPressed) AppleSprings.pressDown() else AppleSprings.momentum(),
        label = "orb_scale"
    )
    val style = if (variant == GlassVariant.CLEAR) Ios26ClearGlassStyle else Ios26RegularGlassStyle

    Box(
        modifier = modifier
            .size(size)
            .graphicsLayer {
                scaleX = scale
                scaleY = scale
            }
            .shadow(12.dp, CircleShape, ambientColor = Color.Black, spotColor = Color.Black)
            .clip(CircleShape)
            .then(
                when {
                    selected -> Modifier.background(Color.White)
                    hazeState != null -> Modifier.hazeEffect(state = hazeState, style = style)
                    else -> Modifier.background(GemioColors.GlassBase)
                }
            )
            .then(if (!selected) Modifier.background(Ios26GlassSheen) else Modifier)
            .border(
                border = if (isFocused) BorderStroke(2.dp, TvFocusBorder)
                else if (selected) BorderStroke(1.dp, Color.White)
                else BorderStroke(0.9.dp, Ios26SpecularRim),
                shape = CircleShape
            )
            .clickable(interactionSource = interactionSource, indication = null) {
                haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                onClick()
            },
        contentAlignment = Alignment.Center,
        content = content
    )
}

/**
 * Bouton iOS 26 en pilule (CircleShape / capsule) :
 * - Feedback instantané au pointer-down (§1) + haptique synchronisé (§13)
 * - Cible >= 44dp
 * - Variante `glassOverMedia = true` avec flou Haze temps réel sur photo/vidéo
 */
@Composable
fun LiquidGlassButton(
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    primary: Boolean = false,
    enabled: Boolean = true,
    glassOverMedia: Boolean = false,
    accentColor: Color = Color.White,
    contentPadding: PaddingValues = PaddingValues(horizontal = 20.dp, vertical = 12.dp),
    content: @Composable RowScope.() -> Unit
) {
    val hazeState = LocalHazeState.current
    val haptic = LocalHapticFeedback.current
    val interactionSource = remember { MutableInteractionSource() }
    val isFocused by interactionSource.collectIsFocusedAsState()
    val isPressed by interactionSource.collectIsPressedAsState()
    val scale by animateFloatAsState(
        targetValue = when {
            !enabled -> 1f
            isPressed -> 0.95f
            isFocused -> 1.04f
            else -> 1f
        },
        animationSpec = if (isPressed) AppleSprings.pressDown() else AppleSprings.momentum(),
        label = "btn_scale"
    )
    val shape = CircleShape
    val bgModifier = when {
        !enabled -> Modifier.background(Color(0x1FFFFFFF))
        primary -> Modifier.background(if (isPressed) accentColor.copy(alpha = 0.86f) else accentColor)
        glassOverMedia && hazeState != null -> Modifier
            .hazeEffect(state = hazeState, style = Ios26ClearGlassStyle)
            .background(Ios26GlassSheen)
        glassOverMedia -> Modifier
            .background(GemioColors.GlassClear)
            .background(Ios26GlassSheen)
        else -> Modifier
            .background(if (isPressed) Color(0x30FFFFFF) else GemioColors.SurfaceInteractive)
    }

    val border = when {
        isFocused -> BorderStroke(2.dp, TvFocusBorder)
        primary -> BorderStroke(0.5.dp, Color(0x44FFFFFF))
        glassOverMedia -> BorderStroke(0.9.dp, Ios26SpecularRim)
        else -> BorderStroke(0.75.dp, ConcentricCardRim)
    }

    Row(
        modifier = modifier
            .defaultMinSize(minWidth = 44.dp, minHeight = 46.dp)
            .graphicsLayer {
                scaleX = scale
                scaleY = scale
            }
            .clip(shape)
            .then(bgModifier)
            .border(border, shape)
            .clickable(
                enabled = enabled,
                interactionSource = interactionSource,
                indication = null
            ) {
                haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                onClick()
            }
            .padding(contentPadding),
        horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.CenterHorizontally),
        verticalAlignment = Alignment.CenterVertically,
        content = content
    )
}

/**
 * Capsule filtre iOS 26 (réponse pointer-down immédiate + haptique).
 */
@Composable
fun LiquidGlassChip(
    label: String,
    selected: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier
) {
    val haptic = LocalHapticFeedback.current
    val interactionSource = remember { MutableInteractionSource() }
    val isFocused by interactionSource.collectIsFocusedAsState()
    val isPressed by interactionSource.collectIsPressedAsState()
    val scale by animateFloatAsState(
        targetValue = when {
            isPressed -> 0.94f
            isFocused -> 1.05f
            else -> 1f
        },
        animationSpec = if (isPressed) AppleSprings.pressDown() else AppleSprings.smooth(),
        label = "chip_scale"
    )
    val shape = CircleShape
    val bg = when {
        selected -> Color.White
        isPressed -> Color(0x36FFFFFF)
        isFocused -> Color(0x28FFFFFF)
        else -> GemioColors.SurfaceElevated
    }
    val border = when {
        isFocused -> BorderStroke(2.dp, TvFocusBorder)
        selected -> BorderStroke(0.5.dp, Color.White)
        else -> BorderStroke(0.75.dp, ConcentricCardRim)
    }
    Box(
        modifier = modifier
            .defaultMinSize(minHeight = 40.dp)
            .graphicsLayer {
                scaleX = scale
                scaleY = scale
            }
            .clip(shape)
            .background(bg)
            .border(border, shape)
            .clickable(interactionSource = interactionSource, indication = null) {
                haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                onClick()
            }
            .padding(horizontal = 16.dp, vertical = 9.dp),
        contentAlignment = Alignment.Center
    ) {
        Text(
            text = label,
            color = if (selected) Color.Black else GemioColors.TextPrimary,
            fontSize = 13.sp,
            fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
            letterSpacing = 0.05.sp
        )
    }
}

@Composable
fun LiquidGlassBadge(
    text: String,
    color: Color = GemioColors.TextSecondary,
    modifier: Modifier = Modifier
) {
    Box(
        modifier = modifier
            .clip(CircleShape)
            .background(color.copy(alpha = 0.16f))
            .border(0.5.dp, color.copy(alpha = 0.35f), CircleShape)
            .padding(horizontal = 9.dp, vertical = 3.5.dp)
    ) {
        Text(
            text = text,
            color = color,
            fontSize = 11.sp,
            fontWeight = FontWeight.SemiBold,
            letterSpacing = 0.15.sp
        )
    }
}

@Composable
fun LiquidGlassTextField(
    value: String,
    onValueChange: (String) -> Unit,
    label: String = "",
    modifier: Modifier = Modifier,
    placeholder: String = "",
    singleLine: Boolean = true,
    visualTransformation: VisualTransformation = VisualTransformation.None,
    leadingIcon: @Composable (() -> Unit)? = null,
    trailingIcon: @Composable (() -> Unit)? = null
) {
    OutlinedTextField(
        value = value,
        onValueChange = onValueChange,
        label = if (label.isNotBlank()) {
            { Text(label, color = GemioColors.TextSecondary, fontSize = 13.sp) }
        } else {
            null
        },
        placeholder = if (placeholder.isNotBlank()) {
            { Text(placeholder, color = GemioColors.TextMuted, fontSize = 14.sp) }
        } else {
            null
        },
        singleLine = singleLine,
        visualTransformation = visualTransformation,
        leadingIcon = leadingIcon,
        trailingIcon = trailingIcon,
        shape = RoundedCornerShape(16.dp),
        colors = OutlinedTextFieldDefaults.colors(
            focusedBorderColor = GemioColors.AccentBlue,
            unfocusedBorderColor = GemioColors.HairlineSeparator,
            focusedContainerColor = GemioColors.SurfaceElevated,
            unfocusedContainerColor = Color(0xFF0E1017),
            focusedTextColor = GemioColors.TextPrimary,
            unfocusedTextColor = GemioColors.TextPrimary,
            cursorColor = GemioColors.AccentBlue
        ),
        modifier = modifier
    )
}

@Composable
fun SettingsSectionOverline(
    title: String,
    modifier: Modifier = Modifier
) {
    Text(
        text = title.uppercase(),
        color = GemioColors.TextMuted,
        fontSize = 11.sp,
        fontWeight = FontWeight.SemiBold,
        letterSpacing = 0.85.sp,
        modifier = modifier.padding(start = 8.dp, bottom = 7.dp)
    )
}

@Composable
fun InsetDivider(modifier: Modifier = Modifier) {
    HorizontalDivider(
        modifier = modifier,
        thickness = 0.5.dp,
        color = GemioColors.HairlineSeparator
    )
}

@Composable
fun BottomGlassScrollEdge(modifier: Modifier = Modifier) {
    Box(
        modifier = modifier
            .fillMaxWidth()
            .height(112.dp)
            .background(BottomScrollEdgeFade)
    )
}

fun glassPaddingForTv(isTv: Boolean): Dp = if (isTv) 32.dp else 18.dp
