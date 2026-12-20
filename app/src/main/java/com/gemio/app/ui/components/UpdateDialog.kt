package com.gemio.app.ui.components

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
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.Download
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import com.gemio.app.data.remote.AppUpdateInfo
import com.gemio.app.data.remote.AppUpdater
import com.gemio.app.ui.theme.GemioColors

@Composable
fun UpdateDialog(
    update: AppUpdateInfo,
    downloading: Boolean,
    progressPercent: Int?,
    errorMessage: String?,
    onInstall: () -> Unit,
    onLater: () -> Unit
) {
    val lines = remember(update.changelog) { AppUpdater.formatChangelogLines(update.changelog) }
    val primaryFocusRequester = remember { FocusRequester() }

    LaunchedEffect(Unit) {
        runCatching { primaryFocusRequester.requestFocus() }
    }

    Dialog(
        onDismissRequest = { if (!downloading) onLater() },
        properties = DialogProperties(
            dismissOnBackPress = !downloading,
            dismissOnClickOutside = !downloading,
            usePlatformDefaultWidth = false
        )
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth(0.9f)
                .padding(horizontal = 8.dp)
                .clip(RoundedCornerShape(24.dp))
                .background(Color(0xF5121216))
                .border(BorderStroke(1.dp, Color(0x28FFFFFF)), RoundedCornerShape(24.dp))
                .padding(20.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                Box(
                    modifier = Modifier
                        .size(42.dp)
                        .clip(RoundedCornerShape(14.dp))
                        .background(Color(0x2E0A84FF)),
                    contentAlignment = Alignment.Center
                ) {
                    Icon(
                        Icons.Rounded.AutoAwesome,
                        contentDescription = null,
                        tint = Color(0xFF64D2FF),
                        modifier = Modifier.size(22.dp)
                    )
                }
                Column {
                    Text(
                        text = "Mise à jour disponible",
                        color = Color.White,
                        fontSize = 17.sp,
                        fontWeight = FontWeight.Bold
                    )
                    Text(
                        text = "v${update.currentVersion} → v${update.latestVersion}",
                        color = Color(0xFF30D158),
                        fontSize = 13.sp,
                        fontWeight = FontWeight.SemiBold
                    )
                }
            }

            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(max = 210.dp)
                    .clip(RoundedCornerShape(16.dp))
                    .background(Color(0x66000000))
                    .border(BorderStroke(0.5.dp, Color(0x1EFFFFFF)), RoundedCornerShape(16.dp))
                    .verticalScroll(rememberScrollState())
                    .padding(14.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                Text(
                    text = "NOUVEAUTÉS DE CETTE VERSION",
                    color = GemioColors.TextMuted,
                    fontSize = 10.sp,
                    fontWeight = FontWeight.Bold,
                    letterSpacing = 0.8.sp
                )
                if (lines.isNotEmpty()) {
                    lines.forEach { line ->
                        val isBullet = line.startsWith("-") || line.startsWith("•")
                        Text(
                            text = line,
                            color = if (isBullet) Color(0xDDFFFFFF) else Color.White,
                            fontSize = 13.sp,
                            fontWeight = if (isBullet) FontWeight.Normal else FontWeight.SemiBold,
                            lineHeight = 18.sp
                        )
                    }
                } else {
                    Text(
                        text = "Améliorations de stabilité, performances et nouvelles fonctionnalités.",
                        color = Color(0xBBFFFFFF),
                        fontSize = 13.sp
                    )
                }
            }

            Text(
                text = "Vos clés API, Ma Liste et votre reprise de lecture sont automatiquement conservées.",
                color = GemioColors.TextMuted,
                fontSize = 11.sp
            )

            if (downloading) {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Text(
                            text = "Téléchargement de l’APK…",
                            color = Color.White,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Medium
                        )
                        Text(
                            text = if (progressPercent != null) "$progressPercent%" else "…",
                            color = Color(0xFF64D2FF),
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold
                        )
                    }
                    LinearProgressIndicator(
                        progress = { (progressPercent ?: 10) / 100f },
                        color = Color(0xFF0A84FF),
                        trackColor = Color(0x28FFFFFF),
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(6.dp)
                            .clip(CircleShape)
                    )
                }
            }

            if (!errorMessage.isNullOrBlank()) {
                Text(
                    text = errorMessage,
                    color = Color(0xFFFF6961),
                    fontSize = 12.sp,
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(12.dp))
                        .background(Color(0x22FF453A))
                        .padding(10.dp)
                )
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.End,
                verticalAlignment = Alignment.CenterVertically
            ) {
                UpdateActionPill(
                    label = "Plus tard",
                    primary = false,
                    enabled = !downloading,
                    onClick = onLater
                )
                Spacer(Modifier.width(10.dp))
                UpdateActionPill(
                    label = if (downloading) "Téléchargement…" else "Mettre à jour",
                    primary = true,
                    enabled = !downloading,
                    onClick = onInstall,
                    modifier = Modifier.focusRequester(primaryFocusRequester)
                )
            }
        }
    }
}

@Composable
private fun UpdateActionPill(
    label: String,
    primary: Boolean,
    enabled: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier
) {
    val interactionSource = remember { MutableInteractionSource() }
    val isFocused by interactionSource.collectIsFocusedAsState()
    val bg = when {
        !enabled -> Color(0x22FFFFFF)
        primary -> Color(0xFF0A84FF)
        else -> Color(0x1EFFFFFF)
    }
    val borderColor = if (isFocused) Color.White else Color.Transparent

    Row(
        modifier = modifier
            .clip(CircleShape)
            .background(bg)
            .border(BorderStroke(2.dp, borderColor), CircleShape)
            .clickable(
                enabled = enabled,
                interactionSource = interactionSource,
                indication = null,
                onClick = onClick
            )
            .padding(horizontal = 18.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(6.dp)
    ) {
        if (primary) {
            Icon(
                Icons.Rounded.Download,
                contentDescription = null,
                tint = Color.White,
                modifier = Modifier.size(16.dp)
            )
        }
        Text(
            text = label,
            color = if (enabled) Color.White else Color(0x66FFFFFF),
            fontSize = 13.sp,
            fontWeight = FontWeight.SemiBold
        )
    }
}
