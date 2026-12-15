/**
 * Метки теста (plan/new/test_builder.md, Tests 25): «A2», «Perfekt», «контрольная» — чтобы находить
 * тесты в «Моих тестах». Фишки с крестиком и поле «+ метка» (Enter или запятая добавляют).
 */
import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { X } from 'lucide-react-native';
import { useThemeColors } from '@/store';
import { alpha, borderRadius, spacing } from '@/constants';
import { Text } from '@/components/common/Text';
import { TAG_LIMITS, addTag } from './listLogic';

export function TagsEditor({
  tags,
  onChange,
  suggestions = [],
}: {
  tags: string[];
  onChange: (tags: string[]) => void;
  /** Метки других тестов — подсказки одной кнопкой */
  suggestions?: string[];
}) {
  const colors = useThemeColors();
  const [text, setText] = useState('');
  const full = tags.length >= TAG_LIMITS.count;

  const commit = (raw: string) => {
    const parts = raw.split(',');
    let next = tags;
    for (const p of parts) next = addTag(next, p);
    if (next !== tags) onChange(next);
    setText('');
  };

  const offered = suggestions
    .filter((s) => !tags.some((t) => t.toLowerCase() === s.toLowerCase()))
    .slice(0, 6);

  return (
    <View style={styles.wrap}>
      {tags.map((t) => (
        <View key={t} style={[styles.tag, { backgroundColor: alpha(colors.primary, 10) }]}>
          <Text variant="label" style={{ color: colors.primary }}>
            {t}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Убрать метку ${t}`}
            hitSlop={spacing.xs}
            onPress={() => onChange(tags.filter((x) => x !== t))}
          >
            <X size={14} color={colors.primary} />
          </Pressable>
        </View>
      ))}
      {full ? null : (
        <input
          className="ws-tag-input"
          value={text}
          aria-label="Новая метка"
          placeholder={tags.length ? '+ метка' : '+ метка, например A2'}
          maxLength={TAG_LIMITS.length + 1}
          onChange={(e) => {
            const v = e.currentTarget.value;
            if (v.includes(',')) commit(v);
            else setText(v);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              commit(text);
            } else if (e.key === 'Backspace' && !text && tags.length) {
              onChange(tags.slice(0, -1));
            }
          }}
          onBlur={() => {
            if (text.trim()) commit(text);
          }}
          style={{
            font: 'inherit',
            fontSize: 14,
            color: colors.textPrimary,
            background: 'transparent',
            border: `1px dashed ${colors.border}`,
            borderRadius: borderRadius.full,
            padding: `${spacing.xxs}px ${spacing.s}px`,
            width: 170,
            outline: 'none',
          }}
        />
      )}
      {!full && offered.length > 0
        ? offered.map((s) => (
            <Pressable
              key={s}
              accessibilityRole="button"
              accessibilityLabel={`Добавить метку ${s}`}
              onPress={() => onChange(addTag(tags, s))}
              style={(state) => [
                styles.suggest,
                {
                  borderColor: colors.border,
                  backgroundColor: (state as { hovered?: boolean }).hovered
                    ? colors.surfaceMuted
                    : 'transparent',
                },
              ]}
            >
              <Text variant="caption" color="secondary">{`+ ${s}`}</Text>
            </Pressable>
          ))
        : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.xs },
  tag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xxs,
    paddingVertical: spacing.xxs,
    paddingLeft: spacing.s,
    paddingRight: spacing.xs,
    borderRadius: borderRadius.full,
  },
  suggest: {
    paddingVertical: spacing.xxs,
    paddingHorizontal: spacing.s,
    borderRadius: borderRadius.full,
    borderWidth: 1,
  },
});
