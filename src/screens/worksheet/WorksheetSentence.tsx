/**
 * Предложение теста с пропусками (plan/new/test_builder.md, Tests 17; макет 1, 2, 2b).
 * Слова и пропуски идут в одну строку с переносом: «пишет» — поле прямо в тексте,
 * «выбор» — кнопка «выбрать ▾», которая открывает шторку A–D. Номер пропуска — маленький,
 * над полем не мешает читать.
 */
import React, { forwardRef, memo } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { ChevronDown } from 'lucide-react-native';
import { useThemeColors } from '@/store';
import { Text } from '@/components/common';
import { alpha, borderRadius, spacing, typography } from '@/constants';
import {
  bankGapLabel,
  isViewGap,
  pairGapLabel,
  type ViewGap,
  type ViewItem,
  type WorksheetAnswers,
} from '@/services/worksheet';

interface Props {
  item: ViewItem;
  /** Номер пропуска по id (сквозной) */
  numbers: Record<string, number>;
  answers: WorksheetAnswers;
  focused: string | null;
  onChange: (gapId: string, text: string) => void;
  onFocus: (gapId: string) => void;
  onBlur: (gapId: string) => void;
  onSubmit: (gapId: string) => void;
  onSelection: (gapId: string, sel: { start: number; end: number }) => void;
  onChoose: (gap: Extract<ViewGap, { kind: 'choice' }>) => void;
  /** Поле по id пропуска — для «Далее» */
  registerInput: (gapId: string, ref: TextInput | null) => void;
  disabled?: boolean;
  /** Упражнение-банк (Tests 34): «пишет» — место под плитку, без клавиатуры */
  bank?: boolean;
  /** Пропуск банка, куда встанет следующая плитка */
  activeBank?: string | null;
  /** Банк фраз (Tests 49): пропуск-фраза — отдельной строкой во всю ширину */
  phrase?: boolean;
  /** Сопоставление (Tests 55): слева слово, справа место — две колонки (у фраз — как банк фраз) */
  match?: boolean;
  onBankPress?: (gapId: string) => void;
}

/** Строку разбиваем на слова с пробелом после — так перенос строки идёт по словам */
const words = (text: string) => text.match(/\S+\s*|\s+/g) ?? [];

export const WorksheetSentence = memo(function WorksheetSentence({
  item,
  numbers,
  answers,
  focused,
  onChange,
  onFocus,
  onBlur,
  onSubmit,
  onSelection,
  onChoose,
  registerInput,
  disabled,
  bank,
  activeBank,
  onBankPress,
  phrase,
  match,
}: Props) {
  const colors = useThemeColors();
  const pairGap = match && !phrase ? item.parts.find(isViewGap) : undefined;
  if (pairGap && pairGap.kind === 'write') {
    const left = item.parts
      .filter((p): p is string => typeof p === 'string')
      .join('')
      .trim();
    const n = numbers[pairGap.gap];
    const value = typeof answers[pairGap.gap] === 'string' ? (answers[pairGap.gap] as string) : '';
    const active = activeBank === pairGap.gap;
    return (
      <View style={st.pair}>
        <Text variant="bodyLarge" style={st.pairLeft}>
          {left}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={pairGapLabel(n, left, value)}
          accessibilityState={{ selected: active }}
          disabled={disabled}
          onPress={() => onBankPress?.(pairGap.gap)}
          style={({ pressed }) => [
            st.choice,
            st.pairRight,
            {
              borderColor: active
                ? colors.primary
                : value
                  ? alpha(colors.primary, 40)
                  : colors.border,
              borderStyle: value || active ? 'solid' : 'dashed',
              backgroundColor: active ? alpha(colors.primary, 10) : colors.surface,
            },
            pressed && { opacity: 0.8 },
          ]}
        >
          <Text
            variant="bodyLarge"
            numberOfLines={2}
            style={{ color: value ? colors.textPrimary : colors.textTertiary, fontWeight: '600' }}
          >
            {value || ' '}
          </Text>
        </Pressable>
      </View>
    );
  }
  return (
    <View style={st.line}>
      {/* Реплика диалога (Tests 49): имя жирным перед текстом */}
      {item.speaker ? (
        <Text variant="bodyLarge" style={[st.word, st.speaker]}>
          {`${item.speaker}: `}
        </Text>
      ) : null}
      {item.parts.map((p, k) => {
        if (!isViewGap(p)) {
          return words(p).map((w, j) => (
            <Text key={`${k}-${j}`} variant="bodyLarge" style={st.word}>
              {w}
            </Text>
          ));
        }
        const n = numbers[p.gap];
        if (p.kind === 'write' && bank) {
          const value = typeof answers[p.gap] === 'string' ? (answers[p.gap] as string) : '';
          const active = activeBank === p.gap;
          return (
            <Pressable
              key={p.gap}
              accessibilityRole="button"
              accessibilityLabel={bankGapLabel(n, value, item.speaker)}
              accessibilityState={{ selected: active }}
              disabled={disabled}
              onPress={() => onBankPress?.(p.gap)}
              style={({ pressed }) => [
                st.choice,
                {
                  borderColor: active
                    ? colors.primary
                    : value
                      ? alpha(colors.primary, 40)
                      : colors.border,
                  borderStyle: value || active ? 'solid' : 'dashed',
                  backgroundColor: active ? alpha(colors.primary, 10) : colors.surface,
                  minWidth: 64,
                },
                phrase && st.phraseGap,
                pressed && { opacity: 0.8 },
              ]}
            >
              <Text variant="caption" color="secondary" style={st.num}>
                {n}
              </Text>
              <Text
                variant="bodyLarge"
                style={{
                  color: value ? colors.textPrimary : colors.textTertiary,
                  fontWeight: '600',
                }}
              >
                {value || ' '}
              </Text>
            </Pressable>
          );
        }
        if (p.kind === 'write') {
          const value = typeof answers[p.gap] === 'string' ? (answers[p.gap] as string) : '';
          return (
            <GapInput
              key={p.gap}
              ref={(r) => registerInput(p.gap, r)}
              number={n}
              value={value}
              active={focused === p.gap}
              disabled={disabled}
              onChangeText={(t) => onChange(p.gap, t)}
              onFocus={() => onFocus(p.gap)}
              onBlur={() => onBlur(p.gap)}
              onSubmitEditing={() => onSubmit(p.gap)}
              onSelectionChange={(sel) => onSelection(p.gap, sel)}
            />
          );
        }
        const picked = p.options.find((o) => o.i === answers[p.gap]);
        return (
          <Pressable
            key={p.gap}
            accessibilityRole="button"
            accessibilityLabel={`${item.speaker ? `${item.speaker}: п` : 'П'}ропуск ${n}: ${
              picked ? picked.text : 'выбрать вариант'
            }`}
            disabled={disabled}
            onPress={() => onChoose(p)}
            style={({ pressed }) => [
              st.choice,
              {
                borderColor: picked ? colors.primary : colors.border,
                backgroundColor: picked ? alpha(colors.primary, 10) : colors.surface,
              },
              pressed && { opacity: 0.8 },
            ]}
          >
            <Text variant="caption" color="secondary" style={st.num}>
              {n}
            </Text>
            <Text
              variant="bodyLarge"
              style={{ color: picked ? colors.primary : colors.textSecondary, fontWeight: '600' }}
            >
              {picked ? picked.text : 'выбрать'}
            </Text>
            <ChevronDown size={16} color={picked ? colors.primary : colors.textSecondary} />
          </Pressable>
        );
      })}
      {item.hint ? (
        <Text variant="bodyLarge" color="secondary" style={st.word}>
          {` (${item.hint})`}
        </Text>
      ) : null}
    </View>
  );
});

