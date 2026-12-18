/**
 * Текст аудио в разборе (plan/new/test_builder.md, Tests 64): только если учитель включил
 * «Текст аудио в разборе». Свёрнут до трёх строк — «Показать полностью».
 * Тот же блок — текст для чтения в разборе (Tests 77): `reading` — другая подпись и заголовок.
 */
import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { BookOpen, Headphones } from 'lucide-react-native';
import { useThemeColors } from '@/store';
import { Text } from '@/components/common';
import { borderRadius, spacing } from '@/constants';

export function ReviewAudioScript({
  text,
  reading,
}: {
  text: string;
  /** Текст для чтения (Tests 77): подпись «Текст для чтения» и его заголовок */
  reading?: { title?: string };
}) {
  const colors = useThemeColors();
  const Icon = reading ? BookOpen : Headphones;
  const [open, setOpen] = useState(false);
  const long = text.length > 160 || text.split('\n').length > 3;
  return (
    <View style={[st.box, { backgroundColor: colors.surfaceMuted }]}>
      <View style={st.head}>
        <Icon size={16} color={colors.textSecondary} />
        <Text variant="caption" color="secondary">
          {reading ? 'Текст для чтения' : 'Текст аудио'}
        </Text>
      </View>
      {reading?.title ? <Text variant="label">{reading.title}</Text> : null}
      <Text variant="bodySmall" numberOfLines={open || !long ? undefined : 3}>
        {text}
      </Text>
      {long ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => setOpen((v) => !v)}
          hitSlop={8}
          style={{ alignSelf: 'flex-start' }}
        >
          <Text variant="caption" style={{ color: colors.primary }}>
            {open ? 'Свернуть' : 'Показать полностью'}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const st = StyleSheet.create({
  box: { borderRadius: borderRadius.m, padding: spacing.m, gap: spacing.xs },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
});
