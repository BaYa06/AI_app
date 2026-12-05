package com.flashcardsapp

import android.graphics.Color
import android.graphics.drawable.ColorDrawable
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.UiThreadUtil
import com.facebook.react.bridge.WritableMap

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

  /**
   * Высота системных полос, dp. На Android 16+ окна <Modal> рисуются под статус-баром и
   * навигацией, а safe-area-context отдаёт нули (MainActivity съела отступы) — шторки
   * берут отступы отсюда. До Android 16 — нули: там Modal под навигацию не заходит.
   */
  @ReactMethod(isBlockingSynchronousMethod = true)
  fun getSystemBarInsets(): WritableMap {
    val density = reactContext.resources.displayMetrics.density
    return Arguments.createMap().apply {
      putDouble("top", insetTop / density.toDouble())
      putDouble("bottom", insetBottom / density.toDouble())
    }
  }

  companion object {
    const val NAME = "SystemBars"

    /** px, пишет MainActivity из своего слушателя отступов (только Android 16+). */
    @Volatile var insetTop = 0
    @Volatile var insetBottom = 0
  }
}
