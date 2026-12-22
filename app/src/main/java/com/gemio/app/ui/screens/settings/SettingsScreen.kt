package com.gemio.app.ui.screens.settings

import android.content.Context
import android.content.Intent
import android.widget.Toast
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsFocusedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowRight
import androidx.compose.material.icons.automirrored.rounded.OpenInNew
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.Delete
import androidx.compose.material.icons.rounded.Link
import androidx.compose.material.icons.rounded.Security
import androidx.compose.material.icons.rounded.Tune
import androidx.compose.material.icons.rounded.Visibility
import androidx.compose.material.icons.rounded.VisibilityOff
import androidx.compose.ui.draw.clip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.net.toUri
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.gemio.app.AppContainer
import com.gemio.app.data.player.ExternalPlayerHelper
import com.gemio.app.BuildConfig
import com.gemio.app.data.remote.AppUpdateInfo
import com.gemio.app.data.remote.AppUpdater
import com.gemio.app.domain.model.AppSettings
import com.gemio.app.domain.model.DebridProvider
import com.gemio.app.domain.model.ExternalPlayerInfo
import com.gemio.app.domain.model.PlayerMode
import com.gemio.app.domain.model.TraktDeviceCode
import com.gemio.app.ui.theme.ContentSurfaceCard
import com.gemio.app.ui.theme.GemioColors
import com.gemio.app.ui.theme.InsetDivider
import com.gemio.app.ui.theme.LiquidGlassBadge
import com.gemio.app.ui.theme.LiquidGlassButton
import com.gemio.app.ui.theme.LiquidGlassChip
import com.gemio.app.ui.theme.LiquidGlassTextField
import com.gemio.app.ui.theme.SettingsSectionOverline
import com.gemio.app.ui.theme.glassPaddingForTv
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/**
 * Écran Réglages conçu selon Apple HIG (Settings › Inset Grouped Lists) :
 * - Surfaces groupées propres (#141418) avec en-têtes discrets en petites capitales
 * - Séparateurs hairline 0.5dp et hiérarchie monochrome sobre
 * - Services : TorBox, AllDebrid, TMDB, Trakt Device Auth, Addons Stremio, lecteur & qualité.
 */
