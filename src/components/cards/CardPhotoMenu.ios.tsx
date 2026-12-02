/**
 * Меню фото стороны карточки на iOS (plan/new/card_editor.md, Editor 13): системное меню UIMenu
 * из иконки 🖼 — на iOS 26 со стеклом. Пока фото открывается (busy) — спиннер вместо кнопки.
 * Сборка без модуля NativeMenuButton — та же шторка, что на Android.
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
