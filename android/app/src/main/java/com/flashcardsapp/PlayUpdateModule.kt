package com.flashcardsapp

import android.app.Activity
import android.content.Intent
import com.facebook.react.bridge.ActivityEventListener
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.modules.core.DeviceEventManagerModule
import com.google.android.play.core.appupdate.AppUpdateManager
import com.google.android.play.core.appupdate.AppUpdateManagerFactory
import com.google.android.play.core.appupdate.AppUpdateOptions
import com.google.android.play.core.install.InstallStateUpdatedListener
import com.google.android.play.core.install.model.AppUpdateType
import com.google.android.play.core.install.model.InstallStatus
import com.google.android.play.core.install.model.UpdateAvailability

/**
 * Обновление внутри приложения через Google Play (plan/new/android_native.md, Kotlin 6) —
 * Android-пара окна «Вышла новая версия» (ios/FlashcardsApp/AppUpdateSheet.swift).
 *
 * Kotlin ничего не решает: когда и какое обновление — решает JS (src/services/playUpdate.ts).
 * - getUpdateInfo() → { available, inProgress, downloaded, versionCode, stalenessDays,
 *   immediateAllowed, flexibleAllowed } или null: приложение поставлено не из Google Play,
 *   Play недоступен.
 * - startUpdate('flexible' | 'immediate') → 'accepted' | 'canceled' | 'failed' | 'unavailable'.
 *   flexible — Play спрашивает согласие и качает фоном; immediate — полноэкранное обновление.
 * - completeUpdate() — поставить скачанное (в фоне Play ставит без показа экрана перезапуска).
 * - Событие PlayUpdateStatus { status: downloading | downloaded | installed | failed | canceled }.
 */
class PlayUpdateModule(private val reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext), ActivityEventListener {

  override fun getName(): String = NAME

  private val manager: AppUpdateManager by lazy { AppUpdateManagerFactory.create(reactContext) }
  private var pendingStart: Promise? = null
  private var installListener: InstallStateUpdatedListener? = null

  init {
    reactContext.addActivityEventListener(this)
  }

  @ReactMethod
  fun getUpdateInfo(promise: Promise) {
    manager.appUpdateInfo
        .addOnSuccessListener { info ->
          promise.resolve(
              Arguments.createMap().apply {
                putBoolean(
                    "available", info.updateAvailability() == UpdateAvailability.UPDATE_AVAILABLE)
                putBoolean(
                    "inProgress",
                    info.updateAvailability() ==
                        UpdateAvailability.DEVELOPER_TRIGGERED_UPDATE_IN_PROGRESS)
                putBoolean("downloaded", info.installStatus() == InstallStatus.DOWNLOADED)
                putInt("versionCode", info.availableVersionCode())
                putInt("stalenessDays", info.clientVersionStalenessDays() ?: -1)
                putBoolean("immediateAllowed", info.isUpdateTypeAllowed(AppUpdateType.IMMEDIATE))
                putBoolean("flexibleAllowed", info.isUpdateTypeAllowed(AppUpdateType.FLEXIBLE))
              })
        }
        // Не из Google Play (сборка с компьютера, другой магазин) или Play недоступен
        .addOnFailureListener { promise.resolve(null) }
  }

  @ReactMethod
  fun startUpdate(type: String, promise: Promise) {
    val activity = currentActivity ?: return promise.resolve("unavailable")
    val updateType = if (type == "immediate") AppUpdateType.IMMEDIATE else AppUpdateType.FLEXIBLE
    manager.appUpdateInfo
        .addOnSuccessListener { info ->
          val availability = info.updateAvailability()
          val canStart =
              (availability == UpdateAvailability.UPDATE_AVAILABLE &&
                  info.isUpdateTypeAllowed(updateType)) ||
                  // Полноэкранное обновление прервали (свернули приложение) — продолжаем его
                  (updateType == AppUpdateType.IMMEDIATE &&
                      availability == UpdateAvailability.DEVELOPER_TRIGGERED_UPDATE_IN_PROGRESS)
          if (!canStart) {
            promise.resolve("unavailable")
            return@addOnSuccessListener
          }
          if (updateType == AppUpdateType.FLEXIBLE) listenInstallState()
          pendingStart?.resolve("canceled")
          pendingStart = promise
          val started =
              try {
                manager.startUpdateFlowForResult(
                    info, activity, AppUpdateOptions.newBuilder(updateType).build(), REQUEST_CODE)
              } catch (e: Exception) {
                false
              }
          if (!started) {
            pendingStart = null
            promise.resolve("failed")
          }
        }
        .addOnFailureListener { promise.resolve("unavailable") }
  }

  @ReactMethod
  fun completeUpdate() {
    manager.completeUpdate()
  }

  // Нужны NativeEventEmitter на JS-стороне.
  @ReactMethod fun addListener(eventName: String) {}

  @ReactMethod fun removeListeners(count: Int) {}

  private fun listenInstallState() {
    if (installListener != null) return
    val listener = InstallStateUpdatedListener { state ->
      val status =
          when (state.installStatus()) {
            InstallStatus.PENDING,
            InstallStatus.DOWNLOADING -> "downloading"
            InstallStatus.DOWNLOADED -> "downloaded"
            InstallStatus.INSTALLED -> "installed"
            InstallStatus.FAILED -> "failed"
            InstallStatus.CANCELED -> "canceled"
            else -> null
          } ?: return@InstallStateUpdatedListener
      emit(status)
      if (status == "installed" || status == "failed" || status == "canceled") stopListening()
    }
    installListener = listener
    manager.registerListener(listener)
  }

  private fun stopListening() {
    installListener?.let { manager.unregisterListener(it) }
    installListener = null
  }

  private fun emit(status: String) {
    if (!reactContext.hasActiveReactInstance()) return
    val params = Arguments.createMap().apply { putString("status", status) }
    reactContext
        .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
        .emit(EVENT, params)
  }

  override fun onActivityResult(
      activity: Activity?,
      requestCode: Int,
      resultCode: Int,
      data: Intent?
  ) {
    if (requestCode != REQUEST_CODE) return
    val promise = pendingStart ?: return
    pendingStart = null
    promise.resolve(
        when (resultCode) {
          Activity.RESULT_OK -> "accepted"
          Activity.RESULT_CANCELED -> "canceled"
          else -> "failed"
        })
  }

  override fun onNewIntent(intent: Intent?) {}

  override fun invalidate() {
    stopListening()
    reactContext.removeActivityEventListener(this)
    pendingStart?.resolve("canceled")
    pendingStart = null
    super.invalidate()
  }

  companion object {
    const val NAME = "PlayUpdate"
    const val EVENT = "PlayUpdateStatus"
    private const val REQUEST_CODE = 4701
  }
}
