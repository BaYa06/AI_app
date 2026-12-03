/**
 * Флеш-карточка в сессии: лицо/оборот, подгонка текста, озвучка, подсказки свайпа
 * (Clean 8 — вынесено из StudyScreen.tsx без изменений разметки.)
 */
import React from 'react';
import { View, Pressable, type LayoutChangeEvent } from 'react-native';
import { useStudyStore, useThemeColors } from '@/store';
import { Text } from '@/components/common';
import { Snowflake } from 'lucide-react-native';
import { alpha, iconSize, spacing } from '@/constants';
import { isNewYearSeason } from '@/utils/newYear';
import { fitText, fitWordWithExample } from '@/utils/fitText';
import { CardPhoto, hasCardPhoto, usePhotoBaseUrl } from '@/components/ui';
import ReAnimated, { useAnimatedStyle } from 'react-native-reanimated';
import { styles } from './styles';

/** Новогодние снежинки в нижних углах карточки (src/utils/newYear.ts) */
function CornerFlakes({ color }: { color: string }) {
  return (
    <>
      <Snowflake size={iconSize.s} color={color} style={cornerStyle.left} pointerEvents="none" />
      <Snowflake size={iconSize.s} color={color} style={cornerStyle.right} pointerEvents="none" />
    </>
  );
}

const cornerStyle = {
  left: { position: 'absolute', left: spacing.m, bottom: spacing.m },
  right: { position: 'absolute', right: spacing.m, bottom: spacing.m },
} as const;

type Props = {
  colors: ReturnType<typeof useThemeColors>;
  session: ReturnType<typeof useStudyStore.getState>['session'];
  isFlipped: boolean;
  handleToggleCard: () => void;
  handleSpeak: (text: string, langHint?: string, counterpart?: string) => void;
  renderCardTop: (onSpeak: () => void) => React.ReactNode;
  measureTextBox: (side: 'front' | 'back') => (e: LayoutChangeEvent) => void;
  questionText: string;
  answerText: string;
  example: string;
  questionLang: string | undefined;
  answerLang: string | undefined;
  questionFit: ReturnType<typeof fitText>;
  answerFit: ReturnType<typeof fitWordWithExample>;
  frontAnimStyle: ReturnType<typeof useAnimatedStyle>;
  backAnimStyle: ReturnType<typeof useAnimatedStyle>;
  swipeLeftStyle: ReturnType<typeof useAnimatedStyle>;
  swipeRightStyle: ReturnType<typeof useAnimatedStyle>;
  showSwipeHint: boolean;
  /**
   * Фото стороны вопроса и стороны ответа (plan/new/card_photos.md, Photo 10;
   * plan/new/card_editor.md, Editor 6). Прямое направление: вопрос — frontImage, ответ —
   * backImage; обратное (reverseCards) — наоборот.
   */
  questionPhoto?: string;
  answerPhoto?: string;
  /** Размер карточки по свободному месту на экране (layout.ts, cardSizeFor) */
  size: { width: number; height: number };
};

