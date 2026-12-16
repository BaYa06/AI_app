/**
 * Word Builder Screen
 * @description Экран сборки слова (интерактивный)
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, StyleSheet, Pressable, AppState } from 'react-native';
import { Volume2 } from 'lucide-react-native';
import {
  useThemeColors,
  useCardsStore,
  useSetsStore,
  useSettingsStore,
  selectSetStats,
} from '@/store';
import { Text, Loading } from '@/components/common';
import { CardPhoto, hasCardPhoto, prefetchCardPhotos, usePhotoBaseUrl } from '@/components/ui';
import {
  StageLayout,
  AnswerPanel,
  sessionStageProgress,
  useAutoAdvance,
} from '@/components/study/StageLayout';
import { useAnswerFeedback, useSessionMotivationStore } from '@/store/sessionMotivationStore';
import { triggerHaptic } from '@/utils/haptic';
import type { RootStackScreenProps } from '@/types/navigation';
import { exitSessionToSet } from '@/components/study/setSession';
import type { Card, Rating } from '@/types';
import { spacing, borderRadius, iconSize, alpha } from '@/constants';
import { ProgressService } from '@/services/ProgressService';
import { speak, resolveSpeechLang, prefetchSpeech, cardSpeechLangs } from '@/utils/speech';
import {
  playCorrectSound2 as playCorrectSound,
  playSessionSfx,
  preloadSessionSfx,
  preloadSound,
} from '@/utils/sound';
import { log } from '@/utils/logger';
import { cardFront, cardBack } from '@/utils/cardText';

type Props = RootStackScreenProps<'WordBuilder'>;

type LetterSlot = { id: string; char: string | null; tileId: string | null; isFilled: boolean };
type LetterTile = { id: string; char: string; used: boolean };

const shuffleArray = <T,>(items: T[]): T[] => {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
};

export function WordBuilderScreen({ navigation, route }: Props) {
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
    phaseFailedIds,
    session,
  } = route.params;
  const colors = useThemeColors();
  // Похвала, поддержка, «Исправил!» в панели ответа (plan/new/session_motivation.md) — только в сессии
  const motivation = useAnswerFeedback(!!session);
  const updateSetStats = useSetsStore((s) => s.updateSetStats);
  const incrementTodayCards = useSettingsStore((s) => s.incrementTodayCards);
  const finishStudySession = useSettingsStore((s) => s.finishStudySession);
  const { ids, map } = useCardsStore(
    useCallback((s) => ({ ids: s.cardsBySet[setId] || [], map: s.cards }), [setId])
  );
  const cards = useMemo(() => {
    if (dueCardIds && dueCardIds.length > 0) {
      return dueCardIds.map((id) => map[id]).filter(Boolean) as Card[];
    }
    const now = Date.now();
    return ids.map((id) => map[id]).filter((c): c is Card => Boolean(c) && c.nextReviewDate <= now);
  }, [ids, map, dueCardIds]);
  const cardsKey = useMemo(() => ids.join('|'), [ids]);
  const [cardsQueue, setCardsQueue] = useState<Card[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [slots, setSlots] = useState<LetterSlot[]>([]);
  const [tiles, setTiles] = useState<LetterTile[]>([]);
  const [errors, setErrors] = useState(0);
  const [errorCards, setErrorCards] = useState<
    Array<{ id?: string; front: string; back: string; rating: number }>
  >([]);
  const [isLocked, setIsLocked] = useState(false);
  const [wordResult, setWordResult] = useState<'correct' | 'wrong' | null>(null);

  const pendingCardsInQueueRef = useRef(0);
  // Сессия «Изучить»: слов в порции без повторов и слова с ошибкой, ещё не исправленные.
  // Ошибка уходит в конец той же очереди — экран не закрывается ради новой порции
  const baseWordsRef = useRef(0);
  const sessionRetryIdsRef = useRef<Set<string>>(new Set());
  const [sessionRetryCount, setSessionRetryCount] = useState(0);
  const currentPhaseId = useRef(
    phaseId || `phase_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`
  );
  const currentTotalPhaseCards = useRef(totalPhaseCards || 0);
  const startedAtRef = useRef<number>(Date.now());
  const advanceTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const pendingAdvanceRef = useRef<{
    errors: number;
    errorCards: Array<{ id?: string; front: string; back: string; rating: number }>;
  } | null>(null);

  const cardMap = useMemo(() => {
    const byId: Record<string, Card> = {};
    cards.forEach((card) => {
      if (card) {
        byId[card.id] = card;
      }
    });
    return byId;
  }, [cards]);

  const phaseFailedList = useMemo(
    () => phaseFailedIds || [],
    [phaseFailedIds ? phaseFailedIds.join('|') : '']
  );
  const phaseFailedKey = useMemo(
    () => (phaseFailedIds ? phaseFailedIds.join(',') : 'none'),
    [phaseFailedIds ? phaseFailedIds.join(',') : 'none']
  );

  const initKey = useMemo(
    () =>
      [setId, cardLimit ?? 'all', phaseId || 'noPhase', phaseOffset, phaseFailedKey, cardsKey].join(
        '|'
      ),
    [setId, cardLimit, phaseId, phaseOffset, phaseFailedKey, cardsKey]
  );

  useEffect(() => {
    if (advanceTimeoutRef.current) {
      clearTimeout(advanceTimeoutRef.current);
      advanceTimeoutRef.current = null;
    }

    let queue: Card[] = [];

    if (phaseId) {
      const pendingCards = phaseFailedList
        .map((id) => cardMap[id])
        .filter((c): c is Card => Boolean(c));
      const remaining = phaseOffset > 0 ? cards.slice(phaseOffset) : cards;
      const pendingIdsSet = new Set(pendingCards.map((c) => c.id));
      const filteredRemaining = remaining.filter((c) => !pendingIdsSet.has(c.id));
      const combined = [...pendingCards, ...filteredRemaining];
      const limited = cardLimit && cardLimit > 0 ? combined.slice(0, cardLimit) : combined;
      queue = limited;
      pendingCardsInQueueRef.current = limited.filter((c) => pendingIdsSet.has(c.id)).length;
    } else {
      const availableCards = cards.slice(phaseOffset);
      const limited =
        !cardLimit || cardLimit <= 0 ? availableCards : availableCards.slice(0, cardLimit);
      queue = limited;
      pendingCardsInQueueRef.current = 0;
    }

    currentTotalPhaseCards.current = totalPhaseCards || queue.length;
    prefetchCardPhotos(queue.map((c) => c.frontImage));
    setCardsQueue(queue);
    baseWordsRef.current = queue.length;
    sessionRetryIdsRef.current = new Set();
    setSessionRetryCount(0);
    setCurrentIndex(0);
    setErrors(0);
    setErrorCards([]);
    setSlots([]);
    setTiles([]);
    setIsLocked(false);
    setWordResult(null);
    pendingAdvanceRef.current = null;
    startedAtRef.current = Date.now();

    return () => {
      if (advanceTimeoutRef.current) {
        clearTimeout(advanceTimeoutRef.current);
        advanceTimeoutRef.current = null;
      }
    };
  }, [initKey, totalPhaseCards]);

  // Предзагружаем звук правильного ответа, чтобы убрать задержку первого проигрывания
  // В сессии — свои звуки (plan/new/session_results.md), в свободной практике — прежний
  useEffect(() => {
    if (session) preloadSessionSfx(['pop', 'correct', 'error']);
    else preloadSound('/correct2.wav');
  }, []);

  const currentCard = cardsQueue[currentIndex];

  const getFront = (card: Card) => cardFront(card);
  const getBack = (card: Card) => cardBack(card);

  // Заранее озвучиваем слово текущей и следующей карточки — кнопка динамика играет сразу
  useEffect(() => {
    const upcoming = [cardsQueue[currentIndex], cardsQueue[currentIndex + 1]].filter(
      Boolean
    ) as Card[];
    prefetchSpeech(
      upcoming.map((c) => ({
        text: getFront(c),
        counterpart: getBack(c),
        lang: cardSpeechLangs(c).front,
      }))
    );
  }, [cardsQueue, currentIndex]);

  const { promptText, targetWord } = useMemo(() => {
    if (!currentCard) {
      return {
        promptText: '',
        targetWord: '',
      };
    }

    const prompt = getBack(currentCard);
    const word = getFront(currentCard);

    return {
      promptText: prompt || 'Слово',
      targetWord: word || '',
    };
  }, [currentCard]);

  useEffect(() => {
    if (!targetWord) {
      setSlots([]);
      setTiles([]);
      setIsLocked(false);
      setWordResult(null);
      return;
    }

    const letters = targetWord.split('');
    const initialSlots: LetterSlot[] = letters.map((_, idx) => ({
      id: `slot-${idx}`,
      char: null,
      tileId: null,
      isFilled: false,
    }));
    const initialTiles: LetterTile[] = letters.map((char, idx) => ({
      id: `tile-${idx}`,
      char,
      used: false,
    }));

    setSlots(initialSlots);
    setTiles(shuffleArray(initialTiles));
    setIsLocked(false);
    setWordResult(null);
    // currentIndex — слово с ошибкой может повториться сразу следом (сессия): плитки заново
  }, [currentCard?.id, targetWord, currentIndex]);

  const totalWords = cardsQueue.length;

  const normalizeWord = useCallback((value: string) => value.trim().toLowerCase(), []);
  const targetNormalized = useMemo(
    () => (targetWord ? normalizeWord(targetWord) : ''),
    [normalizeWord, targetWord]
  );

  // Когда показано текущее слово — для времени ответа
  const wordShownAtRef = useRef<number>(Date.now());
  useEffect(() => {
    wordShownAtRef.current = Date.now();
  }, [currentCard?.id]);

  // Ответ в «Собери слово»: уровень считает сервер (сверяет собранное слово), экран обновляется сразу
  const applySrsUpdate = useCallback(
    (card: Card, isCorrect: boolean, builtWord: string) => {
      ProgressService.recordAnswer(card, {
        mode: 'builder',
        correct: isCorrect,
        chosen: builtWord,
        timeSpentMs: Date.now() - wordShownAtRef.current,
      });

      if (isCorrect) {
        incrementTodayCards();
      }

      const statsSnapshot = selectSetStats(card.setId);
      updateSetStats(card.setId, {
        cardCount: statsSnapshot.total,
        newCount: statsSnapshot.newCount,
        learningCount: statsSnapshot.learningCount,
        youngCount: statsSnapshot.youngCount,
        matureCount: statsSnapshot.matureCount,
        reviewCount: statsSnapshot.reviewCount,
        masteredCount: statsSnapshot.masteredCount,
      });
    },
    [updateSetStats, incrementTodayCards]
  );

  const finishSession = useCallback(
    async (
      errorsCount: number,
      errorList: Array<{ id?: string; front: string; back: string; rating: number }>
    ) => {
      const timeSpent = Math.max(1, Math.round((Date.now() - startedAtRef.current) / 1000));
      // В сессии очередь растёт за счёт повторов ошибок — итоги по исходной порции
      const portionTotal = session ? baseWordsRef.current : totalWords;
      const learnedCards = Math.max(0, portionTotal - errorsCount);

      const newCardsInBatch = portionTotal - pendingCardsInQueueRef.current;
      const newStudiedInPhase = studiedInPhase + learnedCards;
      const newPhaseOffset = phaseOffset + newCardsInBatch;
      const phaseTotal = currentTotalPhaseCards.current || portionTotal;

      const errorIds = new Set(errorList.map((c) => c.id).filter(Boolean));
      const prevFailed = new Set(phaseFailedList || []);
      cardsQueue.forEach((card) => {
        if (!errorIds.has(card.id)) {
          prevFailed.delete(card.id);
        }
      });
      errorIds.forEach((id) => {
        if (id) {
          prevFailed.add(id);
        }
      });
      // Сессия: все ошибки исправлены в этой же очереди — этап пройден
      const newPhaseFailedIds = session ? [] : Array.from(prevFailed);

      // Серия: результат нужен экрану итогов — там праздник, если день засчитан впервые
      const streakResult = await finishStudySession();

      navigation.replace('StudyResults', {
        setId,
        totalCards: portionTotal,
        learnedCards,
        timeSpent,
        errors: errorsCount,
        errorCards: errorList,
        modeTitle: 'Собери слово',
        nextMode: 'wordBuilder',
        cardLimit,
        dueCardIds,
        // Параметры фазы
        phaseId: currentPhaseId.current,
        totalPhaseCards: phaseTotal,
        studiedInPhase: newStudiedInPhase,
        phaseOffset: newPhaseOffset,
        phaseFailedIds: newPhaseFailedIds,
        streakIncreased: streakResult.streakIncreased,
        newStreakCount: streakResult.newStreakCount,
        session,
      });
    },
    [
      session,
      finishStudySession,
      navigation,
      setId,
      totalWords,
      cardLimit,
      dueCardIds,
      studiedInPhase,
      phaseOffset,
      cardsQueue,
      phaseFailedList,
    ]
  );

  const handleTilePress = useCallback(
    (tileId: string) => {
      if (isLocked) return;

      const tile = tiles.find((t) => t.id === tileId);
      if (!tile || tile.used) return;
      // Последняя буква сразу проверяет слово — вместо «pop» прозвучит «верно» или «ошибка»
      if (session && slots.filter((s) => !s.char).length > 1) playSessionSfx('pop');

      let placed = false;
      setSlots((prevSlots) => {
        const emptyIndex = prevSlots.findIndex((slot) => !slot.char);
        if (emptyIndex === -1) return prevSlots;

        const updated = [...prevSlots];
        const slot = updated[emptyIndex];
        updated[emptyIndex] = {
          ...slot,
          char: tile.char,
          tileId: tile.id,
          isFilled: true,
        };
        placed = true;
        return updated;
      });

      if (!placed) return;

      setTiles((prevTiles) => prevTiles.map((t) => (t.id === tileId ? { ...t, used: true } : t)));
    },
    [tiles, slots, isLocked, session]
  );

  const handleSlotPress = useCallback(
    (slotId: string) => {
      if (isLocked) return;
      const slot = slots.find((s) => s.id === slotId);
      if (!slot || !slot.char || !slot.tileId) return;
      if (session) playSessionSfx('pop');

      setSlots((prevSlots) =>
        prevSlots.map((s) =>
          s.id === slotId ? { ...s, char: null, tileId: null, isFilled: false } : s
        )
      );

      setTiles((prevTiles) =>
        prevTiles.map((t) => (t.id === slot.tileId ? { ...t, used: false } : t))
      );
    },
    [slots, isLocked, session]
  );

  // Обработчик озвучивания
  const handleSpeak = useCallback((text: string, counterpartText?: string, langHint?: string) => {
    if (!text) return;
    const normalized = text.trim().split(/\r?\n/)[0].trim();
    if (!normalized) return;
    const lang = resolveSpeechLang(normalized, langHint, counterpartText);
    speak(normalized, lang).catch((error) => {
      log.warn('WordBuilder', 'Speech error', error);
    });
  }, []);

  const resultBorderColor = useMemo(() => {
    if (!wordResult) return null;
    return wordResult === 'correct' ? colors.success : colors.error;
  }, [wordResult, colors.success, colors.error]);

  const advanceToNextCard = useCallback(
    (
      errorsCount: number,
      errorList: Array<{ id?: string; front: string; back: string; rating: number }>
    ) => {
      // Сессия: ошибка — то же слово ещё раз в конце очереди, пока не соберут верно
      const retry = !!session && wordResult === 'wrong' && !!currentCard;
      const isLast = currentIndex >= totalWords - 1;
      if (isLast && !retry) {
        if (session) {
          // Слово могли ошибиться несколько раз — в итогах считаем его один раз
          const seen = new Set<string>();
          const unique = errorList.filter((c) => {
            const key = c.id ?? c.front;
            return seen.has(key) ? false : (seen.add(key), true);
          });
          finishSession(unique.length, unique);
          return;
        }
        finishSession(errorsCount, errorList);
        return;
      }
      if (retry) setCardsQueue((prev) => [...prev, currentCard]);

      pendingAdvanceRef.current = null;
      setSlots([]);
      setTiles([]);
      setWordResult(null);
      setIsLocked(false);
      setCurrentIndex((idx) => (retry ? idx + 1 : Math.min(totalWords - 1, idx + 1)));
    },
    [currentIndex, totalWords, finishSession, session, wordResult, currentCard]
  );

  const handleCompleteWord = useCallback(() => {
    if (!currentCard || !targetWord || isLocked) return;
    const userWord = slots.map((slot) => slot.char ?? '').join('');
    const isCorrect = normalizeWord(userWord) === targetNormalized;
    const rating: Rating = isCorrect ? 3 : 2;
    const nextErrors = errors + (isCorrect ? 0 : 1);
    const updatedErrorCards = isCorrect
      ? errorCards
      : [
          ...errorCards,
          {
            id: currentCard.id,
            front: getFront(currentCard),
            back: getBack(currentCard),
            rating,
          },
        ];

    applySrsUpdate(currentCard, isCorrect, userWord);

    setErrors(nextErrors);
    setErrorCards(updatedErrorCards);
    if (session) {
      const retryIds = sessionRetryIdsRef.current;
      if (isCorrect) retryIds.delete(currentCard.id);
      else retryIds.add(currentCard.id);
      setSessionRetryCount(retryIds.size);
    }
    setWordResult(isCorrect ? 'correct' : 'wrong');
    setIsLocked(true);

    if (advanceTimeoutRef.current) {
      clearTimeout(advanceTimeoutRef.current);
    }
    // Дальше — по кнопке в нижней панели (общий скелет режима), и после верного ответа тоже
    if (session) playSessionSfx(isCorrect ? 'correct' : 'error');
    else if (isCorrect) playCorrectSound();
    // Комбо, похвала, «Исправил!» (plan/new/session_motivation.md) — только в сессии
    // «Исправил!» — с вибрацией успеха (решение 16): на верный ответ этот режим не вибрирует
    if (session) {
      const fb = useSessionMotivationStore
        .getState()
        .recordAnswer({ cardId: currentCard.id, correct: isCorrect });
      if (fb.fixed) triggerHaptic('notificationSuccess');
    }
    pendingAdvanceRef.current = { errors: nextErrors, errorCards: updatedErrorCards };
    advanceTimeoutRef.current = null;
  }, [
    currentCard,
    targetWord,
    isLocked,
    slots,
    normalizeWord,
    targetNormalized,
    errors,
    errorCards,
    currentIndex,
    totalWords,
    advanceToNextCard,
    applySrsUpdate,
    session,
  ]);

  useEffect(() => {
    if (isLocked) return;
    if (!currentCard || !targetWord) return;
    if (!slots.length) return;
    const allFilled = slots.every((slot) => slot.char);
    if (!allFilled) return;
    handleCompleteWord();
  }, [slots, isLocked, currentCard, targetWord, handleCompleteWord]);

  const handleConfirmNext = useCallback(() => {
    const pending = pendingAdvanceRef.current;
    const fallback = { errors, errorCards };
    const payload = pending ?? fallback;
    advanceToNextCard(payload.errors, payload.errorCards);
  }, [advanceToNextCard, errors, errorCards]);
  // Верно — дальше само (Start 3.4)
  const autoNext = useAutoAdvance(wordResult === 'correct', handleConfirmNext);

  // Сохраняем активность при уходе в background
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'background' || state === 'inactive') {
        finishStudySession();
      }
    });
    return () => sub.remove();
  }, [finishStudySession]);

  if (!currentCard) {
    return <Loading fullScreen message="Загрузка..." />;
  }

  const handleExit = () => {
    finishStudySession();
    if (session) exitSessionToSet(navigation, session.setId);
    else navigation.goBack();
  };

  return (
    <StageLayout
      session={session}
      progress={
        session
          ? sessionStageProgress(
              studiedInPhase,
              Math.min(currentIndex + (wordResult ? 1 : 0), baseWordsRef.current),
              sessionRetryCount,
              currentTotalPhaseCards.current || baseWordsRef.current
            )
          : { done: currentIndex + (wordResult ? 1 : 0), total: totalWords }
      }
      task="Собери слово из букв"
      onExit={handleExit}
      showIntro={phaseOffset === 0 && !phaseFailedList.length}
      footer={
        wordResult ? (
          <AnswerPanel
            correct={wordResult === 'correct'}
            answer={targetWord}
            hint={{
              front: targetWord,
              back: promptText,
              example: currentCard.example || undefined,
            }}
            autoAdvance={autoNext}
            feedback={motivation}
            onNext={handleConfirmNext}
          />
        ) : null
      }
    >
      {/* Card */}
      <View
        style={[
          styles.card,
          {
            backgroundColor: colors.surface,
            borderColor: colors.border,
          },
        ]}
      >
        {/* Фото — подсказка, какое слово собирать (plan/new/card_photos.md, Photo 14) */}
        {hasCardPhoto(currentCard.frontImage) && (
          <CardPhoto
            value={currentCard.frontImage}
            height={200}
            accessibilityLabel={`Фото: ${promptText}`}
          />
        )}
        <View style={styles.wordBlock}>
          <Text variant="h1" style={[styles.word, { color: colors.textPrimary }]}>
            {promptText}
          </Text>
        </View>

        {wordResult === 'wrong' && (
          <Pressable
            style={({ pressed }) => [
              styles.audioButton,
              {
                backgroundColor: pressed ? alpha(colors.primary, 20) : colors.surfaceMuted,
                borderColor: colors.border,
              },
            ]}
            accessibilityRole="button"
            accessibilityLabel="Прослушать слово"
            onPress={() => handleSpeak(targetWord, promptText, cardSpeechLangs(currentCard).front)}
          >
            <Volume2 size={iconSize.m} color={colors.primary} />
          </Pressable>
        )}
      </View>

      {/* Slots */}
      <View style={styles.slotsSection}>
        <View style={styles.slotsRow}>
          {slots.map((slot, index) => {
            // Проверяем правильность каждой буквы отдельно
            const expectedChar = targetWord[index]?.toLowerCase();
            const actualChar = slot.char?.toLowerCase();
            const isSlotCorrect = expectedChar === actualChar;

            // Определяем цвет границы для каждой ячейки
            let slotBorderColor: string = slot.isFilled ? colors.primary : colors.border;
            let slotBgColor: string = slot.isFilled
              ? alpha(colors.primary, 10)
              : colors.surfaceMuted;
            let slotTextColor: string = slot.isFilled ? colors.primary : colors.textSecondary;

            if (wordResult && slot.isFilled) {
              slotBorderColor = isSlotCorrect ? colors.success : colors.error;
              slotBgColor = isSlotCorrect ? alpha(colors.success, 20) : alpha(colors.error, 20);
              slotTextColor = isSlotCorrect ? colors.successText : colors.errorText;
            }

            return (
              <Pressable
                key={slot.id}
                disabled={!slot.isFilled || isLocked}
                accessibilityRole="button"
                accessibilityLabel={slot.char ? `Буква ${slot.char}, убрать` : 'Пустая ячейка'}
                onPress={() => handleSlotPress(slot.id)}
                style={({ pressed }) => [
                  styles.slot,
                  {
                    borderColor: slotBorderColor,
                    backgroundColor: slotBgColor,
                    borderWidth: wordResult ? 3 : 2,
                  },
                  pressed && slot.isFilled && { transform: [{ translateY: 1 }] },
                ]}
                hitSlop={6}
              >
                <Text variant="h3" style={[styles.bold, { color: slotTextColor }]}>
                  {slot.char ?? ''}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* Letters grid */}
      {wordResult !== 'wrong' && (
        <View style={styles.grid}>
          {tiles.map((tile) => (
            <Pressable
              key={tile.id}
              disabled={tile.used || isLocked}
              accessibilityRole="button"
              accessibilityLabel={`Буква ${tile.char}`}
              accessibilityState={{ disabled: tile.used || isLocked }}
              onPress={() => handleTilePress(tile.id)}
              style={({ pressed }) => [
                styles.tile,
                {
                  backgroundColor:
                    resultBorderColor && tile.used
                      ? alpha(resultBorderColor, 20)
                      : tile.used
                        ? colors.surfaceMuted
                        : colors.surface,
                  borderColor:
                    resultBorderColor && tile.used
                      ? resultBorderColor
                      : tile.used
                        ? colors.surfaceMuted
                        : colors.border,
                },
                pressed && !tile.used && { transform: [{ translateY: 1 }] },
              ]}
            >
              <Text
                variant="h2"
                style={{ color: tile.used ? colors.textTertiary : colors.textPrimary }}
              >
                {tile.char}
              </Text>
            </Pressable>
          ))}
        </View>
      )}
    </StageLayout>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  semibold: {
    fontWeight: '600',
  },
  bold: {
    fontWeight: '700',
  },
  // Рамка без тени (брендбук, 7.3)
  card: {
    borderRadius: borderRadius.l,
    borderWidth: 1,
    padding: spacing.l,
    overflow: 'hidden',
    gap: spacing.s,
  },
  wordBlock: {
    alignItems: 'center',
    gap: spacing.xs,
    marginTop: spacing.s,
  },
  word: {
    textAlign: 'center',
  },
  audioButton: {
    marginTop: spacing.m,
    alignSelf: 'center',
    width: 56,
    height: 56,
    borderRadius: borderRadius.full,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  slotsSection: {
    alignItems: 'center',
    gap: spacing.s,
  },
  slotsRow: {
    flexDirection: 'row',
    gap: spacing.xs,
    flexWrap: 'wrap',
    justifyContent: 'center',
  },
  slot: {
    width: 48,
    height: 56,
    borderRadius: borderRadius.m,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xs,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.s,
    justifyContent: 'center',
    alignItems: 'center',
  },
  tile: {
    width: 56,
    height: 56,
    borderRadius: borderRadius.m,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
