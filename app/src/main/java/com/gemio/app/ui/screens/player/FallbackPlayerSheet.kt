package com.gemio.app.ui.screens.player

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.OpenInNew
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Shop
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.gemio.app.data.player.ExternalPlayerHelper
import com.gemio.app.ui.theme.ContentSurfaceCard
import com.gemio.app.ui.theme.FluidGlassSheet
import com.gemio.app.ui.theme.GemioColors
import com.gemio.app.ui.theme.LiquidGlassBadge
import com.gemio.app.ui.theme.LiquidGlassButton
import com.gemio.app.ui.theme.LiquidGlassOrb

/**
 * Feuille iOS 26 Liquid Glass interactive (glisser 1:1 vers le bas avec inertie pour fermer) :
 * "Ça ne marche pas ? Essayer une autre application"
 */
@Composable
fun FallbackPlayerDialog(
    streamUrl: String,
    title: String,
    startPositionMs: Long = 0L,
    onDismiss: () -> Unit,
    onUseInternalPlayer: (() -> Unit)? = null
) {
    val context = LocalContext.current
    val (installed, recommended) = remember {
        ExternalPlayerHelper.getInstalledAndRecommendedPlayers(context)
    }

    FluidGlassSheet(onDismiss = onDismiss) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState()),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = "Ça ne marche pas ?",
                        fontSize = 22.sp,
                        fontWeight = FontWeight.Bold,
                        letterSpacing = (-0.4).sp,
                        color = Color.White
                    )
                    Text(
                        text = "Essayez une autre application de lecture vidéo",
                        fontSize = 13.sp,
                        color = GemioColors.TextSecondary
                    )
                }
                LiquidGlassOrb(onClick = onDismiss, size = 38.dp) {
                    Icon(Icons.Rounded.Close, contentDescription = "Fermer", tint = Color.White)
                }
            }

            if (onUseInternalPlayer != null) {
                LiquidGlassButton(
                    onClick = {
                        onDismiss()
                        onUseInternalPlayer()
                    },
                    primary = true,
                    accentColor = Color.White,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Icon(Icons.Rounded.PlayArrow, contentDescription = null, tint = Color.Black)
                    Text(
                        "Lecteur intégré Gemio (Media3 + FFmpeg)",
                        color = Color.Black,
                        fontWeight = FontWeight.SemiBold
                    )
                }
            }

            if (installed.isNotEmpty()) {
                Text(
                    text = "APPLICATIONS INSTALLÉES",
                    fontSize = 11.sp,
                    fontWeight = FontWeight.SemiBold,
                    letterSpacing = 0.8.sp,
                    color = GemioColors.TextMuted
                )
                installed.forEach { player ->
                    ContentSurfaceCard(
                        onClick = {
                            ExternalPlayerHelper.launchExternalPlayer(
                                context = context,
                                streamUrlOrFilePath = streamUrl,
                                title = title,
                                packageName = player.packageName,
                                startPositionMs = startPositionMs
                            )
                            onDismiss()
                        },
                        contentPadding = PaddingValues(14.dp),
                        shape = RoundedCornerShape(18.dp),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Row(
                                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Text(
                                        text = player.displayName,
                                        fontWeight = FontWeight.SemiBold,
                                        color = Color.White,
                                        fontSize = 15.sp
                                    )
                                    if (player.isRecommended) {
                                        LiquidGlassBadge("Recommandé", GemioColors.EmeraldCache)
                                    }
                                }
                                if (player.tagline.isNotBlank()) {
                                    Text(
                                        text = player.tagline,
                                        fontSize = 12.sp,
                                        color = GemioColors.TextSecondary
                                    )
                                }
                            }
                            Icon(
                                Icons.AutoMirrored.Rounded.OpenInNew,
                                contentDescription = "Ouvrir",
                                tint = GemioColors.CyanGlow
                            )
                        }
                    }
                }
            }

            Spacer(Modifier.height(2.dp))
            Text(
                text = "NOUS RECOMMANDONS",
                fontSize = 11.sp,
                fontWeight = FontWeight.SemiBold,
                letterSpacing = 0.8.sp,
                color = GemioColors.TextMuted
            )

            recommended.forEach { rec ->
                ContentSurfaceCard(
                    onClick = {
                        if (rec.isInstalled) {
                            ExternalPlayerHelper.launchExternalPlayer(
                                context = context,
                                streamUrlOrFilePath = streamUrl,
                                title = title,
                                packageName = rec.packageName,
                                startPositionMs = startPositionMs
                            )
                        } else {
                            ExternalPlayerHelper.openPlayStore(context, rec.packageName)
                        }
                        onDismiss()
                    },
                    contentPadding = PaddingValues(14.dp),
                    shape = RoundedCornerShape(18.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Row(
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Text(
                                    text = rec.displayName,
                                    fontWeight = FontWeight.SemiBold,
                                    color = Color.White,
                                    fontSize = 15.sp
                                )
                                LiquidGlassBadge(
                                    text = if (rec.isInstalled) "Installé" else "Installer",
                                    color = if (rec.isInstalled) GemioColors.EmeraldCache else GemioColors.AmberWarn
                                )
                            }
                            Text(
                                text = rec.tagline,
                                fontSize = 12.sp,
                                color = GemioColors.TextSecondary
                            )
                        }
                        Icon(
                            imageVector = if (rec.isInstalled) Icons.AutoMirrored.Rounded.OpenInNew else Icons.Rounded.Shop,
                            contentDescription = null,
                            tint = if (rec.isInstalled) GemioColors.CyanGlow else GemioColors.AmberWarn
                        )
                    }
                }
            }

            LiquidGlassButton(
                onClick = {
                    ExternalPlayerHelper.launchExternalPlayer(
                        context = context,
                        streamUrlOrFilePath = streamUrl,
                        title = title,
                        packageName = null,
                        startPositionMs = startPositionMs
                    )
                    onDismiss()
                },
                modifier = Modifier.fillMaxWidth()
            ) {
                Icon(Icons.AutoMirrored.Rounded.OpenInNew, contentDescription = null, tint = Color.White)
                Text("Ouvrir le sélecteur Android", color = Color.White, fontWeight = FontWeight.Medium)
            }
            Spacer(Modifier.height(6.dp))
        }
    }
}