export function FlashcardFace({
  colors,
  session,
  isFlipped,
  handleToggleCard,
  handleSpeak,
  renderCardTop,
  measureTextBox,
  questionText,
  answerText,
  example,
  questionLang,
  answerLang,
  questionFit,
  answerFit,
  frontAnimStyle,
  backAnimStyle,
  swipeLeftStyle,
  swipeRightStyle,
  showSwipeHint,
  questionPhoto,
  answerPhoto,
  size,
}: Props) {
  // Адрес фото может прийти, пока экран открыт — перерисоваться и показать фото сразу
  usePhotoBaseUrl();
  const withPhoto = hasCardPhoto(questionPhoto);
  // Оборот: своё фото — крупно над ответом; нет его — миниатюра фото вопроса, как раньше
  const withAnswerPhoto = hasCardPhoto(answerPhoto);
  // Сторона из одной картинки (без слова) — фото на всю карточку вместо текста
  const questionPhotoOnly = withPhoto && !questionText.trim();
  const answerPhotoOnly = withAnswerPhoto && !answerText.trim() && !example;
  const flakeColor = isNewYearSeason() ? alpha(colors.primary, 40) : null;
  // Фото — над словом; на низкой карточке ниже, чтобы слову хватило места
  const photoHeight = Math.max(140, Math.min(320, Math.round(size.height * 0.42)));
  return (
    <Pressable
      onPress={handleToggleCard}
      accessibilityRole="button"
      accessibilityLabel={
        isFlipped
          ? `Ответ: ${answerText || 'фото'}. Нажми, чтобы перевернуть`
          : `${questionText || 'Фото'}. Нажми, чтобы перевернуть`
      }
      style={[styles.cardWrapper, size]}
    >
      {/* Передняя сторона (вопрос) */}
      <ReAnimated.View
        style={[styles.cardAnim, frontAnimStyle]}
        pointerEvents={isFlipped ? 'none' : 'auto'}
      >
        <View
          style={[
            styles.cardInner,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          {flakeColor ? <CornerFlakes color={flakeColor} /> : null}
          {renderCardTop(() => handleSpeak(questionText, questionLang, answerText))}

          {withPhoto && !questionPhotoOnly && (
            <CardPhoto
              value={questionPhoto}
              height={photoHeight}
              accessibilityLabel={`Фото: ${questionText}`}
              style={styles.frontPhoto}
            />
          )}

          {questionPhotoOnly ? (
            <CardPhoto
              value={questionPhoto}
              fill
              accessibilityLabel="Фото"
              style={styles.fullPhoto}
            />
          ) : (
            <View style={styles.cardContent} onLayout={measureTextBox('front')}>
              <Text
                variant="h2"
                numberOfLines={questionFit.numberOfLines}
                style={[
                  styles.cardWord,
                  {
                    color: colors.textPrimary,
                    fontSize: questionFit.fontSize,
                    lineHeight: questionFit.lineHeight,
                  },
                ]}
              >
                {questionText}
              </Text>
            </View>
          )}

          <View style={styles.cardBottom}>
            <Text variant="bodySmall" align="center" style={{ color: colors.textSecondary }}>
              {showSwipeHint && session?.currentIndex === 0
                ? '← Не знаю · Уверенно →'
                : 'Нажми, чтобы перевернуть'}
            </Text>
          </View>
        </View>
      </ReAnimated.View>

      {/* Задняя сторона (ответ) */}
      <ReAnimated.View
        style={[styles.cardAnim, backAnimStyle]}
        pointerEvents={isFlipped ? 'auto' : 'none'}
      >
        <View
          style={[
            styles.cardInner,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          {flakeColor ? <CornerFlakes color={flakeColor} /> : null}
          {renderCardTop(() => handleSpeak(answerText, answerLang, questionText))}

          {answerPhotoOnly ? null : withAnswerPhoto ? (
            <CardPhoto
              value={answerPhoto}
              height={photoHeight}
              accessibilityLabel={`Фото: ${answerText}`}
              style={styles.frontPhoto}
            />
          ) : withPhoto ? (
            <View style={styles.backPhotoRow}>
              <CardPhoto value={questionPhoto} size={56} radius="m" accessibilityLabel={null} />
              {questionText ? (
                <Text
                  variant="body"
                  color="secondary"
                  numberOfLines={2}
                  style={styles.backPhotoWord}
                >
                  {questionText}
                </Text>
              ) : null}
            </View>
          ) : null}

          {answerPhotoOnly ? (
            <CardPhoto
              value={answerPhoto}
              fill
              accessibilityLabel="Фото"
              style={styles.fullPhoto}
            />
          ) : (
            <View style={styles.cardContent} onLayout={measureTextBox('back')}>
              <Text
                variant="h2"
                numberOfLines={answerFit.word.numberOfLines}
                style={[
                  styles.cardWord,
                  {
                    color: colors.textPrimary,
                    fontSize: answerFit.word.fontSize,
                    lineHeight: answerFit.word.lineHeight,
                  },
                ]}
              >
                {answerText}
              </Text>
              <View style={[styles.divider, { backgroundColor: colors.border }]} />
              {example ? (
                <Text
                  variant="bodyLarge"
                  align="center"
                  numberOfLines={answerFit.example.numberOfLines}
                  style={{
                    color: colors.textSecondary,
                    fontSize: answerFit.example.fontSize,
                    lineHeight: answerFit.example.lineHeight,
                  }}
                >
                  {example}
                </Text>
              ) : null}
            </View>
          )}

          <View style={styles.cardBottom} />
        </View>
      </ReAnimated.View>

      {/* Подписи свайпа: влево — «Не знаю», вправо — «Уверенно» */}
      <ReAnimated.View
        pointerEvents="none"
        style={[
          styles.swipeOverlay,
          {
            borderColor: colors.ratingAgain,
            backgroundColor: alpha(colors.ratingAgain, 10),
          },
          swipeLeftStyle,
        ]}
      >
        <View
          style={[
            styles.swipeLabel,
            { borderColor: colors.ratingAgain, backgroundColor: colors.surface },
          ]}
        >
          <Text variant="label" style={{ color: colors.errorText }}>
            Не знаю
          </Text>
        </View>
      </ReAnimated.View>
      <ReAnimated.View
        pointerEvents="none"
        style={[
          styles.swipeOverlay,
          { borderColor: colors.ratingGood, backgroundColor: alpha(colors.ratingGood, 10) },
          swipeRightStyle,
        ]}
      >
        <View
          style={[
            styles.swipeLabel,
            { borderColor: colors.ratingGood, backgroundColor: colors.surface },
          ]}
        >
          <Text variant="label" style={{ color: colors.successText }}>
            Уверенно
          </Text>
        </View>
      </ReAnimated.View>
    </Pressable>
  );
}
