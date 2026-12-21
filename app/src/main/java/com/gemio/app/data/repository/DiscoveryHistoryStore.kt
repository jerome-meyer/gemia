package com.gemio.app.data.repository

import android.content.Context

/**
 * Mémorise durablement les titres déjà proposés par « Découvrir » pour ne pas
 * les reproposer avant longtemps (FIFO des [MAX_ENTRIES] dernières propositions).
 */
class DiscoveryHistoryStore(context: Context) {
    private val prefs = context.getSharedPreferences("discovery_history", Context.MODE_PRIVATE)
    private val keys: LinkedHashSet<String> = LinkedHashSet(
        prefs.getString(KEY, "").orEmpty().split('|').filter { it.isNotBlank() }
    )

    @Synchronized
    fun snapshot(): Set<String> = keys.toSet()

    @Synchronized
    fun add(key: String) {
        keys.remove(key)
        keys.add(key)
        while (keys.size > MAX_ENTRIES) keys.remove(keys.first())
        prefs.edit().putString(KEY, keys.joinToString("|")).apply()
    }

    private companion object {
        const val KEY = "seen"
        const val MAX_ENTRIES = 5000
    }
}
