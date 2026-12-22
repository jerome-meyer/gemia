package com.gemio.app.data.remote

import com.gemio.app.domain.engine.ReleaseAvailabilityEvaluator
import com.gemio.app.domain.model.MediaItem
import com.gemio.app.domain.model.MediaType
import com.gemio.app.domain.model.TasteGenre
import com.gemio.app.domain.model.TastePreferences
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import java.time.LocalDate
import java.time.LocalTime
import kotlin.math.abs
import kotlin.random.Random

enum class CatalogCategory(val label: String, val topTenTitle: String) {
    ALL("Accueil", "Top 10 aujourd’hui"),
    MOVIE("Films", "Top 10 des films aujourd’hui"),
    TV("Séries", "Top 10 des séries aujourd’hui"),
    ANIME("Animés", "Top 10 des animés du moment")
}

enum class MoodGenreFilter(val label: String) {
    ANY("Peu importe"),
    ACTION("Action & Adrénaline"),
    THRILLER("Thriller & Suspense"),
    SCIFI("Science-Fiction"),
    COMEDY("Comédie & Détente"),
    DRAMA("Drame & Émotion"),
    FANTASY("Fantastique & Aventure"),
    CRIME("Enquête & Polar"),
    HORROR("Horreur & Frissons"),
    ROMANCE("Romance")
}

enum class EraFilter(val label: String, val gte: String?, val lte: String?) {
    ANY("Toutes époques", null, null),
    RECENT("Récent (2023+)", "2023-01-01", null),
    Y2020_2022("2020–2022", "2020-01-01", "2022-12-31"),
    Y2017_2019("2017–2019", "2017-01-01", "2019-12-31"),
    Y2013_2016("2013–2016", "2013-01-01", "2016-12-31"),
    Y2010_2012("2010–2012", "2010-01-01", "2012-12-31"),
    Y2000S("Années 2000", "2000-01-01", "2009-12-31"),
    Y1990S("Années 90", "1990-01-01", "1999-12-31"),
    Y1980S("Années 80", "1980-01-01", "1989-12-31"),
    OLDER("Avant 1980", null, "1979-12-31")
}

enum class DiscoveryStyleFilter(val label: String, val hint: String) {
    BALANCED("Bien notés", "Note ≥ 7.0"),
    CROWD_PLEASER("Valeurs sûres", "Incontournables ≥ 7.8"),
    HIDDEN_GEM("Pépites cachées", "Moins connus ≥ 7.5"),
    SHORT("Format court", "Film < 1h40 / Série rapide")
}

/** Filtres multi-sélection : un ensemble vide signifie « peu importe ». */
data class RecommendationFilters(
    val formats: Set<CatalogCategory> = emptySet(),
    val moods: Set<MoodGenreFilter> = emptySet(),
    val eras: Set<EraFilter> = emptySet(),
    val styles: Set<DiscoveryStyleFilter> = emptySet()
)

data class CuratedShelf(
    val id: String,
    val title: String,
    val subtitle: String? = null,
    val items: List<MediaItem>
)

data class DynamicCatalogPayload(
    val heroPool: List<MediaItem>,
    val topTenToday: List<MediaItem>,
    val shelves: List<CuratedShelf>,
    val rotationLabel: String,
    val seedUsed: Int
)

internal data class ShelfRecipe(
    val id: String,
    val title: String,
    val subtitle: String? = null,
    val categories: Set<CatalogCategory>,
    val endpoint: String,
    val mediaType: MediaType,
    val isAnimeShelf: Boolean = false,
    val genres: Set<TasteGenre> = emptySet(),
    val excludeAnime: Boolean = false,
    val maxPage: Int = 3,
    val params: (oneYearAgo: String) -> Map<String, String>
) {
    val effectiveCategory: MediaType
        get() = if (isAnimeShelf) MediaType.ANIME else mediaType
}

class CatalogCurator(private val tmdbApi: TmdbApi) {

