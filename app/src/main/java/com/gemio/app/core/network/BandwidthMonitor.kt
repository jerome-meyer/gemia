package com.gemio.app.core.network

import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities

enum class ConnectionKind(val label: String) {
    ETHERNET("Ethernet"),
    WIFI("Wi-Fi"),
    CELLULAR("Mobile 4G/5G"),
    OFFLINE("Hors ligne"),
    OTHER("Réseau")
}

data class NetworkProfile(
    val kind: ConnectionKind,
    val estimatedMbps: Double,
    val recommendedMaxRes: Int,
    val recommendedMaxBitrateMbps: Double,
    val summary: String
)

/**
 * Évalue la capacité réseau locale pour recommander la meilleure qualité
 * lisible sans coupure (4K Remux, 4K compressé, 1080p, 720p, ou 480p).
 */
class BandwidthMonitor(private val context: Context) {

    @Volatile
    private var measuredThroughputMbps: Double? = null

    fun recordObservedThroughput(bytesTransferred: Long, durationMs: Long) {
        if (bytesTransferred < 128_000 || durationMs < 150) return
        val mbps = (bytesTransferred * 8.0) / (durationMs / 1000.0) / 1_000_000.0
        if (mbps in 0.5..2000.0) {
            val prev = measuredThroughputMbps
            measuredThroughputMbps = if (prev == null) mbps else (prev * 0.6 + mbps * 0.4)
        }
    }

    fun getCurrentProfile(): NetworkProfile {
        val cm = context.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
        val network = cm?.activeNetwork
        val caps = if (network != null) cm.getNetworkCapabilities(network) else null

        if (caps == null || !caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)) {
            return NetworkProfile(
                kind = ConnectionKind.OFFLINE,
                estimatedMbps = 0.0,
                recommendedMaxRes = 480,
                recommendedMaxBitrateMbps = 2.0,
                summary = "Hors ligne"
            )
        }

        val kind = when {
            caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET) -> ConnectionKind.ETHERNET
            caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) -> ConnectionKind.WIFI
            caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) -> ConnectionKind.CELLULAR
            else -> ConnectionKind.OTHER
        }

        // linkDownstreamBandwidthKbps est une estimation OS ; on applique un facteur conservateur
        val osMbps = (caps.linkDownstreamBandwidthKbps / 1000.0).coerceAtLeast(0.0)
        val conservativeOsMbps = when (kind) {
            ConnectionKind.ETHERNET -> if (osMbps > 0) (osMbps * 0.7).coerceAtMost(500.0) else 100.0
            ConnectionKind.WIFI -> if (osMbps > 0) (osMbps * 0.55).coerceAtMost(250.0) else 45.0
            ConnectionKind.CELLULAR -> if (osMbps > 0) (osMbps * 0.45).coerceAtMost(100.0) else 18.0
            else -> if (osMbps > 0) osMbps * 0.5 else 15.0
        }

        val effectiveMbps = measuredThroughputMbps ?: conservativeOsMbps
        // Garder 35% de marge pour absorber les pics de bitrate (VBR)
        val safeBitrate = (effectiveMbps * 0.65).coerceAtLeast(1.5)

        val maxRes = when {
            safeBitrate >= 22.0 -> 2160
            safeBitrate >= 7.5 -> 1080
            safeBitrate >= 3.2 -> 720
            else -> 480
        }

        val labelRes = if (maxRes >= 2160) "4K" else "${maxRes}p"
        val summary = "${kind.label} (~${effectiveMbps.toInt()} Mbps • idéal $labelRes)"

        return NetworkProfile(
            kind = kind,
            estimatedMbps = effectiveMbps,
            recommendedMaxRes = maxRes,
            recommendedMaxBitrateMbps = safeBitrate,
            summary = summary
        )
    }
}
