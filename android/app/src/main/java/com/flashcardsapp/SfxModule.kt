package com.flashcardsapp

import android.media.AudioAttributes
import android.media.SoundPool
import android.util.Log
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

/**
 * Короткие звуки интерфейса на SoundPool (plan/new/android_native.md, Kotlin 1).
 *
 * react-native-sound играет их через MediaPlayer: задержка на каждом звуке, а в его stop()
 * приложение падало при старте сессии. SoundPool держит звуки в памяти и играет сразу.
 * Файлы — из android/app/src/main/assets (wav, aapt их не сжимает — openFd работает).
 * Озвучка слов (speech.ts) остаётся на react-native-sound: там файлы длинные.
 */
class SfxModule(reactContext: ReactApplicationContext) : ReactContextBaseJavaModule(reactContext) {

  override fun getName(): String = NAME

  private val lock = Any()
  private var pool: SoundPool? = null
  /** имя файла → id звука в SoundPool */
  private val soundIds = HashMap<String, Int>()
  /** id звука → загружен */
  private val loaded = HashSet<Int>()
  /** Звук попросили сыграть, пока он грузился: id звука → громкость */
  private val pendingPlay = HashMap<Int, Float>()
  /** имя файла → последний запущенный поток (для stop) */
  private val streams = HashMap<String, Int>()

  private fun pool(): SoundPool =
      pool
          ?: SoundPool.Builder()
              .setMaxStreams(MAX_STREAMS)
              .setAudioAttributes(
                  AudioAttributes.Builder()
                      .setUsage(AudioAttributes.USAGE_GAME)
                      .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                      .build())
              .build()
              .also { created ->
                created.setOnLoadCompleteListener { p, soundId, status ->
                  val volume =
                      synchronized(lock) {
                        if (status == 0) loaded.add(soundId)
                        pendingPlay.remove(soundId)
                      }
                  if (status != 0) {
                    Log.w(NAME, "Не загрузился звук $soundId, status=$status")
                    return@setOnLoadCompleteListener
                  }
                  if (volume != null) {
                    val stream = p.play(soundId, volume, volume, 1, 0, 1f)
                    synchronized(lock) {
                      soundIds.entries.firstOrNull { it.value == soundId }?.let { streams[it.key] = stream }
                    }
                  }
                }
                pool = created
              }

  /** Загружает файл, если ещё не загружен. null — файла нет. Вызывать под lock. */
  private fun soundIdFor(name: String): Int? {
    soundIds[name]?.let { return it }
    return try {
      reactApplicationContext.assets.openFd(name).use { fd ->
        pool().load(fd, 1).also { soundIds[name] = it }
      }
    } catch (e: Exception) {
      Log.w(NAME, "Нет звука $name", e)
      null
    }
  }

  @ReactMethod
  fun preload(name: String) {
    synchronized(lock) { soundIdFor(name) }
  }

  @ReactMethod
  fun play(name: String, volume: Double) {
    val v = volume.toFloat().coerceIn(0f, 1f)
    synchronized(lock) {
      val id = soundIdFor(name) ?: return
      if (id in loaded) {
        streams[name] = pool().play(id, v, v, 1, 0, 1f)
      } else {
        // Ещё грузится — сыграет слушатель загрузки
        pendingPlay[id] = v
      }
    }
  }

  @ReactMethod
  fun stop(name: String) {
    synchronized(lock) {
      soundIds[name]?.let { pendingPlay.remove(it) }
      streams.remove(name)?.let { pool?.stop(it) }
    }
  }

  override fun invalidate() {
    synchronized(lock) {
      pool?.release()
      pool = null
      soundIds.clear()
      loaded.clear()
      pendingPlay.clear()
      streams.clear()
    }
    super.invalidate()
  }

  companion object {
    const val NAME = "Sfx"
    private const val MAX_STREAMS = 6
  }
}