@Composable
fun SettingsScreen(
    container: AppContainer,
    isTv: Boolean,
    scrollToTopTrigger: Int = 0,
    onOpenTastePreferences: () -> Unit = {},
    onUpdateFound: ((AppUpdateInfo) -> Unit)? = null
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val listState = rememberLazyListState()
    var updateStatus by remember { mutableStateOf<String?>(null) }
    var checkingUpdate by remember { mutableStateOf(false) }

    LaunchedEffect(scrollToTopTrigger) {
        if (scrollToTopTrigger > 0 && (listState.firstVisibleItemIndex > 0 || listState.firstVisibleItemScrollOffset > 0)) {
            listState.animateScrollToItem(0)
        }
    }
    val settingsOrNull by container.settingsRepository.settingsFlow.collectAsStateWithLifecycle(initialValue = null)
    val settings = settingsOrNull ?: AppSettings()
    val addons by container.settingsRepository.addonsFlow.collectAsStateWithLifecycle(initialValue = emptyList())

    var torBoxKey by remember { mutableStateOf("") }
    var allDebridKey by remember { mutableStateOf("") }
    var tmdbKey by remember { mutableStateOf("") }
    var traktClientId by remember { mutableStateOf("") }
    var traktClientSecret by remember { mutableStateOf("") }
    var newAddonUrl by remember { mutableStateOf("") }

    var initialized by remember { mutableStateOf(false) }
    var showSecrets by remember { mutableStateOf(false) }

    var torBoxStatus by remember { mutableStateOf<String?>(null) }
    var allDebridStatus by remember { mutableStateOf<String?>(null) }
    var tmdbStatus by remember { mutableStateOf<String?>(null) }
    var addonStatus by remember { mutableStateOf<String?>(null) }
    var traktDeviceCode by remember { mutableStateOf<TraktDeviceCode?>(null) }
    var traktStatus by remember { mutableStateOf<String?>(null) }
    var traktPollingJob by remember { mutableStateOf<Job?>(null) }

    DisposableEffect(Unit) {
        onDispose { traktPollingJob?.cancel() }
    }

    var installedPlayers by remember { mutableStateOf<List<ExternalPlayerInfo>>(emptyList()) }

    LaunchedEffect(Unit) {
        installedPlayers = withContext(Dispatchers.IO) {
            ExternalPlayerHelper.getInstalledAndRecommendedPlayers(context).first
        }
    }

    LaunchedEffect(settingsOrNull) {
        val loaded = settingsOrNull ?: return@LaunchedEffect
        if (!initialized) {
            torBoxKey = loaded.torBoxApiKey
            allDebridKey = loaded.allDebridApiKey
            tmdbKey = loaded.tmdbApiKey
            traktClientId = loaded.traktClientId
            traktClientSecret = loaded.traktClientSecret
            initialized = true
        }
    }

    val secretTransform = if (showSecrets) VisualTransformation.None else PasswordVisualTransformation('•')
    val pad = glassPaddingForTv(isTv)

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(GemioColors.DeepVoid)
    ) {
        LazyColumn(
            state = listState,
            modifier = Modifier
                .fillMaxSize()
                .statusBarsPadding(),
            contentPadding = PaddingValues(
                start = pad,
                end = pad,
                top = if (isTv) 20.dp else 14.dp,
                bottom = if (isTv) 44.dp else 118.dp
            ),
            verticalArrangement = Arrangement.spacedBy(22.dp)
        ) {
            // En-tête Réglages
            item(key = "settings_header") {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Text(
                            text = "Réglages",
                            fontSize = 32.sp,
                            fontWeight = FontWeight.Bold,
                            letterSpacing = (-0.6).sp,
                            color = Color.White
                        )
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                            Icon(Icons.Rounded.Security, contentDescription = null, tint = GemioColors.EmeraldCache, modifier = Modifier.size(14.dp))
                            Text("Chiffrement local Android Keystore AES-256", color = GemioColors.TextSecondary, fontSize = 12.sp)
                        }
                    }
                    LiquidGlassButton(
                        onClick = { showSecrets = !showSecrets },
                        contentPadding = PaddingValues(10.dp)
                    ) {
                        Icon(
                            imageVector = if (showSecrets) Icons.Rounded.VisibilityOff else Icons.Rounded.Visibility,
                            contentDescription = "Afficher ou masquer les clés",
                            tint = Color.White,
                            modifier = Modifier.size(20.dp)
                        )
                    }
                }
            }

            // 0. Catalogue & Préférences (Goûts & Catégories)
            item(key = "section_taste_preferences") {
                val tasteInteraction = remember { MutableInteractionSource() }
                val tasteFocused by tasteInteraction.collectIsFocusedAsState()
                val cardShape = RoundedCornerShape(18.dp)
                Column {
                    SettingsSectionOverline("Catalogue & Personnalisation")
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(cardShape)
                            .background(if (tasteFocused) Color(0xFF1F1F28) else GemioColors.SurfaceGrouped)
                            .border(
                                BorderStroke(
                                    if (tasteFocused) 2.dp else 1.dp,
                                    if (tasteFocused) Color.White else Color(0x18FFFFFF)
                                ),
                                cardShape
                            )
                            .clickable(
                                interactionSource = tasteInteraction,
                                indication = null,
                                onClick = onOpenTastePreferences
                            )
                            .padding(horizontal = 16.dp, vertical = 14.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                        Box(
                            modifier = Modifier
                                .size(40.dp)
                                .clip(RoundedCornerShape(12.dp))
                                .background(GemioColors.NetflixRed.copy(alpha = 0.18f)),
                            contentAlignment = Alignment.Center
                        ) {
                            Icon(
                                imageVector = Icons.Rounded.Tune,
                                contentDescription = null,
                                tint = GemioColors.NetflixRedSoft,
                                modifier = Modifier.size(20.dp)
                            )
                        }
                        Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                            Text(
                                text = "Goûts & Catégories",
                                color = Color.White,
                                fontSize = 16.sp,
                                fontWeight = FontWeight.Bold
                            )
                            Text(
                                text = settings.tastePreferences.summaryText(),
                                color = GemioColors.TextSecondary,
                                fontSize = 12.5.sp
                            )
                        }
                        Icon(
                            imageVector = Icons.AutoMirrored.Rounded.KeyboardArrowRight,
                            contentDescription = "Ouvrir Goûts & Catégories",
                            tint = GemioColors.TextSecondary,
                            modifier = Modifier.size(22.dp)
                        )
                    }
                }
            }

            // 1. Débrideurs : TorBox & AllDebrid
            item(key = "section_debrid") {
                Column {
                    SettingsSectionOverline("Débrideurs · TorBox & AllDebrid (Option B souveraine)")
                    ContentSurfaceCard(shape = RoundedCornerShape(18.dp)) {
                        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                            Text("Débrideur prioritaire", color = Color.White, fontWeight = FontWeight.SemiBold, fontSize = 15.sp)
                            Text(
                                "Vous pouvez configurer TorBox, AllDebrid ou les deux simultanément. Si les deux sont actifs, Gemia privilégie le flux déjà en cache puis votre débrideur favori.",
                                color = GemioColors.TextSecondary,
                                fontSize = 13.sp
                            )
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                DebridProvider.entries.forEach { provider ->
                                    LiquidGlassChip(
                                        label = provider.displayName,
                                        selected = settings.preferredDebrid == provider,
                                        onClick = {
                                            scope.launch { container.settingsRepository.setPreferredDebrid(provider) }
                                        }
                                    )
                                }
                            }

                            InsetDivider()

                            // TorBox
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Text("Clé API TorBox", fontWeight = FontWeight.SemiBold, fontSize = 16.sp, color = Color.White)
                                if (settings.isTorBoxConfigured) LiquidGlassBadge("Sauvegardée", GemioColors.EmeraldCache)
                            }
                            Text(
                                "Communique uniquement avec api.torbox.app (jamais transmise à Torrentio).",
                                color = GemioColors.TextSecondary,
                                fontSize = 13.sp
                            )
                            LiquidGlassTextField(
                                value = torBoxKey,
                                onValueChange = { torBoxKey = it },
                                label = "Clé API TorBox",
                                placeholder = "Collez votre clé API TorBox",
                                visualTransformation = secretTransform,
                                modifier = Modifier.fillMaxWidth()
                            )
                            OpenSiteButton(
                                label = "Ouvrir torbox.app (clé API)",
                                url = "https://torbox.app/settings",
                                context = context
                            )
                            LiquidGlassButton(
                                onClick = {
                                    scope.launch {
                                        container.settingsRepository.saveTorBoxApiKey(torBoxKey)
                                        torBoxStatus = "Vérification en cours…"
                                        container.torBoxApi.getUserInfo(torBoxKey)
                                            .onSuccess { user ->
                                                torBoxStatus = "✓ Connecté : ${user.email} (Plan ${user.planName})"
                                            }
                                            .onFailure { err ->
                                                torBoxStatus = "Erreur : ${err.message}"
                                            }
                                    }
                                },
                                primary = true,
                                accentColor = Color.White,
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Text("Sauvegarder & Tester TorBox", color = Color.Black, fontWeight = FontWeight.SemiBold)
                            }
                            torBoxStatus?.let {
                                Text(
                                    it,
                                    color = if (it.startsWith("✓")) GemioColors.EmeraldCache else GemioColors.AmberWarn,
                                    fontSize = 13.sp
                                )
                            }

                            InsetDivider()

                            // AllDebrid
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Text("Clé API AllDebrid", fontWeight = FontWeight.SemiBold, fontSize = 16.sp, color = Color.White)
                                if (settings.isAllDebridConfigured) LiquidGlassBadge("Sauvegardée", GemioColors.EmeraldCache)
                            }
                            Text(
                                "Communique uniquement avec api.alldebrid.com (jamais transmise à Torrentio).",
                                color = GemioColors.TextSecondary,
                                fontSize = 13.sp
                            )
                            LiquidGlassTextField(
                                value = allDebridKey,
                                onValueChange = { allDebridKey = it },
                                label = "Clé API AllDebrid",
                                placeholder = "Collez votre clé API AllDebrid",
                                visualTransformation = secretTransform,
                                modifier = Modifier.fillMaxWidth()
                            )
                            OpenSiteButton(
                                label = "Ouvrir alldebrid.fr/apikeys (clé API)",
                                url = "https://alldebrid.fr/apikeys/",
                                context = context
                            )
                            LiquidGlassButton(
                                onClick = {
                                    scope.launch {
                                        container.settingsRepository.saveAllDebridApiKey(allDebridKey)
                                        allDebridStatus = "Vérification en cours…"
                                        container.allDebridApi.getUserInfo(allDebridKey)
                                            .onSuccess { user ->
                                                allDebridStatus = "✓ Connecté : ${user.username} (${user.planName})"
                                            }
                                            .onFailure { err ->
                                                allDebridStatus = "Erreur : ${err.message}"
                                            }
                                    }
                                },
                                primary = true,
                                accentColor = Color.White,
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Text("Sauvegarder & Tester AllDebrid", color = Color.Black, fontWeight = FontWeight.SemiBold)
                            }
                            allDebridStatus?.let {
                                Text(
                                    it,
                                    color = if (it.startsWith("✓")) GemioColors.EmeraldCache else GemioColors.AmberWarn,
                                    fontSize = 13.sp
                                )
                            }
                        }
                    }
                }
            }

            // 2. TMDB
            item(key = "section_tmdb") {
                Column {
                    SettingsSectionOverline("Catalogue & Métadonnées")
                    ContentSurfaceCard(shape = RoundedCornerShape(18.dp)) {
                        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Text("Clé API TMDB", fontWeight = FontWeight.SemiBold, fontSize = 16.sp, color = Color.White)
                                if (settings.isTmdbConfigured) LiquidGlassBadge("Sauvegardée", GemioColors.EmeraldCache)
                            }
                            Text(
                                "Accepte votre clé API v3 ou votre jeton d'accès en lecture v4.",
                                color = GemioColors.TextSecondary,
                                fontSize = 13.sp
                            )
                            LiquidGlassTextField(
                                value = tmdbKey,
                                onValueChange = { tmdbKey = it },
                                label = "Clé API TMDB (v3 ou Bearer v4)",
                                visualTransformation = secretTransform,
                                modifier = Modifier.fillMaxWidth()
                            )
                            OpenSiteButton(
                                label = "Ouvrir themoviedb.org (clé API)",
                                url = "https://www.themoviedb.org/settings/api",
                                context = context
                            )
                            LiquidGlassButton(
                                onClick = {
                                    scope.launch {
                                        container.settingsRepository.saveTmdbApiKey(tmdbKey)
                                        tmdbStatus = "Vérification…"
                                        container.tmdbApi.testConnection(tmdbKey)
                                            .onSuccess { tmdbStatus = it }
                                            .onFailure { tmdbStatus = "Erreur : ${it.message}" }
                                    }
                                },
                                primary = true,
                                accentColor = Color.White,
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Text("Sauvegarder & Tester TMDB", color = Color.Black, fontWeight = FontWeight.SemiBold)
                            }
                            tmdbStatus?.let {
                                Text(
                                    it,
                                    color = if (it.contains("✓")) GemioColors.EmeraldCache else GemioColors.RoseDanger,
                                    fontSize = 13.sp
                                )
                            }
                        }
                    }
                }
            }

            // 3. Trakt
            item(key = "section_trakt") {
                Column {
                    SettingsSectionOverline("Synchronisation Trakt · Optionnel")
                    ContentSurfaceCard(shape = RoundedCornerShape(18.dp)) {
                        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Text("Compte Trakt", fontWeight = FontWeight.SemiBold, fontSize = 16.sp, color = Color.White)
                                if (settings.isTraktConnected) {
                                    LiquidGlassBadge("Connecté (${settings.traktUsername.ifBlank { "Trakt" }})", GemioColors.EmeraldCache)
                                }
                            }
                            Text(
                                "Scrobbling automatique de vos lectures. Connexion par code d'activation (pratique aussi sur Freebox Pop).",
                                color = GemioColors.TextSecondary,
                                fontSize = 13.sp
                            )
                            if (settings.isTraktConnected) {
                                LiquidGlassButton(
                                    onClick = {
                                        traktPollingJob?.cancel()
                                        scope.launch {
                                            container.settingsRepository.disconnectTrakt()
                                            traktStatus = "Déconnecté de Trakt"
                                        }
                                    },
                                    modifier = Modifier.fillMaxWidth()
                                ) {
                                    Text("Déconnecter Trakt", color = GemioColors.RoseDanger, fontWeight = FontWeight.SemiBold)
                                }
                            } else {
                                LiquidGlassTextField(
                                    value = traktClientId,
                                    onValueChange = { traktClientId = it },
                                    label = "Trakt Client ID",
                                    visualTransformation = secretTransform,
                                    modifier = Modifier.fillMaxWidth()
                                )
                                LiquidGlassTextField(
                                    value = traktClientSecret,
                                    onValueChange = { traktClientSecret = it },
                                    label = "Trakt Client Secret",
                                    visualTransformation = secretTransform,
                                    modifier = Modifier.fillMaxWidth()
                                )
                                OpenSiteButton(
                                    label = "Ouvrir trakt.tv (applications API)",
                                    url = "https://trakt.tv/oauth/applications",
                                    context = context
                                )
                                LiquidGlassButton(
                                    onClick = {
                                        traktPollingJob?.cancel()
                                        traktPollingJob = scope.launch {
                                            val cleanId = traktClientId.trim()
                                            val cleanSecret = traktClientSecret.trim()
                                            traktClientId = cleanId
                                            traktClientSecret = cleanSecret
                                            container.settingsRepository.saveTraktClientConfig(cleanId, cleanSecret)
                                            traktStatus = "Génération du code…"
                                            container.traktApi.requestDeviceCode(cleanId)
                                                .onSuccess { code ->
                                                    traktDeviceCode = code
                                                    traktStatus = "Ouvrez ${code.verificationUrl} et saisissez : ${code.userCode}"
                                                    val stepSec = code.interval.coerceAtLeast(5)
                                                    val maxTries = (code.expiresIn / stepSec).coerceIn(1, 120)
                                                    for (attempt in 0 until maxTries) {
                                                        delay(stepSec * 1000L)
                                                        val poll = container.traktApi.pollDeviceToken(
                                                            cleanId,
                                                            cleanSecret,
                                                            code.deviceCode
                                                        )
                                                        val token = poll.getOrNull()
                                                        if (token != null) {
                                                            val username = container.traktApi.getUsername(cleanId, token.accessToken).orEmpty()
                                                            container.settingsRepository.saveTraktTokens(
                                                                accessToken = token.accessToken,
                                                                refreshToken = token.refreshToken,
                                                                expiresAt = (token.createdAt + token.expiresIn) * 1000L,
                                                                username = username
                                                            )
                                                            traktDeviceCode = null
                                                            traktStatus = "✓ Connecté à Trakt ($username)"
                                                            return@launch
                                                        } else if (poll.isFailure) {
                                                            traktStatus = "Erreur : ${poll.exceptionOrNull()?.message}"
                                                            traktDeviceCode = null
                                                            return@launch
                                                        }
                                                    }
                                                    traktDeviceCode = null
                                                    traktStatus = "Code expiré, veuillez recommencer."
                                                }
                                                .onFailure { traktStatus = "Erreur : ${it.message}" }
                                        }
                                    },
                                    modifier = Modifier.fillMaxWidth()
                                ) {
                                    Icon(Icons.Rounded.Link, contentDescription = null, tint = Color.White)
                                    Text("Connecter mon compte Trakt", color = Color.White, fontWeight = FontWeight.SemiBold)
                                }
                                traktDeviceCode?.let { dc ->
                                    ContentSurfaceCard(
                                        containerColor = GemioColors.SurfaceElevated,
                                        borderColor = GemioColors.AccentBlue,
                                        contentPadding = PaddingValues(14.dp)
                                    ) {
                                        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                            Text("Code : ${dc.userCode}", fontSize = 22.sp, fontWeight = FontWeight.Bold, color = Color.White)
                                            Text("Validez ce code sur ${dc.verificationUrl}", color = GemioColors.TextSecondary, fontSize = 13.sp)
                                            OpenSiteButton(
                                                label = "Ouvrir ${dc.verificationUrl}",
                                                url = dc.verificationUrl,
                                                context = context
                                            )
                                        }
                                    }
                                }
                            }
                            traktStatus?.let { Text(it, color = GemioColors.TextSecondary, fontSize = 13.sp) }
                        }
                    }
                }
            }

            // 4. Addons Stremio
            item(key = "section_addons") {
                Column {
                    SettingsSectionOverline("Addons Stremio · Torrentio & Personnalisés")
                    ContentSurfaceCard(shape = RoundedCornerShape(18.dp)) {
                        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                            Text(
                                "Torrentio est actif par défaut sans clé débrideur. Ajoutez librement d'autres addons (Comet, MediaFusion, Jackettio…) via leur URL manifest.json.",
                                color = GemioColors.TextSecondary,
                                fontSize = 13.sp
                            )

                            addons.forEachIndexed { idx, addon ->
                                if (idx > 0) InsetDivider()
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.SpaceBetween
                                ) {
                                    Column(modifier = Modifier.weight(1f).padding(end = 8.dp)) {
                                        Text(addon.name, color = Color.White, fontWeight = FontWeight.Medium, fontSize = 15.sp)
                                        Text(addon.baseUrl, color = GemioColors.TextMuted, fontSize = 12.sp)
                                    }
                                    Row(verticalAlignment = Alignment.CenterVertically) {
                                        Switch(
                                            checked = addon.enabled,
                                            onCheckedChange = { enabled ->
                                                scope.launch { container.settingsRepository.toggleAddon(addon.baseUrl, enabled) }
                                            },
                                            colors = SwitchDefaults.colors(checkedTrackColor = GemioColors.EmeraldCache)
                                        )
                                        if (!addon.isBuiltIn) {
                                            IconButton(onClick = {
                                                scope.launch { container.settingsRepository.removeCustomAddon(addon.baseUrl) }
                                            }) {
                                                Icon(Icons.Rounded.Delete, contentDescription = "Supprimer", tint = GemioColors.RoseDanger)
                                            }
                                        }
                                    }
                                }
                            }

                            InsetDivider()

                            LiquidGlassTextField(
                                value = newAddonUrl,
                                onValueChange = { newAddonUrl = it },
                                label = "URL d'un addon Stremio",
                                placeholder = "https://.../manifest.json",
                                modifier = Modifier.fillMaxWidth()
                            )
                            LiquidGlassButton(
                                onClick = {
                                    scope.launch {
                                        addonStatus = "Validation du manifest…"
                                        container.stremioAddonClient.fetchManifest(newAddonUrl)
                                            .onSuccess { entity ->
                                                container.settingsRepository.addAddon(entity)
                                                newAddonUrl = ""
                                                addonStatus = "✓ Addon ajouté : ${entity.name}"
                                            }
                                            .onFailure { addonStatus = "Erreur : ${it.message}" }
                                    }
                                },
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Icon(Icons.Rounded.Add, contentDescription = null, tint = Color.White)
                                Text("Ajouter l'addon Stremio", color = Color.White, fontWeight = FontWeight.SemiBold)
                            }
                            addonStatus?.let { Text(it, color = GemioColors.TextSecondary, fontSize = 13.sp) }
                        }
                    }
                }
            }

            // 5. Lecteur vidéo & Qualité
            item(key = "section_playback") {
                Column {
                    SettingsSectionOverline("Lecteur vidéo, Langues & Qualité")
                    ContentSurfaceCard(shape = RoundedCornerShape(18.dp)) {
                        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                            Text("Mode de lecture", color = Color.White, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)

                            PlayerMode.entries.forEach { mode ->
                                val selected = settings.playerMode == mode
                                ContentSurfaceCard(
                                    onClick = { scope.launch { container.settingsRepository.setPlayerMode(mode) } },
                                    containerColor = if (selected) GemioColors.SurfaceElevated else Color(0xFF0E0E12),
                                    borderColor = if (selected) Color.White else GemioColors.SubtleBorder,
                                    contentPadding = PaddingValues(13.dp),
                                    shape = RoundedCornerShape(14.dp),
                                    modifier = Modifier.fillMaxWidth()
                                ) {
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                        verticalAlignment = Alignment.CenterVertically
                                    ) {
                                        Column(modifier = Modifier.weight(1f).padding(end = 8.dp)) {
                                            Text(mode.label, color = Color.White, fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
                                            Text(mode.description, color = GemioColors.TextSecondary, fontSize = 12.sp)
                                        }
                                        if (selected) {
                                            Icon(Icons.Rounded.CheckCircle, contentDescription = null, tint = Color.White)
                                        }
                                    }
                                }
                            }

                            if (settings.playerMode == PlayerMode.EXTERNAL_FIXED) {
                                Text("Application tierce sélectionnée :", color = GemioColors.TextSecondary, fontSize = 13.sp)
                                if (installedPlayers.isEmpty()) {
                                    Text(
                                        "Aucun lecteur vidéo tiers détecté (nous recommandons VLC, Nova Video Player ou Just Player).",
                                        color = GemioColors.AmberWarn,
                                        fontSize = 13.sp
                                    )
                                } else {
                                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                        installedPlayers.take(5).forEach { p ->
                                            LiquidGlassChip(
                                                label = p.displayName,
                                                selected = settings.externalPlayerPackage == p.packageName,
                                                onClick = {
                                                    scope.launch {
                                                        container.settingsRepository.setExternalPlayerPackage(p.packageName)
                                                        Toast.makeText(context, "Lecteur défini : ${p.displayName}", Toast.LENGTH_SHORT).show()
                                                    }
                                                }
                                            )
                                        }
                                    }
                                }
                            }

                            InsetDivider()

                            SettingToggleRow(
                                title = "Qualité adaptée au débit internet",
                                subtitle = "Recommande le meilleur flux fluide selon Wi-Fi / 4G / 5G / Ethernet",
                                checked = settings.autoQualityByNetwork,
                                onCheckedChange = { v -> scope.launch { container.settingsRepository.setAutoQualityByNetwork(v) } }
                            )

                            InsetDivider()

                            SettingToggleRow(
                                title = "Exiger VF / VFF / VOSTFR / VOSTA minimum",
                                subtitle = "Priorité : VFF > MULTI > VF > VOSTFR > VOSTA",
                                checked = settings.requireFrOrEnSub,
                                onCheckedChange = { v -> scope.launch { container.settingsRepository.setRequireFrOrEnSub(v) } }
                            )

                            InsetDivider()

                            Text("Qualité minimale autorisée (vieux films / faible débit)", color = GemioColors.TextSecondary, fontSize = 13.sp)
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                listOf(480 to "480p (Défaut)", 720 to "720p", 1080 to "1080p").forEach { (res, label) ->
                                    LiquidGlassChip(
                                        label = label,
                                        selected = settings.minResolution == res,
                                        onClick = { scope.launch { container.settingsRepository.setMinResolution(res) } }
                                    )
                                }
                            }

                            InsetDivider()

                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween
                            ) {
                                Column(modifier = Modifier.weight(1f).padding(end = 12.dp)) {
                                    Text(
                                        "Mises à jour Gemio (v${BuildConfig.VERSION_NAME})",
                                        color = Color.White,
                                        fontWeight = FontWeight.Medium,
                                        fontSize = 15.sp
                                    )
                                    Text(
                                        updateStatus ?: "Vérification automatique au lancement",
                                        color = GemioColors.TextSecondary,
                                        fontSize = 12.sp
                                    )
                                }
                                LiquidGlassButton(
                                    onClick = {
                                        if (checkingUpdate) return@LiquidGlassButton
                                        checkingUpdate = true
                                        updateStatus = "Recherche en cours…"
                                        scope.launch {
                                            runCatching {
                                                AppUpdater.checkAndroidUpdate(
                                                    container.okHttpClient,
                                                    BuildConfig.VERSION_NAME
                                                )
                                            }.onSuccess { info ->
                                                checkingUpdate = false
                                                if (info != null) {
                                                    updateStatus = "v${info.latestVersion} disponible !"
                                                    onUpdateFound?.invoke(info)
                                                } else {
                                                    updateStatus = "Gemio est à jour ✓"
                                                }
                                            }.onFailure { err ->
                                                checkingUpdate = false
                                                updateStatus = err.message ?: "Vérification impossible"
                                            }
                                        }
                                    },
                                    contentPadding = PaddingValues(horizontal = 14.dp, vertical = 8.dp)
                                ) {
                                    Text(
                                        if (checkingUpdate) "…" else "Vérifier",
                                        color = Color.White,
                                        fontSize = 13.sp,
                                        fontWeight = FontWeight.SemiBold
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun SettingToggleRow(
    title: String,
    subtitle: String,
    checked: Boolean,
    onCheckedChange: (Boolean) -> Unit
) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween
    ) {
        Column(modifier = Modifier.weight(1f).padding(end = 12.dp)) {
            Text(title, color = Color.White, fontWeight = FontWeight.Medium, fontSize = 15.sp)
            Text(subtitle, color = GemioColors.TextSecondary, fontSize = 12.sp)
        }
        Switch(
            checked = checked,
            onCheckedChange = onCheckedChange,
            colors = SwitchDefaults.colors(checkedTrackColor = GemioColors.EmeraldCache)
        )
    }
}

@Composable
private fun OpenSiteButton(
    label: String,
    url: String,
    context: Context
) {
    LiquidGlassButton(
        onClick = {
            runCatching {
                val intent = Intent(Intent.ACTION_VIEW, url.toUri()).apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                context.startActivity(intent)
            }.onFailure {
                Toast.makeText(context, "Impossible d'ouvrir $url", Toast.LENGTH_SHORT).show()
            }
        },
        contentPadding = PaddingValues(horizontal = 14.dp, vertical = 10.dp),
        modifier = Modifier.fillMaxWidth()
    ) {
        Icon(
            imageVector = Icons.AutoMirrored.Rounded.OpenInNew,
            contentDescription = null,
            tint = GemioColors.TextSecondary,
            modifier = Modifier.size(16.dp)
        )
        Text(
            text = label,
            color = Color.White,
            fontSize = 13.sp,
            fontWeight = FontWeight.Medium
        )
    }
}
