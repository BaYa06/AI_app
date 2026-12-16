/**
 * Лист «Собери предложение» (plan/new/test_builder.md, Tests 35; ТЗ, экран 8).
 *
 * Сверху перевод (если учитель его не скрыл), дальше места по числу слов. Плитка из банка встаёт
 * в первое пустое место и исчезает из банка; нажатие на слово на месте возвращает его в банк,
 * места справа сдвигаются. «Сначала» — всё обратно в банк, «Готово» — предложение собрано
 * (только когда заняты все места). Закрыть лист — черновик «Собираешь…»: слова остаются.
 * Любая правка после «Готово» снова делает черновик. Лист не выше 80 % экрана, банк прокручивается.
 */
import React from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useThemeColors } from '@/store';
import { Text } from '@/components/common';
import { Button, Sheet } from '@/components/ui';
import { alpha, borderRadius, spacing } from '@/constants';
import {
  addOrderWord,
  orderTileState,
  removeOrderWord,
  type OrderTile,
  type ViewOrderItem,
} from '@/services/worksheet';

interface Props {
  item: ViewOrderItem | null;
  number: number;
  words: string[];
  done: boolean;
  /** Новые слова и «собрано» — экран сохраняет ответ сразу (черновик не теряется) */
  onChange: (words: string[], done: boolean) => void;
  onClose: () => void;
}

export function OrderSheet({ item, number, words, done, onChange, onClose }: Props) {
  const colors = useThemeColors();
  const { height } = useWindowDimensions();
  const slots = item?.slots ?? 0;
  const tiles = item ? orderTileState(item, words) : [];
  const full = slots > 0 && words.length >= slots;

  const take = (t: OrderTile) => {
    if (!item) return;
    const next = addOrderWord(item, words, t.text);
    if (!next) {
      AccessibilityInfo.announceForAccessibility('Все места заняты — убери слово, чтобы заменить');
      return;
    }
    onChange(next, false);
    AccessibilityInfo.announceForAccessibility(`${t.text} — место ${next.length}`);
  };
  const giveBack = (at: number) => {
    const w = words[at];
    onChange(removeOrderWord(words, at), false);
    AccessibilityInfo.announceForAccessibility(`${w} возвращено в банк`);
  };

  return (
    <Sheet
      visible={!!item}
      onClose={onClose}
      title={`Предложение ${number}`}
      style={{ maxHeight: height * 0.8 }}
      footer={
        <View style={st.footer}>
          <Button
            title="Сначала"
            variant="secondary"
            disabled={!words.length}
            onPress={() => onChange([], false)}
            style={st.flex}
          />
          <Button
            title={done ? 'Собрано' : 'Готово'}
            disabled={!full}
            onPress={() => {
              onChange(words, true);
              onClose();
            }}
            style={st.flex}
          />
        </View>
      }
    >
      <View style={st.body}>
        {item?.prompt ? (
          <Text variant="bodyLarge" color="secondary">
            {item.prompt}
          </Text>
        ) : null}

        <View style={st.slots} accessibilityLabel={`Мест ${slots}, занято ${words.length}`}>
          {Array.from({ length: slots }, (_s, i) => {
            const w = words[i];
            if (w === undefined) {
              const next = i === words.length;
              return (
                <View
                  key={`s${i}`}
                  accessible
                  accessibilityLabel={`Место ${i + 1}, пустое`}
                  style={[
                    st.slot,
                    st.empty,
                    { borderColor: next ? colors.primary : colors.border },
                  ]}
                />
              );
            }
            return (
              <Pressable
                key={`s${i}`}
                accessibilityRole="button"
                accessibilityLabel={`Место ${i + 1}: ${w}. Нажми, чтобы вернуть в банк`}
                onPress={() => giveBack(i)}
                style={({ pressed }) => [
                  st.slot,
                  {
                    borderColor: alpha(colors.primary, 40),
                    backgroundColor: alpha(colors.primary, 10),
                  },
                  pressed && { opacity: 0.7 },
                ]}
              >
                <Text variant="bodyLarge" style={st.tileText}>
                  {w}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Text variant="caption" color="secondary">
          {full
            ? 'Все места заняты — нажми «Готово». Нажми слово, чтобы вернуть его.'
            : `Нажимай слова по порядку. Осталось мест: ${slots - words.length}`}
        </Text>

        <View style={[st.bank, { borderTopColor: colors.border }]}>
          {tiles.map((t) =>
            t.place !== null ? (
              // Плитка на месте — в банке её нет, но место держим, чтобы банк не прыгал
              <View
                key={t.id}
                style={[st.tile, st.gone, { borderColor: colors.border }]}
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
              >
                <Text variant="bodyLarge" style={[st.tileText, st.hidden]}>
                  {t.text}
                </Text>
              </View>
            ) : (
              <Pressable
                key={t.id}
                accessibilityRole="button"
                accessibilityLabel={`Слово ${t.text}`}
                accessibilityState={{ disabled: full }}
                onPress={() => take(t)}
                style={({ pressed }) => [
                  st.tile,
                  { borderColor: colors.border, backgroundColor: colors.surface },
                  full && { opacity: 0.5 },
                  pressed && { opacity: 0.7 },
                ]}
              >
                <Text variant="bodyLarge" style={st.tileText}>
                  {t.text}
                </Text>
              </Pressable>
            )
          )}
        </View>
      </View>
    </Sheet>
  );
}

const st = StyleSheet.create({
  flex: { flex: 1 },
  body: { gap: spacing.m, paddingHorizontal: spacing.m },
  slots: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  slot: {
    minWidth: 56,
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: spacing.s,
    borderWidth: 1.5,
    borderRadius: borderRadius.m,
  },
  empty: { borderStyle: 'dashed' },
  bank: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
    paddingTop: spacing.m,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  tile: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: spacing.m,
    borderWidth: 1.5,
    borderRadius: borderRadius.m,
  },
  gone: { borderStyle: 'dashed', backgroundColor: 'transparent' },
  hidden: { opacity: 0 },
  tileText: { fontWeight: '600' },
  footer: { flexDirection: 'row', gap: spacing.s, paddingHorizontal: spacing.m },
});