    private val recipes: List<ShelfRecipe> = listOf(
        ShelfRecipe(
            id = "now_playing",
            title = "Sorties récentes & à l’affiche",
            subtitle = "Les nouveautés cinéma et sorties numériques du moment",
            categories = setOf(CatalogCategory.ALL, CatalogCategory.MOVIE),
            endpoint = "movie/now_playing",
            mediaType = MediaType.MOVIE,
            maxPage = 2,
            params = { emptyMap() }
        ),
        ShelfRecipe(
            id = "hidden_gems_movies",
            title = "Pépites cachées très bien notées",
            subtitle = "Des films salués par la critique que vous avez peut-être manqués",
            categories = setOf(CatalogCategory.ALL, CatalogCategory.MOVIE),
            endpoint = "discover/movie",
            mediaType = MediaType.MOVIE,
            maxPage = 4,
            params = {
                mapOf(
                    "sort_by" to "vote_average.desc",
                    "vote_average.gte" to "7.6",
                    "vote_count.gte" to "280",
                    "vote_count.lte" to "3800",
                    "include_adult" to "false"
                )
            }
        ),
        ShelfRecipe(
            id = "mind_bending_thrillers",
            title = "Thrillers sous haute tension",
            subtitle = "Suspense, rebondissements et enquêtes haletantes",
            categories = setOf(CatalogCategory.ALL, CatalogCategory.MOVIE),
            endpoint = "discover/movie",
            mediaType = MediaType.MOVIE,
            genres = setOf(TasteGenre.THRILLER, TasteGenre.MYSTERY),
            maxPage = 3,
            params = {
                mapOf(
                    "with_genres" to "53,9648",
                    "vote_average.gte" to "7.1",
                    "vote_count.gte" to "600",
                    "sort_by" to "popularity.desc",
                    "include_adult" to "false"
                )
            }
        ),
        ShelfRecipe(
            id = "short_evening_movies",
            title = "Parfait pour ce soir (moins d’1h40)",
            subtitle = "Intenses, efficaces et sans longueur",
            categories = setOf(CatalogCategory.ALL, CatalogCategory.MOVIE),
            endpoint = "discover/movie",
            mediaType = MediaType.MOVIE,
            maxPage = 3,
            params = {
                mapOf(
                    "with_runtime.gte" to "75",
                    "with_runtime.lte" to "100",
                    "vote_average.gte" to "7.1",
                    "vote_count.gte" to "500",
                    "sort_by" to "popularity.desc",
                    "include_adult" to "false"
                )
            }
        ),
        ShelfRecipe(
            id = "scifi_worlds",
            title = "Science-Fiction & Mondes futurs",
            subtitle = "Voyages spatiaux, dystopies et anticipations",
            categories = setOf(CatalogCategory.ALL, CatalogCategory.MOVIE),
            endpoint = "discover/movie",
            mediaType = MediaType.MOVIE,
            genres = setOf(TasteGenre.SCIFI),
            maxPage = 3,
            params = {
                mapOf(
                    "with_genres" to "878",
                    "vote_average.gte" to "7.0",
                    "vote_count.gte" to "800",
                    "sort_by" to "popularity.desc",
                    "include_adult" to "false"
                )
            }
        ),
        ShelfRecipe(
            id = "pure_action",
            title = "Action & Adrénaline pure",
            categories = setOf(CatalogCategory.ALL, CatalogCategory.MOVIE),
            endpoint = "discover/movie",
            mediaType = MediaType.MOVIE,
            genres = setOf(TasteGenre.ACTION),
            maxPage = 3,
            params = { oneYearAgo ->
                mapOf(
                    "with_genres" to "28",
                    "primary_release_date.gte" to if (oneYearAgo.startsWith("2026")) "2021-01-01" else "2020-01-01",
                    "vote_average.gte" to "6.9",
                    "vote_count.gte" to "500",
                    "sort_by" to "popularity.desc",
                    "include_adult" to "false"
                )
            }
        ),
        ShelfRecipe(
            id = "korean_cinema",
            title = "Cinéma coréen acclamé",
            subtitle = "Maîtres du polar, du thriller et du drame",
            categories = setOf(CatalogCategory.ALL, CatalogCategory.MOVIE),
            endpoint = "discover/movie",
            mediaType = MediaType.MOVIE,
            genres = setOf(TasteGenre.THRILLER, TasteGenre.DRAMA, TasteGenre.CRIME),
            maxPage = 2,
            params = {
                mapOf(
                    "with_original_language" to "ko",
                    "vote_average.gte" to "7.3",
                    "vote_count.gte" to "300",
                    "sort_by" to "popularity.desc",
                    "include_adult" to "false"
                )
            }
        ),
        ShelfRecipe(
            id = "feel_good_comedy",
            title = "Comédies pour décompresser",
            categories = setOf(CatalogCategory.ALL, CatalogCategory.MOVIE),
            endpoint = "discover/movie",
            mediaType = MediaType.MOVIE,
            genres = setOf(TasteGenre.COMEDY),
            maxPage = 3,
            params = {
                mapOf(
                    "with_genres" to "35",
                    "without_genres" to "27,53",
                    "vote_average.gte" to "7.0",
                    "vote_count.gte" to "600",
                    "sort_by" to "popularity.desc",
                    "include_adult" to "false"
                )
            }
        ),
        ShelfRecipe(
            id = "french_european_picks",
            title = "Cinéma français remarqué",
            categories = setOf(CatalogCategory.ALL, CatalogCategory.MOVIE),
            endpoint = "discover/movie",
            mediaType = MediaType.MOVIE,
            maxPage = 3,
            params = {
                mapOf(
                    "with_original_language" to "fr",
                    "vote_average.gte" to "7.1",
                    "vote_count.gte" to "350",
                    "sort_by" to "popularity.desc",
                    "include_adult" to "false"
                )
            }
        ),
        ShelfRecipe(
            id = "horror_night",
            title = "Frissons & Horreur nocturne",
            categories = setOf(CatalogCategory.ALL, CatalogCategory.MOVIE),
            endpoint = "discover/movie",
            mediaType = MediaType.MOVIE,
            genres = setOf(TasteGenre.HORROR),
            maxPage = 3,
            params = {
                mapOf(
                    "with_genres" to "27",
                    "vote_average.gte" to "6.8",
                    "vote_count.gte" to "600",
                    "sort_by" to "popularity.desc",
                    "include_adult" to "false"
                )
            }
        ),
        ShelfRecipe(
            id = "cult_90s_00s",
            title = "Cultes des années 90 & 2000",
            categories = setOf(CatalogCategory.ALL, CatalogCategory.MOVIE),
            endpoint = "discover/movie",
            mediaType = MediaType.MOVIE,
            maxPage = 3,
            params = {
                mapOf(
                    "primary_release_date.gte" to "1990-01-01",
                    "primary_release_date.lte" to "2009-12-31",
                    "vote_average.gte" to "7.7",
                    "vote_count.gte" to "2000",
                    "sort_by" to "popularity.desc",
                    "include_adult" to "false"
                )
            }
        ),
        ShelfRecipe(
            id = "acclaimed_series",
            title = "Séries au sommet (note ≥ 8.2)",
            subtitle = "Les séries les mieux notées à dévorer",
            categories = setOf(CatalogCategory.ALL, CatalogCategory.TV),
            endpoint = "discover/tv",
            mediaType = MediaType.TV,
            excludeAnime = true,
            maxPage = 3,
            params = {
                mapOf(
                    "without_genres" to "16",
                    "vote_average.gte" to "8.2",
                    "vote_count.gte" to "600",
                    "sort_by" to "popularity.desc"
                )
            }
        ),
        ShelfRecipe(
            id = "crime_mystery_series",
            title = "Polars, Enquêtes & Mystères en série",
            categories = setOf(CatalogCategory.ALL, CatalogCategory.TV),
            endpoint = "discover/tv",
            mediaType = MediaType.TV,
            genres = setOf(TasteGenre.CRIME, TasteGenre.MYSTERY),
            excludeAnime = true,
            maxPage = 3,
            params = {
                mapOf(
                    "with_genres" to "80,9648",
                    "without_genres" to "16",
                    "vote_average.gte" to "7.5",
                    "vote_count.gte" to "300",
                    "sort_by" to "popularity.desc"
                )
            }
        ),
        ShelfRecipe(
            id = "scifi_fantasy_series",
            title = "Séries Sci-Fi & Mondes parallèles",
            categories = setOf(CatalogCategory.ALL, CatalogCategory.TV),
            endpoint = "discover/tv",
            mediaType = MediaType.TV,
            genres = setOf(TasteGenre.SCIFI, TasteGenre.FANTASY),
            excludeAnime = true,
            maxPage = 2,
            params = {
                mapOf(
                    "with_genres" to "10765",
                    "without_genres" to "16",
                    "vote_average.gte" to "7.4",
                    "vote_count.gte" to "350",
                    "sort_by" to "popularity.desc"
                )
            }
        ),
        ShelfRecipe(
            id = "recent_hit_series",
            title = "Nouvelles séries de l’année",
            categories = setOf(CatalogCategory.ALL, CatalogCategory.TV),
            endpoint = "discover/tv",
            mediaType = MediaType.TV,
            excludeAnime = true,
            maxPage = 2,
            params = { oneYearAgo ->
                mapOf(
                    "first_air_date.gte" to oneYearAgo,
                    "without_genres" to "16",
                    "vote_average.gte" to "7.2",
                    "vote_count.gte" to "80",
                    "sort_by" to "popularity.desc"
                )
            }
        ),
        ShelfRecipe(
            id = "seasonal_anime",
            title = "Animés récents & Saison en cours",
            subtitle = "Les sorties japonaises récentes qui marquent la saison",
            categories = setOf(CatalogCategory.ALL, CatalogCategory.ANIME),
            endpoint = "discover/tv",
            mediaType = MediaType.ANIME,
            isAnimeShelf = true,
            maxPage = 2,
            params = { oneYearAgo ->
                mapOf(
                    "with_genres" to "16",
                    "with_original_language" to "ja",
                    "first_air_date.gte" to oneYearAgo,
                    "vote_count.gte" to "35",
                    "sort_by" to "popularity.desc"
                )
            }
        ),
        ShelfRecipe(
            id = "action_shonen_seinen",
            title = "Animés Action, Shōnen & Seinen",
            categories = setOf(CatalogCategory.ALL, CatalogCategory.ANIME),
            endpoint = "discover/tv",
            mediaType = MediaType.ANIME,
            isAnimeShelf = true,
            genres = setOf(TasteGenre.ACTION),
            maxPage = 3,
            params = {
                mapOf(
                    "with_genres" to "16,10759",
                    "with_original_language" to "ja",
                    "vote_average.gte" to "7.8",
                    "vote_count.gte" to "200",
                    "sort_by" to "popularity.desc"
                )
            }
        ),
        ShelfRecipe(
            id = "masterpiece_anime",
            title = "Panthéon de l’animation japonaise",
            subtitle = "Les séries animées les mieux notées",
            categories = setOf(CatalogCategory.ALL, CatalogCategory.ANIME),
            endpoint = "discover/tv",
            mediaType = MediaType.ANIME,
            isAnimeShelf = true,
            maxPage = 3,
            params = {
                mapOf(
                    "with_genres" to "16",
                    "with_original_language" to "ja",
                    "vote_average.gte" to "8.3",
                    "vote_count.gte" to "300",
                    "sort_by" to "vote_average.desc"
                )
            }
        ),
        ShelfRecipe(
            id = "anime_movies",
            title = "Grands films d’animation japonais",
            categories = setOf(CatalogCategory.ALL, CatalogCategory.ANIME, CatalogCategory.MOVIE),
            endpoint = "discover/movie",
            // IMPORTANT : discover/movie renvoie des IDs de FILMS TMDB (/movie/{id})
            mediaType = MediaType.MOVIE,
            isAnimeShelf = true,
            maxPage = 2,
            params = {
                mapOf(
                    "with_genres" to "16",
                    "with_original_language" to "ja",
                    "vote_average.gte" to "7.6",
                    "vote_count.gte" to "250",
                    "sort_by" to "popularity.desc",
                    "include_adult" to "false"
                )
            }
        )
    )

