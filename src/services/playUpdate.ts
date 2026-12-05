/**
 * Обновление через Google Play на Android (plan/new/android_native.md, Kotlin 7–8)
 * @description Обёртка над android/.../PlayUpdateModule.kt и решение мягкого окна.
 * Само окно и загрузку показывает Google Play; JS решает только «когда».
 * В сборках без модуля, в вебе, на iOS и в установке не из Google Play — ничего не делает.
 */
import { NativeEventEmitter, NativeModules, Platform } from 'react-native';
import { RELEASE_GRACE_MS, STORE_OPENED_QUIET_MS, type AppUpdateState } from './appUpdate';

export interface PlayUpdateInfo {
  /** В Google Play есть версия новее */
  available: boolean;
  /** Полноэкранное обновление начато и прервано — его можно продолжить */
  inProgress: boolean;
  /** Мягкое обновление скачано и ждёт установки */
  downloaded: boolean;
  versionCode: number;
  /** Сколько дней Play знает о новой версии на этом устройстве; -1 — неизвестно */
  stalenessDays: number;
  immediateAllowed: boolean;
  flexibleAllowed: boolean;
}

export type PlayUpdateResult = 'accepted' | 'canceled' | 'failed' | 'unavailable';
export type PlayUpdateStatus = 'downloading' | 'downloaded' | 'installed' | 'failed' | 'canceled';

interface PlayUpdateModule {
  getUpdateInfo(): Promise<PlayUpdateInfo | null>;
  startUpdate(type: 'flexible' | 'immediate'): Promise<PlayUpdateResult>;
  completeUpdate(): void;
}

const PlayUpdate: PlayUpdateModule | undefined =
  Platform.OS === 'android' ? NativeModules.PlayUpdate : undefined;

export const isPlayUpdateSupported = !!PlayUpdate;

/** Пакет приложения в Google Play */
export const PLAY_PACKAGE = 'com.baiirbek.flashly';
export const PLAY_MARKET_URL = `market://details?id=${PLAY_PACKAGE}`;
export const PLAY_WEB_URL = `https://play.google.com/store/apps/details?id=${PLAY_PACKAGE}`;

const RELEASE_GRACE_DAYS = Math.round(RELEASE_GRACE_MS / (24 * 60 * 60 * 1000));

export async function getPlayUpdateInfo(): Promise<PlayUpdateInfo | null> {
  if (!PlayUpdate) return null;
  try {
    return await PlayUpdate.getUpdateInfo();
  } catch {
    return null;
  }
}

export async function startPlayUpdate(type: 'flexible' | 'immediate'): Promise<PlayUpdateResult> {
  if (!PlayUpdate) return 'unavailable';
  try {
    return await PlayUpdate.startUpdate(type);
  } catch {
    return 'failed';
  }
}

/** Поставить скачанное мягкое обновление: Play перезапустит приложение */
export function completePlayUpdate(): void {
  PlayUpdate?.completeUpdate();
}

export function subscribePlayUpdateStatus(listener: (status: PlayUpdateStatus) => void) {
  if (!PlayUpdate) return () => {};
  const emitter = new NativeEventEmitter(NativeModules.PlayUpdate);
  const sub = emitter.addListener('PlayUpdateStatus', (e: { status: PlayUpdateStatus }) =>
    listener(e.status)
  );
  return () => sub.remove();
}

/**
 * Мягкое обновление через Play — те же правила, что у окна iOS (decideUpdatePrompt), только
 * «вышла новая версия» знает Google Play, а не сервер:
 * - Play видит версию новее и разрешает мягкое обновление;
 * - Play знает о ней не меньше 3 дней (как RELEASE_GRACE_MS: успеет сработать автообновление);
 *   неизвестно сколько — не ждём;
 * - не в течение 6 часов после согласия на обновление.
 * Заход, тест, сессия, запуск по ссылке проверяет вызывающий (useAppUpdateOnHome).
 */
export function decideAndroidSoftUpdate(
  info: PlayUpdateInfo | null,
  state: AppUpdateState | undefined,
  now: number
): boolean {
  if (!info?.available || !info.flexibleAllowed || info.downloaded) return false;
  if (info.stalenessDays >= 0 && info.stalenessDays < RELEASE_GRACE_DAYS) return false;
  const storeOpenedAt = state?.storeOpenedAt;
  if (storeOpenedAt != null && now - storeOpenedAt < STORE_OPENED_QUIET_MS) return false;
  return true;
}