interface GapInputProps {
  number: number;
  value: string;
  active: boolean;
  disabled?: boolean;
  onChangeText: (t: string) => void;
  onFocus: () => void;
  onBlur: () => void;
  onSubmitEditing: () => void;
  onSelectionChange: (sel: { start: number; end: number }) => void;
}

/** Поле пропуска: ширина растёт с ответом, рамка ярче у поля в фокусе */
const GapInput = forwardRef<TextInput, GapInputProps>(function GapInput(
  {
    number,
    value,
    active,
    disabled,
    onChangeText,
    onFocus,
    onBlur,
    onSubmitEditing,
    onSelectionChange,
  },
  ref
) {
  const colors = useThemeColors();
  const filled = value.trim() !== '';
  return (
    <View
      style={[
        st.gap,
        {
          borderColor: active ? colors.primary : filled ? alpha(colors.primary, 40) : colors.border,
          backgroundColor: active ? alpha(colors.primary, 10) : colors.surface,
        },
      ]}
    >
      <Text variant="caption" color="secondary" style={st.num}>
        {number}
      </Text>
      <TextInput
        ref={ref}
        value={value}
        editable={!disabled}
        onChangeText={onChangeText}
        onFocus={onFocus}
        onBlur={onBlur}
        onSubmitEditing={onSubmitEditing}
        onSelectionChange={(e) => onSelectionChange(e.nativeEvent.selection)}
        blurOnSubmit={false}
        returnKeyType="next"
        autoCapitalize="none"
        autoCorrect={false}
        spellCheck={false}
        autoComplete="off"
        importantForAutofill="no"
        maxLength={60}
        accessibilityLabel={`Пропуск ${number}`}
        placeholder="…"
        placeholderTextColor={colors.textTertiary}
        style={[st.input, { color: colors.textPrimary, minWidth: Math.max(56, value.length * 10) }]}
      />
    </View>
  );
});

const st = StyleSheet.create({
  speaker: { fontWeight: '700' },
  pair: { flexDirection: 'row', alignItems: 'center', gap: spacing.s },
  pairLeft: { flex: 1 },
  pairRight: { width: '45%', minHeight: 44, justifyContent: 'center' },
  // Фраза — своя строка: в ряду с переносом элемент во всю ширину уходит вниз
  phraseGap: { flexBasis: '100%', marginTop: spacing.xxs },
  line: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', rowGap: spacing.xs },
  word: { lineHeight: 32 },
  num: { marginRight: 2 },
  gap: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1.5,
    borderRadius: borderRadius.m,
    paddingLeft: spacing.xs,
    marginHorizontal: 2,
  },
  input: {
    ...typography.bodyLarge,
    fontWeight: '600',
    paddingVertical: 4,
    paddingRight: spacing.xs,
    paddingLeft: 2,
  },
  choice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    borderWidth: 1.5,
    borderRadius: borderRadius.m,
    paddingHorizontal: spacing.xs,
    paddingVertical: 4,
    marginHorizontal: 2,
  },
});
