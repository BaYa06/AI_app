/**
 * Предложение над вариантами в шторке выбора (plan/new/test_builder.md, Tests 39).
 * Шторка закрывает текст теста, поэтому предложение показываем здесь целиком: ответы в других
 * пропусках подставлены, текущий пропуск выделен (выбранный вариант или «___»).
 */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useThemeColors } from '@/store';
import { Text } from '@/components/common';
import { alpha, borderRadius, spacing } from '@/constants';
import {
  sentenceLabel,
  sentenceSegments,
  type ViewItem,
  type WorksheetAnswers,
} from '@/services/worksheet';

interface Props {
  item: ViewItem;
  answers: WorksheetAnswers;
  gapId: string;
}

export function ChoiceSentence({ item, answers, gapId }: Props) {
  const colors = useThemeColors();
  const segments = sentenceSegments(item, answers, gapId);
  return (
    <View
      style={[st.box, { backgroundColor: colors.surfaceMuted }]}
      accessible
      accessibilityLabel={sentenceLabel(segments)}
    >
      <Text variant="bodyLarge" style={st.text}>
        {segments.map((s, k) => {
          if (s.kind === 'text') return s.text;
          if (s.kind === 'answer') {
            return (
              <Text
                key={k}
                variant="bodyLarge"
                style={{ color: s.empty ? colors.textTertiary : colors.textSecondary }}
              >
                {s.text}
              </Text>
            );
          }
          return (
            <Text
              key={k}
              variant="bodyLarge"
              style={[
                st.current,
                { color: colors.primary, backgroundColor: alpha(colors.primary, 20) },
              ]}
            >
              {s.empty ? ' ___ ' : ` ${s.text} `}
            </Text>
          );
        })}
      </Text>
    </View>
  );
}

const st = StyleSheet.create({
  box: { borderRadius: borderRadius.l, padding: spacing.m },
  text: { lineHeight: 28 },
  current: { fontWeight: '700' },
});
