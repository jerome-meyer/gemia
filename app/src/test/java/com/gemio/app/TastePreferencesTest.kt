package com.gemio.app

import com.gemio.app.data.remote.CatalogCategory
import com.gemio.app.data.remote.CatalogCurator
import com.gemio.app.data.remote.ShelfRecipe
import com.gemio.app.domain.model.MediaItem
import com.gemio.app.domain.model.MediaType
import com.gemio.app.domain.model.TasteGenre
import com.gemio.app.domain.model.TastePreferences
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class TastePreferencesTest {

    @Test
    fun `normalization prevents hiding all three categories and enforces mutual exclusion`() {
        val raw = TastePreferences(
            hiddenCategories = setOf(MediaType.MOVIE, MediaType.TV, MediaType.ANIME),
            preferredCategories = setOf(MediaType.TV, MediaType.MOVIE),
            hiddenGenres = setOf(TasteGenre.HORROR),
            preferredGenres = setOf(TasteGenre.HORROR, TasteGenre.SCIFI)
        )
        val norm = raw.normalized()

        assertTrue(norm.activeCategories.isNotEmpty())
        assertFalse(MediaType.MOVIE in norm.hiddenCategories)
        assertEquals(setOf(MediaType.MOVIE), norm.preferredCategories)
        assertEquals(setOf(TasteGenre.SCIFI), norm.preferredGenres)
    }

    @Test
    fun `hiding ANIME blocks anime series and Japanese anime movies but keeps Pixar movies`() {
        val prefs = TastePreferences(hiddenCategories = setOf(MediaType.ANIME))

        val animeSeries = MediaItem(
            id = 1,
            mediaType = MediaType.ANIME,
            title = "Attack on Titan",
            genreIds = listOf(16, 10759),
            originalLanguage = "ja"
        )
        val animeMovie = MediaItem(
            id = 2,
            mediaType = MediaType.MOVIE,
            title = "Your Name",
            genreIds = listOf(16, 10749),
            originalLanguage = "ja"
        )
        val pixarMovie = MediaItem(
            id = 3,
            mediaType = MediaType.MOVIE,
            title = "Inside Out",
            genreIds = listOf(16, 10751, 35),
            originalLanguage = "en"
        )

        assertFalse(TastePreferences.isItemAllowed(animeSeries, prefs))
        assertFalse(TastePreferences.isItemAllowed(animeMovie, prefs))
        assertTrue(TastePreferences.isItemAllowed(pixarMovie, prefs))
    }

    @Test
    fun `hiding ANIMATION_FAMILY blocks Pixar but keeps mature Japanese anime`() {
        val prefs = TastePreferences(hiddenGenres = setOf(TasteGenre.ANIMATION_FAMILY))

        val matureAnime = MediaItem(
            id = 10,
            mediaType = MediaType.ANIME,
            title = "Monster",
            genreIds = listOf(16, 18, 9648),
            originalLanguage = "ja"
        )
        val pixarMovie = MediaItem(
            id = 11,
            mediaType = MediaType.MOVIE,
            title = "Toy Story",
            genreIds = listOf(16, 10751, 35),
            originalLanguage = "en"
        )

        assertTrue(TastePreferences.isItemAllowed(matureAnime, prefs))
        assertFalse(TastePreferences.isItemAllowed(pixarMovie, prefs))
    }

    @Test
    fun `visible catalog categories adapt when categories are hidden`() {
        val noAnime = TastePreferences(hiddenCategories = setOf(MediaType.ANIME))
        assertEquals(
            listOf(CatalogCategory.ALL, CatalogCategory.MOVIE, CatalogCategory.TV),
            noAnime.visibleCatalogCategories()
        )
        assertEquals(CatalogCategory.ALL, noAnime.resolveActiveCatalogCategory(CatalogCategory.ANIME))

        val moviesOnly = TastePreferences(hiddenCategories = setOf(MediaType.ANIME, MediaType.TV))
        assertEquals(listOf(CatalogCategory.MOVIE), moviesOnly.visibleCatalogCategories())
        assertEquals(CatalogCategory.MOVIE, moviesOnly.resolveActiveCatalogCategory(CatalogCategory.ALL))
    }

    @Test
    fun `selectRecipesForTaste excludes hidden recipes and prioritizes preferred ones`() {
        val recipes = listOf(
            ShelfRecipe(
                id = "horror_night",
                title = "Horreur",
                categories = setOf(CatalogCategory.ALL, CatalogCategory.MOVIE),
                endpoint = "discover/movie",
                mediaType = MediaType.MOVIE,
                genres = setOf(TasteGenre.HORROR),
                params = { emptyMap() }
            ),
            ShelfRecipe(
                id = "anime_movies",
                title = "Films d'animation japonais",
                categories = setOf(CatalogCategory.ALL, CatalogCategory.ANIME, CatalogCategory.MOVIE),
                endpoint = "discover/movie",
                mediaType = MediaType.MOVIE,
                isAnimeShelf = true,
                params = { emptyMap() }
            ),
            ShelfRecipe(
                id = "feel_good_comedy",
                title = "Comédies",
                categories = setOf(CatalogCategory.ALL, CatalogCategory.MOVIE),
                endpoint = "discover/movie",
                mediaType = MediaType.MOVIE,
                genres = setOf(TasteGenre.COMEDY),
                params = { emptyMap() }
            ),
            ShelfRecipe(
                id = "scifi_worlds",
                title = "Sci-Fi",
                categories = setOf(CatalogCategory.ALL, CatalogCategory.MOVIE),
                endpoint = "discover/movie",
                mediaType = MediaType.MOVIE,
                genres = setOf(TasteGenre.SCIFI),
                params = { emptyMap() }
            )
        )

        val taste = TastePreferences(
            hiddenCategories = setOf(MediaType.ANIME),
            hiddenGenres = setOf(TasteGenre.HORROR),
            preferredGenres = setOf(TasteGenre.SCIFI)
        )

        val picked = CatalogCurator.selectRecipesForTaste(recipes, CatalogCategory.ALL, taste, seed = 42)
        val ids = picked.map { it.id }

        assertFalse("horror_night" in ids)
        assertFalse("anime_movies" in ids)
        assertEquals("scifi_worlds", ids.first())
    }
}
