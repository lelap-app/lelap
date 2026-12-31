// The LelapBars module: colours Android's navigation buttons for what Lelap shows.
package app.lelap.bars

import android.os.Build
import android.view.View
import android.view.WindowInsetsController
import android.view.inspector.WindowInspector
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Android and React Native choose the buttons' colour by the phone's dark mode, once, when a window
 * opens. This sets it on every window the app has open, as a sheet is a window of its own.
 */
class BarsModule : Module() {
  // What the app asked for last, for an activity made anew. Null until it has.
  @Volatile private var dark: Boolean? = null

  override fun definition() = ModuleDefinition {
    Name("LelapBars")

    Function("setDark") { on: Boolean ->
      dark = on
      colour()
    }

    OnActivityEntersForeground { colour() }
  }

  private fun colour() {
    // Before Android 10 React Native lays a strip behind the buttons that goes with its own choice.
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return
    val on = dark ?: return
    val activity = appContext.currentActivity ?: return
    // Posted: when the app comes back, React Native sets an open sheet's buttons again, after this.
    activity.window.decorView.post {
      WindowInspector.getGlobalWindowViews().forEach { colour(it, on) }
    }
  }

  /** Light buttons on a dark ground, dark ones on a light. */
  private fun colour(window: View, dark: Boolean) {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
      val flag = WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS
      window.windowInsetsController?.setSystemBarsAppearance(if (dark) 0 else flag, flag)
    } else {
      @Suppress("DEPRECATION")
      val flag = View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR
      @Suppress("DEPRECATION")
      window.systemUiVisibility =
        if (dark) window.systemUiVisibility and flag.inv() else window.systemUiVisibility or flag
    }
  }
}
