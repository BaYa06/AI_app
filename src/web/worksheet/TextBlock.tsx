/**
 * Текст для чтения у задания (plan/new/test_builder.md, Tests 74): заголовок, текст со счётчиком,
 * «Убрать текст». Ученик видит текст на вкладке «Текст», вопросы — на вкладке «Вопрос».
 */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { BookOpen, Trash2 } from 'lucide-react-native';
import { useThemeColors } from '@/store';
import { borderRadius, spacing } from '@/constants';
import { Text } from '@/components/common/Text';
import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/TextField';
import { nextText, textCountText } from './editorLogic';
import { LIMITS, type ExerciseText } from './model';

export function TextBlock({
  text,
  onChange,
  onClose,
}: {
  text: ExerciseText | undefined;
  onChange: (text: ExerciseText | undefined) => void;
  onClose: () => void;
}) {
  const colors = useThemeColors();
  const over = (text?.body.length ?? 0) > LIMITS.text;
  return (
    <View style={[styles.box, { borderColor: colors.border }]}>
      <View style={styles.head}>
        <BookOpen size={18} color={colors.textSecondary} />
        <Text variant="label" style={styles.flex}>
          Текст для чтения
        </Text>
        <Text
          variant="caption"
          color={over ? undefined : 'secondary'}
          style={over ? { color: colors.error } : undefined}
        >
          {textCountText(text?.body)}
        </Text>
      </View>
      <TextField
        label="Заголовок (необязательно)"
        value={text?.title ?? ''}
        onChangeText={(title) => onChange(nextText(text, { title }))}
        maxLength={LIMITS.textTitle}
        placeholder="Например: Annas Woche"
      />
      <TextField
        label="Текст"
        value={text?.body ?? ''}
        onChangeText={(body) => onChange(nextText(text, { body }))}
        multiline
        maxLength={LIMITS.text}
        placeholder="Текст, который ученик читает перед вопросами"
        hint="Абзацы — через пустую строку. Ученик видит текст на вкладке «Текст», вопросы — на вкладке «Вопрос»."
      />
      <View style={styles.row}>
        <Button
          variant="quiet"
          size="s"
          tone="secondary"
          icon={Trash2}
          title="Убрать текст"
          onPress={() => {
            onChange(undefined);
            onClose();
          }}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    borderWidth: 1,
    borderRadius: borderRadius.m,
    padding: spacing.m,
    gap: spacing.s,
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.s },
  flex: { flex: 1 },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.s },
});
