/**
 * Текст для чтения в тесте (plan/new/test_builder.md, Tests 75, этап 15): переключатель
 * «Текст / Вопросы» над заданием и сам текст — заголовок и абзацы крупным шрифтом.
 */
import React, { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useThemeColors } from '@/store';
import { Text } from '@/components/common';
import { borderRadius, spacing } from '@/constants';
import { triggerHaptic } from '@/utils/haptic';
import { readingParagraphs, type ReadingTab } from '@/services/worksheet';

export const ReadingSwitch = memo(function ReadingSwitch({
  tab,
  questionsLabel,
  onTab,
}: {
  tab: ReadingTab;
  questionsLabel: string;
  onTab: (tab: ReadingTab) => void;
}) {
  const colors = useThemeColors();
  const tabs: { id: ReadingTab; label: string }[] = [
    { id: 'text', label: 'Текст' },
    { id: 'questions', label: questionsLabel },
  ];
  return (
    <View
      style={[st.segmented, { backgroundColor: colors.surfaceMuted }]}
      accessibilityRole="tablist"
    >
      {tabs.map((t) => {
        const active = tab === t.id;
        return (
          <Pressable
            key={t.id}
            hitSlop={{ top: spacing.xxs, bottom: spacing.xxs }}
            onPress={() => {
              if (active) return;
              triggerHaptic('selection');
              onTab(t.id);
            }}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            style={[st.segment, active && { backgroundColor: colors.surface }]}
          >
            <Text variant={active ? 'label' : 'bodySmall'} color={active ? 'primary' : 'secondary'}>
              {t.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
});

export const ReadingText = memo(function ReadingText({
  text,
}: {
  text: { title?: string; body: string };
}) {
  return (
    <View style={st.text}>
      {text.title ? (
        <Text variant="h3" accessibilityRole="header">
          {text.title}
        </Text>
      ) : null}
      {readingParagraphs(text.body).map((p, k) => (
        <Text key={k} variant="bodyLarge">
          {p}
        </Text>
      ))}
    </View>
  );
});

const st = StyleSheet.create({
  segmented: {
    flexDirection: 'row',
    padding: spacing.xxs,
    borderRadius: borderRadius.m,
  },
  segment: {
    flex: 1,
    minHeight: 36,
    borderRadius: borderRadius.s,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: { gap: spacing.m },
});
