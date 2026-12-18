/**
 * Тест глазами ученика (plan/new/test_builder.md, Tests 11): рамка телефона, упражнения, пропуски —
 * поле ввода или варианты A–D в порядке этого ученика (studentView), «Проверить» — проверка теми же
 * правилами, что у сервера (checkGap). На сервер ничего не уходит.
 */
import React from 'react';
import { Image, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useThemeColors } from '@/store';
import { alpha, borderRadius, spacing, typography } from '@/constants';
import { Text } from '@/components/common/Text';
import {
  checkGap,
  checkOrder,
  type Gap,
  type GapCheck,
  type Lang,
  type OrderAnswer,
  type OrderItem,
  type StudentGap,
  type StudentOrderItem,
  type StudentVariant,
} from './model';
import { LETTERS } from './GapPanel';
import { audioUrl, studentAudioCaption } from './audioLogic';
import { textParagraphs } from './editorLogic';
import { BookOpen, Headphones } from 'lucide-react-native';

export type Answers = Record<string, string | number | OrderAnswer>;
/** Предложения-сборки варианта с ответами (из документа) и «всё или ничего» упражнения */
export type OrderRefs = Map<string, { item: OrderItem; strict: boolean }>;

const isOrderView = (item: object): item is StudentOrderItem =>
  (item as StudentOrderItem).kind === 'order';

