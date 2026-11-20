package com.gemio.app.ui.components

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
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Audiotrack
import androidx.compose.material.icons.rounded.Download
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Star
import androidx.compose.material.icons.rounded.Subtitles
import androidx.compose.material.icons.rounded.Warning
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.scale
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil3.compose.AsyncImage
import coil3.request.ImageRequest
import coil3.request.crossfade
import com.gemio.app.core.database.WatchProgressEntity
import com.gemio.app.domain.model.MediaItem
import com.gemio.app.domain.model.StreamSource
import com.gemio.app.ui.theme.AppleSprings
import com.gemio.app.ui.theme.ContentSurfaceCard
import com.gemio.app.ui.theme.FluidGlassSheet
import com.gemio.app.ui.theme.GemioColors
import com.gemio.app.ui.theme.LiquidGlassBadge
import com.gemio.app.ui.theme.LiquidGlassButton

private val PosterBottomScrim = Brush.verticalGradient(
    listOf(Color.Transparent, Color.Transparent, Color(0x99000000))
)

private val ContinueScrim = Brush.verticalGradient(
    listOf(Color.Transparent, Color(0xBB000000))
)

/**
 * Carte Poster style Apple TV (Couche Contenu sans cadre verre inutile) :
 * L'affiche respire bord à bord avec coins continus 14dp et typographie claire dessous.
 */
@Composable
fun PosterCard(
    item: MediaItem,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    width: Dp = 132.dp
) {
    val context = LocalContext.current
    val posterUrl = item.posterUrl
    val imageRequest = remember(posterUrl) {
        if (posterUrl.isNullOrBlank()) null
        else ImageRequest.Builder(context)
            .data(posterUrl)
            .size(340, 510)
            .crossfade(true)
            .build()
    }

    val interactionSource = remember { MutableInteractionSource() }
    val isFocused by interactionSource.collectIsFocusedAsState()
    val isPressed by interactionSource.collectIsPressedAsState()
    val scale by animateFloatAsState(
        targetValue = when {
            isPressed -> 0.95f
            isFocused -> 1.05f
            else -> 1f
        },
        animationSpec = if (isPressed) AppleSprings.pressDown() else AppleSprings.momentum(),
        label = "poster_scale"
    )
    val posterShape = remember { RoundedCornerShape(18.dp) }

    Column(
        modifier = modifier
            .width(width)
            .then(if (scale != 1f) Modifier.scale(scale) else Modifier)
            .clickable(interactionSource = interactionSource, indication = null, onClick = onClick)
    ) {
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .aspectRatio(2f / 3f)
                .clip(posterShape)
                .background(GemioColors.SurfaceGrouped)
                .border(
                    width = if (isFocused) 2.5.dp else 0.5.dp,
                    color = if (isFocused) Color.White else GemioColors.SubtleBorder,
                    shape = posterShape
                )
        ) {
            if (imageRequest != null) {
                AsyncImage(
                    model = imageRequest,
                    contentDescription = item.title,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier.fillMaxSize()
                )
            }
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(PosterBottomScrim)
            )
            if (item.voteAverage > 0.0) {
                Row(
                    modifier = Modifier
                        .align(Alignment.TopEnd)
                        .padding(7.dp)
                        .clip(CircleShape)
                        .background(Color(0xA6000000))
                        .padding(horizontal = 7.dp, vertical = 3.dp),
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
                        fontWeight = FontWeight.SemiBold
                    )
                }
            }
        }
        Spacer(Modifier.height(7.dp))
        Text(
            text = item.title,
            color = GemioColors.TextPrimary,
            fontSize = 13.sp,
            fontWeight = FontWeight.SemiBold,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis
        )
        val meta = listOfNotNull(item.mediaType.labelFr, item.releaseYear).joinToString(" · ")
        if (meta.isNotBlank()) {
            Text(
                text = meta,
                color = GemioColors.TextMuted,
                fontSize = 11.sp,
                maxLines = 1
            )
        }
    }
}

