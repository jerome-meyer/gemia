package com.gemio.app.domain.engine

import com.gemio.app.domain.model.AudioTrackInfo
import com.gemio.app.domain.model.AudioVariant
import com.gemio.app.domain.model.SourceProvider
import com.gemio.app.domain.model.StreamSource
import com.gemio.app.domain.model.SubtitleTrackInfo

/**
 * Parseur avancé pour extraire précisément et SÉPARÉMENT :
 * - la bande son (drapeau + variante VFF/VF/MULTI/VFQ/VO + codec audio)
 * - les sous-titres (drapeau + FR/EN/MULTI)
 * - la résolution, le HDR, le codec vidéo, la taille et les seeders.
 */
object StreamParser {

    private val sizeRegex = Regex("""(\d+(?:[.,]\d+)?)\s*(GiB|GB|Go|MiB|MB|Mo|TiB|TB|To)\b""", RegexOption.IGNORE_CASE)
    private val seedersRegex = Regex("""(?:👤|👥|S:|Seeds?:?)\s*(\d+)""", RegexOption.IGNORE_CASE)

    // Audio patterns
    private val vffRegex = Regex("""\b(VFF|TRUEFRENCH|TRUE\.?FRENCH|VF2|VFI)\b""", RegexOption.IGNORE_CASE)
    private val vfqRegex = Regex("""\b(VFQ|QUEBEC|CANADIAN\s*FRENCH)\b""", RegexOption.IGNORE_CASE)
    private val multiRegex = Regex(
        """(?:^|(?<=[^A-Za-z0-9]))(?:MULTI[\s.\-_]?AUDIO|MULTIDUB|MULTI(?![\s.\-_]*SUBS?(?:$|[^A-Za-z0-9])))(?:$|(?=[^A-Za-z0-9]))""",
        RegexOption.IGNORE_CASE
    )
    private val multiAudioExplicitRegex = Regex(
        """(?:^|(?<=[^A-Za-z0-9]))(?:MULTI[\s.\-_]?AUDIO|MULTIDUB)(?:$|(?=[^A-Za-z0-9]))""",
        RegexOption.IGNORE_CASE
    )
    private val frenchAudioRegex = Regex("""\b(FRENCH|FRANCAIS|FRANÇAIS|VF|VOF|AD\.?FR)\b""", RegexOption.IGNORE_CASE)
    private val englishAudioRegex = Regex("""\b(ENGLISH|ENG|VOA|VO)\b""", RegexOption.IGNORE_CASE)
    private val japaneseAudioRegex = Regex("""\b(JAPANESE|JAP|JPN)\b""", RegexOption.IGNORE_CASE)

    // Détection des lignes Torrentio où les drapeaux listent uniquement les pistes de sous-titres (ex: Nyaa Multi Subs)
    private val multiAudioFrFlagRegex = Regex("""Multi\s*Audio[^\n]*🇫🇷""", RegexOption.IGNORE_CASE)
    private val multiSubsFrFlagRegex = Regex("""(?:Multi|Multiple)\s*Subs?\s*/[^\n]*🇫🇷""", RegexOption.IGNORE_CASE)
    private val multiSubsEnFlagRegex = Regex("""(?:Multi|Multiple)\s*Subs?\s*/[^\n]*(?:🇬🇧|🇺🇸)""", RegexOption.IGNORE_CASE)
    private val dualAudioMultiFlagsWithEnRegex = Regex("""Dual\s*Audio\s*/\s*(?:🇬🇧|🇺🇸)(?:\s*/\s*[^\n/]+){2,}""", RegexOption.IGNORE_CASE)

    // Subtitle patterns
    private val vostfrRegex = Regex("""\b(VOSTFR|SUBFRENCH|SUB\.?FR|FRENCH[\s.\-_]?SUBS?|STFR|VFSTFR)\b""", RegexOption.IGNORE_CASE)
    private val vostaRegex = Regex("""\b(VOSTA|ENG[\s.\-_]?SUBS?|EN[\s.\-_]?SUBS?|ENGLISH[\s.\-_]?SUBS?|SUBENG|MULTISUB|MULTI[\s.\-_]?SUBS?|MULTIPLE[\s.\-_]?SUBS?|MSUBS?)\b""", RegexOption.IGNORE_CASE)
    private val multiSubRegex = Regex("""\b(MULTISUB|MULTI[\s.\-_]?SUBS?|MULTIPLE[\s.\-_]?SUBS?|MSUBS?|SUBS)\b""", RegexOption.IGNORE_CASE)

