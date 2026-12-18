/**
 * Заглушка поверх теста и разбора, пока на iPhone идёт запись экрана, AirPlay или повтор экрана
 * (plan/new/test_builder.md, Tests 87). Время теста при этом идёт.
 */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { EyeOff } from 'lucide-react-native';
import { useThemeColors } from '@/store';
import { Text } from '@/components/common';
import { spacing } from '@/constants';

export function CaptureCover({ duringTest }: { duringTest: boolean }) {
  const colors = useThemeColors();
  return (
    <View
      style={[StyleSheet.absoluteFill, st.box, { backgroundColor: colors.background }]}
      accessibilityViewIsModal
      accessibilityLiveRegion="assertive"
    >
      <EyeOff size={40} color={colors.textSecondary} />
      <Text variant="h3" align="center">
        {duringTest ? 'Идёт запись экрана — тест скрыт' : 'Идёт запись экрана — разбор скрыт'}
      </Text>
      <Text color="secondary" align="center">
        {duringTest
          ? 'Останови запись или повтор экрана, чтобы продолжить. Время теста идёт.'
          : 'Останови запись или повтор экрана, чтобы увидеть разбор.'}
      </Text>
    </View>
  );
}

const st = StyleSheet.create({
  box: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.m,
    padding: spacing.xl,
    zIndex: 100,
  },
});