@Composable
fun ContinueWatchingCard(
    entry: WatchProgressEntity,
    onClick: () -> Unit,
    modifier: Modifier = Modifier
) {
    val context = LocalContext.current
    val progress = if (entry.durationMs > 0L) {
        (entry.positionMs.toFloat() / entry.durationMs.toFloat()).coerceIn(0f, 1f)
    } else 0f
    val imageUrl = entry.backdropPath?.let { "https://image.tmdb.org/t/p/w780$it" }
        ?: entry.posterPath?.let { "https://image.tmdb.org/t/p/w500$it" }
    val imageRequest = remember(imageUrl) {
        if (imageUrl.isNullOrBlank()) null
        else ImageRequest.Builder(context).data(imageUrl).size(560, 315).crossfade(true).build()
    }

    val interactionSource = remember { MutableInteractionSource() }
    val isFocused by interactionSource.collectIsFocusedAsState()
    val isPressed by interactionSource.collectIsPressedAsState()
    val scale by animateFloatAsState(
        targetValue = when {
            isPressed -> 0.96f
            isFocused -> 1.04f
            else -> 1f
        },
        animationSpec = if (isPressed) AppleSprings.pressDown() else AppleSprings.momentum(),
        label = "continue_scale"
    )
    val thumbShape = remember { RoundedCornerShape(18.dp) }

    Column(
        modifier = modifier
            .width(248.dp)
            .then(if (scale != 1f) Modifier.scale(scale) else Modifier)
            .clickable(interactionSource = interactionSource, indication = null, onClick = onClick)
    ) {
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .height(138.dp)
                .clip(thumbShape)
                .background(GemioColors.SurfaceGrouped)
                .border(
                    width = if (isFocused) 2.5.dp else 0.5.dp,
                    color = if (isFocused) Color.White else GemioColors.SubtleBorder,
                    shape = thumbShape
                )
        ) {
            if (imageRequest != null) {
                AsyncImage(
                    model = imageRequest,
                    contentDescription = entry.title,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier.fillMaxSize()
                )
            }
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(ContinueScrim)
            )
            // Capsule Clear Liquid Glass sur média
            Box(
                modifier = Modifier
                    .align(Alignment.Center)
                    .size(44.dp)
                    .clip(CircleShape)
                    .background(GemioColors.GlassClear)
                    .border(BorderStroke(0.75.dp, Color(0x66FFFFFF)), CircleShape),
                contentAlignment = Alignment.Center
            ) {
                Icon(
                    Icons.Rounded.PlayArrow,
                    contentDescription = "Reprendre",
                    tint = Color.White,
                    modifier = Modifier.size(26.dp)
                )
            }
            LinearProgressIndicator(
                progress = { progress },
                color = Color.White,
                trackColor = Color(0x44FFFFFF),
                modifier = Modifier
                    .align(Alignment.BottomCenter)
                    .fillMaxWidth()
                    .padding(horizontal = 10.dp, vertical = 8.dp)
                    .height(3.5.dp)
                    .clip(CircleShape)
            )
        }
        Spacer(Modifier.height(7.dp))
        Text(
            text = entry.title,
            color = GemioColors.TextPrimary,
            fontWeight = FontWeight.SemiBold,
            fontSize = 14.sp,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis
        )
        val sub = entry.subtitle ?: if (entry.season != null && entry.episode != null) {
            "S%02dE%02d · %d%%".format(entry.season, entry.episode, (progress * 100).toInt())
        } else {
            "%d%% visionné".format((progress * 100).toInt())
        }
        Text(
            text = sub,
            color = GemioColors.TextSecondary,
            fontSize = 12.sp,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis
        )
    }
}