    // Resolution patterns
    private val res2160Regex = Regex("""\b(2160p|4K|UHD)\b""", RegexOption.IGNORE_CASE)
    private val res1080Regex = Regex("""\b(1080p|1080i|FHD)\b""", RegexOption.IGNORE_CASE)
    private val res720Regex = Regex("""\b720p\b|(?<!DTS[\s.\-_])\bHD\b""", RegexOption.IGNORE_CASE)
    private val res480Regex = Regex("""\b(480p|576p|DVDRip|BDRip|SD)\b""", RegexOption.IGNORE_CASE)
    private val camRegex = Regex(
        """\b(CAM|CAMRIP|HDCAM|HDCAMRIP|TS|HDTS|TSRIP|TELESYNC|TC|TELECINE|WORKPRINT|SCREENER|SCR|DVDSCR|PREDVD|PRE[\s.\-_]?DVD|KORSUB|HC[\s.\-_]?HDRIP)\b""",
        RegexOption.IGNORE_CASE
    )

    // HDR & Codecs
    private val dvRegex = Regex("""\b(DoVi|DV|Dolby[\s.\-_]?Vision)\b""", RegexOption.IGNORE_CASE)
    private val hdr10PlusRegex = Regex("""\bHDR10(?:\+|Plus\b)""", RegexOption.IGNORE_CASE)
    private val hdrRegex = Regex("""\b(HDR10|HDR)\b""", RegexOption.IGNORE_CASE)
    private val hevcRegex = Regex("""\b(HEVC|H\.?265|x265)\b""", RegexOption.IGNORE_CASE)
    private val av1Regex = Regex("""\b(AV1)\b""", RegexOption.IGNORE_CASE)
    private val x264Regex = Regex("""\b(AVC|H\.?264|x264)\b""", RegexOption.IGNORE_CASE)

    private val audioCodecRegex = Regex(
        """\b(Atmos|TrueHD|DTS[\s.\-_]?HD[\s.\-_]?MA|DTS[\s.\-_]?X|DTS|EAC3|E-AC-3|DDP5\.1|DDP|DD\+|AC3|DD5\.1|FLAC|AAC|Opus)(?!\w)""",
        RegexOption.IGNORE_CASE
    )
    private val releaseTypeRegex = Regex(
        """\b(REMUX|BluRay|Blu-Ray|BDRemux|WEB-DL|WEBDL|WEBRip|HDTV|DVDRip)\b""",
        RegexOption.IGNORE_CASE
    )

    fun parseStream(
        id: String,
        rawTitle: String,
        addonName: String = "",
        fileName: String? = null,
        provider: SourceProvider,
        providerBadge: String,
        infoHash: String? = null,
        magnetUrl: String? = null,
        torrentFileUrl: String? = null,
        directStreamUrl: String? = null,
        fileIdx: Int? = null,
        resolvedSeason: Int? = null,
        resolvedEpisode: Int? = null,
        explicitSizeBytes: Long = 0L,
        explicitSeeders: Int = 0,
        isAnime: Boolean = false
    ): StreamSource {
        val combined = listOfNotNull(addonName, rawTitle, fileName).joinToString(" ")
        val resolution = parseResolution(combined)
        val sizeBytes = if (explicitSizeBytes > 0L) explicitSizeBytes else parseSizeBytes(combined)
        val seeders = if (explicitSeeders > 0) explicitSeeders else parseSeeders(combined)
        val audio = parseAudio(combined, isAnime)
        val subtitles = parseSubtitles(combined, audio)

        val hdrTag = when {
            dvRegex.containsMatchIn(combined) && hdrRegex.containsMatchIn(combined) -> "DV / HDR"
            dvRegex.containsMatchIn(combined) -> "Dolby Vision"
            hdr10PlusRegex.containsMatchIn(combined) -> "HDR10+"
            hdrRegex.containsMatchIn(combined) -> "HDR10"
            else -> null
        }

        val videoCodec = when {
            av1Regex.containsMatchIn(combined) -> "AV1"
            hevcRegex.containsMatchIn(combined) -> "HEVC"
            x264Regex.containsMatchIn(combined) -> "x264"
            else -> null
        }

        val releaseType = releaseTypeRegex.find(combined)?.value?.uppercase()?.replace("BLU-RAY", "BLURAY")

        return StreamSource(
            id = id,
            rawTitle = rawTitle.trim(),
            fileName = fileName?.trim(),
            provider = provider,
            providerBadge = providerBadge,
            infoHash = infoHash?.lowercase()?.trim(),
            magnetUrl = magnetUrl,
            torrentFileUrl = torrentFileUrl,
            directStreamUrl = directStreamUrl,
            fileIdx = fileIdx,
            resolvedSeason = resolvedSeason,
            resolvedEpisode = resolvedEpisode,
            resolution = resolution,
            hdrTag = hdrTag,
            videoCodec = videoCodec,
            sourceReleaseType = releaseType,
            sizeBytes = sizeBytes,
            seeders = seeders,
            audio = audio,
            subtitles = subtitles
        )
    }

