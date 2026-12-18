package com.flashcardsapp

import android.app.Activity
import android.os.Build
import android.view.WindowManager
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.UiThreadUtil
import com.facebook.react.modules.core.DeviceEventManagerModule

/**
 * Защита теста (plan/new/test_builder.md, этап 17).
 * Tests 86: FLAG_SECURE на окне — скриншот и запись экрана дают чёрный кадр, превью в «Недавних»
 * скрыто. Включается на экране теста и итога, снимается при уходе с них. Экзамен не трогаем.
 * Tests 88: Android 14+ сообщает о попытке скриншота (событие "screenshot") — счётчик учителю.
 */
class ScreenGuardModule(private val reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

  override fun getName(): String = NAME

  /** Окно, на котором сейчас висит колбэк скриншота (Android 14+) */
  private var watched: Activity? = null
  private var callback: Any? = null

  @ReactMethod
  fun setSecure(on: Boolean) {
    UiThreadUtil.runOnUiThread {
      val activity = reactContext.currentActivity ?: return@runOnUiThread
      if (on) {
        activity.window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
        watchScreenshots(activity)
      } else {
        activity.window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
        stopWatching()
      }
    }
  }

  private fun watchScreenshots(activity: Activity) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.UPSIDE_DOWN_CAKE || watched != null) return
    val cb = Activity.ScreenCaptureCallback { emitScreenshot() }
    try {
      activity.registerScreenCaptureCallback(activity.mainExecutor, cb)
      watched = activity
      callback = cb
    } catch (e: SecurityException) {
      // Нет разрешения DETECT_SCREEN_CAPTURE — защита FLAG_SECURE работает и без счётчика
    }
  }

  private fun stopWatching() {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
      val cb = callback as? Activity.ScreenCaptureCallback
      if (cb != null) {
        try {
          watched?.unregisterScreenCaptureCallback(cb)
        } catch (e: Exception) {
          // окно уже закрыто
        }
      }
    }
    watched = null
    callback = null
  }

  private fun emitScreenshot() {
    if (!reactContext.hasActiveReactInstance()) return
    reactContext
        .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
        .emit(EVENT_SCREENSHOT, null)
  }

  override fun invalidate() {
    UiThreadUtil.runOnUiThread { stopWatching() }
    super.invalidate()
  }

  // Нужны NativeEventEmitter на JS-стороне.
  @ReactMethod fun addListener(eventName: String) {}

  @ReactMethod fun removeListeners(count: Int) {}

  companion object {
    const val NAME = "ScreenGuard"
    const val EVENT_SCREENSHOT = "screenshot"
  }
}
