package com.gemio.app.ui.theme

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.SpringSpec
import androidx.compose.animation.core.spring
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.Orientation
import androidx.compose.foundation.gestures.draggable
import androidx.compose.foundation.gestures.rememberDraggableState
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import dev.chrisbanes.haze.HazeStyle
import dev.chrisbanes.haze.HazeTint
import dev.chrisbanes.haze.hazeEffect
import kotlinx.coroutines.launch
import kotlin.math.abs
import kotlin.math.roundToInt

/**
 * Primitives physiques Apple WWDC (emilkowalski/apple-design) :
 * - Ressorts interruptibles (critiquement amortis par défaut, léger rebond uniquement sur momentum)
 * - Projection exponentielle d'élan (formule Apple exacte §6)
 * - Effet élastique aux limites (rubber-banding §9)
 */
object AppleSprings {
    /** Ressort UI par défaut : damping 1.0 (zéro rebond parasite), réactif et fluide. */
    fun <T> smooth(): SpringSpec<T> = spring(
        dampingRatio = Spring.DampingRatioNoBouncy,
        stiffness = 440f
    )

    /** Ressort instantané sur pointer-down (§1 Response — kill latency). */
    fun <T> pressDown(): SpringSpec<T> = spring(
        dampingRatio = Spring.DampingRatioNoBouncy,
        stiffness = 950f
    )

    /** Ressort à élan (damping ~0.82) réservé aux gestes/glissements/tiroirs (§4). */
    fun <T> momentum(): SpringSpec<T> = spring(
        dampingRatio = 0.82f,
        stiffness = 380f
    )

    /** Ressort de navigation spatiale (§7). */
    fun <T> spatial(): SpringSpec<T> = spring(
        dampingRatio = 0.96f,
        stiffness = 360f
    )
}

/**
 * Formule Apple exacte de projection d'élan (§6) :
 * projette où le geste va atterrir plutôt que de couper sec au point de relâchement.
 */
fun projectMomentum(initialVelocityPxPerSec: Float, decelerationRate: Float = 0.996f): Float {
    return (initialVelocityPxPerSec / 1000f) * decelerationRate / (1f - decelerationRate)
}

/**
 * Formule Apple de résistance progressive aux bornes (§9 Rubber-banding).
 */
fun rubberband(overshoot: Float, dimension: Float, constant: Float = 0.55f): Float {
    if (dimension <= 0f) return 0f
    return (overshoot * dimension * constant) / (dimension + constant * abs(overshoot))
}

private val SheetSpecularRim = Brush.verticalGradient(
    colors = listOf(Color(0x88FFFFFF), Color(0x24FFFFFF), Color(0x12FFFFFF))
)

private val SheetInnerSheen = Brush.verticalGradient(
    colors = listOf(Color(0x28FFFFFF), Color(0x06FFFFFF), Color.Transparent)
)

/**
 * Feuille modale iOS 26 Liquid Glass avec manipulation directe 1:1 (§2),
 * interruptibilité totale (§3), transfert de vélocité (§5), projection d'élan (§6),
 * rubber-banding vers le haut (§9) et matérialisation fluide (§12).
 */
@Composable
fun FluidGlassSheet(
    onDismiss: () -> Unit,
    modifier: Modifier = Modifier,
    content: @Composable ColumnScope.() -> Unit
) {
    val scope = rememberCoroutineScope()
    val haptic = LocalHapticFeedback.current
    val hazeState = LocalHazeState.current
    val density = LocalDensity.current
    val hiddenOffsetPx = with(density) { 460.dp.toPx() }
    val dismissThresholdPx = with(density) { 140.dp.toPx() }
    val rubberbandDimPx = with(density) { 260.dp.toPx() }

    val offsetY = remember { Animatable(hiddenOffsetPx) }
    val sheetScale = remember { Animatable(0.95f) }

    LaunchedEffect(Unit) {
        launch { offsetY.animateTo(0f, AppleSprings.momentum()) }
        launch { sheetScale.animateTo(1f, AppleSprings.smooth()) }
    }

    fun dismissWithVelocity(velocity: Float = 0f) {
        scope.launch {
            haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
            offsetY.animateTo(
                targetValue = hiddenOffsetPx,
                animationSpec = AppleSprings.smooth(),
                initialVelocity = velocity.coerceAtLeast(0f)
            )
            onDismiss()
        }
    }

    val scrimAlpha = (1f - (offsetY.value / hiddenOffsetPx).coerceIn(0f, 1f)) * 0.58f
    val sheetShape = remember { RoundedCornerShape(topStart = 32.dp, topEnd = 32.dp, bottomStart = 28.dp, bottomEnd = 28.dp) }
    val sheetHazeStyle = remember {
        HazeStyle(
            backgroundColor = Color(0xFF14161F),
            tints = listOf(HazeTint(Color(0xAD151722))),
            blurRadius = 32.dp,
            noiseFactor = 0.05f
        )
    }

    Dialog(
        onDismissRequest = { dismissWithVelocity() },
        properties = DialogProperties(
            usePlatformDefaultWidth = false,
            decorFitsSystemWindows = false
        )
    ) {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(Color.Black.copy(alpha = scrimAlpha))
                .clickable(
                    interactionSource = remember { MutableInteractionSource() },
                    indication = null
                ) { dismissWithVelocity() },
            contentAlignment = Alignment.BottomCenter
        ) {
            Column(
                modifier = modifier
                    .fillMaxWidth()
                    .navigationBarsPadding()
                    .padding(horizontal = 10.dp, vertical = 10.dp)
                    .heightIn(max = 640.dp)
                    .offset { IntOffset(0, offsetY.value.roundToInt()) }
                    .graphicsLayer {
                        scaleX = sheetScale.value
                        scaleY = sheetScale.value
                    }
                    .shadow(28.dp, sheetShape, ambientColor = Color.Black, spotColor = Color.Black)
                    .clip(sheetShape)
                    .then(
                        if (hazeState != null) {
                            Modifier.hazeEffect(state = hazeState, style = sheetHazeStyle)
                        } else {
                            Modifier.background(Color(0xEB181A24))
                        }
                    )
                    .background(SheetInnerSheen)
                    .border(BorderStroke(1.dp, SheetSpecularRim), sheetShape)
                    .clickable(
                        interactionSource = remember { MutableInteractionSource() },
                        indication = null
                    ) { /* consomme le clic à l'intérieur de la feuille */ }
                    .draggable(
                        orientation = Orientation.Vertical,
                        state = rememberDraggableState { delta ->
                            scope.launch {
                                val next = offsetY.value + delta
                                val clamped = if (next < 0f) {
                                    -rubberband(-next, rubberbandDimPx)
                                } else {
                                    next
                                }
                                offsetY.snapTo(clamped)
                            }
                        },
                        onDragStopped = { velocity ->
                            val projected = offsetY.value + projectMomentum(velocity)
                            if (projected > dismissThresholdPx) {
                                dismissWithVelocity(velocity)
                            } else {
                                scope.launch {
                                    offsetY.animateTo(
                                        targetValue = 0f,
                                        animationSpec = AppleSprings.momentum(),
                                        initialVelocity = velocity
                                    )
                                }
                            }
                        }
                    )
                    .padding(horizontal = 20.dp, vertical = 12.dp)
            ) {
                // Grabber pill iOS 26
                Box(
                    modifier = Modifier
                        .align(Alignment.CenterHorizontally)
                        .padding(bottom = 14.dp)
                        .width(40.dp)
                        .height(5.dp)
                        .clip(CircleShape)
                        .background(Color(0x66FFFFFF))
                )
                content()
            }
        }
    }
}
