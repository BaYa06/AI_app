/**
 * «Аудио для класса» на экране «Урок идёт» (plan/new/test_builder.md, Tests 63): задания
 * с «На уроке включаю сам» — учитель включает через колонку, у учеников плеера нет.
 */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Headphones } from 'lucide-react-native';
import { useThemeColors } from '@/store';
import { spacing } from '@/constants';
import { Text } from '@/components/common/Text';
import { Card } from '@/components/ui/Card';
import { SectionLabel } from '../ui/kit';
import type { LiveAudio } from '../data/worksheet';
import { audioUrl, formatDuration, liveAudioTitle } from './audioLogic';

export function LiveAudioPanel({ items, baseUrl }: { items: LiveAudio[]; baseUrl: string | null }) {
  const colors = useThemeColors();
  if (!items.length) return null;
  const manyVariants = new Set(items.flatMap((a) => a.variants)).size > 1;
  return (
    <View style={{ gap: spacing.s }}>
      <SectionLabel>Аудио для класса</SectionLabel>
      <Card style={{ gap: spacing.m }}>
        <Text variant="caption" color="secondary">
          У учеников этого аудио нет — включи его через колонку, когда класс дойдёт до задания.
        </Text>
        {items.map((a) => {
          const src = audioUrl(baseUrl, a.key);
          return (
            <View key={a.key} style={styles.item}>
              <View style={styles.row}>
                <Headphones size={18} color={colors.primary} />
                <Text variant="body" style={{ flex: 1 }}>
                  {liveAudioTitle(a, manyVariants)}
                </Text>
                <Text variant="caption" color="secondary">
                  {formatDuration(a.durationSec)}
                </Text>
              </View>
              {src ? (
                React.createElement('audio', {
                  src,
                  controls: true,
                  preload: 'auto',
                  style: { width: '100%' },
                  'aria-label': `Включить аудио: ${liveAudioTitle(a, manyVariants)}`,
                })
              ) : (
                <Text variant="bodySmall" style={{ color: colors.warningText }}>
                  Аудио сейчас недоступно. Обнови страницу.
                </Text>
              )}
            </View>
          );
        })}
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  item: { gap: spacing.s },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.s },
});
