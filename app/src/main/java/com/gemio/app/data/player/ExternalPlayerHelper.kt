package com.gemio.app.data.player

import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.content.FileProvider
import androidx.core.net.toUri
import com.gemio.app.domain.model.ExternalPlayerInfo
import java.io.File

/**
 * Détecte les lecteurs vidéo tiers installés, propose des recommandations fiables
 * ("Ça ne marche pas ? Essayer une autre application") et lance le flux avec titre + reprise.
 */
object ExternalPlayerHelper {

    private data class RecommendedSpec(
        val packageName: String,
        val displayName: String,
        val tagline: String
    )

    private val recommendedPlayers = listOf(
        RecommendedSpec(
            packageName = "org.videolan.vlc",
            displayName = "VLC for Android",
            tagline = "Lit pratiquement tous les formats (MKV, DTS, HDR, sous-titres ASS) — gratuit et open-source"
        ),
        RecommendedSpec(
            packageName = "org.courville.nova",
            displayName = "Nova Video Player",
            tagline = "Excellent sur Android TV (Freebox Pop), téléchargement de sous-titres intégré"
        ),
        RecommendedSpec(
            packageName = "com.brouken.player",
            displayName = "Just (Video) Player",
            tagline = "Très léger, basé sur ExoPlayer/FFmpeg, support Dolby Vision & HDR"
        ),
        RecommendedSpec(
            packageName = "live.mehiz.mpvkt",
            displayName = "mpvKt / MPV",
            tagline = "Idéal pour les animés (sous-titres ASS complexes) et gros Remux 4K"
        )
    )

    fun getInstalledAndRecommendedPlayers(context: Context): Pair<List<ExternalPlayerInfo>, List<ExternalPlayerInfo>> {
        val pm = context.packageManager
        val probeIntent = Intent(Intent.ACTION_VIEW).apply {
            setDataAndType("https://example.com/video.mkv".toUri(), "video/*")
        }

        val resolved = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            pm.queryIntentActivities(probeIntent, PackageManager.ResolveInfoFlags.of(PackageManager.MATCH_DEFAULT_ONLY.toLong()))
        } else {
            @Suppress("DEPRECATION")
            pm.queryIntentActivities(probeIntent, PackageManager.MATCH_DEFAULT_ONLY)
        }

        val installedMap = linkedMapOf<String, ExternalPlayerInfo>()
        for (ri in resolved) {
            val pkg = ri.activityInfo?.packageName ?: continue
            if (pkg == context.packageName) continue
            val label = ri.loadLabel(pm)?.toString().orEmpty().ifBlank { pkg }
            val rec = recommendedPlayers.firstOrNull { it.packageName == pkg }
            installedMap[pkg] = ExternalPlayerInfo(
                packageName = pkg,
                displayName = rec?.displayName ?: label,
                isInstalled = true,
                isRecommended = rec != null,
                tagline = rec?.tagline ?: "Lecteur installé sur cet appareil"
            )
        }

        // Vérification directe des packages recommandés (certains sur Android TV ne répondent pas à https://)
        for (spec in recommendedPlayers) {
            if (!installedMap.containsKey(spec.packageName) && isPackageInstalled(pm, spec.packageName)) {
                installedMap[spec.packageName] = ExternalPlayerInfo(
                    packageName = spec.packageName,
                    displayName = spec.displayName,
                    isInstalled = true,
                    isRecommended = true,
                    tagline = spec.tagline
                )
            }
        }

        val installed = installedMap.values.sortedWith(
            compareByDescending<ExternalPlayerInfo> { it.isRecommended }.thenBy { it.displayName }
        )

        val recommended = recommendedPlayers.map { spec ->
            ExternalPlayerInfo(
                packageName = spec.packageName,
                displayName = spec.displayName,
                isInstalled = installedMap.containsKey(spec.packageName),
                isRecommended = true,
                tagline = spec.tagline
            )
        }

        return installed to recommended
    }

    private fun isPackageInstalled(pm: PackageManager, packageName: String): Boolean {
        return runCatching {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                pm.getPackageInfo(packageName, PackageManager.PackageInfoFlags.of(0))
            } else {
                @Suppress("DEPRECATION")
                pm.getPackageInfo(packageName, 0)
            }
            true
        }.getOrDefault(false)
    }

    fun launchExternalPlayer(
        context: Context,
        streamUrlOrFilePath: String,
        title: String,
        packageName: String? = null,
        startPositionMs: Long = 0L
    ): Result<Unit> = runCatching {
        val isLocalFile = !streamUrlOrFilePath.startsWith("http://") && !streamUrlOrFilePath.startsWith("https://")
        val uri = if (isLocalFile) {
            FileProvider.getUriForFile(
                context,
                "${context.packageName}.fileprovider",
                File(streamUrlOrFilePath)
            )
        } else {
            streamUrlOrFilePath.toUri()
        }

        val intent = Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(uri, "video/*")
            putExtra("title", title)
            putExtra("android.intent.extra.TITLE", title)
            if (startPositionMs > 0L) {
                // Conventions VLC, MX Player, Nova, Just Player
                putExtra("position", startPositionMs.toInt())
                putExtra("from_start", false)
            }
            if (isLocalFile) {
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            if (!packageName.isNullOrBlank()) {
                setPackage(packageName)
            }
        }

        if (packageName.isNullOrBlank()) {
            val chooser = Intent.createChooser(intent, "Ouvrir la vidéo avec…").apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            context.startActivity(chooser)
        } else {
            context.startActivity(intent)
        }
    }

    fun openPlayStore(context: Context, packageName: String) {
        val marketIntent = Intent(Intent.ACTION_VIEW, "market://details?id=$packageName".toUri()).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        val webIntent = Intent(Intent.ACTION_VIEW, "https://play.google.com/store/apps/details?id=$packageName".toUri()).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        runCatching { context.startActivity(marketIntent) }
            .onFailure { runCatching { context.startActivity(webIntent) } }
    }
}
