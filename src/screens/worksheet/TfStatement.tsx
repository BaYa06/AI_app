/**
 * Утверждение «Верно / неверно» у ученика (plan/new/test_builder.md, этап 10, Tests 44).
 * Текст целиком, под ним кнопки на всю ширину: True / False (и «Not given», если учитель включил).
 * Выбранная — цветом; повторное нажатие снимает ответ. Порядок кнопок всегда один.
 * VoiceOver: «Утверждение 3: … Выбрано: False», кнопки — переключатели.
 */
import React, { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useThemeColors } from '@/store';
import { Text } from '@/components/common';
import { alpha, borderRadius, spacing } from '@/constants';
import { tfGapOf, tfTextOf, type ViewItem, type WorksheetAnswers } from '@/services/worksheet';

interface Props {
  item: ViewItem;
  number: number;
  answers: WorksheetAnswers;
  onPick: (gapId: string, value: number | null) => void;
  disabled?: boolean;
}

export const TfStatement = memo(function TfStatement({
  item,
  number,
  answers,
  onPick,
  disabled,
}: Props) {
  const colors = useThemeColors();
  const gap = tfGapOf(item);
  if (!gap) return null;
  const text = tfTextOf(item);
  const value = answers[gap.gap];
  const picked = gap.options.find((o) => o.i === value);
  return (
    <View style={st.wrap}>
      <Text
        variant="bodyLarge"
        accessibilityLabel={`Утверждение ${number}: ${text}. ${
          picked ? `Выбрано: ${picked.text}` : 'Ответа нет'
        }`}
      >
        {text}
      </Text>
      <View style={st.row} accessibilityRole="radiogroup">
        {gap.options.map((o) => {
          const on = o.i === value;
          return (
            <Pressable
              key={o.i}
              disabled={disabled}
              accessibilityRole="radio"
              accessibilityLabel={o.text}
              accessibilityState={{ checked: on, disabled }}
              onPress={() => onPick(gap.gap, on ? null : o.i)}
              style={({ pressed }) => [
                st.button,
                {
                  borderColor: on ? colors.primary : colors.border,
                  backgroundColor: on ? alpha(colors.primary, 10) : colors.surface,
                },
                pressed && { opacity: 0.85 },
              ]}
            >
              <Text
                variant="label"
                style={[st.label, { color: on ? colors.primary : colors.textPrimary }]}
              >
                {o.text}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
});

const st = StyleSheet.create({
  wrap: { gap: spacing.s },
  row: { flexDirection: 'row', gap: spacing.xs },
  button: {
    flex: 1,
    minHeight: 48,
    borderWidth: 1.5,
    borderRadius: borderRadius.l,
    paddingHorizontal: spacing.xs,
    paddingVertical: spacing.s,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: { textAlign: 'center' },
});
