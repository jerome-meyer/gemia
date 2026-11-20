package com.gemio.app.domain.model

enum class DebridProvider(val displayName: String) {
    TORBOX("TorBox"),
    ALLDEBRID("AllDebrid")
}

data class TorBoxUser(
    val email: String,
    val planName: String,
    val totalDownloadedBytes: Long,
    val isSubscribed: Boolean
)

data class AllDebridUser(
    val username: String,
    val email: String,
    val planName: String,
    val isPremium: Boolean,
    val fidelityPoints: Int = 0
)

data class TorBoxFile(
    val id: Int,
    val name: String,
    val shortName: String,
    val sizeBytes: Long
)

data class TorBoxTorrent(
    val id: Int,
    val hash: String,
    val name: String,
    val sizeBytes: Long,
    val progress: Double,
    val downloadState: String,
    val cached: Boolean,
    val active: Boolean,
    val files: List<TorBoxFile>,
    val debridProvider: DebridProvider = DebridProvider.TORBOX
)

data class ResolvedPlayback(
    val streamUrl: String,
    val title: String,
    val subtitle: String? = null,
    val torrentId: Int? = null,
    val fileId: Int? = null,
    val infoHash: String? = null,
    val isFromCache: Boolean = true,
    val debridProvider: DebridProvider = DebridProvider.TORBOX,
    val source: StreamSource
)
