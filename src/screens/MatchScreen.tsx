/**
 * Match Screen
 * @description Экран игры Match с базовой логикой сопоставления
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, StyleSheet, ScrollView, Pressable, Animated, Modal } from 'react-native';
import { useOverlayInsets } from '@/hooks/useOverlayInsets';
import { triggerHaptic } from '@/utils/haptic';
import { Layers, Settings } from 'lucide-react-native';
import { Text, Loading } from '@/components/common';
import {
  Button,
  CardPhoto,
  EmptyState,
  Switch,
  hasCardPhoto,
  usePhotoBaseUrl,
  prefetchCardPhotos,
} from '@/components/ui';
import { StageLayout } from '@/components/study/StageLayout';
import { useCardsStore, useSetsStore, useThemeColors, useSettingsStore } from '@/store';
import { spacing, borderRadius, heights, iconSize, screenPadding, alpha } from '@/constants';
import { DatabaseService } from '@/services';
import { Analytics } from '@/services/analytics';
import {
  playCorrectSound2 as playCorrectSound,
  playSessionSfx,
  preloadSessionSfx,
  preloadSound,
} from '@/utils/sound';
import { useSessionMotivationStore } from '@/store/sessionMotivationStore';
import type { RootStackScreenProps } from '@/types/navigation';
import { exitSessionToSet } from '@/components/study/setSession';
import type { Card } from '@/types';
import { cardFront, cardBack } from '@/utils/cardText';

type Props = RootStackScreenProps<'Match'>;

/** Найденная пара в сессии: остаётся на месте, но «цвет выключен» */
const MATCHED_DIM_OPACITY = 0.45;