    suspend fun loadDynamicCatalog(
        apiKey: String,
        category: CatalogCategory,
        manualOffset: Int = 0,
        taste: TastePreferences = TastePreferences.DEFAULT
    ): DynamicCatalogPayload = coroutineScope {
        val cleanKey = apiKey.trim()
        val safeTaste = taste.normalized()
        val effectiveCategory = safeTaste.resolveActiveCatalogCategory(category)
        val (seed, label) = computeTimeSeed(manualOffset)
        val oneYearAgo = LocalDate.now().minusDays(365).toString()

        val dailyTrending: List<MediaItem> = when (effectiveCategory) {
            CatalogCategory.MOVIE -> tmdbApi.fetchCatalogPage(
                apiKey = cleanKey,
                path = "trending/movie/day",
                forcedType = MediaType.MOVIE
            )
            CatalogCategory.TV -> tmdbApi.fetchCatalogPage(
                apiKey = cleanKey,
                path = "trending/tv/day",
                forcedType = MediaType.TV,
                excludeAnime = true
            )
            CatalogCategory.ANIME -> tmdbApi.fetchCatalogPage(
                apiKey = cleanKey,
                path = "discover/tv",
                params = mapOf(
                    "with_genres" to "16",
                    "with_original_language" to "ja",
                    "sort_by" to "popularity.desc",
                    "page" to "${(abs(seed) % 2) + 1}"
                ),
                forcedType = MediaType.ANIME
            )
            CatalogCategory.ALL -> tmdbApi.fetchCatalogPage(
                apiKey = cleanKey,
                path = "trending/all/day",
                forcedType = null
            )
        }.filter { TastePreferences.isItemAllowed(it, safeTaste) }

        val pickedRecipes = selectRecipesForTaste(recipes, effectiveCategory, safeTaste, seed)

        val shelves = pickedRecipes.mapIndexed { idx, recipe ->
            async {
                executeRecipe(
                    apiKey = cleanKey,
                    recipe = recipe,
                    seed = seed + idx * 17,
                    oneYearAgo = oneYearAgo,
                    taste = safeTaste
                )
            }
        }.awaitAll().filterNotNull()

        val shelfFallbackItems = shelves.flatMap { it.items }.distinctBy { it.uniqueKey }
        val releasedDaily = dailyTrending.filterNot { ReleaseAvailabilityEvaluator.isFutureIsoDate(it.releaseDate) }
        val dailyBase = if (releasedDaily.size >= 4) releasedDaily else dailyTrending
        val combinedPool = (dailyBase + shelfFallbackItems).distinctBy { it.uniqueKey }

        val withBackdrop = dailyBase.filter { !it.backdropPath.isNullOrBlank() }
            .ifEmpty { combinedPool.filter { !it.backdropPath.isNullOrBlank() } }
        val heroPool = seededShuffle(withBackdrop.take(10), seed).take(6)
        val topTenToday = combinedPool.filter { !it.posterPath.isNullOrBlank() }.take(10)

        DynamicCatalogPayload(
            heroPool = heroPool.ifEmpty { topTenToday.take(5) },
            topTenToday = topTenToday,
            shelves = shelves,
            rotationLabel = label,
            seedUsed = seed
        )
    }

