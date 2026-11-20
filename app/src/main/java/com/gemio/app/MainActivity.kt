package com.gemio.app

import android.content.res.Configuration
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalWindowInfo
import com.gemio.app.ui.navigation.GemioRootShell
import com.gemio.app.ui.theme.GemioTheme

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()

        val container = (application as GemioApp).container

        setContent {
            val config = LocalConfiguration.current
            val isTv = (config.uiMode and Configuration.UI_MODE_TYPE_MASK) == Configuration.UI_MODE_TYPE_TELEVISION
            val windowWidthDp = with(LocalDensity.current) {
                LocalWindowInfo.current.containerSize.width.toDp()
            }
            val isWideScreen = windowWidthDp.value >= 720f

            GemioTheme {
                GemioRootShell(
                    container = container,
                    isTv = isTv,
                    isWideScreen = isWideScreen
                )
            }
        }
    }
}
