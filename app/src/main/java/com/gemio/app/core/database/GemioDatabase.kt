package com.gemio.app.core.database

import android.content.Context
import androidx.room.Database
import androidx.room.Room
import androidx.room.RoomDatabase
import androidx.room.migration.Migration
import androidx.sqlite.db.SupportSQLiteDatabase

@Database(
    entities = [
        WatchProgressEntity::class,
        FavoriteEntity::class,
        StremioAddonEntity::class,
        DownloadEntity::class
    ],
    version = 2,
    exportSchema = false
)
abstract class GemioDatabase : RoomDatabase() {
    abstract fun watchProgressDao(): WatchProgressDao
    abstract fun favoriteDao(): FavoriteDao
    abstract fun stremioAddonDao(): StremioAddonDao
    abstract fun downloadDao(): DownloadDao

    companion object {
        const val DEFAULT_TORRENTIO_URL = "https://torrentio.strem.fun"

        private val MIGRATION_1_2 = object : Migration(1, 2) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL("CREATE INDEX IF NOT EXISTS `index_watch_progress_updatedAt` ON `watch_progress` (`updatedAt`)")
                db.execSQL("CREATE INDEX IF NOT EXISTS `index_favorites_addedAt` ON `favorites` (`addedAt`)")
                db.execSQL("CREATE INDEX IF NOT EXISTS `index_offline_downloads_createdAt` ON `offline_downloads` (`createdAt`)")
            }
        }

        fun create(context: Context): GemioDatabase =
            Room.databaseBuilder(context, GemioDatabase::class.java, "gemio.db")
                .addMigrations(MIGRATION_1_2)
                .fallbackToDestructiveMigration(true)
                .build()
    }
}
