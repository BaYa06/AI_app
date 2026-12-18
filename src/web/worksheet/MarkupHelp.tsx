/**
 * Шпаргалка по разметке теста (plan/new/test_builder.md, решение 9) — под полем «Вставить текст».
 */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useThemeColors } from '@/store';
import { borderRadius, spacing } from '@/constants';
import { Text } from '@/components/common/Text';

export const MARKUP_EXAMPLE = `# Regelmäßige Verben mit haben
> Вставь haben и Partizip II.
1. Du [hast] zwei Jahre Englisch [gelernt]. (lernen)
2. Ich habe das Buch {gelesen|gelest|lesen}.`;

const ROWS: [string, string][] = [
  ['[hat]', 'пропуск: ученик пишет ответ сам'],
  ['[hat/hatte]', 'несколько верных ответов'],
  ['{gelesen|gelest|lesen}', 'выбор: первый вариант верный, ученик увидит их вперемешку'],
  ['(lernen)', 'в конце строки — подсказка ученику'],
  ['+ habt / gehören', 'лишние слова — упражнение становится банком слов'],
  ['Перевод = Ich bin hier.', '«Собрать предложение»: перевод, затем слова по порядку'],
  ['= Ich bin hier.', 'то же без перевода — перевод необязателен'],
  [
    'Anna wohnt in Berlin. = T',
    'верно / неверно: T (или R) — верно, F — неверно, ? — нет в тексте',
  ],
  [
    '… | Hier bin ich.',
    'следующей строкой — ещё один верный порядок тех же слов (большая буква не важна)',
  ],
  ['… + bist / ist', 'следующей строкой — лишние слова к этому предложению'],
  ['der Hund -> собака', 'сопоставление: пара «слово -> ответ»; две колонки из Excel — тоже пары'],
  ['Kellner: Guten [Abend]!', 'реплика диалога: имя и двоеточие в начале строки'],
  ['*Добрый вечер!*', 'строкой ниже реплики — её перевод (необязательно)'],
  ['Bitte, die Karte.', 'строка без пропуска — для понимания, без номера и балла'],
  ['# Название', 'новое упражнение'],
  ['> Текст', 'задание к упражнению'],
  [
    '>> Anna wohnt in Berlin.',
    'текст для чтения к упражнению: строка — абзац, «>> # …» — заголовок',
  ],
];

export function MarkupHelp() {
  const colors = useThemeColors();
  return (
    <View style={[styles.box, { backgroundColor: colors.surfaceMuted }]}>
      {ROWS.map(([code, text]) => (
        <View key={code} style={styles.row}>
          <Text variant="bodySmall" style={[styles.code, { color: colors.textPrimary }]} selectable>
            {code}
          </Text>
          <Text variant="bodySmall" color="secondary" style={{ flex: 1 }}>
            {text}
          </Text>
        </View>
      ))}
      <Text variant="caption" color="secondary">
        Номера в начале строк («1.», «2)») можно оставить — Flashly их уберёт.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: spacing.xs, padding: spacing.s, borderRadius: borderRadius.m },
  row: { flexDirection: 'row', gap: spacing.s, alignItems: 'baseline' },
  code: { width: 220, fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace' },
});
