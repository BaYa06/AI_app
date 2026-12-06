/**
 * Сторона карточки в редакторе (plan/new/card_editor.md, Editor 7; макет — экраны 1–2).
 *
 * Подпись + иконка 🖼 (меню фото) справа, большое поле ввода; фото — внутри поля под текстом
 * (160×160, ✕ — убрать, нажатие на фото — заменить из галереи). Без `onPhotoAction` (поле
 * «Пример») — просто поле с подписью и `labelRight`.
 *
 * Выбор фото — в экране (useCardPhotoPicker на каждую сторону): тем же действиям нужна
 * панель над клавиатурой (Editor 14).
 */
import React, { forwardRef, memo, useState } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  View,
  type TextInputProps,
} from 'react-native';
import { X } from 'lucide-react-native';
import { useThemeColors } from '@/store';
import { Text } from '@/components/common';
import {
  CardPhoto,
  GlassView,
  hasCardPhoto,
  isGlassSupported,
  usePhotoBaseUrl,
} from '@/components/ui';
import { borderRadius, iconSize, spacing, typography } from '@/constants';
import { CARD_PHOTOS_ENABLED } from '@/config/features';
import { CardPhotoMenu, type PhotoMenuAction } from './CardPhotoMenu';

export const CARD_SIDE_PHOTO_SIZE = 160;

export interface CardSideFieldProps extends Pick<
  TextInputProps,
  | 'value'
  | 'onChangeText'
  | 'placeholder'
  | 'maxLength'
  | 'returnKeyType'
  | 'onSubmitEditing'
  | 'inputAccessoryViewID'
  | 'autoFocus'
  | 'autoCapitalize'
> {
  label: string;
  /** Справа от подписи вместо иконки фото (например, «необязательно») */
  labelRight?: string;
  /** Подсказка под полем (счётчик символов) */
  hint?: string;
  minHeight?: number;
  /** «слова» / «перевода» — подпись меню фото */
  photoSideLabel?: string;
  photo?: string | null;
  photoBusy?: boolean;
  /** Есть — у стороны можно добавить фото */
  onPhotoAction?: (action: PhotoMenuAction) => void;
  onFocus?: () => void;
  onBlur?: () => void;
}

export const CardSideField = memo(
  forwardRef<TextInput, CardSideFieldProps>(function CardSideField(
    {
      label,
      labelRight,
      hint,
      minHeight = 120,
      photoSideLabel = 'карточки',
      photo = null,
      photoBusy = false,
      onPhotoAction,
      onFocus,
      onBlur,
      value,
      ...inputProps
    },
    ref
  ) {
    const colors = useThemeColors();
    usePhotoBaseUrl(); // адрес фото пришёл, пока редактор открыт — показать фото сразу
    const [focused, setFocused] = useState(false);
    const photos = CARD_PHOTOS_ENABLED && !!onPhotoAction;
    const withPhoto = photos && hasCardPhoto(photo);

    return (
      <View style={styles.wrap}>
        <View style={styles.labelRow}>
          <Text variant="label" style={{ color: colors.textSecondary }}>
            {label}
          </Text>
          {photos ? (
            <CardPhotoMenu
              sideLabel={photoSideLabel}
              hasPhoto={withPhoto}
              busy={photoBusy}
              onSelect={onPhotoAction}
            />
          ) : labelRight ? (
            <Text variant="caption" style={{ color: colors.textSecondary }}>
              {labelRight}
            </Text>
          ) : null}
        </View>

        <View
          style={[
            styles.box,
            {
              minHeight,
              backgroundColor: colors.surface,
              borderColor: focused ? colors.primary : colors.border,
            },
          ]}
        >
          <TextInput
            ref={ref}
            value={value}
            multiline
            accessibilityLabel={label}
            placeholderTextColor={colors.textTertiary}
            selectionColor={colors.primary}
            onFocus={() => {
              setFocused(true);
              onFocus?.();
            }}
            onBlur={() => {
              setFocused(false);
              onBlur?.();
            }}
            style={[
              styles.input,
              { color: colors.textPrimary },
              Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null,
            ]}
            // Перенос строки не нужен: «Далее» на клавиатуре переводит к следующему полю
            // (в многострочном поле RN 0.73 вызывает onSubmitEditing только с blurOnSubmit)
            blurOnSubmit={inputProps.onSubmitEditing ? true : undefined}
            {...inputProps}
          />

          {withPhoto ? (
            <View style={styles.photo}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Заменить фото ${photoSideLabel}`}
                onPress={() => onPhotoAction?.('gallery')}
              >
                <CardPhoto
                  value={photo}
                  size={CARD_SIDE_PHOTO_SIZE}
                  radius="m"
                  accessibilityLabel={value ? `Фото: ${value}` : 'Фото карточки'}
                />
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Убрать фото ${photoSideLabel}`}
                onPress={() => onPhotoAction?.('remove')}
                hitSlop={spacing.xs}
                style={({ pressed }) => [
                  styles.remove,
                  !isGlassSupported && { backgroundColor: colors.overlay },
                  pressed && styles.removePressed,
                ]}
              >
                {/* iOS 26: маленький стеклянный круг поверх фото (Editor 12) */}
                {isGlassSupported ? (
                  <GlassView
                    pointerEvents="none"
                    fallbackColor={colors.overlay}
                    tint={colors.overlay}
                    cornerRadius={16}
                    style={StyleSheet.absoluteFill}
                  />
                ) : null}
                <X size={iconSize.xs} color={colors.onPrimary} strokeWidth={2.5} />
              </Pressable>
            </View>
          ) : null}
        </View>

        {hint ? (
          <Text variant="caption" style={{ color: colors.textSecondary }}>
            {hint}
          </Text>
        ) : null}
      </View>
    );
  })
);

const styles = StyleSheet.create({
  wrap: {
    gap: spacing.xs,
  },
  labelRow: {
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  box: {
    borderWidth: 1,
    borderRadius: borderRadius.m,
    paddingHorizontal: spacing.m,
    paddingVertical: spacing.s + 2,
    gap: spacing.s,
  },
  input: {
    fontFamily: typography.bodyLarge.fontFamily,
    fontSize: typography.bodyLarge.fontSize,
    lineHeight: typography.bodyLarge.lineHeight,
    padding: 0,
    textAlignVertical: 'top',
  },
  photo: {
    width: CARD_SIDE_PHOTO_SIZE,
    height: CARD_SIDE_PHOTO_SIZE,
  },
  remove: {
    position: 'absolute',
    top: spacing.xs,
    right: spacing.xs,
    width: 32,
    height: 32,
    borderRadius: borderRadius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  removePressed: {
    transform: [{ scale: 0.94 }],
  },
});
