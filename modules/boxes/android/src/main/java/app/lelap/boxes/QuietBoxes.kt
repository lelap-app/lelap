// Text boxes that tell TalkBack about their words only when the words change. React Native sets a box's text
// again after each letter, and TalkBack then says “Fish replaced Fish”.
package app.lelap.boxes

import android.content.Context
import android.text.InputType
import android.text.TextUtils
import android.view.ViewGroup.LayoutParams
import android.view.accessibility.AccessibilityEvent
import com.facebook.react.ReactPackage
import com.facebook.react.ViewManagerOnDemandReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.uimanager.ThemedReactContext
import com.facebook.react.uimanager.ViewManager
import com.facebook.react.views.textinput.ReactEditText
import com.facebook.react.views.textinput.ReactTextInputManager

/** First among the app's packages (plugins/withQuietBoxes.js), so its text box is taken before React Native's. */
class QuietBoxes : ReactPackage, ViewManagerOnDemandReactPackage {
  override fun createNativeModules(reactContext: ReactApplicationContext) = emptyList<NativeModule>()

  override fun createViewManagers(reactContext: ReactApplicationContext): List<ViewManager<*, *>> =
    listOf(QuietBoxManager())

  override fun getViewManagerNames(reactContext: ReactApplicationContext) =
    listOf(ReactTextInputManager.REACT_CLASS)

  override fun createViewManager(
    reactContext: ReactApplicationContext,
    viewManagerName: String,
  ): ViewManager<*, *>? =
    if (viewManagerName == ReactTextInputManager.REACT_CLASS) QuietBoxManager() else null
}

private class QuietBoxManager : ReactTextInputManager() {
  /** The same start as React Native gives its own; scripts/check-text-box.mjs says when that changes. */
  override fun createViewInstance(context: ThemedReactContext): ReactEditText =
    QuietBox(context).apply {
      inputType = inputType and InputType.TYPE_TEXT_FLAG_MULTI_LINE.inv()
      returnKeyType = "done"
      layoutParams = LayoutParams(LayoutParams.WRAP_CONTENT, LayoutParams.WRAP_CONTENT)
    }
}

private class QuietBox(context: Context) : ReactEditText(context) {
  override fun sendAccessibilityEventUnchecked(event: AccessibilityEvent) {
    val sameWords =
      event.eventType == AccessibilityEvent.TYPE_VIEW_TEXT_CHANGED &&
        TextUtils.equals(event.beforeText, text)
    if (!sameWords) super.sendAccessibilityEventUnchecked(event)
  }
}
