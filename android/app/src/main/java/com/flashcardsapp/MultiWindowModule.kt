package com.flashcardsapp

import android.os.Build
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.modules.core.DeviceEventManagerModule

/**
 * Режим нескольких окон (разделённый экран, плавающее окно) — для контроля выхода из теста
 * (plan/done/exam_lockdown.md). По ширине окна его не поймать: на телефоне окна стоят
 * сверху и снизу, ширина не меняется.
 */
class MultiWindowModule(private val reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

  override fun getName(): String = NAME

  init {
    instance = this
  }

  override fun invalidate() {
    if (instance === this) instance = null
    super.invalidate()
  }

  @ReactMethod
  fun isInMultiWindowMode(promise: Promise) {
    // До Android 7 (API 24) нескольких окон нет.
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.N) return promise.resolve(false)
    promise.resolve(reactContext.currentActivity?.isInMultiWindowMode ?: false)
  }

  // Нужны NativeEventEmitter на JS-стороне.
  @ReactMethod fun addListener(eventName: String) {}

  @ReactMethod fun removeListeners(count: Int) {}

  private fun emit(inMultiWindow: Boolean) {
    if (!reactContext.hasActiveReactInstance()) return
    val params = Arguments.createMap().apply { putBoolean("inMultiWindow", inMultiWindow) }
    reactContext
        .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
        .emit(EVENT, params)
  }

  companion object {
    const val NAME = "MultiWindow"
    const val EVENT = "multiWindowChanged"
    private var instance: MultiWindowModule? = null

    fun notifyChanged(inMultiWindow: Boolean) {
      instance?.emit(inMultiWindow)
    }
  }
}
