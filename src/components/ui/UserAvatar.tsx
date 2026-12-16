/**
 * UserAvatar — круг с буквой и фото поверх (plan/new/avatar.md, Avatar 5).
 *
 * Контейнер вместо прежнего <View> с буквой: экран отдаёт ему тот же стиль круга (размер, фон,
 * скругление) и букву детьми. Фото ложится поверх и обрезается по кругу. Пока фото грузится или
 * если не загрузилось — видна буква, без мигания и пустого круга.
 *
 * Чьё фото:
 *  - isMe — своя аватарка (useMyAvatar: ключ или только что выбранный снимок);
 *  - avatarKey — ученика, из ответа сервера учителю. Другим ученикам сервер ключ не отдаёт.
 */
import React, { memo, useState } from 'react';
import { Image, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { avatarUrl, useMyAvatar } from '@/services/avatar';
import { usePhotoBaseUrl } from './CardPhoto';

export interface UserAvatarProps {
  /** Ключ R2 a/<uuid>.jpg ученика (из ответа сервера); null — буква */
  avatarKey?: string | null;
  /** Своя аватарка (берётся с телефона) */
  isMe?: boolean;
  /** Стиль круга: размер, фон, скругление, рамка — как у прежнего View */
  style?: StyleProp<ViewStyle>;
  /** Буква / инициалы — видны, пока фото нет */
  children?: React.ReactNode;
  testID?: string;
}

export const UserAvatar = memo(function UserAvatar({
  avatarKey,
  isMe = false,
  style,
  children,
  testID,
}: UserAvatarProps) {
  usePhotoBaseUrl();
  const mine = useMyAvatar();
  const [failed, setFailed] = useState<string | null>(null);
  const uri = isMe ? avatarUrl(mine.localUri ?? mine.key) : avatarUrl(avatarKey);
  const show = uri !== null && uri !== failed;

  return (
    // Круг — украшение: имя всегда написано рядом, диктор его пропускает
    <View
      style={[style, styles.clip]}
      testID={testID}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {children}
      {show ? (
        <Image
          source={{ uri }}
          style={StyleSheet.absoluteFill}
          resizeMode="cover"
          onError={() => setFailed(uri)}
          accessibilityIgnoresInvertColors
        />
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  clip: { overflow: 'hidden' },
});
