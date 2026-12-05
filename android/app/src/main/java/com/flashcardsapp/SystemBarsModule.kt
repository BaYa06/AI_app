package com.flashcardsapp

import android.graphics.Color
import android.graphics.drawable.ColorDrawable
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.UiThreadUtil

/**
 * Фон окна под цвет темы. На Android 16+ MainActivity сама отодвигает содержимое от
 * статус-бара и навигации, и в этих полосах виден фон окна, а StatusBar.backgroundColor
 * система игнорирует. Без этого там оставался фиолетовый фон заставки (splash_background).
 */
class SystemBarsModule(private val reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

  override fun getName(): String = NAME

  @ReactMethod
  fun setWindowBackground(color: String) {
    val parsed = try { Color.parseColor(color) } catch (e: IllegalArgumentException) { return }
    UiThreadUtil.runOnUiThread {
      reactContext.currentActivity?.window?.setBackgroundDrawable(ColorDrawable(parsed))
    }
  }

  companion object {
    const val NAME = "SystemBars"
  }
}
