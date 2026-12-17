/**
 * Кружки заданий теста (plan/new/test_builder.md, Tests 38): «Задание 2 из 4» и номер каждого
 * задания. Текущее — рамкой, заполненное целиком — закрашено, начатое — светлым фоном.
 * Нажатие — перейти к заданию. Заданий много — кружки прокручиваются вбок.
 */
import React, { useEffect, useRef } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useThemeColors } from '@/store';
import { Text } from '@/components/common';
import { alpha, borderRadius, spacing } from '@/constants';

interface Props {
  page: number;
  progress: { total: number; filled: number }[];
  onPage: (page: number) => void;
}

const SIZE = 30;
const GAP = spacing.xs;

export function ExerciseSteps({ page, progress, onPage }: Props) {
  const colors = useThemeColors();
  const scrollRef = useRef<ScrollView>(null);

  // Текущий кружок всегда на виду
  useEffect(() => {
    scrollRef.current?.scrollTo({ x: Math.max(0, (page - 2) * (SIZE + GAP)), animated: true });
  }, [page]);

  return (
    <View style={st.row}>
      <Text variant="caption" color="secondary" accessibilityRole="header">
        {`Задание ${page + 1} из ${progress.length}`}
      </Text>
      <ScrollView
        ref={scrollRef}
        horizontal
        showsHorizontalScrollIndicator={false}
        style={st.flex}
        contentContainerStyle={st.dots}
      >
        {progress.map((p, k) => {
          const current = k === page;
          const done = p.total > 0 && p.filled === p.total;
          const started = p.filled > 0;
          return (
            <Pressable
              key={k}
              accessibilityRole="button"
              accessibilityState={{ selected: current }}
              accessibilityLabel={`Задание ${k + 1}: заполнено ${p.filled} из ${p.total}`}
              hitSlop={6}
              onPress={() => onPage(k)}
              style={({ pressed }) => [
                st.dot,
                {
                  backgroundColor: done
                    ? colors.primary
                    : started
                      ? alpha(colors.primary, 10)
                      : colors.surfaceMuted,
                  borderColor: current ? colors.primary : 'transparent',
                },
                pressed && { opacity: 0.75 },
              ]}
            >
              <Text
                variant="label"
                style={{
                  color: done ? colors.onPrimary : current ? colors.primary : colors.textSecondary,
                }}
              >
                {k + 1}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

const st = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.s, paddingTop: spacing.xxs },
  dots: { gap: GAP, paddingVertical: 2, flexGrow: 1, justifyContent: 'flex-end' },
  dot: {
    width: SIZE,
    height: SIZE,
    borderRadius: borderRadius.full,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
