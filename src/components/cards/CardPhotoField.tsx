/**
 * Поле «Фото» в редакторе карточки (plan/new/card_photos.md, Photo 8; макет — экран «Редактор»).
 *
 * Нет фото → две кнопки «Снять» и «Из галереи». Есть → превью 200 px, «Заменить» и «Убрать».
 * Значение — как `frontImage` карточки: ключ R2 или локальный адрес только что выбранного фото
 * (загрузит очередь после сохранения). null — фото нет.
 */
import React, { memo, useCallback, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet, View } from 'react-native';
import { Camera, Image as ImageIcon, RefreshCw, Trash2 } from 'lucide-react-native';
import { useThemeColors } from '@/store';
import { Text } from '@/components/common';
import { CardPhoto, confirmDialog, toast } from '@/components/ui';
import { borderRadius, iconSize, spacing } from '@/constants';
import { CARD_PHOTOS_ENABLED } from '@/config/features';
import { pickCardPhoto, PhotoPickError, type PhotoSource } from '@/utils/photoPicker';
import { Analytics } from '@/services';

interface Props {
  value: string | null;
  onChange: (value: string | null) => void;
  /** Слово карточки — для подписи диктора */
  word?: string;
}

export const CardPhotoField = memo(function CardPhotoField({ value, onChange, word }: Props) {
  const colors = useThemeColors();
  const [busy, setBusy] = useState(false);

  const pick = useCallback(
    async (source: PhotoSource) => {
      if (busy) return;
      setBusy(true);
      try {
        const photo = await pickCardPhoto(source);
        if (photo) {
          onChange(photo.uri);
          Analytics.cardPhotoAdded({ source, replaced: value !== null });
        }
      } catch (e) {
        if (e instanceof PhotoPickError && e.reason === 'permission') {
          const open = await confirmDialog({
            title: source === 'camera' ? 'Нет доступа к камере' : 'Нет доступа к фото',
            message: 'Разреши доступ в настройках телефона, чтобы добавить фото к карточке',
            confirmText: 'Открыть настройки',
          });
          if (open) Linking.openSettings().catch(() => {});
        } else {
          toast.error('Не удалось открыть фото. Попробуй другое');
        }
      } finally {
        setBusy(false);
      }
    },
    [busy, onChange, value]
  );

  const remove = useCallback(() => {
    onChange(null);
    Analytics.cardPhotoRemoved();
  }, [onChange]);

  // «Заменить» — сразу галерея (снять заново: «Убрать» → «Снять»)
  const replace = useCallback(() => pick('gallery'), [pick]);

  if (!CARD_PHOTOS_ENABLED) return null;

  return (
    <View style={styles.wrap}>
      <View style={styles.labelRow}>
        <Text variant="label" color="primary">
          Фото
        </Text>
        <Text variant="caption" color="secondary">
          необязательно
        </Text>
      </View>

      {value ? (
        <View>
          <CardPhoto
            value={value}
            height={200}
            accessibilityLabel={word ? `Фото: ${word}` : 'Фото карточки'}
            style={{ borderWidth: 1, borderColor: colors.border }}
          />
          <View style={styles.overlayActions}>
            <Pressable
              onPress={replace}
              accessibilityRole="button"
              accessibilityLabel="Заменить фото"
              style={[styles.overlayButton, { backgroundColor: colors.overlay }]}
              hitSlop={4}
            >
              <RefreshCw size={iconSize.xs} color={colors.onPrimary} />
              <Text variant="label" style={{ color: colors.onPrimary }}>
                Заменить
              </Text>
            </Pressable>
            <Pressable
              onPress={remove}
              accessibilityRole="button"
              accessibilityLabel="Убрать фото"
              style={[styles.overlayIcon, { backgroundColor: colors.overlay }]}
              hitSlop={4}
            >
              <Trash2 size={iconSize.xs} color={colors.onPrimary} />
            </Pressable>
          </View>
        </View>
      ) : (
        <View style={styles.pickRow}>
          {(
            [
              ['camera', 'Снять', Camera],
              ['gallery', 'Из галереи', ImageIcon],
            ] as const
          ).map(([source, label, Icon]) => (
            <Pressable
              key={source}
              onPress={() => pick(source)}
              disabled={busy}
              accessibilityRole="button"
              accessibilityLabel={`${label} фото для карточки`}
              style={({ pressed }) => [
                styles.pickButton,
                {
                  backgroundColor: colors.primary + '1A',
                  borderColor: colors.primary + '66',
                  opacity: pressed ? 0.85 : 1,
                },
              ]}
            >
              {busy ? (
                <ActivityIndicator color={colors.primary} />
              ) : (
                <Icon size={iconSize.s} color={colors.primary} />
              )}
              <Text variant="label" style={{ color: colors.primary }}>
                {label}
              </Text>
            </Pressable>
          ))}
        </View>
      )}

      <Text variant="caption" color="secondary">
        Фото станет подсказкой в Карточках, Тесте, Парах и других режимах
      </Text>
    </View>
  );
});

const styles = StyleSheet.create({
  wrap: {
    gap: spacing.xs,
  },
  labelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  pickRow: {
    flexDirection: 'row',
    gap: spacing.s,
  },
  pickButton: {
    flex: 1,
    height: 96,
    borderRadius: borderRadius.l,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  overlayActions: {
    position: 'absolute',
    right: spacing.s,
    bottom: spacing.s,
    flexDirection: 'row',
    gap: spacing.xs,
  },
  overlayButton: {
    height: 36,
    paddingHorizontal: spacing.s,
    borderRadius: borderRadius.full,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xxs,
  },
  overlayIcon: {
    width: 36,
    height: 36,
    borderRadius: borderRadius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
