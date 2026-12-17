/**
 * Банк слов внизу экрана теста (plan/new/test_builder.md, Tests 34; ТЗ, экран 5).
 * Плитки — по одной на слово (одинаковые слова — разные плитки). Свободная плитка встаёт
 * в активный пропуск; занятая — бледная, нажатие возвращает её из пропуска. Панель не выше
 * 40 % экрана, лишнее прокручивается. «Есть лишние» — если в банке слов больше, чем пропусков.
 */
import React from 'react';
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useThemeColors } from '@/store';
import { Text } from '@/components/common';
import { Button } from '@/components/ui';
import { alpha, borderRadius, spacing } from '@/constants';
import type { BankTile } from '@/services/worksheet';

interface Props {
  tiles: BankTile[];
  /** Номер пропуска по id — для подписи «уже в пропуске 3» */
  numbers: Record<string, number>;
  activeNumber: number | null;
  hasExtra: boolean;
  bottomInset: number;
  onTile: (tile: BankTile) => void;
  onDone: () => void;
  /** Банк фраз (Tests 49): плитки списком во всю ширину */
  phrases?: boolean;
  /** Сопоставление (Tests 55): «Ответ для пары 2» */
  match?: boolean;
}

export function BankPanel({
  tiles,
  numbers,
  activeNumber,
  hasExtra,
  bottomInset,
  onTile,
  onDone,
  phrases,
  match,
}: Props) {
  const what = phrases ? 'Фраза' : 'Слово';
  const colors = useThemeColors();
  const { height } = useWindowDimensions();
  return (
    <View
      style={[
        st.panel,
        {
          maxHeight: height * 0.4,
          backgroundColor: colors.surface,
          borderTopColor: colors.border,
          paddingBottom: Math.max(bottomInset, spacing.s),
        },
      ]}
    >
      <View style={st.head}>
        <View style={st.flex}>
          <Text variant="label">
            {activeNumber
              ? match
                ? `Ответ для пары ${activeNumber}`
                : `${what} в пропуск ${activeNumber}`
              : phrases
                ? 'Банк фраз'
                : 'Банк слов'}
          </Text>
          {hasExtra ? (
            <Text variant="caption" color="secondary">
              {phrases
                ? 'Есть лишние — не все фразы понадобятся'
                : 'Есть лишние — не все слова понадобятся'}
            </Text>
          ) : null}
        </View>
        <Button title="Готово" size="s" variant="quiet" onPress={onDone} />
      </View>
      <ScrollView
        contentContainerStyle={[st.tiles, phrases && st.list]}
        keyboardShouldPersistTaps="handled"
      >
        {tiles.map((t) => {
          const used = t.usedBy !== null;
          return (
            <Pressable
              key={t.id}
              accessibilityRole="button"
              accessibilityLabel={
                used
                  ? `${what} ${t.text}, стоит в пропуске ${numbers[t.usedBy as string]}. Нажми, чтобы вернуть`
                  : `${what} ${t.text}`
              }
              onPress={() => onTile(t)}
              style={({ pressed }) => [
                st.tile,
                phrases && st.phrase,
                {
                  borderColor: used ? colors.border : alpha(colors.primary, 40),
                  backgroundColor: used ? colors.surfaceMuted : alpha(colors.primary, 10),
                  opacity: used ? 0.45 : 1,
                },
                pressed && { opacity: 0.7 },
              ]}
            >
              <Text variant="bodyLarge" style={{ fontWeight: '600' }}>
                {t.text}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

const st = StyleSheet.create({
  flex: { flex: 1 },
  panel: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: spacing.m,
    paddingTop: spacing.s,
    gap: spacing.s,
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.s },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, paddingBottom: spacing.xs },
  list: { flexDirection: 'column', flexWrap: 'nowrap' },
  phrase: { alignSelf: 'stretch', paddingVertical: spacing.s },
  tile: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: spacing.m,
    borderWidth: 1.5,
    borderRadius: borderRadius.m,
  },
});
