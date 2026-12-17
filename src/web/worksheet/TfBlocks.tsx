/**
 * «Верно / неверно» в редакторе теста (plan/new/test_builder.md, этап 10, Tests 43): строка
 * утверждения с кнопками ответа (True / False / Not given на языке теста) и форма текста.
 * Верный ответ меняется одним нажатием на кнопку в строке; текст — в форме (Enter — готово).
 */
import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { ArrowDown, ArrowUp, Pencil, Trash2 } from 'lucide-react-native';
import { useThemeColors } from '@/store';
import { alpha, borderRadius, spacing } from '@/constants';
import { Text } from '@/components/common/Text';
import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/TextField';
import { shortMessage, tfGap, tfText } from './editorLogic';
import { LIMITS, tfOptions, type Item, type Lang } from './model';

/** Кнопки ответа: выбранная — цветом; без onPick — только показ */
export function TfAnswer({
  options,
  correct,
  onPick,
  label,
}: {
  options: string[];
  correct: number | null;
  onPick?: (i: number) => void;
  label: string;
}) {
  const colors = useThemeColors();
  return (
    <View role="radiogroup" accessibilityLabel={label} style={styles.answers}>
      {options.map((o, i) => {
        const on = correct === i;
        return (
          <Pressable
            key={o}
            role="radio"
            accessibilityState={{ selected: on }}
            accessibilityLabel={on ? `${o}, верный ответ` : `${o}: сделать верным`}
            disabled={!onPick}
            onPress={() => onPick?.(i)}
            style={[
              styles.answer,
              {
                borderColor: on ? colors.success : colors.border,
                backgroundColor: on ? alpha(colors.success, 10) : colors.surface,
              },
            ]}
          >
            <Text
              variant="bodySmall"
              style={{ color: on ? colors.successText : colors.textSecondary, fontWeight: '600' }}
            >
              {o}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function TfRow({
  item,
  number,
  first,
  last,
  lang,
  notGiven,
  problems,
  onEdit,
  onPick,
  onMove,
  onRemove,
}: {
  item: Item;
  number: number;
  first: boolean;
  last: boolean;
  lang: Lang;
  notGiven: boolean;
  problems: string[];
  onEdit: () => void;
  onPick: (correct: number) => void;
  onMove: (delta: number) => void;
  onRemove: () => void;
}) {
  const colors = useThemeColors();
  const [hover, setHover] = useState(false);
  const gap = tfGap(item);
  const text = tfText(item);
  return (
    <View
      {...({
        onMouseEnter: () => setHover(true),
        onMouseLeave: () => setHover(false),
      } as object)}
      style={[styles.row, hover && { backgroundColor: colors.surfaceMuted }]}
    >
      <View style={{ flex: 1, gap: spacing.xs, paddingVertical: spacing.xxs }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Утверждение ${number}: изменить текст`}
          onPress={onEdit}
        >
          <Text variant="body">
            <Text color="secondary">{`${number}. `}</Text>
            {text || <Text style={{ color: colors.errorText }}>пустое утверждение</Text>}
          </Text>
        </Pressable>
        <TfAnswer
          options={tfOptions(lang, notGiven)}
          correct={gap?.correct ?? null}
          onPick={onPick}
          label={`Верный ответ утверждения ${number}`}
        />
        {problems.map((m) => (
          <Text key={m} variant="bodySmall" style={{ color: colors.errorText }}>
            {shortMessage(m)}
          </Text>
        ))}
      </View>
      <View style={[styles.rowActions, { opacity: hover ? 1 : 0 }]}>
        <Button
          variant="icon"
          icon={Pencil}
          background="none"
          iconSize={18}
          accessibilityLabel={`Изменить утверждение ${number}`}
          onPress={onEdit}
        />
        <Button
          variant="icon"
          icon={ArrowUp}
          background="none"
          iconSize={18}
          accessibilityLabel={`Утверждение ${number} выше`}
          onPress={() => onMove(-1)}
          disabled={first}
        />
        <Button
          variant="icon"
          icon={ArrowDown}
          background="none"
          iconSize={18}
          accessibilityLabel={`Утверждение ${number} ниже`}
          onPress={() => onMove(1)}
          disabled={last}
        />
        <Button
          variant="icon"
          icon={Trash2}
          background="none"
          iconSize={18}
          accessibilityLabel={`Удалить утверждение ${number}`}
          onPress={onRemove}
        />
      </View>
    </View>
  );
}

/** Форма утверждения: текст; у нового — ещё и верный ответ (по умолчанию первый) */
export function TfEditor({
  item,
  number,
  lang,
  notGiven,
  onSave,
  onCancel,
}: {
  item: Item | null;
  number: number;
  lang: Lang;
  notGiven: boolean;
  onSave: (text: string, correct: number) => void;
  onCancel: () => void;
}) {
  const colors = useThemeColors();
  const [text, setText] = useState(item ? tfText(item) : '');
  const [correct, setCorrect] = useState(item ? (tfGap(item)?.correct ?? 0) : 0);
  const [error, setError] = useState<string | null>(null);
  const save = () => {
    const t = text.trim();
    if (!t) {
      setError('Напиши утверждение');
      return;
    }
    if (t.length > LIMITS.sentence) {
      setError('Слишком длинное утверждение');
      return;
    }
    onSave(t, correct);
  };
  return (
    <View style={[styles.form, { backgroundColor: alpha(colors.primary, 10) }]}>
      <Text variant="caption" color="secondary">
        {item ? `Утверждение ${number}` : 'Новое утверждение'}
      </Text>
      <TextField
        label="Утверждение — ученик решает, верно оно или нет"
        value={text}
        onChangeText={(t) => {
          setText(t);
          setError(null);
        }}
        placeholder="Anna wohnt in Berlin."
        maxLength={LIMITS.sentence}
        autoFocus
        onSubmitEditing={save}
      />
      <TfAnswer
        options={tfOptions(lang, notGiven)}
        correct={correct}
        onPick={setCorrect}
        label="Верный ответ"
      />
      {error ? (
        <Text variant="bodySmall" style={{ color: colors.errorText }} accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
      <View style={styles.actions}>
        <Button variant="quiet" tone="secondary" size="s" title="Отмена" onPress={onCancel} />
        <Button size="s" title="Готово" onPress={save} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  answers: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  answer: {
    minHeight: 32,
    justifyContent: 'center',
    paddingHorizontal: spacing.s,
    borderWidth: 1,
    borderRadius: borderRadius.s,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.xs,
    paddingHorizontal: spacing.xs,
    marginHorizontal: -spacing.xs,
    borderRadius: borderRadius.s,
  },
  rowActions: { flexDirection: 'row', alignItems: 'center' },
  form: {
    gap: spacing.s,
    padding: spacing.s,
    marginVertical: spacing.xxs,
    marginHorizontal: -spacing.xs,
    borderRadius: borderRadius.m,
  },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: spacing.xs },
});
