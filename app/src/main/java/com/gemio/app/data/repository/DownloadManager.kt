package com.gemio.app.data.repository

import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.Environment
import androidx.core.app.NotificationCompat
import androidx.work.CoroutineWorker
import androidx.work.Data
import androidx.work.ExistingWorkPolicy
import androidx.work.ForegroundInfo
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import com.gemio.app.GemioApp
import com.gemio.app.core.database.DownloadDao
import com.gemio.app.core.database.DownloadEntity
import com.gemio.app.domain.model.ResolvedPlayback
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.withContext
import okhttp3.Request
import java.io.File
import java.io.FileOutputStream
import java.util.UUID

/**
 * Gestionnaire de téléchargements hors-ligne via WorkManager (via TorBox ou AllDebrid).
 */
class GemioDownloadManager(
    private val context: Context,
    private val downloadDao: DownloadDao
) {
    val downloadsFlow = downloadDao.observeAll()

    suspend fun enqueueTorrentioDownload(
        tmdbId: Int,
        posterPath: String?,
        playback: ResolvedPlayback
    ): Result<String> = runCatching {
        require(playback.source.canDownloadOffline) {
            "Téléchargement non disponible pour cette source."
        }

        val id = UUID.randomUUID().toString()
        val safeTitle = playback.title.replace(Regex("[^a-zA-Z0-9._ -]"), "_").take(50)
        val ext = playback.source.fileName?.substringAfterLast('.', "")
            ?.takeIf { it.length in 2..4 } ?: "mkv"
        val dir = File(context.getExternalFilesDir(Environment.DIRECTORY_MOVIES), "Gemio").apply { mkdirs() }
        val targetFile = File(dir, "${safeTitle}_${id.take(6)}.$ext")

        downloadDao.upsert(
            DownloadEntity(
                id = id,
                tmdbId = tmdbId,
                title = playback.title,
                subtitle = playback.subtitle,
                posterPath = posterPath,
                sourceName = "${playback.source.providerBadge} • ${playback.debridProvider.displayName}",
                qualityLabel = "${playback.source.resolutionLabel} • ${playback.source.audio.label}",
                localFilePath = targetFile.absolutePath,
                bytesDownloaded = 0L,
                totalBytes = playback.source.sizeBytes,
                status = "QUEUED"
            )
        )

        val input = Data.Builder()
            .putString(OfflineDownloadWorker.KEY_ID, id)
            .putString(OfflineDownloadWorker.KEY_URL, playback.streamUrl)
            .putString(OfflineDownloadWorker.KEY_FILE_PATH, targetFile.absolutePath)
            .build()

        val req = OneTimeWorkRequestBuilder<OfflineDownloadWorker>()
            .setInputData(input)
            .addTag("gemio_download_$id")
            .build()

        WorkManager.getInstance(context)
            .enqueueUniqueWork("download_$id", ExistingWorkPolicy.REPLACE, req)

        id
    }

    suspend fun deleteDownload(entity: DownloadEntity) {
        WorkManager.getInstance(context).cancelAllWorkByTag("gemio_download_${entity.id}")
        runCatching { File(entity.localFilePath).delete() }
        downloadDao.deleteById(entity.id)
    }
}

class OfflineDownloadWorker(
    appContext: Context,
    params: WorkerParameters
) : CoroutineWorker(appContext, params) {

    companion object {
        const val KEY_ID = "download_id"
        const val KEY_URL = "stream_url"
        const val KEY_FILE_PATH = "file_path"
        private const val CHANNEL_ID = "gemio_downloads"
    }

    private fun buildForegroundInfo(progressPercent: Int): ForegroundInfo {
        val nm = applicationContext.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && nm.getNotificationChannel(CHANNEL_ID) == null) {
            nm.createNotificationChannel(
                NotificationChannel(CHANNEL_ID, "Téléchargements", NotificationManager.IMPORTANCE_LOW)
            )
        }
        val notification = NotificationCompat.Builder(applicationContext, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.stat_sys_download)
            .setContentTitle("Téléchargement Gemio")
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setProgress(100, progressPercent.coerceIn(0, 100), progressPercent < 0)
            .build()
        val notifId = (inputData.getString(KEY_ID) ?: id.toString()).hashCode()
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            ForegroundInfo(notifId, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
        } else {
            ForegroundInfo(notifId, notification)
        }
    }

    override suspend fun getForegroundInfo(): ForegroundInfo = buildForegroundInfo(-1)

    override suspend fun doWork(): Result = withContext(Dispatchers.IO) {
        val id = inputData.getString(KEY_ID) ?: return@withContext Result.failure()
        val url = inputData.getString(KEY_URL) ?: return@withContext Result.failure()
        val path = inputData.getString(KEY_FILE_PATH) ?: return@withContext Result.failure()

        val container = (applicationContext as GemioApp).container
        val dao = container.database.downloadDao()
        val client = container.streamingOkHttpClient
        val outFile = File(path)

        try {
            runCatching { setForeground(buildForegroundInfo(-1)) }
            dao.updateProgress(id, 0L, 0L, "DOWNLOADING")
            val req = Request.Builder().url(url).get().build()
            client.newCall(req).execute().use { resp ->
                if (!resp.isSuccessful) {
                    dao.updateProgress(id, 0L, 0L, "FAILED", "HTTP ${resp.code}")
                    return@withContext Result.failure()
                }
                val body = resp.body ?: run {
                    dao.updateProgress(id, 0L, 0L, "FAILED", "Flux vide")
                    return@withContext Result.failure()
                }
                val total = body.contentLength().coerceAtLeast(0L)
                var downloaded = 0L
                var lastUpdate = 0L

                body.byteStream().use { input ->
                    FileOutputStream(outFile).use { output ->
                        val buffer = ByteArray(64 * 1024)
                        while (true) {
                            if (isStopped) {
                                outFile.delete()
                                dao.updateProgress(id, downloaded, total, "FAILED", "Annulé")
                                return@withContext Result.failure()
                            }
                            val read = input.read(buffer)
                            if (read == -1) break
                            output.write(buffer, 0, read)
                            downloaded += read
                            val now = System.currentTimeMillis()
                            if (now - lastUpdate > 650) {
                                lastUpdate = now
                                dao.updateProgress(id, downloaded, total, "DOWNLOADING")
                                val pct = if (total > 0L) ((downloaded * 100L) / total).toInt() else -1
                                runCatching { setForeground(buildForegroundInfo(pct)) }
                            }
                        }
                    }
                }
                dao.updateProgress(id, downloaded, total.coerceAtLeast(downloaded), "COMPLETED")
            }
            Result.success()
        } catch (e: Exception) {
            runCatching { outFile.delete() }
            withContext(NonCancellable) {
                dao.updateProgress(id, 0L, 0L, "FAILED", e.message ?: "Erreur réseau")
            }
            if (e is CancellationException) throw e
            Result.failure()
        }
    }
}
