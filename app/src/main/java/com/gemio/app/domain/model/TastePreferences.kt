package com.gemio.app.domain.model

import com.gemio.app.data.remote.CatalogCategory

/**
 * Genres configurables par l'utilisateur (à masquer ou à mettre en avant).
 * Distingue explicitement les Animés japonais (catégorie MediaType.ANIME = genre 16 + langue "ja")
 * de l'Animation occidentale / Famille (Pixar, Disney, Jeunesse).
 */
enum class TasteGenre(
    val label: String,
    val movieTmdbIds: Set<Int>,
    val tvTmdbIds: Set<Int>
) {
    ACTION("Action & Aventure", setOf(28, 12), setOf(10759)),
    THRILLER("Thriller & Suspense", setOf(53), emptySet()),
    SCIFI("Science-Fiction", setOf(878), setOf(10765)),
    COMEDY("Comédie", setOf(35), setOf(35)),
    DRAMA("Drame", setOf(18), setOf(18)),
    FANTASY("Fantastique", setOf(14), setOf(10765)),
    CRIME("Crime & Polar", setOf(80), setOf(80)),
    HORROR("Horreur", setOf(27), setOf(27)),
    ROMANCE("Romance", setOf(10749), setOf(10749)),
    DOCUMENTARY("Documentaire", setOf(99), setOf(99)),
    ANIMATION_FAMILY("Animation & Famille", setOf(16, 10751), setOf(16, 10751, 10762)),
    MYSTERY("Mystère", setOf(9648), setOf(9648)),
    WAR_HISTORY("Guerre & Histoire", setOf(10752, 36), setOf(10768));

    companion object {
        fun fromNameOrNull(raw: String): TasteGenre? =
            entries.firstOrNull { it.name.equals(raw.trim(), ignoreCase = true) }
    }
}

