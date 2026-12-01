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
import { CardPhoto, hasCardPhoto } from '@/components/ui';
import type { Card, ThemeMode } from '@/types';
import { styles } from './styles';

type Props = {
  previewCard: Card | null;
  setPreviewCard: React.Dispatch<React.SetStateAction<Card | null>>;
  colors: ReturnType<typeof useThemeColors>;
  theme: ThemeMode;
  /** Набор не свой (поделились, библиотека, курс учителя) — можно пожаловаться на фото (Photo 17) */
  canReportPhoto?: boolean;
  onReportPhoto?: (card: Card) => void;
};

export function CardPreviewModal({
  previewCard,
  setPreviewCard,
  colors,
  theme,
  canReportPhoto = false,
  onReportPhoto,
}: Props) {
  const withPhoto = !!previewCard && hasCardPhoto(previewCard.frontImage);
  const photo = withPhoto ? (
    <CardPhoto
      value={previewCard?.frontImage}
      height={160}
      accessibilityLabel={`Фото: ${previewCard?.frontText ?? ''}`}
      style={{ marginBottom: spacing.m }}
    />
  ) : null;
  const report =
    withPhoto && canReportPhoto && onReportPhoto ? (
      <Pressable
        accessibilityRole="button"
        onPress={() => previewCard && onReportPhoto(previewCard)}
        hitSlop={8}
        style={{ alignSelf: 'center', marginTop: spacing.m, padding: spacing.xs }}
      >
        <Text variant="label" style={{ color: colors.onPrimary }}>
          Пожаловаться на фото
        </Text>
      </Pressable>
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
            <View style={styles.previewFrontSection}>
              <Text
                style={[styles.previewFrontText, { color: colors.textPrimary }]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.6}
                allowFontScaling={false}
              >
                {previewCard?.frontText ?? (previewCard as any)?.front}
              </Text>
            </View>
            <View style={[styles.previewDivider, { backgroundColor: colors.border }]} />
            <View style={styles.previewBackSection}>
              <Text
                style={[styles.previewBackText, { color: colors.textSecondary }]}
                numberOfLines={2}
                adjustsFontSizeToFit
                minimumFontScale={0.7}
                allowFontScaling={false}
              >
                {previewCard?.backText ?? (previewCard as any)?.back}
              </Text>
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
            <View style={styles.previewFrontSection}>
              <Text
                style={[styles.previewFrontText, { color: colors.textPrimary }]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.6}
                allowFontScaling={false}
              >
                {previewCard?.frontText ?? (previewCard as any)?.front}
              </Text>
            </View>
            <View style={[styles.previewDivider, { backgroundColor: colors.border }]} />
            <View style={styles.previewBackSection}>
              <Text
                style={[styles.previewBackText, { color: colors.textSecondary }]}
                numberOfLines={2}
                adjustsFontSizeToFit
                minimumFontScale={0.7}
                allowFontScaling={false}
              >
                {previewCard?.backText ?? (previewCard as any)?.back}
              </Text>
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
