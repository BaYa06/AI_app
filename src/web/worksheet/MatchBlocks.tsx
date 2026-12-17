/**
 * Сопоставление в редакторе теста (plan/new/test_builder.md, этап 12, Tests 54): таблица пар
 * «слово → ответ». Пара правится формой из двух полей; вставка нескольких строк в левое поле
 * (две колонки из Excel или «a -> b») добавляет сразу все пары.
 */
import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { ArrowDown, ArrowRight, ArrowUp, Pencil, Trash2 } from 'lucide-react-native';
import { useThemeColors } from '@/store';
import { alpha, borderRadius, spacing } from '@/constants';
import { Text } from '@/components/common/Text';
import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/TextField';
import { pairLeft, pairRight, shortMessage } from './editorLogic';
import { LIMITS, type Item } from './model';

export function PairRow({
  item,
  number,
  first,
  last,
  problems,
  onEdit,
  onMove,
  onRemove,
}: {
  item: Item;
  number: number;
  first: boolean;
  last: boolean;
  problems: string[];
  onEdit: () => void;
  onMove: (delta: number) => void;
  onRemove: () => void;
}) {
  const colors = useThemeColors();
  const [hover, setHover] = useState(false);
  const left = pairLeft(item);
  const right = pairRight(item);
  return (
    <View
      {...({
        onMouseEnter: () => setHover(true),
        onMouseLeave: () => setHover(false),
      } as object)}
      style={[styles.row, hover && { backgroundColor: colors.surfaceMuted }]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Пара ${number}: ${left} — ${right}. Изменить`}
        onPress={onEdit}
        style={{ flex: 1, gap: spacing.xxs, paddingVertical: spacing.xs }}
      >
        <View style={styles.pair}>
          <Text variant="body" color="secondary" style={{ width: 24 }}>{`${number}.`}</Text>
          <Text variant="body" style={styles.cell}>
            {left}
          </Text>
          <ArrowRight size={16} color={colors.textSecondary} />
          <Text
            variant="body"
            style={[
              styles.cell,
              styles.answer,
              { backgroundColor: alpha(colors.primary, 10), borderBottomColor: colors.primary },
            ]}
          >
            {right || '?'}
          </Text>
        </View>
        {problems.map((m) => (
          <Text key={m} variant="bodySmall" style={{ color: colors.errorText }}>
            {shortMessage(m)}
          </Text>
        ))}
      </Pressable>
      <View style={[styles.rowActions, { opacity: hover ? 1 : 0 }]}>
        <Button
          variant="icon"
          icon={Pencil}
          background="none"
          iconSize={18}
          accessibilityLabel={`Изменить пару ${number}`}
          onPress={onEdit}
        />
        <Button
          variant="icon"
          icon={ArrowUp}
          background="none"
          iconSize={18}
          accessibilityLabel={`Пара ${number} выше`}
          onPress={() => onMove(-1)}
          disabled={first}
        />
        <Button
          variant="icon"
          icon={ArrowDown}
          background="none"
          iconSize={18}
          accessibilityLabel={`Пара ${number} ниже`}
          onPress={() => onMove(1)}
          disabled={last}
        />
        <Button
          variant="icon"
          icon={Trash2}
          background="none"
          iconSize={18}
          accessibilityLabel={`Удалить пару ${number}`}
          onPress={onRemove}
        />
      </View>
    </View>
  );
}

/**
 * Форма пары: слева — слово или начало предложения, справа — ответ (плитка банка). Вставка
 * нескольких строк в левое поле — сразу несколько пар (onPasteMany вернёт ошибку, если пар нет).
 */
export function PairEditor({
  item,
  number,
  onSave,
  onPasteMany,
  onCancel,
}: {
  item: Item | null;
  number: number;
  onSave: (left: string, right: string) => void;
  onPasteMany: (text: string) => string | null;
  onCancel: () => void;
}) {
  const colors = useThemeColors();
  const [left, setLeft] = useState(item ? pairLeft(item) : '');
  const [right, setRight] = useState(item ? pairRight(item) : '');
  const [error, setError] = useState<string | null>(null);
  const save = () => {
    const l = left.trim();
    const r = right.trim();
    if (!l || !r) {
      setError('Заполни обе колонки');
      return;
    }
    if (r.length > LIMITS.bankAnswer) {
      setError(`Ответ длиннее ${LIMITS.bankAnswer} знаков`);
      return;
    }
    onSave(l, r);
  };
  return (
    <View style={[styles.form, { backgroundColor: alpha(colors.primary, 10) }]}>
      <Text variant="caption" color="secondary">
        {item
          ? `Пара ${number}`
          : 'Новая пара — можно вставить сразу две колонки из Excel или строки «слово -> перевод»'}
      </Text>
      <View style={styles.fields}>
        <View style={{ flex: 1 }}>
          <TextField
            label="Слово или начало"
            value={left}
            onChangeText={(t) => {
              setError(null);
              // Вставили несколько строк — это сразу несколько пар; просто Enter — не вставка
              if (!item && /\n/.test(t)) {
                const lines = t.split('\n').filter((l) => l.trim());
                if (lines.length < 2 && !/\t|->|→/.test(t)) {
                  setLeft(t.replace(/\n/g, ''));
                  return;
                }
                setError(onPasteMany(t));
                return;
              }
              setLeft(t);
            }}
            placeholder="der Hund"
            maxLength={LIMITS.sentence}
            multiline={!item}
            autoFocus
            onSubmitEditing={save}
          />
        </View>
        <View style={{ flex: 1 }}>
          <TextField
            label="Ответ — плитка в банке"
            value={right}
            onChangeText={(t) => {
              setRight(t);
              setError(null);
            }}
            placeholder="собака"
            maxLength={LIMITS.bankAnswer}
            onSubmitEditing={save}
          />
        </View>
      </View>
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
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.xs,
    paddingHorizontal: spacing.xs,
    marginHorizontal: -spacing.xs,
    borderRadius: borderRadius.s,
  },
  pair: { flexDirection: 'row', alignItems: 'center', gap: spacing.s },
  cell: { flex: 1 },
  answer: { borderBottomWidth: 2, borderRadius: borderRadius.s, paddingHorizontal: 6 },
  rowActions: { flexDirection: 'row', alignItems: 'center' },
  fields: { flexDirection: 'row', gap: spacing.s, flexWrap: 'wrap' },
  form: {
    gap: spacing.s,
    padding: spacing.s,
    marginVertical: spacing.xxs,
    marginHorizontal: -spacing.xs,
    borderRadius: borderRadius.m,
  },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: spacing.xs },
});