    private suspend fun executeRecipe(
        apiKey: String,
        recipe: ShelfRecipe,
        seed: Int,
        oneYearAgo: String,
        taste: TastePreferences
    ): CuratedShelf? = runCatching {
        val page = (abs(seed + recipe.id.length * 13) % recipe.maxPage) + 1
        val rawParams = recipe.params(oneYearAgo).toMutableMap()
        rawParams["page"] = page.toString()

        if (recipe.endpoint.startsWith("discover/")) {
            val extraWithout = TastePreferences.buildTmdbWithoutGenres(
                targetType = recipe.effectiveCategory,
                prefs = taste,
                includeHiddenGenres = true
            )
            if (extraWithout.isNotEmpty()) {
                val existing = rawParams["without_genres"].orEmpty()
                    .split(',')
                    .mapNotNull { it.trim().toIntOrNull() }
                    .toSet()
                rawParams["without_genres"] = (existing + extraWithout).joinToString(",")
            }
        }

        val items = tmdbApi.fetchCatalogPage(
            apiKey = apiKey,
            path = recipe.endpoint,
            params = rawParams,
            forcedType = recipe.mediaType,
            excludeAnime = recipe.excludeAnime
        ).filter {
            !it.posterPath.isNullOrBlank() &&
                !ReleaseAvailabilityEvaluator.isFutureIsoDate(it.releaseDate) &&
                TastePreferences.isItemAllowed(it, taste)
        }

        if (items.size < 4) return null
        val head = seededShuffle(items.take(12), seed + recipe.id.first().code)
        val tail = items.drop(12)
        CuratedShelf(
            id = recipe.id,
            title = recipe.title,
            subtitle = recipe.subtitle,
            items = head + tail
        )
    }.getOrNull()

