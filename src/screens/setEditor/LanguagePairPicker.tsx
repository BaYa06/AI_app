/**
 * Выбор языков набора (макет: https://claude.ai/artifact/YTC59iGS1Mu2kXeCQ6hG88, «Создать набор»
 * и «Выбор языка — нижний лист»).
 *
 * Одна плашка из двух строк: флаг, подпись («Язык слов» / «Язык перевода»), название, стрелка.
 * Между строками справа — круглая кнопка «поменять местами». Нажатие на строку открывает нижний
 * лист со списком языков: выбранный подсвечен и отмечен галочкой, язык другой стороны приглушён
 * с подписью «Уже выбран как …». Значения — те же строки-метки, что и раньше (options.ts).
 */
import React, { useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { ArrowUpDown, Check, ChevronDown } from 'lucide-react-native';
import { useThemeColors } from '@/store';
import { Text } from '@/components/common';
import { Button, Sheet } from '@/components/ui';
import { TOP_LANGUAGES, alpha, borderRadius, iconSize, spacing } from '@/constants';
import { LANG_CODE_TO_LABEL, LANG_LABEL_TO_CODE } from './options';

type Side = 'source' | 'target';

interface Props {
  source: string;
  target: string;
  onSelectSource: (label: string) => void;
  onSelectTarget: (label: string) => void;
  onSwap: () => void;
  sourceCaption: string;
  targetCaption: string;
  hasError?: boolean;
  disabled?: boolean;
}

const ROW_HEIGHT = 64;
// Круг 40 + обводка 3 цвета фона: «вырез» на стыке строк
const SWAP_SIZE = 46;

function langOf(label: string) {
  const code = LANG_LABEL_TO_CODE[label];
  return code ? TOP_LANGUAGES.find((l) => l.code === code) : undefined;
}

export function LanguagePairPicker({
  source,
  target,
  onSelectSource,
  onSelectTarget,
  onSwap,
  sourceCaption,
  targetCaption,
  hasError = false,
  disabled = false,
}: Props) {
  const colors = useThemeColors();
  const [open, setOpen] = useState<Side | null>(null);
  // Лист закрывается с анимацией — заголовок и список держим до конца
  const [sheetSide, setSheetSide] = useState<Side>('source');

  const openSide = useCallback(
    (side: Side) => {
      if (disabled) return;
      setSheetSide(side);
      setOpen(side);
    },
    [disabled]
  );
  const close = useCallback(() => setOpen(null), []);

  const selected = sheetSide === 'source' ? source : target;
  const other = sheetSide === 'source' ? target : source;
  const otherCaption = (sheetSide === 'source' ? targetCaption : sourceCaption).toLowerCase();

  const pick = useCallback(
    (label: string) => {
      if (sheetSide === 'source') onSelectSource(label);
      else onSelectTarget(label);
      setOpen(null);
    },
    [sheetSide, onSelectSource, onSelectTarget]
  );

  const renderRow = (side: Side) => {
    const label = side === 'source' ? source : target;
    const caption = side === 'source' ? sourceCaption : targetCaption;
    const lang = langOf(label);
    const missing = !lang;
    return (
      <Pressable
        onPress={() => openSide(side)}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={`${caption}: ${lang ? lang.label : 'не выбран'}`}
        style={({ pressed }) => [
          st.row,
          side === 'source' ? st.rowTop : st.rowBottom,
          pressed && { backgroundColor: colors.surfaceVariant },
        ]}
      >
        {lang ? <Text style={st.flag}>{lang.flag}</Text> : null}
        <View style={st.rowTexts}>
          <Text variant="caption" color="secondary">
            {caption}
          </Text>
          <Text
            variant="body"
            numberOfLines={1}
            style={[
              st.rowValue,
              {
                color: missing
                  ? hasError
                    ? colors.error
                    : colors.textSecondary
                  : colors.textPrimary,
              },
            ]}
          >
            {lang ? lang.label : 'Выбрать'}
          </Text>
        </View>
        <ChevronDown size={iconSize.s} color={colors.textSecondary} />
      </Pressable>
    );
  };

  return (
    <>
      <View
        style={[
          st.box,
          {
            backgroundColor: colors.surface,
            borderColor: hasError ? colors.error : colors.border,
          },
        ]}
      >
        {renderRow('source')}
        <View style={[st.divider, { backgroundColor: colors.border }]} />
        {renderRow('target')}
        <Pressable
          onPress={onSwap}
          disabled={disabled}
          accessibilityRole="button"
          accessibilityLabel="Поменять языки местами"
          hitSlop={4}
          style={({ pressed }) => [
            st.swap,
            {
              backgroundColor: colors.surfaceVariant,
              borderColor: colors.background,
              opacity: pressed ? 0.8 : 1,
            },
          ]}
        >
          <ArrowUpDown size={iconSize.s} color={colors.primary} />
        </Pressable>
      </View>

      <Sheet
        visible={open !== null}
        onClose={close}
        title={sheetSide === 'source' ? sourceCaption : targetCaption}
        footer={<Button variant="quiet" title="Отмена" onPress={close} />}
      >
        <View style={st.list}>
          {Object.values(LANG_CODE_TO_LABEL).map((label) => {
            const lang = langOf(label);
            if (!lang) return null;
            const isSelected = label === selected;
            const taken = label === other;
            return (
              <Pressable
                key={label}
                onPress={() => pick(label)}
                disabled={taken}
                accessibilityRole="button"
                accessibilityState={{ selected: isSelected, disabled: taken }}
                style={({ pressed }) => [
                  st.option,
                  taken && st.optionTaken,
                  {
                    backgroundColor: isSelected
                      ? alpha(colors.primary, 10)
                      : pressed
                        ? colors.surfaceVariant
                        : 'transparent',
                  },
                ]}
              >
                <Text style={st.flag}>{lang.flag}</Text>
                <View style={st.rowTexts}>
                  <Text
                    variant="body"
                    style={[
                      st.rowValue,
                      { color: isSelected ? colors.primary : colors.textPrimary },
                    ]}
                  >
                    {lang.label}{' '}
                    <Text variant="body" color="secondary">
                      ({lang.code.toUpperCase()})
                    </Text>
                  </Text>
                  {taken ? (
                    <Text variant="caption" color="secondary">
                      Уже выбран как {otherCaption}
                    </Text>
                  ) : null}
                </View>
                {isSelected ? <Check size={iconSize.s} color={colors.primary} /> : null}
              </Pressable>
            );
          })}
        </View>
      </Sheet>
    </>
  );
}

const st = StyleSheet.create({
  box: {
    position: 'relative',
    borderRadius: borderRadius.l,
    borderWidth: 1,
  },
  row: {
    height: ROW_HEIGHT,
    paddingHorizontal: spacing.m,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.s,
  },
  rowTop: {
    borderTopLeftRadius: borderRadius.l,
    borderTopRightRadius: borderRadius.l,
  },
  rowBottom: {
    borderBottomLeftRadius: borderRadius.l,
    borderBottomRightRadius: borderRadius.l,
  },
  flag: {
    fontSize: 24,
    lineHeight: 28,
  },
  rowTexts: {
    flex: 1,
  },
  rowValue: {
    fontWeight: '600',
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginHorizontal: spacing.m,
  },
  // Круг на стыке строк, правее середины — как в макете (right 52, по центру разделителя)
  swap: {
    position: 'absolute',
    right: 52,
    top: ROW_HEIGHT - SWAP_SIZE / 2,
    width: SWAP_SIZE,
    height: SWAP_SIZE,
    borderRadius: SWAP_SIZE / 2,
    borderWidth: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  list: {
    gap: spacing.xxs,
  },
  option: {
    minHeight: 56,
    paddingHorizontal: spacing.m,
    paddingVertical: spacing.xs,
    borderRadius: borderRadius.m,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.s,
  },
  optionTaken: {
    opacity: 0.5,
  },
});
