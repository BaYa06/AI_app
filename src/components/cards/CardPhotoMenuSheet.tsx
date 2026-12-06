/**
 * Кнопка-иконка 🖼 у стороны карточки и меню фото шторкой (plan/new/card_editor.md, Editor 7).
 *
 * Android, веб и iOS без нативного модуля — шторка Sheet: «Снять», «Из галереи», «Убрать фото»
 * (если фото есть). iOS — системное меню UIMenu (CardPhotoMenu.ios.tsx, Editor 13).
 */
import React, { memo, useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { Camera, Image as ImageIcon, Images, Trash2 } from 'lucide-react-native';
import { useThemeColors } from '@/store';
import { Text } from '@/components/common';
import { Sheet } from '@/components/ui';
import { alpha, borderRadius, heights, iconSize, spacing } from '@/constants';
import type { IconComponent } from '@/components/ui';
import { canUseCamera, photoMenuItems, type PhotoMenuAction } from './photoMenu';

export type { PhotoMenuAction } from './photoMenu';

export interface CardPhotoMenuProps {
  /** «слова» / «перевода» — для подписи и заголовка меню */
  sideLabel: string;
  hasPhoto: boolean;
  busy?: boolean;
  onSelect: (action: PhotoMenuAction) => void;
}

const ICONS: Record<PhotoMenuAction, IconComponent> = {
  camera: Camera,
  gallery: Images,
  remove: Trash2,
};

export const CardPhotoMenuSheet = memo(function CardPhotoMenuSheet({
  sideLabel,
  hasPhoto,
  busy = false,
  onSelect,
}: CardPhotoMenuProps) {
  const colors = useThemeColors();
  const [open, setOpen] = useState(false);
  const items = photoMenuItems({ hasPhoto, camera: canUseCamera() });

  const choose = useCallback(
    (action: PhotoMenuAction) => {
      setOpen(false);
      onSelect(action);
    },
    [onSelect]
  );

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Фото для ${sideLabel}`}
        disabled={busy}
        onPress={() => setOpen(true)}
        hitSlop={spacing.xxs}
        style={({ pressed }) => [
          styles.trigger,
          (pressed || open) && { backgroundColor: colors.surfaceMuted },
        ]}
      >
        {busy ? (
          <ActivityIndicator size="small" color={colors.textSecondary} />
        ) : (
          <ImageIcon size={iconSize.m - 2} color={colors.textSecondary} />
        )}
      </Pressable>

      <Sheet visible={open} onClose={() => setOpen(false)} title={`Фото для ${sideLabel}`}>
        <View style={styles.list}>
          {items.map((item) => {
            const Icon = ICONS[item.id];
            const danger = item.destructive;
            const tint = danger ? colors.errorText : colors.textPrimary;
            return (
              <Pressable
                key={item.id}
                accessibilityRole="button"
                onPress={() => choose(item.id)}
                style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}
              >
                <View
                  style={[
                    styles.rowIcon,
                    {
                      backgroundColor: danger ? alpha(colors.errorText, 10) : colors.surfaceMuted,
                    },
                  ]}
                >
                  <Icon size={iconSize.s} color={tint} />
                </View>
                <Text variant="body" style={{ color: tint }}>
                  {item.title}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </Sheet>
    </>
  );
});

const styles = StyleSheet.create({
  trigger: {
    width: heights.touch - 4,
    height: heights.touch - 4,
    borderRadius: borderRadius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  list: {
    paddingBottom: spacing.xs,
  },
  row: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.s,
  },
  rowIcon: {
    width: 40,
    height: 40,
    borderRadius: borderRadius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