    suspend fun fetchRecommendationPool(
        apiKey: String,
        filters: RecommendationFilters,
        surpriseMe: Boolean,
        taste: TastePreferences = TastePreferences.DEFAULT
    ): List<MediaItem> = coroutineScope {
        val cleanKey = apiKey.trim()
        if (cleanKey.isBlank()) return@coroutineScope emptyList()

        val safeTaste = taste.normalized()
        val selectedTypes = filters.formats.mapNotNull {
            when (it) {
                CatalogCategory.MOVIE -> MediaType.MOVIE
                CatalogCategory.TV -> MediaType.TV
                CatalogCategory.ANIME -> MediaType.ANIME
                CatalogCategory.ALL -> null
            }
        }
        val hasExplicitFormats = !surpriseMe && selectedTypes.isNotEmpty()
        val hasExplicitMoods = !surpriseMe && filters.moods.any { it != MoodGenreFilter.ANY }

        val types = if (hasExplicitFormats) selectedTypes else safeTaste.activeCategories
        types.map { type ->
            async {
                runCatching {
                    fetchSingleTypeRecommendations(
                        apiKey = cleanKey,
                        chosenType = type,
                        filters = filters,
                        surpriseMe = surpriseMe,
                        taste = safeTaste,
                        ignoreHiddenCategories = hasExplicitFormats,
                        ignoreHiddenGenres = hasExplicitMoods
                    )
                }.getOrDefault(emptyList())
            }
        }.awaitAll().flatten().shuffled(Random(System.nanoTime()))
    }