    fun parseResolution(text: String): Int {
        if (camRegex.containsMatchIn(text)) return 0
        return when {
            res2160Regex.containsMatchIn(text) -> 2160
            res1080Regex.containsMatchIn(text) -> 1080
            res720Regex.containsMatchIn(text) -> 720
            res480Regex.containsMatchIn(text) -> 480
            else -> 0
        }
    }

    fun parseSizeBytes(text: String): Long {
        val match = sizeRegex.find(text) ?: return 0L
        val number = match.groupValues[1].replace(',', '.').toDoubleOrNull() ?: return 0L
        val unit = match.groupValues[2].uppercase()
        val multiplier = when (unit) {
            "TB", "TO", "TIB" -> 1_099_511_627_776.0
            "GB", "GO", "GIB" -> 1_073_741_824.0
            "MB", "MO", "MIB" -> 1_048_576.0
            else -> 1.0
        }
        return (number * multiplier).toLong()
    }

    fun parseSeeders(text: String): Int {
        return seedersRegex.find(text)?.groupValues?.getOrNull(1)?.toIntOrNull() ?: 0
    }

    fun parseAudio(text: String, isAnime: Boolean = false): AudioTrackInfo {
        val codec = audioCodecRegex.find(text)?.value?.uppercase()
        val hasFrFlag = text.contains("🇫🇷")
        val hasEnFlag = text.contains("🇬🇧") || text.contains("🇺🇸")
        val hasJpFlag = text.contains("🇯🇵")
        val isVostfr = vostfrRegex.containsMatchIn(text)
        val isMulti = multiRegex.containsMatchIn(text)

        val isFrFlagFromSubsOnly = hasFrFlag &&
            !multiAudioFrFlagRegex.containsMatchIn(text) &&
            (multiSubsFrFlagRegex.containsMatchIn(text) || dualAudioMultiFlagsWithEnRegex.containsMatchIn(text))
        val hasFrAudioFlag = hasFrFlag && !isFrFlagFromSubsOnly

        val isEnFlagFromSubsOnly = hasEnFlag &&
            !dualAudioMultiFlagsWithEnRegex.containsMatchIn(text) &&
            multiSubsEnFlagRegex.containsMatchIn(text)
        val hasEnAudioFlag = hasEnFlag && !isEnFlagFromSubsOnly

        // Attention : VOSTFR contient "FR" mais signifie Audio VO + Sous-titres FR (sauf si MULTI/VFF/VF explicite)
        return when {
            vffRegex.containsMatchIn(text) -> {
                val flags = buildList {
                    add("🇫🇷")
                    if (isMulti && isAnime) add("🇯🇵") else if (isMulti) add("🇬🇧")
                }
                AudioTrackInfo(
                    variant = AudioVariant.VFF,
                    flags = flags,
                    label = if (isMulti) "MULTI • VFF" else "VFF (TrueFrench)",
                    codec = codec
                )
            }
            vfqRegex.containsMatchIn(text) -> {
                AudioTrackInfo(
                    variant = AudioVariant.VFQ,
                    flags = listOf("🇨🇦"),
                    label = if (isMulti) "MULTI • VFQ" else "VFQ",
                    codec = codec
                )
            }
            isMulti && (
                hasFrAudioFlag ||
                    frenchAudioRegex.containsMatchIn(text) ||
                    !hasEnAudioFlag ||
                    multiAudioExplicitRegex.containsMatchIn(text) ||
                    Regex("""(?:^|(?<=[^A-Za-z0-9]))MULTi(?![\s.\-_]*Subs?)(?:$|(?=[^A-Za-z0-9]))""").containsMatchIn(text)
                ) -> {
                val flags = if (isAnime || hasJpFlag) listOf("🇫🇷", "🇯🇵") else listOf("🇫🇷", "🇬🇧")
                AudioTrackInfo(
                    variant = AudioVariant.VF_MULTI,
                    flags = flags,
                    label = "MULTI (VF + VO)",
                    codec = codec
                )
            }
            !isVostfr && (frenchAudioRegex.containsMatchIn(text) || hasFrAudioFlag) -> {
                AudioTrackInfo(
                    variant = AudioVariant.VF,
                    flags = listOf("🇫🇷"),
                    label = "VF",
                    codec = codec
                )
            }
            isAnime && (
                hasJpFlag ||
                    japaneseAudioRegex.containsMatchIn(text) ||
                    isVostfr ||
                    isFrFlagFromSubsOnly ||
                    multiSubRegex.containsMatchIn(text)
                ) -> {
                AudioTrackInfo(
                    variant = AudioVariant.VO_JP,
                    flags = listOf("🇯🇵"),
                    label = "VO Japonaise",
                    codec = codec
                )
            }
            hasEnAudioFlag || englishAudioRegex.containsMatchIn(text) -> {
                AudioTrackInfo(
                    variant = AudioVariant.VO_EN,
                    flags = listOf("🇬🇧"),
                    label = "VO Anglaise",
                    codec = codec
                )
            }
            isVostfr -> {
                AudioTrackInfo(
                    variant = AudioVariant.VO_OTHER,
                    flags = emptyList(),
                    label = "VO",
                    codec = codec
                )
            }
            else -> {
                AudioTrackInfo(
                    variant = AudioVariant.UNKNOWN,
                    flags = emptyList(),
                    label = "Non précisé",
                    codec = codec
                )
            }
        }
    }

