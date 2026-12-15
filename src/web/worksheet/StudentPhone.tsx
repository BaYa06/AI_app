/**
 * Тест глазами ученика (plan/new/test_builder.md, Tests 11): рамка телефона, упражнения, пропуски —
 * поле ввода или варианты A–D в порядке этого ученика (studentView), «Проверить» — проверка теми же
 * правилами, что у сервера (checkGap). На сервер ничего не уходит.
 */
import React from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useThemeColors } from '@/store';
import { alpha, borderRadius, spacing, typography } from '@/constants';
import { Text } from '@/components/common/Text';
import {
  checkGap,
  type Gap,
  type GapCheck,
  type Lang,
  type StudentGap,
  type StudentVariant,
} from './model';
import { LETTERS } from './GapPanel';

export type Answers = Record<string, string | number>;

export function StudentPhone({
  title,
  view,
  gaps,
  lang,
  answers,
  checked,
  onAnswer,
}: {
  title: string;
  view: StudentVariant;
  /** Пропуски с ответами (из документа) — для проверки и показа верного */
  gaps: Map<string, Gap>;
  lang: Lang;
  answers: Answers;
  checked: boolean;
  onAnswer: (gapId: string, value: string | number) => void;
}) {
  const colors = useThemeColors();
  let number = 0;
  return (
    <View
      style={[styles.phone, { borderColor: colors.border, backgroundColor: colors.background }]}
    >
      <View style={[styles.notch, { backgroundColor: colors.border }]} />
      <ScrollView contentContainerStyle={styles.screen}>
        <Text variant="h3">{title}</Text>
        {view.exercises.map((ex, ei) => (
          <View key={ex.id} style={{ gap: spacing.s }}>
            <View style={{ gap: spacing.xxs }}>
              <Text variant="label">{`${ei + 1}. ${ex.title}`}</Text>
              {ex.instruction ? (
                <Text variant="bodySmall" color="secondary">
                  {ex.instruction}
                </Text>
              ) : null}
            </View>
            {ex.items.map((item, ii) => {
              const choices = item.parts.filter(
                (p): p is Extract<StudentGap, { kind: 'choice' }> =>
                  typeof p !== 'string' && p.kind === 'choice'
              );
              return (
                <View
                  key={item.id}
                  style={[
                    styles.item,
                    { backgroundColor: colors.surface, borderColor: colors.border },
                  ]}
                >
                  <Text variant="body" style={{ lineHeight: 30 }}>
                    <Text color="secondary">{`${ii + 1}. `}</Text>
                    {item.parts.map((p, pi) => {
                      if (typeof p === 'string') return <Text key={pi}>{p}</Text>;
                      number += 1;
                      const gap = gaps.get(p.gap);
                      const result = checked && gap ? checkGap(gap, answers[p.gap], lang) : null;
                      return p.kind === 'write' ? (
                        <WriteBlank
                          key={p.gap}
                          number={number}
                          value={String(answers[p.gap] ?? '')}
                          result={result}
                          onChange={(v) => onAnswer(p.gap, v)}
                        />
                      ) : (
                        <ChoiceBlank
                          key={p.gap}
                          picked={answers[p.gap]}
                          options={p.options}
                          result={result}
                        />
                      );
                    })}
                    {item.hint ? <Text color="secondary">{` (${item.hint})`}</Text> : null}
                  </Text>
                  {choices.map((c) => (
                    <ChoiceOptions
                      key={c.gap}
                      options={c.options}
                      picked={answers[c.gap]}
                      disabled={checked}
                      onPick={(i) => onAnswer(c.gap, i)}
                    />
                  ))}
                  {checked
                    ? item.parts.map((p) => {
                        if (typeof p === 'string') return null;
                        const gap = gaps.get(p.gap);
                        if (!gap) return null;
                        const r = checkGap(gap, answers[p.gap], lang);
                        if (r.verdict === 'correct') return null;
                        const right =
                          gap.kind === 'choice'
                            ? gap.options[gap.correct]
                            : gap.answers.join(' / ');
                        return (
                          <Text
                            key={p.gap}
                            variant="caption"
                            style={{
                              color: r.verdict === 'half' ? colors.warningText : colors.errorText,
                            }}
                          >
                            {r.verdict === 'half'
                              ? `Опечатка, полбалла. Верно: ${right}`
                              : `Верно: ${right}`}
                          </Text>
                        );
                      })
                    : null}
                </View>
              );
            })}
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

function tone(
  result: GapCheck | null,
  colors: ReturnType<typeof useThemeColors>,
  base: string
): string {
  if (!result) return base;
  if (result.verdict === 'correct') return colors.success;
  if (result.verdict === 'half') return colors.warning;
  return colors.error;
}

function WriteBlank({
  number,
  value,
  result,
  onChange,
}: {
  number: number;
  value: string;
  result: GapCheck | null;
  onChange: (v: string) => void;
}) {
  const colors = useThemeColors();
  const line = tone(result, colors, colors.primary);
  return (
    <input
      value={value}
      aria-label={`Пропуск ${number}`}
      readOnly={!!result}
      autoCapitalize="none"
      autoCorrect="off"
      spellCheck={false}
      onChange={(e) => onChange(e.currentTarget.value)}
      style={{
        font: 'inherit',
        fontSize: typography.body.fontSize,
        color: colors.textPrimary,
        background: alpha(line, 10),
        border: 'none',
        borderBottom: `2px solid ${line}`,
        borderRadius: `${borderRadius.s}px ${borderRadius.s}px 0 0`,
        padding: '0 4px',
        margin: '0 2px',
        width: `${Math.max(6, value.length + 2)}ch`,
        outline: 'none',
      }}
    />
  );
}

/** Место выбора в строке: выбранный вариант или «A–D» */
function ChoiceBlank({
  picked,
  options,
  result,
}: {
  picked: string | number | undefined;
  options: { i: number; text: string }[];
  result: GapCheck | null;
}) {
  const colors = useThemeColors();
  const line = tone(result, colors, colors.info);
  const chosen = options.find((o) => o.i === picked);
  return (
    <Text
      style={{
        color: chosen ? colors.textPrimary : colors.textTertiary,
        backgroundColor: alpha(line, 10),
        borderBottomWidth: 2,
        borderBottomColor: line,
        paddingHorizontal: 4,
      }}
    >
      {chosen ? chosen.text : ' A–D '}
    </Text>
  );
}

function ChoiceOptions({
  options,
  picked,
  disabled,
  onPick,
}: {
  options: { i: number; text: string }[];
  picked: string | number | undefined;
  disabled: boolean;
  onPick: (i: number) => void;
}) {
  const colors = useThemeColors();
  return (
    <View style={styles.options}>
      {options.map((o, n) => {
        const on = picked === o.i;
        return (
          <Pressable
            key={o.i}
            role="radio"
            accessibilityState={{ selected: on, disabled }}
            accessibilityLabel={`${LETTERS[n]}: ${o.text}`}
            disabled={disabled}
            onPress={() => onPick(o.i)}
            style={[
              styles.option,
              {
                borderColor: on ? colors.primary : colors.border,
                backgroundColor: on ? alpha(colors.primary, 10) : colors.surface,
              },
            ]}
          >
            <Text variant="caption" color="secondary">
              {LETTERS[n]}
            </Text>
            <Text variant="bodySmall">{o.text}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  phone: {
    width: 390,
    height: 780,
    borderWidth: 10,
    borderRadius: borderRadius.xl * 2,
    overflow: 'hidden',
    alignItems: 'stretch',
  },
  notch: {
    alignSelf: 'center',
    width: 120,
    height: 6,
    borderRadius: borderRadius.full,
    marginTop: spacing.s,
  },
  screen: { padding: spacing.m, gap: spacing.l },
  item: { gap: spacing.xs, padding: spacing.s, borderRadius: borderRadius.m, borderWidth: 1 },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.s,
    minHeight: 36,
    borderWidth: 1,
    borderRadius: borderRadius.full,
  },
});
