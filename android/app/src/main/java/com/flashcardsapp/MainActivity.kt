package com.flashcardsapp

import android.os.Build
import android.os.Bundle
import android.view.View
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import com.facebook.react.ReactActivity
import com.facebook.react.ReactActivityDelegate
import com.facebook.react.defaults.DefaultNewArchitectureEntryPoint.fabricEnabled
import com.facebook.react.defaults.DefaultReactActivityDelegate

class MainActivity : ReactActivity() {

  /**
   * Returns the name of the main component registered from JavaScript. This is used to schedule
   * rendering of the component.
   */
  override fun getMainComponentName(): String = "FlashcardsApp"

  /**
   * Returns the instance of the [ReactActivityDelegate]. We use [DefaultReactActivityDelegate]
   * which allows you to enable New Architecture with a single boolean flags [fabricEnabled]
   */
  override fun createReactActivityDelegate(): ReactActivityDelegate =
      DefaultReactActivityDelegate(this, mainComponentName, fabricEnabled)

  override fun onCreate(savedInstanceState: Bundle?) {
    // null, а не savedInstanceState: react-native-screens запрещает восстанавливать свои
    // фрагменты. Когда система убила процесс в фоне (часто на MIUI), при следующем запуске
    // приложение падало с «Screen fragments should never be restored». Состояние экранов
    // всё равно восстанавливает JS.
    super.onCreate(null)
    // Android 16+ при targetSdk 36 всегда рисует приложение под статус-баром, навигацией и
    // клавиатурой (edge-to-edge), отказаться нельзя, adjustResize не работает. RN 0.73 к этому
    // не готов, поэтому сами отодвигаем содержимое — экран выглядит как раньше, а
    // safe-area-context видит нулевые отступы (считает их по реальной рамке экрана).
    // На Android 15 то же делает windowOptOutEdgeToEdgeEnforcement (values-v35/styles.xml).
    // Убрать после обновления RN (plan/new/rn_upgrade.md).
    if (Build.VERSION.SDK_INT >= 36) {
      val content = findViewById<View>(android.R.id.content)
      ViewCompat.setOnApplyWindowInsetsListener(content) { view, insets ->
        val bars = insets.getInsets(
            WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
        val ime = insets.getInsets(WindowInsetsCompat.Type.ime())
        view.setPadding(bars.left, bars.top, bars.right, maxOf(bars.bottom, ime.bottom))
        SystemBarsModule.insetTop = bars.top
        SystemBarsModule.insetBottom = bars.bottom
        WindowInsetsCompat.CONSUMED
      }
    }
  }

  /** Разделённый экран / плавающее окно включили или выключили — сообщить в JS. */
  // Версия с одним параметром вызывается и на Android 7 (API 24–25), и на новых.
  @Suppress("DEPRECATION", "OVERRIDE_DEPRECATION")
  override fun onMultiWindowModeChanged(isInMultiWindowMode: Boolean) {
    super.onMultiWindowModeChanged(isInMultiWindowMode)
    MultiWindowModule.notifyChanged(isInMultiWindowMode)
  }
}
