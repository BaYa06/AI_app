package com.flashcardsapp

import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.uimanager.ViewManager

/** Собственные нативные модули приложения (Kotlin) */
class AppPackage : ReactPackage {
  override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> =
      listOf(
          MultiWindowModule(reactContext),
          SystemBarsModule(reactContext),
          SfxModule(reactContext),
          PlayUpdateModule(reactContext),
          ScreenGuardModule(reactContext),
      )

  override fun createViewManagers(reactContext: ReactApplicationContext): List<ViewManager<*, *>> =
      listOf(NativeMenuAnchorManager())
}
