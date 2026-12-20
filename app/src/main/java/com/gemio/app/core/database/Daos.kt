package com.gemio.app.core.database

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import kotlinx.coroutines.flow.Flow

@Dao
interface WatchProgressDao {
    @Query("SELECT * FROM watch_progress ORDER BY updatedAt DESC LIMIT 30")
    fun observeRecent(): Flow<List<WatchProgressEntity>>

    @Query("SELECT * FROM watch_progress WHERE `key` = :key LIMIT 1")
    suspend fun getByKey(key: String): WatchProgressEntity?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(entity: WatchProgressEntity)

    @Query("DELETE FROM watch_progress WHERE `key` = :key")
    suspend fun deleteByKey(key: String)

    @Query("DELETE FROM watch_progress WHERE mediaType = :mediaType AND tmdbId = :tmdbId")
    suspend fun deleteByMedia(mediaType: String, tmdbId: Int)
}

@Dao
interface FavoriteDao {
    @Query("SELECT * FROM favorites ORDER BY addedAt DESC")
    fun observeAll(): Flow<List<FavoriteEntity>>

    @Query("SELECT EXISTS(SELECT 1 FROM favorites WHERE `key` = :key)")
    fun observeIsFavorite(key: String): Flow<Boolean>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(entity: FavoriteEntity)

    @Query("DELETE FROM favorites WHERE `key` = :key")
    suspend fun deleteByKey(key: String)
}

@Dao
interface StremioAddonDao {
    @Query("SELECT * FROM stremio_addons ORDER BY priorityOrder ASC, name ASC")
    fun observeAll(): Flow<List<StremioAddonEntity>>

    @Query("SELECT * FROM stremio_addons WHERE enabled = 1 ORDER BY priorityOrder ASC")
    suspend fun getEnabled(): List<StremioAddonEntity>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(entity: StremioAddonEntity)

    @Query("UPDATE stremio_addons SET enabled = :enabled WHERE baseUrl = :baseUrl")
    suspend fun setEnabled(baseUrl: String, enabled: Boolean)

    @Query("DELETE FROM stremio_addons WHERE baseUrl = :baseUrl AND isBuiltIn = 0")
    suspend fun deleteCustom(baseUrl: String)
}

@Dao
interface DownloadDao {
    @Query("SELECT * FROM offline_downloads ORDER BY createdAt DESC")
    fun observeAll(): Flow<List<DownloadEntity>>

    @Query("SELECT * FROM offline_downloads WHERE id = :id LIMIT 1")
    suspend fun getById(id: String): DownloadEntity?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(entity: DownloadEntity)

    @Query("UPDATE offline_downloads SET bytesDownloaded = :downloaded, totalBytes = :total, status = :status, errorMessage = :error WHERE id = :id")
    suspend fun updateProgress(id: String, downloaded: Long, total: Long, status: String, error: String? = null)

    @Query("DELETE FROM offline_downloads WHERE id = :id")
    suspend fun deleteById(id: String)
}
