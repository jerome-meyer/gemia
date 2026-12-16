package com.gemio.app.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp

/**
 * Palette iOS 26 Liquid Glass + Apple Optical Typography (emilkowalski/apple-design §12 & §15) :
 * - Fond obsidienne profond (#06070B) avec lueur ambiante subtile pour nourrir la réfraction du verre
 * - Surfaces groupées concentriques (#16171F / #1F212B) aux bords spéculaires fins
 * - Verre Liquide temps réel (Haze RenderEffect) avec reflet lumineux sur l'arête supérieure
 * - Tracking optique adaptatif : serré sur les grands titres (-0.025em), neutre sur le corps,
 *   légèrement ouvert sur les petites légendes (+0.02em)
 */
object GemioColors {
    // Content Layer — Deep Obsidian Cinema (Netflix + Apple OLED)
    val DeepVoid = Color(0xFF0B0B0E)
    val Midnight = Color(0xFF101015)
    val SurfaceGrouped = Color(0xFF14141A)
    val SurfaceElevated = Color(0xFF1B1B22)
    val SurfaceInteractive = Color(0xFF262630)
    val HairlineSeparator = Color(0x1FFFFFFF)
    val SubtleBorder = Color(0x1CFFFFFF)

    // Netflix Cinema Brand Accents
    val NetflixRed = Color(0xFFE50914)
    val NetflixRedHover = Color(0xFFF40612)
    val NetflixRedSoft = Color(0xFFFF4D57)

    // Functional Layer — iOS 26 Liquid Glass (tints fed into Haze RenderEffect)
    val GlassBase = Color(0x94141722)        // Regular glass tint (lets blurred color shine through!)
    val GlassElevated = Color(0xCC181B26)    // Sheets & Dialogs
    val GlassClear = Color(0x470C0E14)       // Clear glass over rich media/video
    val GlassFrostTop = Color(0x36FFFFFF)    // Specular light catching top rim
    val GlassFrostBottom = Color(0x0DFFFFFF)
    val SpecularTop = Color(0x78FFFFFF)
    val SpecularMid = Color(0x1EFFFFFF)
    val SpecularCyan = Color(0x3A9AD8FF)

    // Apple iOS 26 System Semantic Accents
    val AccentBlue = Color(0xFF0A84FF)
    val CyanGlow = Color(0xFF64D2FF)
    val ElectricBlue = Color(0xFF5AC8FA)
    val IndigoGlow = Color(0xFF7D7AFF)
    val EmeraldCache = Color(0xFF2ECC71)
    val AmberWarn = Color(0xFFF5C518)
    val RoseDanger = Color(0xFFE50914)

    // Typography Vibrancy Labels
    val TextPrimary = Color(0xFFFFFFFF)
    val TextSecondary = Color(0xC4EBEBF5)
    val TextMuted = Color(0x7EEBEBF5)
}

private val GemioColorScheme = darkColorScheme(
    primary = GemioColors.AccentBlue,
    onPrimary = Color.White,
    secondary = GemioColors.CyanGlow,
    onSecondary = Color(0xFF001420),
    tertiary = GemioColors.IndigoGlow,
    background = GemioColors.DeepVoid,
    onBackground = GemioColors.TextPrimary,
    surface = GemioColors.SurfaceGrouped,
    onSurface = GemioColors.TextPrimary,
    surfaceVariant = GemioColors.SurfaceElevated,
    onSurfaceVariant = GemioColors.TextSecondary,
    error = GemioColors.RoseDanger
)

// Typographie optique Apple (§15) : tracking négatif en grand, neutre en corps, positif en petit
private val GemioTypography = Typography(
    displaySmall = TextStyle(
        fontWeight = FontWeight.Bold,
        fontSize = 34.sp,
        lineHeight = 38.sp,
        letterSpacing = (-0.85).sp,
        color = GemioColors.TextPrimary
    ),
    headlineMedium = TextStyle(
        fontWeight = FontWeight.Bold,
        fontSize = 24.sp,
        lineHeight = 29.sp,
        letterSpacing = (-0.45).sp,
        color = GemioColors.TextPrimary
    ),
    titleLarge = TextStyle(
        fontWeight = FontWeight.Bold,
        fontSize = 20.sp,
        lineHeight = 24.sp,
        letterSpacing = (-0.3).sp,
        color = GemioColors.TextPrimary
    ),
    titleMedium = TextStyle(
        fontWeight = FontWeight.SemiBold,
        fontSize = 17.sp,
        lineHeight = 22.sp,
        letterSpacing = (-0.15).sp,
        color = GemioColors.TextPrimary
    ),
    bodyMedium = TextStyle(
        fontWeight = FontWeight.Normal,
        fontSize = 15.sp,
        lineHeight = 21.sp,
        letterSpacing = 0.sp,
        color = GemioColors.TextSecondary
    ),
    labelMedium = TextStyle(
        fontWeight = FontWeight.SemiBold,
        fontSize = 13.sp,
        lineHeight = 17.sp,
        letterSpacing = 0.08.sp,
        color = GemioColors.TextPrimary
    ),
    labelSmall = TextStyle(
        fontWeight = FontWeight.Medium,
        fontSize = 11.sp,
        lineHeight = 14.sp,
        letterSpacing = 0.22.sp,
        color = GemioColors.TextSecondary
    )
)

@Composable
fun GemioTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = GemioColorScheme,
        typography = GemioTypography,
        content = content
    )
}