    fun parseSubtitles(text: String, audio: AudioTrackInfo): SubtitleTrackInfo {
        val hasVostfr = vostfrRegex.containsMatchIn(text)
        val hasVosta = vostaRegex.containsMatchIn(text)
        val hasMultiSub = multiSubRegex.containsMatchIn(text)
        val hasMultiAudio = multiRegex.containsMatchIn(text)
        val hasFrFlag = text.contains("🇫🇷")
        val hasEnFlag = text.contains("🇬🇧") || text.contains("🇺🇸")

        val hasFrench = hasVostfr || hasMultiSub || (hasMultiAudio && audio.isFrenchAudio) ||
            (audio.variant == AudioVariant.VO_JP && hasFrFlag)
        val hasEnglish = hasVosta || hasMultiSub ||
            (hasMultiAudio && hasEnFlag) ||
            (audio.variant == AudioVariant.VO_EN && text.contains("SUB", ignoreCase = true))

        val flags = buildList {
            if (hasFrench) add("🇫🇷")
            if (hasEnglish) add("🇬🇧")
        }

        val label = when {
            hasFrench && hasEnglish -> "FR + EN"
            hasVostfr -> "FR (VOSTFR)"
            hasFrench -> "FR"
            hasVosta && hasMultiSub -> "MULTI (EN)"
            hasEnglish -> "EN (VOSTA)"
            audio.isFrenchAudio -> "Non précisé (Audio FR)"
            else -> "Non précisé"
        }

        return SubtitleTrackInfo(
            flags = flags,
            label = label,
            hasFrench = hasFrench,
            hasEnglish = hasEnglish,
            isKnown = hasFrench || hasEnglish
        )
    }

    fun extractInfoHashFromMagnet(magnet: String?): String? {
        if (magnet.isNullOrBlank()) return null
        val match = Regex("""btih:([a-fA-F0-9]{40}|[A-Z2-7]{32})""", RegexOption.IGNORE_CASE).find(magnet)
        return match?.groupValues?.getOrNull(1)?.lowercase()
    }
}
