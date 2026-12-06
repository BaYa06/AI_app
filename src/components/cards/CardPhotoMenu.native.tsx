/**
 * Меню фото стороны карточки на телефоне: системное меню из иконки 🖼.
 * iOS — UIMenu (plan/new/card_editor.md, Editor 13), на iOS 26 со стеклом;
 * Android — PopupMenu (plan/new/android_native.md, Kotlin 4).
 * Пока фото открывается (busy) — спиннер вместо кнопки.
 * Сборка без нативного модуля — шторка, как в вебе.
 */
import React, { memo } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useThemeColors } from '@/store';
import { NativeMenuButton, isNativeMenuSupported } from '@/components/ui/NativeMenuButton';
import { heights } from '@/constants';
import { CardPhotoMenuSheet, type CardPhotoMenuProps } from './CardPhotoMenuSheet';
import { canUseCamera, photoMenuItems, type PhotoMenuAction } from './photoMenu';

export type { CardPhotoMenuProps, PhotoMenuAction } from './CardPhotoMenuSheet';

export const CardPhotoMenu = memo(function CardPhotoMenu(props: CardPhotoMenuProps) {
  const colors = useThemeColors();
  const { sideLabel, hasPhoto, busy = false, onSelect } = props;
  if (!isNativeMenuSupported) return <CardPhotoMenuSheet {...props} />;
  if (busy) {
    return (
      <View style={styles.busy}>
        <ActivityIndicator size="small" color={colors.textSecondary} />
      </View>
    );
  }
  const items = photoMenuItems({ hasPhoto, camera: canUseCamera() }).map((item) => ({
    id: item.id,
    title: item.title,
    symbol: item.symbol,
    destructive: item.destructive,
  }));
  return (
    <NativeMenuButton
      items={items}
      title={`Фото для ${sideLabel}`}
      symbol="photo"
      symbolSize={19}
      symbolWeight="regular"
      tint={colors.textSecondary}
      accessibilityLabel={`Фото для ${sideLabel}`}
      onSelect={(id) => onSelect(id as PhotoMenuAction)}
    />
  );
});

const styles = StyleSheet.create({
  busy: {
    width: heights.touch,
    height: heights.touch,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
