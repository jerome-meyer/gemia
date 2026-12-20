package com.gemio.app.data.remote

import android.content.Context
import android.content.Intent
import androidx.core.content.FileProvider
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient
import okhttp3.Request
import org.json.JSONArray
import java.io.File
import java.io.FileOutputStream

data class AppUpdateInfo(
    val currentVersion: String,
    val latestVersion: String,
    val releaseTitle: String,
    val changelog: String,
    val downloadUrl: String,
    val assetName: String
)

object AppUpdater {
    private const val RELEASES_API =
        "https://api.github.com/repos/jerome-meyer/gemia/releases?per_page=10"

    private val SEMVER_REGEX = Regex("""(\d+\.\d+\.\d+)""")

    fun extractSemver(raw: String?): String? {
        if (raw.isNullOrBlank()) return null
        return SEMVER_REGEX.find(raw)?.groupValues?.getOrNull(1)
    }

    fun compareSemver(a: String, b: String): Int {
        val pa = a.split('.').map { it.toIntOrNull() ?: 0 }
        val pb = b.split('.').map { it.toIntOrNull() ?: 0 }
        for (i in 0..2) {
            val diff = (pa.getOrElse(i) { 0 }) - (pb.getOrElse(i) { 0 })
            if (diff != 0) return diff
        }
        return 0
    }

    fun formatChangelogLines(body: String): List<String> =
        body.lineSequence()
            .map { it.trim() }
            .filter { it.isNotEmpty() && !it.startsWith("---") }
            .map { it.replace(Regex("^#{1,6}\\s+"), "").replace("**", "") }
            .take(24)
            .toList()

    suspend fun checkAndroidUpdate(
        httpClient: OkHttpClient,
        currentVersion: String
    ): AppUpdateInfo? = withContext(Dispatchers.IO) {
        val cleanCurrent = extractSemver(currentVersion) ?: "0.0.0"
        val request = Request.Builder()
            .url(RELEASES_API)
            .header("Accept", "application/vnd.github+json")
            .header("User-Agent", "Gemio-Android/$cleanCurrent")
            .build()

        httpClient.newCall(request).execute().use { resp ->
            if (!resp.isSuccessful) {
                throw IllegalStateException("GitHub API HTTP ${resp.code}")
            }
            val raw = resp.body?.string().orEmpty()
            val arr = JSONArray(raw)
            var best: AppUpdateInfo? = null

            for (i in 0 until arr.length()) {
                val rel = arr.optJSONObject(i) ?: continue
                if (rel.optBoolean("draft", false) || rel.optBoolean("prerelease", false)) continue
                val assets = rel.optJSONArray("assets") ?: continue

                var apkName: String? = null
                var apkUrl: String? = null
                for (j in 0 until assets.length()) {
                    val asset = assets.optJSONObject(j) ?: continue
                    val name = asset.optString("name", "")
                    val url = asset.optString("browser_download_url", "")
                    if (name.endsWith(".apk", ignoreCase = true) && url.startsWith("https://")) {
                        if (apkName == null || name.contains("gemio", ignoreCase = true)) {
                            apkName = name
                            apkUrl = url
                        }
                    }
                }
                if (apkName == null || apkUrl == null) continue

                val latestVersion =
                    extractSemver(apkName) ?: extractSemver(rel.optString("tag_name")) ?: continue
                if (compareSemver(latestVersion, cleanCurrent) > 0) {
                    if (best == null || compareSemver(latestVersion, best.latestVersion) > 0) {
                        best = AppUpdateInfo(
                            currentVersion = cleanCurrent,
                            latestVersion = latestVersion,
                            releaseTitle = rel.optString("name").ifBlank { "Gemio v$latestVersion" },
                            changelog = rel.optString("body").trim(),
                            downloadUrl = apkUrl,
                            assetName = apkName
                        )
                    }
                }
            }
            best
        }
    }

    suspend fun downloadAndInstallApk(
        context: Context,
        httpClient: OkHttpClient,
        update: AppUpdateInfo,
        onProgress: (Int) -> Unit
    ): Result<Unit> = runCatching {
        val apkFile = withContext(Dispatchers.IO) {
            val dir = File(context.cacheDir, "updates").apply { mkdirs() }
            val dest = File(dir, "gemio-update.apk")
            val req = Request.Builder()
                .url(update.downloadUrl)
                .header("User-Agent", "Gemio-Android/${update.currentVersion}")
                .build()

            httpClient.newCall(req).execute().use { resp ->
                if (!resp.isSuccessful) {
                    throw IllegalStateException("Téléchargement échoué (HTTP ${resp.code})")
                }
                val body = resp.body ?: throw IllegalStateException("Réponse vide")
                val total = body.contentLength()
                var received = 0L
                val buf = ByteArray(16 * 1024)
                var lastReported = -1

                body.byteStream().use { input ->
                    FileOutputStream(dest).use { output ->
                        while (true) {
                            val read = input.read(buf)
                            if (read <= 0) break
                            output.write(buf, 0, read)
                            received += read
                            if (total > 0L) {
                                val pct = ((received * 100L) / total).toInt().coerceIn(0, 100)
                                if (pct != lastReported) {
                                    lastReported = pct
                                    onProgress(pct)
                                }
                            }
                        }
                    }
                }
            }
            dest
        }

        withContext(Dispatchers.Main) {
            val uri = FileProvider.getUriForFile(
                context,
                "${context.packageName}.fileprovider",
                apkFile
            )
            val intent = Intent(Intent.ACTION_VIEW).apply {
                setDataAndType(uri, "application/vnd.android.package-archive")
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            context.startActivity(intent)
        }
    }
}
