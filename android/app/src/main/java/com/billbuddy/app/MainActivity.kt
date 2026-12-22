package com.billbuddy.app

import android.content.res.Configuration
import android.os.Build
import android.os.Bundle
import android.os.SystemClock
import android.view.ViewGroup
import androidx.core.content.ContextCompat
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsControllerCompat
import com.facebook.react.ReactActivity
import com.facebook.react.ReactActivityDelegate
import com.facebook.react.defaults.DefaultNewArchitectureEntryPoint.fabricEnabled
import com.facebook.react.defaults.DefaultReactActivityDelegate

class MainActivity : ReactActivity() {

  /**
   * Edge-to-edge (mandatory when targeting Android 15+). The React Native layer handles the
   * system bar insets itself through react-native-safe-area-context (top: SafeAreaView in
   * src/app/App.tsx, bottom: padding under the tabs). Do NOT also pad the native root view: that
   * doubled the insets and, on Android 15/16 where navigationBarColor is ignored, left a strip
   * of the window background under the banner ad.
   */
  override fun onCreate(savedInstanceState: Bundle?) {
    val splash = installSplashScreen()
    super.onCreate(savedInstanceState)

    // Keep the logo until React Native has drawn something, so no blank screen shows in between.
    // The time limit makes sure a start-up error is never hidden behind it.
    val giveUpAt = SystemClock.uptimeMillis() + 8000
    splash.setKeepOnScreenCondition {
      val react = findViewById<ViewGroup>(android.R.id.content)?.getChildAt(0) as? ViewGroup
      (react == null || react.childCount == 0) && SystemClock.uptimeMillis() < giveUpAt
    }
    // Fade out slowly: React Native needs a moment to load the same logo underneath.
    splash.setOnExitAnimationListener { screen ->
      screen.view.animate().alpha(0f).setStartDelay(350).setDuration(200)
          .withEndAction { screen.remove() }.start()
    }

    WindowCompat.setDecorFitsSystemWindows(window, false)
    applySystemBarAppearance()
  }

  override fun onConfigurationChanged(newConfig: Configuration) {
    super.onConfigurationChanged(newConfig)
    applySystemBarAppearance()
  }

  private fun applySystemBarAppearance() {
    val isDarkMode =
        (resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) ==
            Configuration.UI_MODE_NIGHT_YES

    // Before Android 8 the navigation buttons are always white, so the bar must stay dark.
    val navigationColor = ContextCompat.getColor(this,
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) R.color.splash_background else R.color.nav_bar_color)
    window.navigationBarColor = navigationColor

    WindowCompat.getInsetsController(window, window.decorView)?.apply {
      isAppearanceLightStatusBars = !isDarkMode
      isAppearanceLightNavigationBars = !isDarkMode
      systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_DEFAULT
    }
  }

  /**
   * Returns the name of the main component registered from JavaScript. This is used to schedule
   * rendering of the component.
   */
  override fun getMainComponentName(): String = "Mates"

  /**
   * Returns the instance of the [ReactActivityDelegate]. We use [DefaultReactActivityDelegate]
   * which allows you to enable New Architecture with a single boolean flags [fabricEnabled]
   */
  override fun createReactActivityDelegate(): ReactActivityDelegate =
      DefaultReactActivityDelegate(this, mainComponentName, fabricEnabled)
}
