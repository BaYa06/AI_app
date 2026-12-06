package com.flashcardsapp

import android.text.SpannableString
import android.text.style.ForegroundColorSpan
import android.view.ContextThemeWrapper
import androidx.appcompat.widget.PopupMenu
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.ReactContext
import com.facebook.react.bridge.ReadableArray
import com.facebook.react.uimanager.ThemedReactContext
import com.facebook.react.uimanager.ViewGroupManager
import com.facebook.react.uimanager.annotations.ReactProp
import com.facebook.react.uimanager.events.RCTEventEmitter
import com.facebook.react.views.view.ReactViewGroup

/**
 * Системное меню у кнопки (plan/new/android_native.md, Kotlin 3) — Android-пара
 * ios/FlashcardsApp/NativeMenuButton.swift.
 *
 * Саму кнопку (иконку, отклик на нажатие) рисует JS внутри этого вида; нажатие шлёт команду
 * `show`, и PopupMenu открывается у кнопки. Пункты: [{ id, title, destructive?, disabled? }],
 * выбор — событие onMenuSelect { id }. Тема меню — тема приложения (dark), а не системная:
 * в Flashly её выбирают в настройках.
 */
class NativeMenuAnchorManager : ViewGroupManager<NativeMenuAnchorManager.AnchorView>() {

  class AnchorView(context: ThemedReactContext) : ReactViewGroup(context) {
    var items: ReadableArray? = null
    var dark = false
    var destructiveColor: Int? = null
    private var menu: PopupMenu? = null

    fun show() {
      val list = items ?: return
      if (list.size() == 0 || menu != null) return
      val theme =
          if (dark) androidx.appcompat.R.style.Theme_AppCompat
          else androidx.appcompat.R.style.Theme_AppCompat_Light
      val popup = PopupMenu(ContextThemeWrapper(context, theme), this)
      val ids = ArrayList<String>()
      for (i in 0 until list.size()) {
        val item = list.getMap(i) ?: continue
        val id = item.getString("id") ?: continue
        val title = item.getString("title") ?: continue
        val destructive = item.hasKey("destructive") && item.getBoolean("destructive")
        val color = destructiveColor
        val text: CharSequence =
            if (destructive && color != null) {
              SpannableString(title).apply {
                setSpan(ForegroundColorSpan(color), 0, title.length, 0)
              }
            } else title
        val menuItem = popup.menu.add(0, ids.size, ids.size, text)
        menuItem.isEnabled = !(item.hasKey("disabled") && item.getBoolean("disabled"))
        ids.add(id)
      }
      popup.setOnMenuItemClickListener { menuItem ->
        ids.getOrNull(menuItem.itemId)?.let { emitSelect(it) }
        true
      }
      popup.setOnDismissListener { menu = null }
      menu = popup
      popup.show()
    }

    fun dismiss() {
      menu?.dismiss()
      menu = null
    }

    @Suppress("DEPRECATION")
    private fun emitSelect(id: String) {
      val params = Arguments.createMap().apply { putString("id", id) }
      (context as ReactContext)
          .getJSModule(RCTEventEmitter::class.java)
          .receiveEvent(this.id, EVENT, params)
    }
  }

  override fun getName(): String = NAME

  override fun createViewInstance(context: ThemedReactContext): AnchorView = AnchorView(context)

  @ReactProp(name = "items")
  fun setItems(view: AnchorView, items: ReadableArray?) {
    view.items = items
  }

  @ReactProp(name = "dark")
  fun setDark(view: AnchorView, dark: Boolean) {
    view.dark = dark
  }

  @ReactProp(name = "destructiveColor", customType = "Color")
  fun setDestructiveColor(view: AnchorView, color: Int?) {
    view.destructiveColor = color
  }

  override fun receiveCommand(root: AnchorView, commandId: String, args: ReadableArray?) {
    if (commandId == "show") root.show()
  }

  override fun onDropViewInstance(view: AnchorView) {
    view.dismiss()
    super.onDropViewInstance(view)
  }

  // Свои события BaseViewManager (topAccessibilityAction) не теряем
  override fun getExportedCustomDirectEventTypeConstants(): Map<String, Any> =
      (super.getExportedCustomDirectEventTypeConstants() ?: emptyMap<String, Any>()) +
          mapOf(EVENT to mapOf("registrationName" to "onMenuSelect"))

  companion object {
    const val NAME = "NativeMenuAnchor"
    const val EVENT = "topMenuSelect"
  }
}
