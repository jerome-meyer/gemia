package com.gemio.app.data.repository

import android.content.Context
import android.os.Environment
import androidx.work.CoroutineWorker
import androidx.work.Data
import androidx.work.ExistingWorkPolicy
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import com.gemio.app.GemioApp
import com.gemio.app.core.database.DownloadDao
import com.gemio.app.core.database.DownloadEntity
import com.gemio.app.domain.model.ResolvedPlayback
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.Request
import java.io.File
import java.io.FileOutputStream
import java.util.UUID

/**
 * Gestionnaire de téléchargements hors-ligne via WorkManager.
 * RÈGLE DE SÉCURITÉ RATIO : autorisé UNIQUEMENT pour les sources provenant de Torrentio (TorBox public),
 * strictement interdit pour les trackers privés (c411.org et tr4ker.net).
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
            "Téléchargement bloqué : réservé exclusivement aux sources Torrentio (TorBox) pour préserver votre ratio sur les trackers privés."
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
                sourceName = "Torrentio • TorBox",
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
    }

    override suspend fun doWork(): Result = withContext(Dispatchers.IO) {
        val id = inputData.getString(KEY_ID) ?: return@withContext Result.failure()
        val url = inputData.getString(KEY_URL) ?: return@withContext Result.failure()
        val path = inputData.getString(KEY_FILE_PATH) ?: return@withContext Result.failure()

        val container = (applicationContext as GemioApp).container
        val dao = container.database.downloadDao()
        val client = container.streamingOkHttpClient

        try {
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
                val outFile = File(path)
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
                            }
                        }
                    }
                }
                dao.updateProgress(id, downloaded, total.coerceAtLeast(downloaded), "COMPLETED")
            }
            Result.success()
        } catch (e: Exception) {
            dao.updateProgress(id, 0L, 0L, "FAILED", e.message ?: "Erreur réseau")
            Result.failure()
        }
    }
}
