package com.gemio.app.domain.model

data class TorBoxUser(
    val email: String,
    val planName: String,
    val totalDownloadedBytes: Long,
    val isSubscribed: Boolean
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
    val files: List<TorBoxFile>
)

data class ResolvedPlayback(
    val streamUrl: String,
    val title: String,
    val subtitle: String? = null,
    val torrentId: Int? = null,
    val fileId: Int? = null,
    val infoHash: String? = null,
    val isFromCache: Boolean = true,
    val source: StreamSource
)
