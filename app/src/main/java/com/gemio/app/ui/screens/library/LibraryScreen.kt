package com.gemio.app.ui.screens.library

import android.widget.Toast
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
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
import androidx.compose.material.icons.rounded.Build
import androidx.compose.material.icons.rounded.Cloud
import androidx.compose.material.icons.rounded.Delete
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.gemio.app.AppContainer
import com.gemio.app.domain.model.DebridProvider
import com.gemio.app.domain.model.MediaItem
import com.gemio.app.domain.model.MediaType
import com.gemio.app.domain.model.TorBoxTorrent
import com.gemio.app.ui.components.ContinueWatchingCard
import com.gemio.app.ui.components.PosterCard
import com.gemio.app.ui.screens.player.FallbackPlayerDialog
import com.gemio.app.ui.screens.player.PlayerActivity
import com.gemio.app.ui.theme.ContentSurfaceCard
import com.gemio.app.ui.theme.GemioColors
import com.gemio.app.ui.theme.LiquidGlassBadge
import com.gemio.app.ui.theme.LiquidGlassButton
import com.gemio.app.ui.theme.LiquidGlassChip
import com.gemio.app.ui.theme.glassPaddingForTv
import kotlinx.coroutines.launch

@Composable
fun LibraryScreen(
    container: AppContainer,
    isTv: Boolean,
    scrollToTopTrigger: Int = 0,
    onOpenDetail: (Int, MediaType) -> Unit
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val settings by container.settingsRepository.settingsFlow.collectAsStateWithLifecycle(initialValue = null)
    val favorites by container.database.favoriteDao().observeAll().collectAsStateWithLifecycle(initialValue = emptyList())
    val history by container.database.watchProgressDao().observeRecent().collectAsStateWithLifecycle(initialValue = emptyList())
    val downloads by container.downloadManager.downloadsFlow.collectAsStateWithLifecycle(initialValue = emptyList())

    var selectedTab by remember { mutableIntStateOf(0) }
    var cloudTorrents by remember { mutableStateOf<List<TorBoxTorrent>>(emptyList()) }
    var loadingCloud by remember { mutableStateOf(false) }
    var cloudError by remember { mutableStateOf<String?>(null) }
    var fallbackItem by remember { mutableStateOf<Pair<String, String>?>(null) }
    var pendingDeleteTorrent by remember { mutableStateOf<TorBoxTorrent?>(null) }

    val favGridState = rememberLazyGridState()
    val historyListState = rememberLazyListState()
    val cloudListState = rememberLazyListState()
    val downloadsListState = rememberLazyListState()

    LaunchedEffect(scrollToTopTrigger) {
        if (scrollToTopTrigger > 0) {
            when (selectedTab) {
                0 -> if (favGridState.firstVisibleItemIndex > 0 || favGridState.firstVisibleItemScrollOffset > 0) favGridState.animateScrollToItem(0)
                1 -> if (historyListState.firstVisibleItemIndex > 0 || historyListState.firstVisibleItemScrollOffset > 0) historyListState.animateScrollToItem(0)
                2 -> if (cloudListState.firstVisibleItemIndex > 0 || cloudListState.firstVisibleItemScrollOffset > 0) cloudListState.animateScrollToItem(0)
                3 -> if (downloadsListState.firstVisibleItemIndex > 0 || downloadsListState.firstVisibleItemScrollOffset > 0) downloadsListState.animateScrollToItem(0)
            }
        }
    }

    val pad = glassPaddingForTv(isTv)

    fun refreshCloud() {
        val torBoxKey = settings?.torBoxApiKey.orEmpty()
        val allDebridKey = settings?.allDebridApiKey.orEmpty()
        if (torBoxKey.isBlank() && allDebridKey.isBlank()) {
            cloudError = "Ajoutez votre clé API TorBox ou AllDebrid dans Réglages."
            return
        }
        scope.launch {
            loadingCloud = true
            cloudError = null
            val combined = mutableListOf<TorBoxTorrent>()
            val errors = mutableListOf<String>()

            if (torBoxKey.isNotBlank()) {
                runCatching { container.torBoxApi.getMyTorrents(torBoxKey) }
                    .onSuccess { combined += it }
                    .onFailure { errors += (it.message ?: "Erreur TorBox") }
            }
            if (allDebridKey.isNotBlank()) {
                runCatching { container.allDebridApi.getMyMagnets(allDebridKey) }
                    .onSuccess { combined += it }
                    .onFailure { errors += (it.message ?: "Erreur AllDebrid") }
            }

            cloudTorrents = combined
            if (combined.isEmpty() && errors.isNotEmpty()) {
                cloudError = errors.joinToString(" · ")
            }
            loadingCloud = false
        }
    }

    LaunchedEffect(selectedTab, settings?.torBoxApiKey, settings?.allDebridApiKey) {
        if (selectedTab == 2 && settings?.hasAnyDebridConfigured == true) {
            refreshCloud()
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
                .padding(
                    start = pad,
                    end = pad,
                    top = if (isTv) 20.dp else 14.dp,
                    bottom = if (isTv) 16.dp else 102.dp
                ),
            verticalArrangement = Arrangement.spacedBy(16.dp)
        ) {
            Text(
                text = "Bibliothèque",
                fontSize = 32.sp,
                fontWeight = FontWeight.Bold,
                letterSpacing = (-0.6).sp,
                color = Color.White
            )

            LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                val tabs = listOf(
                    "Ma Liste (${favorites.size})",
                    "Historique (${history.size})",
                    "Cloud TorBox / AllDebrid",
                    "Hors-ligne (${downloads.size})"
                )
                items(tabs.indices.toList(), key = { it }) { idx ->
                    LiquidGlassChip(
                        label = tabs[idx],
                        selected = selectedTab == idx,
                        onClick = { selectedTab = idx }
                    )
                }
            }

            when (selectedTab) {
                0 -> {
                    if (favorites.isEmpty()) {
                        EmptyLibraryMessage("Votre liste est vide. Ajoutez des films, séries ou animés depuis leur fiche.")
                    } else {
                        LazyVerticalGrid(
                            state = favGridState,
                            columns = GridCells.Adaptive(minSize = if (isTv) 150.dp else 118.dp),
                            horizontalArrangement = Arrangement.spacedBy(14.dp),
                            verticalArrangement = Arrangement.spacedBy(18.dp),
                            modifier = Modifier.fillMaxSize()
                        ) {
                            items(favorites, key = { it.key }) { fav ->
                                val item = MediaItem(
                                    id = fav.tmdbId,
                                    mediaType = MediaType.fromKey(fav.mediaType),
                                    title = fav.title,
                                    posterPath = fav.posterPath,
                                    backdropPath = fav.backdropPath,
                                    releaseYear = fav.year,
                                    voteAverage = fav.rating
                                )
                                PosterCard(
                                    item = item,
                                    onClick = { onOpenDetail(item.id, item.mediaType) }
                                )
                            }
                        }
                    }
                }
                1 -> {
                    if (history.isEmpty()) {
                        EmptyLibraryMessage("Aucun visionnage enregistré pour le moment.")
                    } else {
                        LazyColumn(
                            state = historyListState,
                            verticalArrangement = Arrangement.spacedBy(16.dp),
                            modifier = Modifier.fillMaxSize()
                        ) {
                            items(history, key = { it.key }) { entry ->
                                ContinueWatchingCard(
                                    entry = entry,
                                    onClick = { onOpenDetail(entry.tmdbId, MediaType.fromKey(entry.mediaType)) },
                                    modifier = Modifier.fillMaxWidth()
                                )
                            }
                        }
                    }
                }
                2 -> {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Icon(Icons.Rounded.Cloud, contentDescription = null, tint = GemioColors.TextSecondary, modifier = Modifier.size(18.dp))
                            Text("Torrents & Magnets actifs (TorBox / AllDebrid)", color = Color.White, fontWeight = FontWeight.SemiBold, fontSize = 15.sp)
                        }
                        LiquidGlassButton(
                            onClick = { refreshCloud() },
                            contentPadding = PaddingValues(10.dp)
                        ) {
                            Icon(Icons.Rounded.Refresh, contentDescription = "Actualiser", tint = Color.White, modifier = Modifier.size(18.dp))
                        }
                    }

                    when {
                        loadingCloud -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                            CircularProgressIndicator(color = Color.White, strokeWidth = 2.5.dp)
                        }
                        cloudError != null -> EmptyLibraryMessage(cloudError.orEmpty())
                        cloudTorrents.isEmpty() -> EmptyLibraryMessage("Votre cloud TorBox / AllDebrid est actuellement vide.")
                        else -> LazyColumn(
                            state = cloudListState,
                            verticalArrangement = Arrangement.spacedBy(12.dp),
                            modifier = Modifier.fillMaxSize()
                        ) {
                            items(cloudTorrents, key = { "${it.debridProvider.name}:${it.id}" }) { torrent ->
                                ContentSurfaceCard(shape = RoundedCornerShape(18.dp)) {
                                    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                                        Text(
                                            text = torrent.name,
                                            color = Color.White,
                                            fontWeight = FontWeight.SemiBold,
                                            fontSize = 15.sp,
                                            maxLines = 2,
                                            overflow = TextOverflow.Ellipsis
                                        )
                                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                            LiquidGlassBadge(
                                                torrent.debridProvider.displayName,
                                                GemioColors.CyanGlow
                                            )
                                            LiquidGlassBadge(
                                                "${(torrent.progress * 100).toInt()}% · ${torrent.downloadState}",
                                                if (torrent.progress >= 0.99 || torrent.cached) GemioColors.EmeraldCache else GemioColors.AmberWarn
                                            )
                                            LiquidGlassBadge(
                                                "%.2f Go".format(torrent.sizeBytes / 1_073_741_824.0),
                                                GemioColors.TextSecondary
                                            )
                                        }
                                        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                                            if (torrent.files.isNotEmpty() || torrent.cached) {
                                                LiquidGlassButton(
                                                    onClick = {
                                                        scope.launch {
                                                            runCatching {
                                                                if (torrent.debridProvider == DebridProvider.ALLDEBRID) {
                                                                    val key = settings?.allDebridApiKey.orEmpty()
                                                                    val (_, _, url) = container.allDebridApi.resolveStreamUrlForMagnet(key, torrent.id)
                                                                    url
                                                                } else {
                                                                    val key = settings?.torBoxApiKey.orEmpty()
                                                                    val (_, _, url) = container.torBoxApi.resolveStreamUrlForTorrent(key, torrent.id)
                                                                    url
                                                                }
                                                            }.onSuccess { url ->
                                                                context.startActivity(
                                                                    PlayerActivity.createIntent(
                                                                        context = context,
                                                                        streamUrl = url,
                                                                        title = torrent.name
                                                                    )
                                                                )
                                                            }.onFailure { err ->
                                                                Toast.makeText(context, err.message ?: "Erreur lecture", Toast.LENGTH_LONG).show()
                                                            }
                                                        }
                                                    },
                                                    primary = true,
                                                    accentColor = Color.White,
                                                    contentPadding = PaddingValues(horizontal = 14.dp, vertical = 10.dp),
                                                    modifier = Modifier.weight(1f)
                                                ) {
                                                    Icon(Icons.Rounded.PlayArrow, contentDescription = null, tint = Color.Black, modifier = Modifier.size(19.dp))
                                                    Text("Lire", color = Color.Black, fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
                                                }
                                            }
                                            LiquidGlassButton(
                                                onClick = { pendingDeleteTorrent = torrent },
                                                contentPadding = PaddingValues(horizontal = 12.dp, vertical = 10.dp)
                                            ) {
                                                Icon(Icons.Rounded.Delete, contentDescription = "Supprimer", tint = GemioColors.RoseDanger, modifier = Modifier.size(19.dp))
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
                3 -> {
                    Text(
                        text = "Fichiers téléchargés hors-ligne via TorBox ou AllDebrid.",
                        color = GemioColors.TextMuted,
                        fontSize = 13.sp
                    )
                    if (downloads.isEmpty()) {
                        EmptyLibraryMessage("Aucun fichier téléchargé hors-ligne.")
                    } else {
                        LazyColumn(
                            state = downloadsListState,
                            verticalArrangement = Arrangement.spacedBy(12.dp),
                            modifier = Modifier.fillMaxSize()
                        ) {
                            items(downloads, key = { it.id }) { dl ->
                                val progress = if (dl.totalBytes > 0L) {
                                    (dl.bytesDownloaded.toFloat() / dl.totalBytes.toFloat()).coerceIn(0f, 1f)
                                } else 0f
                                ContentSurfaceCard(shape = RoundedCornerShape(18.dp)) {
                                    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                                        Text(dl.title, color = Color.White, fontWeight = FontWeight.SemiBold, fontSize = 15.sp)
                                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                            LiquidGlassBadge(dl.qualityLabel, GemioColors.TextSecondary)
                                            LiquidGlassBadge(
                                                dl.status,
                                                when (dl.status) {
                                                    "COMPLETED" -> GemioColors.EmeraldCache
                                                    "FAILED" -> GemioColors.RoseDanger
                                                    else -> GemioColors.AmberWarn
                                                }
                                            )
                                        }
                                        if (dl.status == "DOWNLOADING" || dl.status == "QUEUED") {
                                            LinearProgressIndicator(
                                                progress = { progress },
                                                color = Color.White,
                                                trackColor = Color(0x28FFFFFF),
                                                modifier = Modifier
                                                    .fillMaxWidth()
                                                    .height(4.dp)
                                                    .clip(CircleShape)
                                            )
                                        }
                                        if (!dl.errorMessage.isNullOrBlank()) {
                                            Text(dl.errorMessage, color = GemioColors.RoseDanger, fontSize = 12.sp)
                                        }
                                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                            if (dl.status == "COMPLETED") {
                                                LiquidGlassButton(
                                                    onClick = {
                                                        context.startActivity(
                                                            PlayerActivity.createIntent(
                                                                context = context,
                                                                streamUrl = "file://${dl.localFilePath}",
                                                                title = dl.title,
                                                                subtitle = dl.subtitle
                                                            )
                                                        )
                                                    },
                                                    primary = true,
                                                    accentColor = Color.White,
                                                    contentPadding = PaddingValues(horizontal = 14.dp, vertical = 10.dp),
                                                    modifier = Modifier.weight(1f)
                                                ) {
                                                    Icon(Icons.Rounded.PlayArrow, contentDescription = null, tint = Color.Black)
                                                    Text("Lire hors-ligne", color = Color.Black, fontWeight = FontWeight.SemiBold, fontSize = 13.sp)
                                                }
                                                LiquidGlassButton(
                                                    onClick = { fallbackItem = dl.localFilePath to dl.title },
                                                    contentPadding = PaddingValues(horizontal = 12.dp, vertical = 10.dp)
                                                ) {
                                                    Icon(Icons.Rounded.Build, contentDescription = "Autre lecteur", tint = GemioColors.AmberWarn, modifier = Modifier.size(18.dp))
                                                }
                                            }
                                            LiquidGlassButton(
                                                onClick = { scope.launch { container.downloadManager.deleteDownload(dl) } },
                                                contentPadding = PaddingValues(horizontal = 12.dp, vertical = 10.dp)
                                            ) {
                                                Icon(Icons.Rounded.Delete, contentDescription = "Supprimer", tint = GemioColors.RoseDanger, modifier = Modifier.size(18.dp))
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

        pendingDeleteTorrent?.let { target ->
            AlertDialog(
                onDismissRequest = { pendingDeleteTorrent = null },
                containerColor = GemioColors.SurfaceElevated,
                titleContentColor = Color.White,
                textContentColor = GemioColors.TextSecondary,
                title = {
                    Text(
                        text = "Supprimer du cloud ${target.debridProvider.displayName} ?",
                        fontWeight = FontWeight.Bold,
                        fontSize = 17.sp
                    )
                },
                text = {
                    Text(
                        text = "« ${target.name} » sera retiré de votre espace ${target.debridProvider.displayName}.",
                        fontSize = 14.sp
                    )
                },
                confirmButton = {
                    TextButton(
                        onClick = {
                            val toDelete = target
                            pendingDeleteTorrent = null
                            scope.launch {
                                if (toDelete.debridProvider == DebridProvider.ALLDEBRID) {
                                    container.allDebridApi.deleteMagnet(settings?.allDebridApiKey.orEmpty(), toDelete.id)
                                } else {
                                    container.torBoxApi.deleteTorrent(settings?.torBoxApiKey.orEmpty(), toDelete.id)
                                }
                                refreshCloud()
                            }
                        }
                    ) {
                        Text("Supprimer", color = GemioColors.RoseDanger, fontWeight = FontWeight.Bold)
                    }
                },
                dismissButton = {
                    TextButton(onClick = { pendingDeleteTorrent = null }) {
                        Text("Annuler", color = Color.White)
                    }
                }
            )
        }
    }

    fallbackItem?.let { (path, title) ->
        FallbackPlayerDialog(
            streamUrl = path,
            title = title,
            onDismiss = { fallbackItem = null }
        )
    }
}

@Composable
private fun EmptyLibraryMessage(text: String) {
    Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
        ContentSurfaceCard {
            Text(text, color = GemioColors.TextSecondary, fontSize = 14.sp)
        }
    }
}