export function StudentPhone({
  title,
  view,
  gaps,
  orders,
  lang,
  answers,
  checked,
  onAnswer,
  mediaBaseUrl = null,
}: {
  /** Адрес файлов R2 — картинки вопросов (Tests 68) */
  mediaBaseUrl?: string | null;
  title: string;
  view: StudentVariant;
  /** Пропуски с ответами (из документа) — для проверки и показа верного */
  gaps: Map<string, Gap>;
  orders?: OrderRefs;
  lang: Lang;
  answers: Answers;
  checked: boolean;
  onAnswer: (gapId: string, value: string | number | OrderAnswer) => void;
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
            {ex.audio ? (
              <View
                style={[styles.audio, { backgroundColor: colors.surfaceMuted }]}
                accessibilityLabel={`Аудио, ${studentAudioCaption(ex.audio)}`}
              >
                <Headphones size={16} color={colors.primary} />
                <Text variant="bodySmall">{studentAudioCaption(ex.audio)}</Text>
              </View>
            ) : null}
            {ex.text ? (
              <View
                style={[styles.reading, { backgroundColor: colors.surfaceMuted }]}
                accessibilityLabel="Текст для чтения"
              >
                <View style={styles.readingHead}>
                  <BookOpen size={16} color={colors.primary} />
                  <Text variant="caption" color="secondary">
                    Вкладка «Текст» — у ученика отдельно от вопросов
                  </Text>
                </View>
                {ex.text.title ? <Text variant="label">{ex.text.title}</Text> : null}
                {textParagraphs(ex.text.body).map((p, k) =>
                  p ? (
                    <Text key={k} variant="bodySmall">
                      {p}
                    </Text>
                  ) : (
                    <View key={k} style={styles.paraGap} />
                  )
                )}
              </View>
            ) : null}
            <View style={ex.imageLayout === 'tiles' ? styles.tiles : styles.list}>
              {ex.items.map((item, ii, all) => {
                // Номер — только у строк с вопросом: строки без пропуска (Tests 48) не считаются
                const no = all
                  .slice(0, ii + 1)
                  .filter((it) => isOrderView(it) || !it.context).length;
                if (isOrderView(item)) {
                  const ref = orders?.get(item.id);
                  const raw = answers[item.id];
                  const value = raw && typeof raw === 'object' ? raw.w : [];
                  return (
                    <OrderPreview
                      key={item.id}
                      item={item}
                      number={no}
                      value={value}
                      result={
                        checked && ref
                          ? checkOrder(ref.item, { w: value, done: true }, { strict: ref.strict })
                          : null
                      }
                      onChange={(w) => onAnswer(item.id, { w, done: true })}
                    />
                  );
                }
                const choices = item.parts.filter(
                  (p): p is Extract<StudentGap, { kind: 'choice' }> =>
                    typeof p !== 'string' && p.kind === 'choice'
                );
                const matchRow = ex.layout === 'match';
                const renderPart = (p: string | StudentGap, pi: number) => {
                  if (typeof p === 'string') return matchRow ? null : <Text key={pi}>{p}</Text>;
                  number += 1;
                  // «Верно / неверно» (Tests 43): поля в тексте нет, только кнопки под ним
                  if (ex.mode === 'tf') return null;
                  const gap = gaps.get(p.gap);
                  const result = checked && gap ? checkGap(gap, answers[p.gap], lang) : null;
                  const typed = answers[p.gap];
                  return p.kind === 'write' ? (
                    <WriteBlank
                      key={p.gap}
                      number={number}
                      value={typeof typed === 'object' ? '' : String(typed ?? '')}
                      result={result}
                      onChange={(v) => onAnswer(p.gap, v)}
                    />
                  ) : (
                    <ChoiceBlank
                      key={p.gap}
                      picked={typeof typed === 'number' ? typed : undefined}
                      options={p.options}
                      result={result}
                    />
                  );
                };
                return (
                  <View
                    key={item.id}
                    style={[
                      styles.item,
                      ex.imageLayout === 'tiles' && styles.imageTile,
                      { backgroundColor: colors.surface, borderColor: colors.border },
                    ]}
                  >
                    {item.image ? (
                      <Image
                        source={{ uri: audioUrl(mediaBaseUrl, item.image.key) ?? undefined }}
                        resizeMode="cover"
                        style={[
                          ex.imageLayout === 'tiles' ? styles.tileImage : styles.aboveImage,
                          { backgroundColor: colors.surfaceMuted },
                        ]}
                        accessibilityLabel={item.image.alt || `Картинка к вопросу ${no}`}
                      />
                    ) : null}
                    <Text variant="body" style={{ lineHeight: 30 }}>
                      {item.context ? null : <Text color="secondary">{`${no}. `}</Text>}
                      {item.speaker ? (
                        <Text style={{ fontWeight: '700' }}>{`${item.speaker}: `}</Text>
                      ) : null}
                      {matchRow ? null : item.parts.map(renderPart)}
                      {item.hint ? <Text color="secondary">{` (${item.hint})`}</Text> : null}
                    </Text>
                    {matchRow ? (
                      // Сопоставление (Tests 54): слева слово, справа место — две колонки
                      <View style={styles.matchRow}>
                        <Text variant="body" style={{ flex: 1 }}>
                          {item.parts
                            .filter((p) => typeof p === 'string')
                            .join('')
                            .trim()}
                        </Text>
                        <Text variant="body" style={{ lineHeight: 30 }}>
                          {item.parts.map(renderPart)}
                        </Text>
                      </View>
                    ) : null}
                    {item.translation ? (
                      <Text variant="caption" color="secondary" style={{ fontStyle: 'italic' }}>
                        {item.translation}
                      </Text>
                    ) : null}
                    {choices.map((c) => (
                      <ChoiceOptions
                        key={c.gap}
                        tf={ex.mode === 'tf'}
                        options={c.options}
                        picked={
                          typeof answers[c.gap] === 'number'
                            ? (answers[c.gap] as number)
                            : undefined
                        }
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
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

/**
 * «Собери предложение» в предпросмотре (Tests 32): перевод, места, плитки. Нажатие на плитку —
 * на первое свободное место, на поставленное слово — обратно. Настоящий экран телефона — Tests 35.
 */
function OrderPreview({
  item,
  number,
  value,
  result,
  onChange,
}: {
  item: StudentOrderItem;
  number: number;
  value: string[];
  result: ReturnType<typeof checkOrder> | null;
  onChange: (w: string[]) => void;
}) {
  const colors = useThemeColors();
  // Какие плитки стоят: одинаковые слова — разные плитки, поэтому считаем по порядку
  const used = new Set<string>();
  for (const w of value) {
    const tile = item.tiles.find((t) => t.text === w && !used.has(t.id));
    if (tile) used.add(tile.id);
  }
  const line =
    result?.verdict === 'correct'
      ? colors.success
      : result?.verdict === 'partial'
        ? colors.warning
        : result
          ? colors.error
          : colors.border;
  return (
    <View style={[styles.item, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <Text variant="body">
        <Text color="secondary">{`${number}. `}</Text>
        {item.prompt || 'Собери предложение'}
      </Text>
      <View style={[styles.slots, { borderColor: line }]}>
        {Array.from({ length: item.slots }, (_, i) => {
          const w = value[i];
          return w ? (
            <Pressable
              key={i}
              accessibilityRole="button"
              accessibilityLabel={`Убрать «${w}»`}
              disabled={!!result}
              onPress={() => onChange(value.filter((_w, j) => j !== i))}
              style={[
                styles.tile,
                {
                  borderColor:
                    result && result.order[i] !== w ? colors.error : alpha(colors.primary, 40),
                  backgroundColor: alpha(colors.primary, 10),
                },
              ]}
            >
              <Text variant="bodySmall">{w}</Text>
            </Pressable>
          ) : (
            <View key={i} style={[styles.slot, { borderColor: colors.border }]} />
          );
        })}
      </View>
      <View style={styles.options}>
        {item.tiles.map((t) => {
          const on = used.has(t.id);
          return (
            <Pressable
              key={t.id}
              accessibilityRole="button"
              accessibilityLabel={t.text}
              disabled={on || !!result || value.length >= item.slots}
              onPress={() => onChange([...value, t.text])}
              style={[
                styles.tile,
                {
                  borderColor: colors.border,
                  backgroundColor: colors.surface,
                  opacity: on ? 0.35 : 1,
                },
              ]}
            >
              <Text variant="bodySmall">{t.text}</Text>
            </Pressable>
          );
        })}
      </View>
      {result && result.verdict !== 'correct' ? (
        <Text
          variant="caption"
          style={{ color: result.verdict === 'partial' ? colors.warningText : colors.errorText }}
        >
          {`${result.verdict === 'partial' ? `Частично, ${String(result.points).replace('.', ',')}. ` : ''}Верно: ${result.order.join(' ')}`}
        </Text>
      ) : null}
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
  tf = false,
}: {
  /** «Верно / неверно»: кнопки на всю ширину, без букв A–D */
  tf?: boolean;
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
            accessibilityLabel={tf ? o.text : `${LETTERS[n]}: ${o.text}`}
            disabled={disabled}
            onPress={() => onPick(o.i)}
            style={[
              styles.option,
              tf && { flex: 1, justifyContent: 'center' },
              {
                borderColor: on ? colors.primary : colors.border,
                backgroundColor: on ? alpha(colors.primary, 10) : colors.surface,
              },
            ]}
          >
            {tf ? null : (
              <Text variant="caption" color="secondary">
                {LETTERS[n]}
              </Text>
            )}
            <Text variant="bodySmall">{o.text}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: spacing.s },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.s },
  imageTile: { width: '48%' },
  aboveImage: { width: '100%', aspectRatio: 4 / 3, borderRadius: borderRadius.s },
  tileImage: { width: '100%', aspectRatio: 1, borderRadius: borderRadius.s },
  reading: { gap: spacing.xs, padding: spacing.s, borderRadius: borderRadius.s },
  readingHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  paraGap: { height: spacing.xs },
  audio: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.s,
    padding: spacing.s,
    borderRadius: borderRadius.s,
  },
  matchRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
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
  slots: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
    paddingBottom: spacing.xs,
    borderBottomWidth: 2,
  },
  slot: {
    width: 56,
    height: 32,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderRadius: borderRadius.s,
  },
  tile: {
    minHeight: 32,
    justifyContent: 'center',
    paddingHorizontal: spacing.s,
    borderWidth: 1,
    borderRadius: borderRadius.s,
  },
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
