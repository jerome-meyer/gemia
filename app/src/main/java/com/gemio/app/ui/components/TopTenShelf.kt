package com.gemio.app.ui.components

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsFocusedAsState
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Movie
import androidx.compose.material.icons.rounded.Star
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.scale
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.zIndex
import coil3.compose.AsyncImage
import coil3.request.ImageRequest
import coil3.request.crossfade
import com.gemio.app.domain.model.MediaItem
import com.gemio.app.domain.model.MediaType
import com.gemio.app.ui.theme.AppleSprings
import com.gemio.app.ui.theme.GemioColors

@Composable
fun TopTenShelf(
    title: String,
    subtitle: String? = null,
    items: List<MediaItem>,
    horizontalPad: Dp,
    isTv: Boolean,
    onOpenDetail: (Int, MediaType) -> Unit
) {
    if (items.isEmpty()) return
    val top = remember(items) { items.take(10) }

    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Column(
            modifier = Modifier.padding(horizontal = horizontalPad),
            verticalArrangement = Arrangement.spacedBy(2.dp)
        ) {
            Text(
                text = title,
                fontSize = 20.sp,
                fontWeight = FontWeight.Bold,
                letterSpacing = (-0.3).sp,
                color = Color.White
            )
            if (!subtitle.isNullOrBlank()) {
                Text(
                    text = subtitle,
                    fontSize = 12.sp,
                    color = GemioColors.TextMuted
                )
            }
        }

        LazyRow(
            contentPadding = PaddingValues(horizontal = horizontalPad),
            horizontalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            itemsIndexed(
                items = top,
                key = { _, item -> "top10:${item.uniqueKey}" }
            ) { idx, item ->
                TopTenPosterCard(
                    rank = idx + 1,
                    item = item,
                    isTv = isTv,
                    onClick = { onOpenDetail(item.id, item.mediaType) }
                )
            }
        }
    }
}

@Composable
private fun TopTenPosterCard(
    rank: Int,
    item: MediaItem,
    isTv: Boolean,
    onClick: () -> Unit
) {
    val context = LocalContext.current
    val posterUrl = item.posterUrl
    val imageRequest = remember(posterUrl) {
        if (posterUrl.isNullOrBlank()) null
        else ImageRequest.Builder(context)
            .data(posterUrl)
            .size(340, 510)
            .crossfade(true)
            .build()
    }

    val interactionSource = remember { MutableInteractionSource() }
    val isFocused by interactionSource.collectIsFocusedAsState()
    val isPressed by interactionSource.collectIsPressedAsState()
    val scale by animateFloatAsState(
        targetValue = when {
            isPressed -> 0.96f
            isFocused -> 1.05f
            else -> 1f
        },
        animationSpec = if (isPressed) AppleSprings.pressDown() else AppleSprings.momentum(),
        label = "top10_scale"
    )

    val cardWidth = if (isTv) 152.dp else 124.dp
    val leftOffset = if (rank == 10) 44.dp else 36.dp
    val posterShape = remember { RoundedCornerShape(12.dp) }
    val rankFontSize = if (isTv) 114.sp else 96.sp
    val rankText = rank.toString()

    Box(
        modifier = Modifier
            .then(if (scale != 1f) Modifier.scale(scale) else Modifier)
            .clickable(interactionSource = interactionSource, indication = null, onClick = onClick)
            .padding(top = 4.dp)
    ) {
        // Chiffre monumental Netflix sculpté (remplissage sombre + contour lumineux) derrière le bord gauche
        Box(
            modifier = Modifier
                .align(Alignment.BottomStart)
                .padding(bottom = 22.dp)
                .offset(x = if (rank == 10) (-4).dp else 0.dp)
                .zIndex(0f)
        ) {
            Text(
                text = rankText,
                style = TextStyle(
                    fontSize = rankFontSize,
                    lineHeight = rankFontSize * 0.85f,
                    fontWeight = FontWeight.Black,
                    letterSpacing = if (rank == 10) (-8).sp else (-2).sp,
                    color = if (isFocused) GemioColors.NetflixRed else Color(0x88FFFFFF),
                    drawStyle = Stroke(width = 7f, join = StrokeJoin.Round)
                )
            )
            Text(
                text = rankText,
                style = TextStyle(
                    fontSize = rankFontSize,
                    lineHeight = rankFontSize * 0.85f,
                    fontWeight = FontWeight.Black,
                    letterSpacing = if (rank == 10) (-8).sp else (-2).sp,
                    color = Color(0xFF111116)
                )
            )
        }

        Column(
            modifier = Modifier
                .padding(start = leftOffset)
                .width(cardWidth)
                .zIndex(1f)
        ) {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .aspectRatio(2f / 3f)
                    .clip(posterShape)
                    .background(GemioColors.SurfaceElevated)
                    .border(
                        width = if (isFocused) 2.5.dp else 0.75.dp,
                        color = if (isFocused) Color.White else Color(0x28FFFFFF),
                        shape = posterShape
                    )
            ) {
                if (imageRequest != null) {
                    AsyncImage(
                        model = imageRequest,
                        contentDescription = item.title,
                        contentScale = ContentScale.Crop,
                        modifier = Modifier.fillMaxSize()
                    )
                } else {
                    Box(
                        modifier = Modifier.fillMaxSize(),
                        contentAlignment = Alignment.Center
                    ) {
                        Icon(
                            Icons.Rounded.Movie,
                            contentDescription = null,
                            tint = Color(0x55FFFFFF),
                            modifier = Modifier.size(28.dp)
                        )
                    }
                }

                // Badge TOP N rouge Netflix en haut à gauche
                Box(
                    modifier = Modifier
                        .align(Alignment.TopStart)
                        .padding(6.dp)
                        .clip(RoundedCornerShape(5.dp))
                        .background(GemioColors.NetflixRed)
                        .padding(horizontal = 6.dp, vertical = 2.dp)
                ) {
                    Text(
                        text = "TOP $rank",
                        color = Color.White,
                        fontSize = 10.sp,
                        fontWeight = FontWeight.ExtraBold,
                        letterSpacing = 0.4.sp
                    )
                }

                if (item.voteAverage > 0.0) {
                    Row(
                        modifier = Modifier
                            .align(Alignment.TopEnd)
                            .padding(6.dp)
                            .clip(RoundedCornerShape(6.dp))
                            .background(Color(0xBF000000))
                            .padding(horizontal = 5.dp, vertical = 2.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(2.dp)
                    ) {
                        Icon(
                            Icons.Rounded.Star,
                            contentDescription = null,
                            tint = GemioColors.AmberWarn,
                            modifier = Modifier.size(10.dp)
                        )
                        Text(
                            text = "%.1f".format(item.voteAverage),
                            color = Color.White,
                            fontSize = 10.sp,
                            fontWeight = FontWeight.Bold
                        )
                    }
                }
            }

            Text(
                text = item.title,
                color = Color(0xEBFFFFFF),
                fontSize = 13.sp,
                fontWeight = FontWeight.SemiBold,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.padding(top = 6.dp)
            )
        }
    }
}