export function MatchScreen({ navigation, route }: Props) {
  // Адрес фото может прийти, пока экран открыт — перерисоваться и показать фото сразу
  usePhotoBaseUrl();
  const {
    setId,
    cardLimit,
    dueCardIds,
    phaseId,
    totalPhaseCards,
    studiedInPhase = 0,
    phaseOffset = 0,
    session,
  } = route.params;
  const colors = useThemeColors();
  const insets = useOverlayInsets();

  // Генерируем phaseId при первом запуске (если не передан)
  const currentPhaseId = useRef(
    phaseId || `phase_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`
  );
  const currentTotalPhaseCards = useRef(totalPhaseCards || 0);

  const set = useSetsStore((s) => s.getSet(setId));
  const { ids, map } = useCardsStore(
    useCallback((s) => ({ ids: s.cardsBySet[setId] || [], map: s.cards }), [setId])
  );

  const cards = useMemo(() => {
    // Cross-set mode: use dueCardIds directly
    if (dueCardIds && dueCardIds.length > 0) {
      return dueCardIds.map((id) => map[id]).filter(Boolean) as Card[];
    }
    const now = Date.now();
    return ids.map((id) => map[id]).filter((c): c is Card => Boolean(c) && c.nextReviewDate <= now);
  }, [ids, map, dueCardIds]);

  const [leftCards, setLeftCards] = useState<Card[]>([]);
  const [rightCards, setRightCards] = useState<Card[]>([]);
  const [selectedLeft, setSelectedLeft] = useState<string | null>(null);
  const [selectedRight, setSelectedRight] = useState<string | null>(null);
  const [matchedIds, setMatchedIds] = useState<Set<string>>(new Set());
  const [mistakes, setMistakes] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [isComplete, setIsComplete] = useState(false);
  const [totalPairs, setTotalPairs] = useState(0);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const reverseEnabled = useSettingsStore((s) => s.settings.reverseCards);
  const updateSettings = useSettingsStore((s) => s.updateSettings);

  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const mismatchRef = useRef<NodeJS.Timeout | null>(null);
  const startedAtRef = useRef<number>(Date.now());
  const fadeValues = useRef<Record<string, Animated.Value>>({});
  const sheetTranslate = useRef(new Animated.Value(-220)).current;
  const backdropOpacity = useRef(new Animated.Value(0)).current;

  const getFront = (card: Card) => cardFront(card);
  const getBack = (card: Card) => cardBack(card);
  const getFadeValue = useCallback((cardId: string) => {
    if (!fadeValues.current[cardId]) {
      fadeValues.current[cardId] = new Animated.Value(1);
    }
    return fadeValues.current[cardId];
  }, []);

  // Инициализация партии: ограничение по количеству и перемешивание правой колонки
  useEffect(() => {
    // Пропускаем уже изученные карточки (используем phaseOffset)
    const availableCards = cards.slice(phaseOffset);
    const limited =
      !cardLimit || cardLimit <= 0 ? availableCards : availableCards.slice(0, cardLimit);
    const shuffled = [...limited].sort(() => Math.random() - 0.5);
    fadeValues.current = {};

    prefetchCardPhotos(limited.map((c) => c.frontImage));
    setLeftCards(limited);
    setRightCards(shuffled);
    setTotalPairs(limited.length);
    setMatchedIds(new Set());
    setSelectedLeft(null);
    setSelectedRight(null);
    setMistakes(0);
    setElapsed(0);
    setIsComplete(false);
    startedAtRef.current = Date.now();

    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = setInterval(() => {
      setElapsed(Math.max(0, Math.round((Date.now() - startedAtRef.current) / 1000)));
    }, 1000);

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [cards, cardLimit, phaseOffset]);

  const matchedPairs = matchedIds.size;

  const formatTime = useCallback((seconds: number) => {
    const mins = Math.floor(seconds / 60)
      .toString()
      .padStart(2, '0');
    const secs = (seconds % 60).toString().padStart(2, '0');
    return `${mins}:${secs}`;
  }, []);

  const resetSelection = useCallback(() => {
    setSelectedLeft(null);
    setSelectedRight(null);
  }, []);

  const triggerSuccessHaptic = useCallback(() => {
    triggerHaptic('notificationSuccess');
  }, []);

  const openSettings = useCallback(() => {
    sheetTranslate.setValue(-220);
    backdropOpacity.setValue(0);
    setIsSettingsOpen(true);

    requestAnimationFrame(() => {
      Animated.parallel([
        Animated.timing(sheetTranslate, { toValue: 0, duration: 220, useNativeDriver: true }),
        Animated.timing(backdropOpacity, { toValue: 1, duration: 220, useNativeDriver: true }),
      ]).start();
    });
  }, [backdropOpacity, sheetTranslate]);

  const closeSettings = useCallback(() => {
    Animated.parallel([
      Animated.timing(sheetTranslate, { toValue: -220, duration: 180, useNativeDriver: true }),
      Animated.timing(backdropOpacity, { toValue: 0, duration: 180, useNativeDriver: true }),
    ]).start(() => setIsSettingsOpen(false));
  }, [backdropOpacity, sheetTranslate]);

  const handleToggleReverse = useCallback(
    (value: boolean) => {
      updateSettings({ reverseCards: value });
      DatabaseService.saveSettings();
    },
    [updateSettings]
  );

  const handleSelectLeft = useCallback(
    (cardId: string) => {
      if (isComplete || matchedIds.has(cardId)) return;
      // Выбор карточки в сессии — «pop»; вторая карточка пары сразу даёт «верно» или «ошибку»
      if (session && !selectedRight) playSessionSfx('pop');
      setSelectedLeft((prev) => (prev === cardId ? null : cardId));
    },
    [isComplete, matchedIds, session, selectedRight]
  );

  const handleSelectRight = useCallback(
    (cardId: string) => {
      if (isComplete || matchedIds.has(cardId)) return;
      if (session && !selectedLeft) playSessionSfx('pop');
      setSelectedRight((prev) => (prev === cardId ? null : cardId));
    },
    [isComplete, matchedIds, session, selectedLeft]
  );

  // Проверка совпадений
  useEffect(() => {
    if (!selectedLeft || !selectedRight) return;

    const isCorrect = selectedLeft === selectedRight;
    // Комбо (plan/new/session_motivation.md): собранная пара +1, неверная — сброс. Ошибка — на слове
    // слева: его и пытались сопоставить
    if (session)
      useSessionMotivationStore
        .getState()
        .recordAnswer({ cardId: selectedLeft, correct: isCorrect });

    Analytics.cardAnswered({
      correct: isCorrect,
      timeSpentMs: 0,
      mode: 'match',
      hasPhoto: hasCardPhoto(rightCards.find((c) => c.id === selectedRight)?.frontImage),
    });

    if (isCorrect) {
      const leftFade = getFadeValue(selectedLeft);
      const rightFade = getFadeValue(selectedRight);
      // В сессии найденная пара остаётся на месте тусклой — сетка не сдвигается.
      // В свободной практике пара исчезает, как раньше
      const toValue = session ? MATCHED_DIM_OPACITY : 0;
      Animated.parallel([
        Animated.timing(leftFade, { toValue, duration: 180, useNativeDriver: true }),
        Animated.timing(rightFade, { toValue, duration: 180, useNativeDriver: true }),
      ]).start(() => {
        if (!session) {
          setLeftCards((prev) => prev.filter((card) => card.id !== selectedLeft));
          setRightCards((prev) => prev.filter((card) => card.id !== selectedRight));
        }
        resetSelection();
      });

      triggerSuccessHaptic();
      if (session) playSessionSfx('correct');
      else playCorrectSound();
      setMatchedIds((prev) => {
        const next = new Set(prev);
        next.add(selectedLeft);
        return next;
      });
    } else {
      triggerHaptic('notificationError');
      if (session) playSessionSfx('error');
      setMistakes((m) => m + 1);
      if (mismatchRef.current) clearTimeout(mismatchRef.current);
      mismatchRef.current = setTimeout(() => resetSelection(), 450);
    }
  }, [selectedLeft, selectedRight, resetSelection, triggerSuccessHaptic, getFadeValue, session]);

  // Завершение игры
  const finishGame = useCallback(() => {
    if (isComplete || totalPairs === 0) return;

    setIsComplete(true);
    if (timerRef.current) clearInterval(timerRef.current);

    const timeSpent = Math.max(1, Math.round((Date.now() - startedAtRef.current) / 1000));

    // Обновляем прогресс фазы
    const newStudiedInPhase = studiedInPhase + totalPairs;
    const newPhaseOffset = phaseOffset + totalPairs;
    const phaseTotal = currentTotalPhaseCards.current || totalPairs;

    navigation.replace('StudyResults', {
      setId,
      totalCards: totalPairs,
      learnedCards: totalPairs,
      timeSpent,
      errors: mistakes,
      errorCards: [],
      modeTitle: 'Пары',
      cardLimit,
      dueCardIds,
      nextMode: 'match',
      // Параметры фазы
      phaseId: currentPhaseId.current,
      totalPhaseCards: phaseTotal,
      studiedInPhase: newStudiedInPhase,
      phaseOffset: newPhaseOffset,
      session,
    });
  }, [
    isComplete,
    navigation,
    setId,
    totalPairs,
    mistakes,
    studiedInPhase,
    cardLimit,
    dueCardIds,
    phaseOffset,
    session,
  ]);

  useEffect(() => {
    if (!isComplete && totalPairs > 0 && matchedPairs === totalPairs) {
      finishGame();
    }
  }, [finishGame, isComplete, matchedPairs, totalPairs]);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      if (mismatchRef.current) clearTimeout(mismatchRef.current);
    };
  }, []);

  // Предзагрузка звука correct2.wav для мгновенного отклика
  useEffect(() => {
    if (session) preloadSessionSfx(['pop', 'correct', 'error']);
    else preloadSound('/correct2.wav');
  }, []);

  if (!set) {
    return <Loading fullScreen message="Загрузка..." />;
  }

  const emptyState = totalPairs === 0;
  const handleExit = () => {
    if (session) exitSessionToSet(navigation, session.setId);
    else navigation.goBack();
  };

  return (
    <StageLayout
      session={session}
      progress={{ done: matchedPairs, total: totalPairs }}
      task="Найдите пары"
      taskAction={
        <View style={styles.taskActions}>
          <Text
            variant="bodySmall"
            style={[styles.timer, { color: colors.textSecondary }]}
            accessibilityLabel={`Время ${formatTime(elapsed)}`}
          >
            {formatTime(elapsed)}
          </Text>
          <Button
            variant="icon"
            icon={Settings}
            iconSize={iconSize.s}
            iconColor={colors.textSecondary}
            accessibilityLabel="Настройки"
            onPress={openSettings}
          />
        </View>
      }
      onExit={handleExit}
      showIntro={phaseOffset === 0}
      scroll={false}
      footer={
        emptyState ? null : (
          <Text
            variant="bodySmall"
            align="center"
            style={[styles.hint, { color: colors.textSecondary }]}
          >
            Нажмите слово, затем его перевод
          </Text>
        )
      }
    >
      {emptyState ? (
        <EmptyState icon={Layers} title="В этом наборе пока нет карточек" />
      ) : (
        <View style={styles.contentWrapper}>
          <View style={styles.grid}>
            <ScrollView
              style={styles.column}
              contentContainerStyle={styles.columnContent}
              showsVerticalScrollIndicator={false}
            >
              {leftCards.map((card) => {
                const isMatched = matchedIds.has(card.id);
                const isSelected = selectedLeft === card.id;
                const fade = getFadeValue(card.id);

                return (
                  <Animated.View key={card.id} style={{ opacity: fade }}>
                    <Pressable
                      disabled={isMatched || isComplete}
                      accessibilityRole="button"
                      accessibilityState={{
                        selected: isSelected,
                        disabled: isMatched || isComplete,
                      }}
                      onPress={() => handleSelectLeft(card.id)}
                      style={({ pressed }) => [
                        styles.card,
                        {
                          backgroundColor: isMatched
                            ? session
                              ? colors.surfaceMuted
                              : alpha(colors.success, 10)
                            : isSelected
                              ? alpha(colors.primary, 10)
                              : colors.surface,
                          borderColor: isMatched
                            ? session
                              ? colors.borderLight
                              : colors.success
                            : isSelected
                              ? colors.primary
                              : colors.border,
                          transform: pressed ? [{ scale: 0.98 }] : [{ scale: 1 }],
                        },
                      ]}
                    >
                      <Text
                        variant="body"
                        style={[
                          styles.cardText,
                          {
                            color: isMatched
                              ? session
                                ? colors.textTertiary
                                : colors.successText
                              : isSelected
                                ? colors.primary
                                : colors.textPrimary,
                          },
                        ]}
                        numberOfLines={2}
                        // Две строки фиксированы: длинное слово — шрифт до 14 pt, дальше многоточие
                        adjustsFontSizeToFit
                        minimumFontScale={0.875}
                      >
                        {getFront(card)}
                      </Text>
                    </Pressable>
                  </Animated.View>
                );
              })}
            </ScrollView>

            <ScrollView
              style={styles.column}
              contentContainerStyle={styles.columnContent}
              showsVerticalScrollIndicator={false}
            >
              {rightCards.map((card) => {
                const isMatched = matchedIds.has(card.id);
                const isSelected = selectedRight === card.id;
                const fade = getFadeValue(card.id);
                // Фото вместо перевода (plan/new/card_photos.md, Photo 13); нет фото — текст
                const withPhoto = hasCardPhoto(card.frontImage);

                return (
                  <Animated.View key={`${card.id}-back`} style={{ opacity: fade }}>
                    <Pressable
                      disabled={isMatched || isComplete}
                      accessibilityRole="button"
                      accessibilityState={{
                        selected: isSelected,
                        disabled: isMatched || isComplete,
                      }}
                      onPress={() => handleSelectRight(card.id)}
                      accessibilityLabel={withPhoto ? `Фото: ${getBack(card)}` : undefined}
                      style={({ pressed }) => [
                        styles.card,
                        withPhoto && styles.photoCard,
                        {
                          backgroundColor: isMatched
                            ? session
                              ? colors.surfaceMuted
                              : alpha(colors.success, 10)
                            : isSelected
                              ? alpha(colors.primary, 10)
                              : colors.surface,
                          borderColor: isMatched
                            ? session
                              ? colors.borderLight
                              : colors.success
                            : isSelected
                              ? colors.primary
                              : colors.border,
                          transform: pressed ? [{ scale: 0.98 }] : [{ scale: 1 }],
                        },
                      ]}
                    >
                      {withPhoto ? (
                        <CardPhoto
                          value={card.frontImage}
                          height={PHOTO_TILE_HEIGHT}
                          radius="m"
                          accessibilityLabel={null}
                          style={isMatched && session ? styles.photoMatched : undefined}
                        />
                      ) : (
                        <Text
                          variant="body"
                          style={[
                            styles.cardText,
                            {
                              color: isMatched
                                ? session
                                  ? colors.textTertiary
                                  : colors.successText
                                : isSelected
                                  ? colors.primary
                                  : colors.textPrimary,
                            },
                          ]}
                          numberOfLines={2}
                          // Две строки фиксированы: длинное слово — шрифт до 14 pt, дальше многоточие
                          adjustsFontSizeToFit
                          minimumFontScale={0.875}
                        >
                          {getBack(card)}
                        </Text>
                      )}
                    </Pressable>
                  </Animated.View>
                );
              })}
            </ScrollView>
          </View>
        </View>
      )}

      <Modal
        visible={isSettingsOpen}
        animationType="none"
        transparent
        statusBarTranslucent
        onRequestClose={closeSettings}
      >
        <View style={styles.modalRoot}>
          <Pressable
            accessibilityRole="button"
            style={styles.backdrop}
            onPress={closeSettings}
            accessibilityLabel="Закрыть настройки"
          >
            <Animated.View
              pointerEvents="none"
              style={[
                styles.backdropTint,
                { backgroundColor: colors.overlay, opacity: backdropOpacity },
              ]}
            />
          </Pressable>

          <Animated.View
            style={[
              styles.settingsSheet,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
                paddingTop: insets.top + spacing.m,
                transform: [{ translateY: sheetTranslate }],
              },
            ]}
          >
            <View style={styles.settingsRow}>
              <Text variant="body" style={[styles.semibold, { color: colors.textPrimary }]}>
                Реверс
              </Text>
              <Switch
                value={reverseEnabled}
                onValueChange={handleToggleReverse}
                accessibilityLabel="Реверс"
              />
            </View>
          </Animated.View>
        </View>
      </Modal>
    </StageLayout>
  );
}

