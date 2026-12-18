/**
 * Защита теста (plan/new/test_builder.md, этап 17, Tests 86–88).
 * Android — FLAG_SECURE (ScreenGuardModule.kt): скриншот и запись дают чёрный кадр.
 * iOS — запретить скриншот нельзя (ScreenGuard.swift): узнаём о записи экрана (тест закрываем
 * заглушкой) и о скриншоте после него (счётчик учителю); Android 14+ тоже сообщает о скриншоте.
 * Веб — ничего.
 */
import { NativeEventEmitter, NativeModules, Platform } from 'react-native';

type GuardModule = {
  setSecure?: (on: boolean) => void;
  isCaptured?: () => Promise<boolean>;
  addListener?: (event: string) => void;
  removeListeners?: (count: number) => void;
};

const Native: GuardModule | undefined = NativeModules.ScreenGuard;

/** Android: включить / снять FLAG_SECURE у окна */
export function setScreenSecure(on: boolean): void {
  if (Platform.OS === 'android') Native?.setSecure?.(on);
}

/** iOS: идёт ли запись экрана прямо сейчас */
export async function isScreenCaptured(): Promise<boolean> {
  if (Platform.OS !== 'ios' || !Native?.isCaptured) return false;
  try {
    return await Native.isCaptured();
  } catch {
    return false;
  }
}

/**
 * Запись экрана началась / кончилась (iOS) и скриншот (iOS; Android 14+ — Tests 88);
 * возвращает отписку. Веб и старые сборки без модуля — ничего.
 */
export function subscribeScreenGuard(handlers: {
  onCapture: (captured: boolean) => void;
  onScreenshot: () => void;
}): () => void {
  if ((Platform.OS !== 'ios' && Platform.OS !== 'android') || !Native) return () => {};
  const emitter = new NativeEventEmitter(Native as never);
  const subs = [emitter.addListener('screenshot', () => handlers.onScreenshot())];
  if (Platform.OS === 'ios') {
    subs.push(
      emitter.addListener('captureChanged', (e: { captured?: boolean }) =>
        handlers.onCapture(!!e?.captured)
      )
    );
  }
  return () => subs.forEach((s) => s.remove());
}
