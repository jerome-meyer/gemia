# Kotlinx Serialization
-keepattributes *Annotation*, InnerClasses, Signature
-dontnote kotlinx.serialization.AnnotationsKt
-keepclassmembers class kotlinx.serialization.json.** { *** Companion; }
-keepclasseswithmembers class kotlinx.serialization.json.** { kotlinx.serialization.KSerializer serializer(...); }
-keep,includedescriptorclasses class com.gemio.app.data.remote.**$$serializer { *; }
-keepclassmembers class com.gemio.app.data.remote.** { *** Companion; }
-keepclasseswithmembers class com.gemio.app.data.remote.** { kotlinx.serialization.KSerializer serializer(...); }

# WorkManager (instancié par réflexion)
-keep class com.gemio.app.data.repository.OfflineDownloadWorker { *; }

# Room Database
-keep class * extends androidx.room.RoomDatabase
-keep @androidx.room.Entity class *
-dontwarn androidx.room.paging.**

# Media3 / Jellyfin FFmpeg JNI
-keep class org.jellyfin.media3.exoplayer.ffmpeg.** { *; }
-keep class androidx.media3.** { *; }
