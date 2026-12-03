/**
 * CardPhoto — фото карточки (plan/new/card_photos.md, Photo 7).
 *
 * Принимает значение `frontImage` карточки (ключ R2, локальный адрес или внешняя ссылка).
 * Пока грузится — заглушка surfaceMuted; не загрузилось или фото нет — ничего не рисует
 * (режим выглядит как без фото, правило 10). Размеры задаёт экран: `height` (ширина — по
 * контейнеру) или `size` (квадрат, миниатюры).
 */
import React, { memo, useState, useSyncExternalStore } from 'react';
import { Image, View, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import { useThemeColors } from '@/store';
import { borderRadius as radii } from '@/constants';
import { CARD_PHOTOS_ENABLED } from '@/config/features';
import { getPhotoBaseUrl, photoUrl, subscribePhotoBaseUrl } from '@/services/photos';

export interface CardPhotoProps {
  /** Значение frontImage карточки */
  value: string | null | undefined;
  /** Высота (ширина — по контейнеру) */
  height?: number;
  /** Квадрат size×size (миниатюры) */
  size?: number;
  /** Заполнить родителя (плитки-варианты в сетке) */
  fill?: boolean;
  radius?: 'm' | 'l' | 'xl';
  /** Размыть (подсказка, которую открывают по кнопке) */
  blurred?: boolean;
  /** Подпись для экранного диктора; null — картинка декоративная */
  accessibilityLabel?: string | null;
  style?: StyleProp<ViewStyle>;
}

/**
 * Адрес бакета фото. Приходит с сервера (запуск, загрузка фото) и может прийти, когда экран уже
 * открыт: компонент, вызвавший хук, перерисуется — фото появится сразу, без перехода на другой экран.
 * Вызывать там, где решают, показывать ли фото (hasCardPhoto, photoUrl).
 */
export function usePhotoBaseUrl(): string | null {
  return useSyncExternalStore(subscribePhotoBaseUrl, getPhotoBaseUrl, getPhotoBaseUrl);
}

/** Есть ли что показать (для разметки экранов: место под фото резервируем только тогда) */
export function hasCardPhoto(value: string | null | undefined): boolean {
  return CARD_PHOTOS_ENABLED && photoUrl(value) !== null;
}

export const CardPhoto = memo(function CardPhoto({
  value,
  height,
  size,
  fill = false,
  radius = 'l',
  blurred = false,
  accessibilityLabel,
  style,
}: CardPhotoProps) {
  const colors = useThemeColors();
  usePhotoBaseUrl();
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const uri = CARD_PHOTOS_ENABLED ? photoUrl(value) : null;
  if (!uri || uri === failedUri) return null;

  const box: ViewStyle = size
    ? { width: size, height: size }
    : fill
      ? { flex: 1 }
      : { height: height ?? 200 };
  return (
    <View
      style={[
        styles.box,
        box,
        { borderRadius: radii[radius], backgroundColor: colors.surfaceMuted },
        style,
      ]}
      accessible={accessibilityLabel != null}
      accessibilityRole={accessibilityLabel != null ? 'image' : undefined}
      accessibilityLabel={accessibilityLabel ?? undefined}
      importantForAccessibility={accessibilityLabel != null ? 'yes' : 'no-hide-descendants'}
    >
      <Image
        source={{ uri }}
        style={StyleSheet.absoluteFill}
        resizeMode="cover"
        blurRadius={blurred ? 24 : 0}
        onError={() => setFailedUri(uri)}
      />
    </View>
  );
});

/**
 * Загрузить фото порции заранее, чтобы в игре не было пустых рамок (Этап 3).
 * Локальные адреса пропускаем — они и так на устройстве.
 */
export function prefetchCardPhotos(values: Array<string | null | undefined>): void {
  if (!CARD_PHOTOS_ENABLED) return;
  const seen = new Set<string>();
  for (const v of values) {
    const uri = photoUrl(v);
    if (!uri || !/^https?:\/\//.test(uri) || seen.has(uri)) continue;
    seen.add(uri);
    Image.prefetch(uri).catch(() => {});
  }
}

const styles = StyleSheet.create({
  box: {
    width: '100%',
    overflow: 'hidden',
  },
});