/**
 * Carte Source (Couche Contenu Apple HIG) :
 * - Surface sombre nette (#141418) sans surcharge néon
 * - Hiérarchie claire : Spec technique (4K · DV · 22 Go) + 1 pill statut sémantique
 * - Lignes SÉPARÉES et lisibles : Bande son (Audio + drapeau) et Sous-titres (drapeau)
 * - Actions de hauteur égale (>= 44dp) : Lire + Télécharger (STRICTEMENT Torrentio uniquement)
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun StreamSourceCard(
    source: StreamSource,
    isResolving: Boolean,
    onPlay: () -> Unit,
    modifier: Modifier = Modifier,
    onDownloadOffline: (() -> Unit)? = null
) {
    val isTopPick = source.isRecommendedForNetwork
    val borderCol = when {
        isTopPick -> Color(0x55FFFFFF)
        source.provider.isPrivateTracker && !source.isCachedOnTorBox -> GemioColors.AmberWarn.copy(alpha = 0.35f)
        else -> GemioColors.SubtleBorder
    }

    val techSummary = remember(source.id) {
        listOfNotNull(
            source.resolutionLabel,
            source.hdrTag,
            source.videoCodec,
            source.sourceReleaseType,
            source.formattedSize.takeIf { it.isNotBlank() }
        ).joinToString(" · ")
    }

    ContentSurfaceCard(
        onClick = { if (!isResolving) onPlay() },
        borderColor = borderCol,
        containerColor = if (isTopPick) GemioColors.SurfaceElevated else GemioColors.SurfaceGrouped,
        modifier = modifier.fillMaxWidth(),
        contentPadding = PaddingValues(15.dp),
        shape = RoundedCornerShape(18.dp)
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(9.dp)) {
            // Ligne 1 : Résumé technique net + provenance
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = techSummary,
                    color = Color.White,
                    fontSize = 15.sp,
                    fontWeight = FontWeight.Bold,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f).padding(end = 8.dp)
                )
                Text(
                    text = source.providerBadge,
                    color = if (source.provider.isPrivateTracker) GemioColors.AmberWarn else GemioColors.TextMuted,
                    fontSize = 12.sp,
                    fontWeight = FontWeight.SemiBold
                )
            }

            // Ligne 2 : Pills sémantiques sobres (sans emojis)
            FlowRow(
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                if (isTopPick) {
                    LiquidGlassBadge("Recommandé", GemioColors.CyanGlow)
                }
                if (source.isCachedOnTorBox) {
                    LiquidGlassBadge(
                        text = if (source.provider.isPrivateTracker) "En cache TorBox (0 ratio)" else "En cache TorBox",
                        color = GemioColors.EmeraldCache
                    )
                } else if (source.provider.isPrivateTracker) {
                    LiquidGlassBadge("Privé · Non caché (ratio)", GemioColors.AmberWarn)
                }
            }

            // Lignes 3 & 4 : Bande son et Sous-titres strictement séparés (icônes vectorielles + drapeaux uniquement)
            Column(verticalArrangement = Arrangement.spacedBy(5.dp)) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    Icon(
                        Icons.Rounded.Audiotrack,
                        contentDescription = null,
                        tint = GemioColors.TextSecondary,
                        modifier = Modifier.size(15.dp)
                    )
                    Text(
                        text = "Bande son : ${source.audio.formatted()}",
                        color = GemioColors.TextPrimary,
                        fontSize = 14.sp,
                        fontWeight = FontWeight.Medium
                    )
                }
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    Icon(
                        Icons.Rounded.Subtitles,
                        contentDescription = null,
                        tint = GemioColors.TextMuted,
                        modifier = Modifier.size(15.dp)
                    )
                    Text(
                        text = "Sous-titres : ${source.subtitles.formatted()}",
                        color = GemioColors.TextSecondary,
                        fontSize = 13.sp
                    )
                }
            }

            // Nom du fichier / release
            Text(
                text = source.fileName ?: source.rawTitle.lineSequence().firstOrNull().orEmpty(),
                color = GemioColors.TextMuted,
                fontSize = 11.sp,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis
            )

            // Actions (hauteur égale >= 44dp, 1 seul style proéminent sur la recommandée)
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                LiquidGlassButton(
                    onClick = onPlay,
                    primary = isTopPick,
                    enabled = !isResolving,
                    accentColor = Color.White,
                    contentPadding = PaddingValues(horizontal = 16.dp, vertical = 10.dp),
                    modifier = Modifier.weight(1f)
                ) {
                    Icon(
                        Icons.Rounded.PlayArrow,
                        contentDescription = null,
                        tint = if (isTopPick) Color.Black else Color.White,
                        modifier = Modifier.size(19.dp)
                    )
                    Text(
                        text = if (isResolving) "Préparation TorBox…" else "Lire",
                        color = if (isTopPick) Color.Black else Color.White,
                        fontWeight = FontWeight.SemiBold,
                        fontSize = 14.sp
                    )
                }

                // Téléchargement hors-ligne STRICTEMENT réservé aux sources Torrentio (TorBox)
                if (source.canDownloadOffline && onDownloadOffline != null) {
                    LiquidGlassButton(
                        onClick = onDownloadOffline,
                        enabled = !isResolving,
                        contentPadding = PaddingValues(horizontal = 14.dp, vertical = 10.dp)
                    ) {
                        Icon(
                            Icons.Rounded.Download,
                            contentDescription = "Télécharger hors-ligne",
                            tint = Color.White,
                            modifier = Modifier.size(18.dp)
                        )
                        Text(
                            text = "Télécharger",
                            color = Color.White,
                            fontSize = 13.sp,
                            fontWeight = FontWeight.Medium
                        )
                    }
                }
            }
        }
    }
}

@Composable
fun PrivateTrackerConfirmDialog(
    source: StreamSource,
    onConfirm: () -> Unit,
    onDismiss: () -> Unit
) {
    FluidGlassSheet(onDismiss = onDismiss) {
        Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
            Row(
                horizontalArrangement = Arrangement.spacedBy(10.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Icon(Icons.Rounded.Warning, contentDescription = null, tint = GemioColors.AmberWarn)
                Text(
                    text = "Tracker privé · Protection Ratio",
                    fontWeight = FontWeight.Bold,
                    fontSize = 18.sp,
                    color = GemioColors.TextPrimary
                )
            }
            Text(
                text = "Cette source provient de ${source.providerBadge} et n'est pas encore en cache sur TorBox. " +
                    "Gemio l'enverra à TorBox avec le mode seed forcé (seed=2) pour préserver votre ratio, " +
                    "mais cela comptera dans votre téléchargement sur le tracker.",
                fontSize = 14.sp,
                lineHeight = 20.sp,
                color = GemioColors.TextSecondary
            )
            Text(
                text = source.fileName ?: source.rawTitle,
                fontSize = 12.sp,
                color = GemioColors.TextPrimary,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis
            )
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                LiquidGlassButton(onClick = onDismiss, modifier = Modifier.weight(1f)) {
                    Text("Annuler", color = Color.White, fontWeight = FontWeight.Medium)
                }
                LiquidGlassButton(
                    onClick = onConfirm,
                    primary = true,
                    accentColor = GemioColors.AmberWarn,
                    modifier = Modifier.weight(1f)
                ) {
                    Text("Continuer (seed=2)", color = Color.Black, fontWeight = FontWeight.Bold)
                }
            }
            Spacer(Modifier.height(6.dp))
        }
    }
}