    private suspend fun fetchSingleTypeRecommendations(
        apiKey: String,
        chosenType: MediaType,
        filters: RecommendationFilters,
        surpriseMe: Boolean,
        taste: TastePreferences,
        ignoreHiddenCategories: Boolean,
        ignoreHiddenGenres: Boolean
    ): List<MediaItem> {
        val isMovie = chosenType == MediaType.MOVIE
        val endpoint = if (isMovie) "discover/movie" else "discover/tv"

        val todayIso = LocalDate.now().toString()
        val dateLteKey = if (isMovie) "primary_release_date.lte" else "first_air_date.lte"
        val params = linkedMapOf(
            "include_adult" to "false",
            "sort_by" to DISCOVERY_SORTS.random(),
            dateLteKey to todayIso
        )

        val genreParts = mutableListOf<String>()
        if (chosenType == MediaType.ANIME) {
            genreParts += "16"
            params["with_original_language"] = "ja"
        }

        val withoutIds = TastePreferences.buildTmdbWithoutGenres(
            targetType = chosenType,
            prefs = taste,
            includeHiddenGenres = !ignoreHiddenGenres
        )
        if (withoutIds.isNotEmpty()) {
            params["without_genres"] = withoutIds.joinToString(",")
        }

        if (!surpriseMe) {
            // Plusieurs ambiances = OU logique (comédie OU drame…)
            val moodIds = filters.moods
                .mapNotNull { mapMoodToTmdbGenres(it, chosenType) }
                .flatMap { it.split(',') }
                .distinct()
            if (moodIds.isNotEmpty()) genreParts += moodIds.joinToString("|")

            val dateGteKey = if (isMovie) "primary_release_date.gte" else "first_air_date.gte"
            // Plusieurs époques : TMDB ne gère pas les plages disjointes, on en tire une par requête
            filters.eras.filter { it != EraFilter.ANY }.randomOrNull()?.let { era ->
                era.gte?.let { params[dateGteKey] = it }
                era.lte?.let { params[dateLteKey] = it }
            }

            val style = filters.styles.randomOrNull() ?: DiscoveryStyleFilter.BALANCED
            when (style) {
                DiscoveryStyleFilter.CROWD_PLEASER -> {
                    params["vote_average.gte"] = "7.7"
                    params["vote_count.gte"] = if (chosenType == MediaType.ANIME) "150" else "900"
                }
                DiscoveryStyleFilter.HIDDEN_GEM -> {
                    params["vote_average.gte"] = "7.4"
                    params["vote_count.gte"] = "90"
                    params["vote_count.lte"] = "2500"
                    params["sort_by"] = "vote_average.desc"
                }
                DiscoveryStyleFilter.SHORT -> {
                    params["with_runtime.lte"] = if (isMovie) "102" else "32"
                    params["vote_average.gte"] = "6.9"
                    params["vote_count.gte"] = "120"
                }
                DiscoveryStyleFilter.BALANCED -> {
                    params["vote_average.gte"] = "7.0"
                    params["vote_count.gte"] = if (chosenType == MediaType.ANIME) "60" else "220"
                }
            }
        } else {
            // Mode Surprise : tout le catalogue correctement noté, pas seulement les tendances
            params["vote_average.gte"] = "6.8"
            params["vote_count.gte"] = if (chosenType == MediaType.ANIME) "50" else "150"
        }

        if (genreParts.isNotEmpty()) {
            params["with_genres"] = genreParts.joinToString(",")
        }

        // Tirage d'une page au hasard sur TOUT le catalogue correspondant (TMDB plafonne à 500 pages)
        val signature = endpoint + params.toSortedMap().toString()
        val knownTotal = totalPagesCache[signature]
        val items: List<MediaItem>
        if (knownTotal == null) {
            val (firstItems, total) = tmdbApi.fetchCatalogPageWithTotal(
                apiKey, endpoint, params + ("page" to "1"), chosenType, chosenType == MediaType.TV
            )
            val capped = total.coerceIn(1, 500)
            totalPagesCache[signature] = capped
            items = if (capped > 1) {
                val page = Random.nextInt(1, capped + 1)
                if (page == 1) firstItems else tmdbApi.fetchCatalogPage(
                    apiKey, endpoint, params + ("page" to page.toString()), chosenType, chosenType == MediaType.TV
                ).ifEmpty { firstItems }
            } else firstItems
        } else {
            val page = Random.nextInt(1, knownTotal + 1)
            items = tmdbApi.fetchCatalogPage(
                apiKey, endpoint, params + ("page" to page.toString()), chosenType, chosenType == MediaType.TV
            ).ifEmpty {
                totalPagesCache.remove(signature)
                tmdbApi.fetchCatalogPage(apiKey, endpoint, params + ("page" to "1"), chosenType, chosenType == MediaType.TV)
            }
        }
        return items.filter {
            (!it.posterPath.isNullOrBlank() || !it.backdropPath.isNullOrBlank()) &&
                !ReleaseAvailabilityEvaluator.isFutureIsoDate(it.releaseDate) &&
                TastePreferences.isItemAllowed(
                    item = it,
                    prefs = taste,
                    ignoreHiddenCategories = ignoreHiddenCategories,
                    ignoreHiddenGenres = ignoreHiddenGenres
                )
        }
    }

