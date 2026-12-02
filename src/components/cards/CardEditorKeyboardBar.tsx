/**
 * Панель над клавиатурой в редакторе карточки (plan/new/card_editor.md, Editor 14; макет — экран 5).
 *
 * iOS: InputAccessoryView — плавающая капсула (на iOS 26 стеклянная): 🖼 фото стороны в фокусе ·
 * ↑ ↓ предыдущее/следующее поле · «Готово» убирает клавиатуру. Кнопки внутри — без своего
 * стекла (стекло в стекло не кладём). Android и веб — панели нет (иконки фото у подписей сторон).
 */
import React, { memo } from 'react';
import { InputAccessoryView, Keyboard, Platform, Pressable, StyleSheet, View } from 'react-native';
import { ChevronDown, ChevronUp } from 'lucide-react-native';
import { useThemeColors } from '@/store';
import { Text } from '@/components/common';
import { GlassView } from '@/components/ui';
import { borderRadius, heights, iconSize, spacing, typography } from '@/constants';
import { CARD_PHOTOS_ENABLED } from '@/config/features';
import { CardPhotoMenu, type PhotoMenuAction } from './CardPhotoMenu';

export const CARD_EDITOR_KEYBOARD_BAR_ID = 'cardEditorKeyboardBar';

/** Панель есть только на iOS: туда передаём inputAccessoryViewID полей */
export const cardEditorKeyboardBarId =
  Platform.OS === 'ios' ? CARD_EDITOR_KEYBOARD_BAR_ID : undefined;

export interface CardEditorKeyboardBarProps {
  /** Фото стороны в фокусе; null — у поля нет фото (пример) */
  photo: {
    sideLabel: string;
    hasPhoto: boolean;
    busy: boolean;
    onSelect: (action: PhotoMenuAction) => void;
  } | null;
  onPrev: (() => void) | null;
  onNext: (() => void) | null;
}

const BAR_HEIGHT = 50;

export const CardEditorKeyboardBar = memo(function CardEditorKeyboardBar({
  photo,
  onPrev,
  onNext,
}: CardEditorKeyboardBarProps) {
  const colors = useThemeColors();
  if (Platform.OS !== 'ios') return null;

  const arrow = (dir: 'prev' | 'next', onPress: (() => void) | null) => {
    const Icon = dir === 'prev' ? ChevronUp : ChevronDown;
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={dir === 'prev' ? 'Предыдущее поле' : 'Следующее поле'}
        accessibilityState={{ disabled: !onPress }}
        disabled={!onPress}
        onPress={onPress ?? undefined}
        hitSlop={spacing.xxs}
        style={({ pressed }) => [styles.icon, pressed && styles.pressed]}
      >
        <Icon
          size={iconSize.s}
          color={onPress ? colors.textPrimary : colors.textTertiary}
          strokeWidth={2.2}
        />
      </Pressable>
    );
  };

  return (
    <InputAccessoryView nativeID={CARD_EDITOR_KEYBOARD_BAR_ID} backgroundColor="transparent">
      <View style={styles.outer}>
        <GlassView
          fallbackColor={colors.surface}
          cornerRadius={BAR_HEIGHT / 2}
          style={[styles.bar, { borderColor: colors.border }]}
        >
          {CARD_PHOTOS_ENABLED && photo ? (
            <>
              <CardPhotoMenu
                sideLabel={photo.sideLabel}
                hasPhoto={photo.hasPhoto}
                busy={photo.busy}
                onSelect={photo.onSelect}
              />
              <View style={[styles.divider, { backgroundColor: colors.border }]} />
            </>
          ) : null}
          {arrow('prev', onPrev)}
          {arrow('next', onNext)}
          <View style={styles.spacer} />
          <Pressable
            accessibilityRole="button"
            onPress={Keyboard.dismiss}
            hitSlop={spacing.xxs}
            style={({ pressed }) => [styles.done, pressed && styles.pressed]}
          >
            <Text style={[typography.button, { color: colors.primary }]}>Готово</Text>
          </Pressable>
        </GlassView>
      </View>
    </InputAccessoryView>
  );
});

const styles = StyleSheet.create({
  outer: {
    paddingHorizontal: spacing.xs + 2,
    paddingBottom: spacing.xs,
  },
  bar: {
    height: BAR_HEIGHT,
    borderRadius: borderRadius.full,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.xxs + 2,
    gap: 2,
  },
  icon: {
    width: heights.touch - 4,
    height: heights.touch - 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  divider: {
    width: StyleSheet.hairlineWidth,
    height: 22,
    marginHorizontal: spacing.xxs,
  },
  spacer: {
    flex: 1,
  },
  done: {
    height: heights.touch - 4,
    paddingHorizontal: spacing.s + 2,
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.6,
  },
});
