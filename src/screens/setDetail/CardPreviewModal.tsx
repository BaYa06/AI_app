/**
 * Предпросмотр карточки (тап по строке)
 * (Clean 8 — вынесено из SetDetailScreen.tsx без изменений разметки.)
 */
import React from 'react';
import { View, Pressable, Platform, Modal } from 'react-native';
import { BlurView } from '@/utils/BlurView';
import { useThemeColors } from '@/store';
import { Text } from '@/components/common';
import { alpha, spacing } from '@/constants';
import { CardPhoto, hasCardPhoto, usePhotoBaseUrl } from '@/components/ui';
import { cardFront, cardBack } from '@/utils/cardText';
import type { Card, ThemeMode } from '@/types';
import { styles } from './styles';

type Props = {
  previewCard: Card | null;
  setPreviewCard: React.Dispatch<React.SetStateAction<Card | null>>;
  colors: ReturnType<typeof useThemeColors>;
  theme: ThemeMode;
  /** Набор не свой (поделились, библиотека, курс учителя) — можно пожаловаться на фото (Photo 17) */
  canReportPhoto?: boolean;
  onReportPhoto?: (card: Card, side: 'front' | 'back') => void;
};

export function CardPreviewModal({
  previewCard,
  setPreviewCard,
  colors,
  theme,
  canReportPhoto = false,
  onReportPhoto,
}: Props) {
  // Адрес фото может прийти, пока экран открыт — перерисоваться и показать фото сразу
  usePhotoBaseUrl();
  const withPhoto = !!previewCard && hasCardPhoto(previewCard.frontImage);
  // Фото оборота (plan/new/card_editor.md, Editor 6) — над переводом
  const withBackPhoto = !!previewCard && hasCardPhoto(previewCard.backImage);
  const frontText = previewCard ? cardFront(previewCard) : '';
  const backText = previewCard ? cardBack(previewCard) : '';
  // Сторона из одной картинки (без слова) — фото крупнее, пустой строки текста нет
  const frontPhotoOnly = withPhoto && !frontText.trim();
  const backPhotoOnly = withBackPhoto && !backText.trim();
  const photo = withPhoto ? (
    <CardPhoto
      value={previewCard?.frontImage}
      height={frontPhotoOnly ? 260 : 160}
      accessibilityLabel={`Фото: ${previewCard?.frontText ?? ''}`}
      style={{ marginBottom: spacing.m }}
    />
  ) : null;
  const backPhoto = withBackPhoto ? (
    <CardPhoto
      value={previewCard?.backImage}
      height={backPhotoOnly ? 220 : 120}
      accessibilityLabel={`Фото: ${previewCard?.backText ?? ''}`}
      style={{ alignSelf: 'stretch' }}
    />
  ) : null;
  const reportSides = (
    [
      ['front', withPhoto],
      ['back', withBackPhoto],
    ] as const
  ).filter(([, has]) => has);
  const report =
    canReportPhoto && onReportPhoto && reportSides.length > 0 ? (
      <View style={{ alignItems: 'center', marginTop: spacing.m }}>
        {reportSides.map(([side]) => (
          <Pressable
            key={side}
            accessibilityRole="button"
            onPress={() => previewCard && onReportPhoto(previewCard, side)}
            hitSlop={8}
            style={{ padding: spacing.xs }}
          >
            <Text variant="label" style={{ color: colors.onPrimary }}>
              {reportSides.length === 1
                ? 'Пожаловаться на фото'
                : side === 'front'
                  ? 'Пожаловаться на фото слова'
                  : 'Пожаловаться на фото перевода'}
            </Text>
          </Pressable>
        ))}
      </View>
    ) : null;
  return (
    <Modal
      visible={previewCard !== null}
      transparent
      animationType="fade"
      onRequestClose={() => setPreviewCard(null)}
    >
      <Pressable
        accessibilityRole="button"
        style={[styles.previewOverlay, { backgroundColor: colors.overlay }]}
        onPress={() => setPreviewCard(null)}
        accessibilityLabel="Закрыть"
      >
        {Platform.OS === 'web' ? (
          <View
            style={[
              styles.previewCard,
              {
                backgroundColor: alpha(colors.surface, 40),
                borderColor: colors.border,
              },
            ]}
          >
            {photo}
            {frontPhotoOnly ? null : (
              <View style={styles.previewFrontSection}>
                <Text
                  style={[styles.previewFrontText, { color: colors.textPrimary }]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.6}
                  allowFontScaling={false}
                >
                  {frontText}
                </Text>
              </View>
            )}
            <View style={[styles.previewDivider, { backgroundColor: colors.border }]} />
            <View style={styles.previewBackSection}>
              {backPhoto}
              {backPhotoOnly ? null : (
                <Text
                  style={[styles.previewBackText, { color: colors.textSecondary }]}
                  numberOfLines={2}
                  adjustsFontSizeToFit
                  minimumFontScale={0.7}
                  allowFontScaling={false}
                >
                  {backText}
                </Text>
              )}
              {previewCard?.example ? (
                <Text style={[styles.previewExample, { color: colors.textTertiary }]}>
                  {previewCard.example}
                </Text>
              ) : null}
            </View>
          </View>
        ) : (
          <BlurView
            blurType={theme === 'dark' ? 'dark' : 'xlight'}
            blurAmount={24}
            style={[styles.previewCard, { borderColor: colors.border }]}
          >
            {photo}
            {frontPhotoOnly ? null : (
              <View style={styles.previewFrontSection}>
                <Text
                  style={[styles.previewFrontText, { color: colors.textPrimary }]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.6}
                  allowFontScaling={false}
                >
                  {frontText}
                </Text>
              </View>
            )}
            <View style={[styles.previewDivider, { backgroundColor: colors.border }]} />
            <View style={styles.previewBackSection}>
              {backPhoto}
              {backPhotoOnly ? null : (
                <Text
                  style={[styles.previewBackText, { color: colors.textSecondary }]}
                  numberOfLines={2}
                  adjustsFontSizeToFit
                  minimumFontScale={0.7}
                  allowFontScaling={false}
                >
                  {backText}
                </Text>
              )}
              {previewCard?.example ? (
                <Text style={[styles.previewExample, { color: colors.textTertiary }]}>
                  {previewCard.example}
                </Text>
              ) : null}
            </View>
          </BlurView>
        )}
        {report}
      </Pressable>
    </Modal>
  );
}