/** Высота фото в плитке «Пар» — примерно как плитка с двумя строками текста */
const PHOTO_TILE_HEIGHT = 88;

const styles = StyleSheet.create({
  semibold: {
    fontWeight: '600',
  },
  taskActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  timer: {
    fontVariant: ['tabular-nums'],
  },
  hint: {
    paddingBottom: spacing.xs,
  },
  contentWrapper: {
    flex: 1,
  },
  grid: {
    flex: 1,
    flexDirection: 'row',
    gap: spacing.s,
  },
  column: {
    flex: 1,
  },
  columnContent: {
    gap: spacing.s,
    paddingBottom: spacing.m,
  },
  card: {
    borderRadius: borderRadius.l,
    borderWidth: 1,
    paddingHorizontal: spacing.m,
    paddingVertical: spacing.l,
    justifyContent: 'center',
  },
  cardText: {
    fontWeight: '600',
  },
  // Плитка-фото (Photo 13): узкая рамка вокруг снимка
  photoCard: {
    paddingHorizontal: spacing.xxs,
    paddingVertical: spacing.xxs,
  },
  photoMatched: {
    opacity: 0.5,
  },
  modalRoot: {
    flex: 1,
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
  },
  backdropTint: {
    flex: 1,
  },
  // Панель настроек выезжает сверху (формат прежний), без тени — её отделяет затемнение
  settingsSheet: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    paddingHorizontal: screenPadding,
    paddingBottom: spacing.m,
    borderBottomWidth: 1,
    borderBottomLeftRadius: borderRadius.l,
    borderBottomRightRadius: borderRadius.l,
  },
  settingsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: heights.touch,
  },
});
