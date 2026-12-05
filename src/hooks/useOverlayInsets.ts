/**
 * Отступы для содержимого системного окна <Modal>.
 *
 * Android 16+ (targetSdk 36): MainActivity сама отодвигает экран от статус-бара и навигации,
 * поэтому safe-area-context отдаёт нули. А окно <Modal> система рисует под этими полосами —
 * шторка уходила под кнопки «назад / домой». Реальные высоты полос берём у
 * android/.../SystemBarsModule.kt (в старых сборках модуля нет — остаются отступы safe-area).
 */
import { useMemo } from 'react';
import { NativeModules, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

type BarInsets = { top: number; bottom: number };

const SystemBars: { getSystemBarInsets?: () => BarInsets } | undefined =
  Platform.OS === 'android' ? NativeModules.SystemBars : undefined;

function readSystemBarInsets(): BarInsets {
  try {
    return SystemBars?.getSystemBarInsets?.() ?? { top: 0, bottom: 0 };
  } catch {
    return { top: 0, bottom: 0 };
  }
}

export function useOverlayInsets() {
  const insets = useSafeAreaInsets();
  return useMemo(() => {
    const bars = readSystemBarInsets();
    return {
      ...insets,
      top: Math.max(insets.top, bars.top),
      bottom: Math.max(insets.bottom, bars.bottom),
    };
  }, [insets]);
}