data class TastePreferences(
    val hiddenCategories: Set<MediaType> = emptySet(),
    val preferredCategories: Set<MediaType> = emptySet(),
    val hiddenGenres: Set<TasteGenre> = emptySet(),
    val preferredGenres: Set<TasteGenre> = emptySet()
) {
    /**
     * Normalise les préférences :
     * - Empêche de masquer les 3 catégories principales simultanément (au moins 1 reste active).
     * - Assure l'exclusion mutuelle entre masqué et préféré.
     */
    fun normalized(): TastePreferences {
        val safeHiddenCats = if (hiddenCategories.size >= MediaType.entries.size) {
            hiddenCategories - MediaType.MOVIE
        } else {
            hiddenCategories
        }
        val safePreferredCats = preferredCategories - safeHiddenCats
        val safePreferredGenres = preferredGenres - hiddenGenres
        return TastePreferences(
            hiddenCategories = safeHiddenCats,
            preferredCategories = safePreferredCats,
            hiddenGenres = hiddenGenres,
            preferredGenres = safePreferredGenres
        )
    }

    val activeCategories: List<MediaType>
        get() = MediaType.entries.filter { it !in hiddenCategories }.ifEmpty { listOf(MediaType.MOVIE) }

    val hasAnyCustomization: Boolean
        get() = hiddenCategories.isNotEmpty() ||
            preferredCategories.isNotEmpty() ||
            hiddenGenres.isNotEmpty() ||
            preferredGenres.isNotEmpty()

    /**
     * Catégories visibles dans les onglets / pilules d'accueil.
     * Si 2 ou 3 catégories sont actives : Accueil + catégories actives.
     * Si une seule catégorie reste active : uniquement celle-ci (pas de doublon Accueil).
     */
    fun visibleCatalogCategories(): List<CatalogCategory> {
        val active = activeCategories
        if (active.size <= 1) {
            return listOf(mediaTypeToCatalogCategory(active.first()))
        }
        return listOf(CatalogCategory.ALL) + active.map { mediaTypeToCatalogCategory(it) }
    }

    fun resolveActiveCatalogCategory(current: CatalogCategory): CatalogCategory {
        val visible = visibleCatalogCategories()
        return if (current in visible) current else visible.first()
    }

    fun summaryText(): String {
        if (!hasAnyCustomization) return "Tout le catalogue actif"
        val parts = mutableListOf<String>()
        if (hiddenCategories.isNotEmpty()) {
            val labels = hiddenCategories.joinToString(", ") { categoryPluralLabel(it) }
            parts += "$labels masqué${if (hiddenCategories.size > 1) "s" else ""}"
        }
        if (hiddenGenres.isNotEmpty()) {
            parts += "${hiddenGenres.size} genre${if (hiddenGenres.size > 1) "s" else ""} masqué${if (hiddenGenres.size > 1) "s" else ""}"
        }
        val prefCount = preferredCategories.size + preferredGenres.size
        if (prefCount > 0) {
            parts += "$prefCount favori${if (prefCount > 1) "s" else ""}"
        }
        return parts.joinToString(" · ")
    }

    fun signature(): Int {
        var h = 17
        h = 31 * h + hiddenCategories.map { it.name }.sorted().hashCode()
        h = 31 * h + preferredCategories.map { it.name }.sorted().hashCode()
        h = 31 * h + hiddenGenres.map { it.name }.sorted().hashCode()
        h = 31 * h + preferredGenres.map { it.name }.sorted().hashCode()
        return h
    }

    companion object {
        val DEFAULT = TastePreferences()

        fun mediaTypeToCatalogCategory(type: MediaType): CatalogCategory = when (type) {
            MediaType.MOVIE -> CatalogCategory.MOVIE
            MediaType.TV -> CatalogCategory.TV
            MediaType.ANIME -> CatalogCategory.ANIME
        }

        fun categoryPluralLabel(type: MediaType): String = when (type) {
            MediaType.MOVIE -> "Films"
            MediaType.TV -> "Séries"
            MediaType.ANIME -> "Animés"
        }

        /** Détecte les animés japonais (séries ANIME ou films d'animation japonais genre 16 + ja). */
        fun isAnimeItem(item: MediaItem): Boolean {
            if (item.mediaType == MediaType.ANIME) return true
            return 16 in item.genreIds && item.originalLanguage.equals("ja", ignoreCase = true)
        }

        fun matchesGenre(item: MediaItem, genre: TasteGenre): Boolean {
            if (item.genreIds.isEmpty()) return false
            val isAnime = isAnimeItem(item)
            if (genre == TasteGenre.ANIMATION_FAMILY) {
                // Pour les animés japonais, seul le tag Famille/Enfants (10751/10762) compte,
                // pas le genre 16 (Animation) qui est commun à tous les animés.
                if (isAnime) {
                    return item.genreIds.any { it == 10751 || it == 10762 }
                }
                return item.genreIds.any { it == 16 || it == 10751 || it == 10762 }
            }
            val ids = if (item.mediaType == MediaType.MOVIE) genre.movieTmdbIds else genre.tvTmdbIds
            return item.genreIds.any { it in ids }
        }

        /**
         * Vérifie si un titre est autorisé par les préférences de l'utilisateur.
         */
        fun isItemAllowed(
            item: MediaItem,
            prefs: TastePreferences,
            ignoreHiddenCategories: Boolean = false,
            ignoreHiddenGenres: Boolean = false
        ): Boolean {
            if (!ignoreHiddenCategories) {
                val effectiveType = if (isAnimeItem(item)) MediaType.ANIME else item.mediaType
                if (effectiveType in prefs.hiddenCategories) return false
                if (item.mediaType in prefs.hiddenCategories) return false
            }
            if (!ignoreHiddenGenres && prefs.hiddenGenres.isNotEmpty()) {
                if (prefs.hiddenGenres.any { matchesGenre(item, it) }) return false
            }
            return true
        }

        /**
         * Retourne les IDs TMDB sans ambiguïté à passer dans `without_genres` pour les requêtes discover.
         * Le filtrage client exact (`isItemAllowed`) reste toujours appliqué en complément.
         */
        fun buildTmdbWithoutGenres(
            targetType: MediaType,
            prefs: TastePreferences,
            includeHiddenGenres: Boolean = true
        ): Set<Int> {
            val out = linkedSetOf<Int>()
            if (targetType == MediaType.TV) {
                out += 16
            }
            if (!includeHiddenGenres) return out

            val isMovie = targetType == MediaType.MOVIE
            for (genre in prefs.hiddenGenres) {
                when (genre) {
                    TasteGenre.ANIMATION_FAMILY -> {
                        if (isMovie) {
                            out += 10751
                            if (MediaType.ANIME in prefs.hiddenCategories) {
                                out += 16
                            }
                        } else if (targetType == MediaType.TV) {
                            out += 10751
                            out += 10762
                        } else {
                            // ANIME: ne pas exclure 16 (sinon plus aucun animé)
                            out += 10751
                            out += 10762
                        }
                    }
                    TasteGenre.SCIFI, TasteGenre.FANTASY -> {
                        if (isMovie) {
                            out += genre.movieTmdbIds
                        } else {
                            // Sur TV TMDB, 10765 = Sci-Fi & Fantasy combinés : on l'exclut côté API
                            // pour éviter les pages vides.
                            out += 10765
                        }
                    }
                    else -> {
                        out += if (isMovie) genre.movieTmdbIds else genre.tvTmdbIds
                    }
                }
            }
            return out
        }

        fun serializeCategories(set: Set<MediaType>): String =
            set.joinToString(",") { it.name }

        fun parseCategories(raw: String?): Set<MediaType> =
            raw.orEmpty()
                .split(',')
                .mapNotNull { token ->
                    val trimmed = token.trim()
                    if (trimmed.isEmpty()) null
                    else MediaType.entries.firstOrNull { it.name.equals(trimmed, ignoreCase = true) }
                }
                .toSet()

        fun serializeGenres(set: Set<TasteGenre>): String =
            set.joinToString(",") { it.name }

        fun parseGenres(raw: String?): Set<TasteGenre> =
            raw.orEmpty()
                .split(',')
                .mapNotNull { TasteGenre.fromNameOrNull(it) }
                .toSet()
    }
}
