/**
 * Предложение теста одной строкой текста: пропуск «пишет» — ответ на подложке, пропуск «выбор» —
 * верный вариант и число остальных, подсказка в скобках в конце (plan/new/test_builder.md, Tests 9–10).
 * Вложенный Text в вебе — это span, поэтому длинное предложение переносится как обычный текст.
 */
import React from 'react';
import { useThemeColors } from '@/store';
import { alpha, borderRadius } from '@/constants';
import { Text } from '@/components/common/Text';
import { isGap, isOrderItem, type AnyItem, type Gap } from './model';

export function gapLabel(gap: Gap): string {
  if (gap.kind === 'choice') {
    const correct = gap.options[gap.correct] ?? '?';
    const rest = gap.options.length - 1;
    return `${correct} · ещё ${rest}`;
  }
  return gap.answers.join(' / ') || '?';
}

export function SentenceText({
  item,
  number,
  selectedGap,
  onGapPress,
  errorGaps,
}: {
  /** Сборка (Tests 32) — перевод и слова по порядку одной строкой */
  item: AnyItem;
  number?: number;
  selectedGap?: string | null;
  onGapPress?: (gapId: string) => void;
  /** Пропуски с ошибками — подсвечиваем */
  errorGaps?: Set<string>;
}) {
  const colors = useThemeColors();
  if (isOrderItem(item)) {
    return (
      <Text variant="body" style={{ lineHeight: 28 }}>
        {number !== undefined ? (
          <Text variant="body" color="secondary">{`${number}. `}</Text>
        ) : null}
        {item.prompt ? <Text color="secondary">{`${item.prompt} → `}</Text> : null}
        <Text style={{ backgroundColor: alpha(colors.primary, 10), paddingHorizontal: 4 }}>
          {item.words.join(' ')}
        </Text>
        {item.distractors?.length ? (
          <Text color="secondary">{` + ${item.distractors.join(' / ')}`}</Text>
        ) : null}
      </Text>
    );
  }
  return (
    <Text variant="body" style={{ lineHeight: 28 }}>
      {number !== undefined ? <Text variant="body" color="secondary">{`${number}. `}</Text> : null}
      {/* Реплика диалога (Tests 48): имя жирным */}
      {item.speaker ? <Text style={{ fontWeight: '700' }}>{`${item.speaker}: `}</Text> : null}
      {item.parts.map((part, i) => {
        if (!isGap(part)) return <Text key={i}>{part}</Text>;
        const selected = selectedGap === part.gap;
        const bad = errorGaps?.has(part.gap);
        const tint = bad ? colors.error : part.kind === 'choice' ? colors.info : colors.primary;
        return (
          <Text
            key={part.gap}
            onPress={
              onGapPress
                ? (e: { stopPropagation?: () => void }) => {
                    // Клик по пропуску — его настройки, а не правка всей строки
                    e?.stopPropagation?.();
                    onGapPress(part.gap);
                  }
                : undefined
            }
            accessibilityRole={onGapPress ? 'button' : undefined}
            accessibilityLabel={`Пропуск: ${part.kind === 'choice' ? 'выбор' : 'пишет'}, ${gapLabel(part)}`}
            style={{
              color: bad ? colors.errorText : colors.textPrimary,
              backgroundColor: alpha(tint, selected ? 20 : 10),
              borderBottomWidth: 2,
              borderBottomColor: tint,
              borderRadius: borderRadius.s,
              paddingHorizontal: 4,
              ...(onGapPress ? ({ cursor: 'pointer' } as object) : {}),
              ...(selected ? { outlineWidth: 2, outlineColor: tint, outlineStyle: 'solid' } : {}),
            }}
          >
            {gapLabel(part)}
          </Text>
        );
      })}
      {item.hint ? <Text variant="body" color="secondary">{` (${item.hint})`}</Text> : null}
      {item.context ? (
        <Text variant="caption" color="secondary">
          {'  · без пропуска'}
        </Text>
      ) : null}
    </Text>
  );
}
