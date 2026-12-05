/**
 * Экран «Нужно обновить Flashly» на Android (plan/new/android_native.md, Kotlin 8)
 * @description Android-пара обязательного окна iOS (AppUpdateSheet.swift): поверх всего
 * приложения, не закрывается, «назад» не уводит под него. Тексты — как на iOS.
 * - Появился — один раз за запуск сразу открываем полноэкранное обновление Google Play.
 * - «Обновить» — снова оно; Play обновления не видит (установка не из Play, версия ещё не
 *   дошла) — страница приложения в Google Play.
 * - Вернулись в приложение посреди обновления — Play просит продолжить его, продолжаем.
 */
import React, { useCallback, useEffect, useRef } from 'react';
import { AppState, BackHandler, Linking, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useThemeColors } from '@/store';
import { Text } from '@/components/common/Text';
import { Button } from '@/components/ui/Button';
import { screenPadding, spacing } from '@/constants';
import { markStoreOpened } from '@/services/appUpdate';
import {
  PLAY_MARKET_URL,
  PLAY_WEB_URL,
  getPlayUpdateInfo,
  startPlayUpdate,
} from '@/services/playUpdate';
import { log } from '@/utils/logger';

/** Полноэкранное обновление Play; нельзя — страница в Google Play */
async function updateNow(): Promise<void> {
  markStoreOpened();
  const info = await getPlayUpdateInfo();
  if (info && (info.inProgress || (info.available && info.immediateAllowed))) {
    const result = await startPlayUpdate('immediate');
    if (result !== 'unavailable' && result !== 'failed') return;
  }
  try {
    await Linking.openURL(PLAY_MARKET_URL);
  } catch {
    Linking.openURL(PLAY_WEB_URL).catch((e) =>
      log.warn('AppUpdate', 'Не удалось открыть Google Play', e)
    );
  }
}

let autoStartedThisRun = false;

export function AndroidForceUpdate() {
  const colors = useThemeColors();
  // Слой в основном окне (не <Modal>) — обычные отступы экрана
  const insets = useSafeAreaInsets();
  const busy = useRef(false);

  const onUpdate = useCallback(() => {
    if (busy.current) return;
    busy.current = true;
    updateNow().finally(() => {
      busy.current = false;
    });
  }, []);

  useEffect(() => {
    if (!autoStartedThisRun) {
      autoStartedThisRun = true;
      onUpdate();
    }
    // Обновление начали и свернули приложение — Play требует продолжить его при возвращении
    const appState = AppState.addEventListener('change', (next) => {
      if (next !== 'active') return;
      getPlayUpdateInfo().then((info) => {
        if (info?.inProgress) startPlayUpdate('immediate');
      });
    });
    // «Назад» не уводит под экран
    const back = BackHandler.addEventListener('hardwareBackPress', () => true);
    return () => {
      appState.remove();
      back.remove();
    };
  }, [onUpdate]);

  return (
    <View
      style={[
        StyleSheet.absoluteFill,
        styles.root,
        {
          backgroundColor: colors.background,
          paddingTop: insets.top + spacing.xl,
          paddingBottom: insets.bottom + spacing.xl,
        },
      ]}
      accessibilityViewIsModal
    >
      <View style={styles.body}>
        <Text variant="h1" align="center">
          Нужно обновить Flashly
        </Text>
        <Text variant="body" color="secondary" align="center" style={styles.text}>
          Эта версия больше не работает. Обнови приложение, чтобы продолжить: наборы и прогресс
          сохранятся.
        </Text>
      </View>
      <Button title="Обновить" fullWidth onPress={onUpdate} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    paddingHorizontal: screenPadding,
    zIndex: 1000,
    elevation: 1000,
  },
  body: {
    flex: 1,
    justifyContent: 'center',
  },
  text: {
    marginTop: spacing.m,
  },
});
