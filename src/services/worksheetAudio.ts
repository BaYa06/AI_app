/**
 * Аудио в тесте на телефоне (plan/new/test_builder.md, Tests 62): скачать файлы до таймера и
 * проиграть из папки приложения. iOS / Android — react-native-fs + react-native-sound (категория
 * Playback ставится в src/utils/sound.ts — звук идёт и в беззвучном режиме). Веб — <audio> по
 * адресу R2, без скачивания.
 */
import { Image, Platform } from 'react-native';
import { log } from '@/utils/logger';
import { audioFileName, testFileKeys, type WorksheetAudioFiles } from './worksheet';
import '@/utils/sound'; // категория Playback для react-native-sound

/* eslint-disable @typescript-eslint/no-explicit-any */
let RNFS: any | null = null;
let Sound: any | null = null;
if (Platform.OS !== 'web') {
  try {
    const fs = require('react-native-fs');
    RNFS = fs?.default ?? fs;
    const snd = require('react-native-sound');
    Sound = snd?.default ?? snd;
  } catch (e) {
    log.warn('WorksheetAudio', 'native audio modules unavailable', e);
  }
}

const dir = () => `${RNFS.CachesDirectoryPath}/worksheet-files`;

/**
 * Скачивает файлы, которых ещё нет (повторный вход не качает заново). → ключ → путь или адрес.
 * Ошибка — бросает: экран покажет «Повторить».
 */
export async function downloadAudioFiles(
  prepared: WorksheetAudioFiles,
  onProgress?: (done: number, total: number) => void
): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  const keys = testFileKeys(prepared);
  const { baseUrl } = prepared;
  if (!keys.length) return out;
  if (!baseUrl) throw new Error('no audio base url');
  if (!RNFS) {
    // Веб: <audio> сам качает по адресу; картинки заранее кладём в кэш браузера (Tests 70),
    // чтобы после старта таймера они открывались сразу
    let done = 0;
    for (const key of keys) {
      const url = `${baseUrl}/${key}`;
      out[key] = url;
      if (isImageKey(key)) await Image.prefetch(url);
      done += 1;
      onProgress?.(done, keys.length);
    }
    return out;
  }
  await RNFS.mkdir(dir()).catch(() => undefined);
  let done = 0;
  for (const key of keys) {
    const f = { key };
    const path = `${dir()}/${audioFileName(f.key)}`;
    const ok = await RNFS.stat(path)
      .then((s: { size: number }) => Number(s.size) > 0)
      .catch(() => false);
    if (!ok) {
      const tmp = `${path}.part`;
      const res = await RNFS.downloadFile({ fromUrl: `${baseUrl}/${f.key}`, toFile: tmp }).promise;
      if (res.statusCode !== 200) {
        await RNFS.unlink(tmp).catch(() => undefined);
        throw new Error(`audio download ${res.statusCode}`);
      }
      await RNFS.moveFile(tmp, path);
    }
    out[f.key] = path;
    done += 1;
    onProgress?.(done, keys.length);
  }
  return out;
}

/** Картинка вопроса (p/), а не аудио (s/) */
export function isImageKey(key: string): boolean {
  return key.startsWith('p/');
}

/** Адрес для <Image>: скачанный файл (file://) или адрес в вебе */
export function localImageUri(src: string | undefined): string | undefined {
  if (!src) return undefined;
  return /^(https?|file):/.test(src) ? src : `file://${src}`;
}

/** Один плеер на файл: play / pause, время; перемотки нет */
export interface AudioPlayer {
  play(onEnd: () => void): void;
  pause(): void;
  /** С начала (новое прослушивание) */
  restart(onEnd: () => void): void;
  position(): Promise<number>;
  release(): void;
}

export function loadAudioPlayer(src: string): Promise<AudioPlayer> {
  if (!Sound) return Promise.resolve(webPlayer(src));
  return new Promise((resolve, reject) => {
    const sound = new Sound(src, '', (err: unknown) => {
      if (err) {
        reject(err);
        return;
      }
      const play = (onEnd: () => void) =>
        sound.play((success: boolean) => {
          if (success) onEnd();
        });
      resolve({
        play,
        pause: () => sound.pause(),
        restart: (onEnd) => {
          sound.stop(() => play(onEnd));
        },
        position: () => new Promise((r) => sound.getCurrentTime((t: number) => r(t || 0))),
        release: () => {
          sound.stop();
          sound.release();
        },
      });
    });
  });
}

function webPlayer(src: string): AudioPlayer {
  const el = new Audio(src);
  el.preload = 'auto';
  let onEnded: (() => void) | null = null;
  el.onended = () => onEnded?.();
  return {
    play: (onEnd) => {
      onEnded = onEnd;
      el.play().catch((e) => log.warn('WorksheetAudio', 'web play failed', e));
    },
    pause: () => el.pause(),
    restart: (onEnd) => {
      el.currentTime = 0;
      onEnded = onEnd;
      el.play().catch((e) => log.warn('WorksheetAudio', 'web play failed', e));
    },
    position: () => Promise.resolve(el.currentTime || 0),
    release: () => {
      el.pause();
      el.src = '';
    },
  };
}
