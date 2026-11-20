package com.gemio.app.core.database

import androidx.room.Entity
import androidx.room.Index
import androidx.room.PrimaryKey

@Entity(
    tableName = "watch_progress",
    indices = [Index(value = ["updatedAt"])]
)
data class WatchProgressEntity(
    @PrimaryKey val key: String, // ex: "movie:550" ou "tv:1396:1:2"
    val tmdbId: Int,
    val imdbId: String?,
    val mediaType: String, // MOVIE, TV, ANIME
    val title: String,
    val subtitle: String?,
    val posterPath: String?,
    val backdropPath: String?,
    val season: Int? = null,
    val episode: Int? = null,
    val positionMs: Long = 0L,
    val durationMs: Long = 0L,
    val lastInfoHash: String? = null,
    val lastFileId: Int? = null,
    val lastSourceProvider: String? = null,
    val updatedAt: Long = System.currentTimeMillis()
)

@Entity(
    tableName = "favorites",
    indices = [Index(value = ["addedAt"])]
)
data class FavoriteEntity(
    @PrimaryKey val key: String, // "movie:550" ou "tv:1396"
    val tmdbId: Int,
    val mediaType: String,
    val title: String,
    val posterPath: String?,
    val backdropPath: String?,
    val year: String?,
    val rating: Double,
    val addedAt: Long = System.currentTimeMillis()
)

@Entity(tableName = "stremio_addons")
data class StremioAddonEntity(
    @PrimaryKey val baseUrl: String, // sans /manifest.json
    val name: String,
    val description: String,
    val enabled: Boolean = true,
    val isBuiltIn: Boolean = false,
    val priorityOrder: Int = 0
)

@Entity(
    tableName = "offline_downloads",
    indices = [Index(value = ["createdAt"])]
)
data class DownloadEntity(
    @PrimaryKey val id: String,
    val tmdbId: Int,
    val title: String,
    val subtitle: String?,
    val posterPath: String?,
    val sourceName: String,
    val qualityLabel: String,
    val localFilePath: String,
    val bytesDownloaded: Long = 0L,
    val totalBytes: Long = 0L,
    val status: String, // QUEUED, DOWNLOADING, COMPLETED, FAILED
    val errorMessage: String? = null,
    val createdAt: Long = System.currentTimeMillis()
)