    companion object {
        private val DISCOVERY_SORTS = listOf(
            "popularity.desc", "vote_average.desc", "vote_count.desc"
        )
        private val totalPagesCache = java.util.concurrent.ConcurrentHashMap<String, Int>()

        internal fun selectRecipesForTaste(
            allRecipes: List<ShelfRecipe>,
            category: CatalogCategory,
            taste: TastePreferences,
            seed: Int,
            limit: Int = 7
        ): List<ShelfRecipe> {
            val eligible = allRecipes.filter { recipe ->
                category in recipe.categories &&
                    recipe.effectiveCategory !in taste.hiddenCategories &&
                    !(recipe.genres.isNotEmpty() && recipe.genres.all { it in taste.hiddenGenres })
            }
            if (eligible.isEmpty()) return emptyList()

            val shuffled = seededShuffle(eligible, seed)
            val scored = shuffled.sortedByDescending { recipe ->
                var score = 0
                if (recipe.effectiveCategory in taste.preferredCategories) score += 2
                score += recipe.genres.count { it in taste.preferredGenres } * 3
                score
            }
            return scored.take(limit)
        }

        fun computeTimeSeed(
            manualOffset: Int = 0,
            nowMillis: Long = System.currentTimeMillis(),
            hourOfDay: Int = LocalTime.now().hour
        ): Pair<Int, String> {
            val sixHourSlot = (nowMillis / (1000L * 60L * 60L * 6L)).toInt()
            val period = when {
                hourOfDay < 6 -> "Sélection nocturne"
                hourOfDay < 12 -> "Sélection du matin"
                hourOfDay < 18 -> "Sélection de l’après-midi"
                else -> "Sélection du soir"
            }
            val label = if (manualOffset > 0) "$period · Tirage #${manualOffset + 1}" else period
            return (sixHourSlot + manualOffset * 7) to label
        }

        fun <T> seededShuffle(items: List<T>, seed: Int): List<T> {
            if (items.size <= 1) return items
            val copy = items.toMutableList()
            var s = seed + -1640531527 // 0x9e3779b9
            for (i in copy.lastIndex downTo 1) {
                s = s xor (s shl 13)
                s = s xor (s ushr 17)
                s = s xor (s shl 5)
                val j = ((s.toLong() and 0xFFFFFFFFL) % (i + 1)).toInt()
                val tmp = copy[i]
                copy[i] = copy[j]
                copy[j] = tmp
            }
            return copy
        }

        fun mapMoodToTmdbGenres(mood: MoodGenreFilter, targetType: MediaType): String? {
            val isTv = targetType == MediaType.TV || targetType == MediaType.ANIME
            return when (mood) {
                MoodGenreFilter.ACTION -> if (isTv) "10759" else "28"
                MoodGenreFilter.THRILLER -> if (isTv) "9648,80" else "53"
                MoodGenreFilter.SCIFI -> if (isTv) "10765" else "878"
                MoodGenreFilter.COMEDY -> "35"
                MoodGenreFilter.DRAMA -> "18"
                MoodGenreFilter.FANTASY -> if (isTv) "10765" else "14,12"
                MoodGenreFilter.CRIME -> "80,9648"
                MoodGenreFilter.HORROR -> if (isTv) "9648" else "27"
                MoodGenreFilter.ROMANCE -> "10749"
                MoodGenreFilter.ANY -> null
            }
        }
    }
}
