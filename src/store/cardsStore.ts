/**
 * Store для карточек
 * @description Управление карточками с оптимизацией производительности
 */
import { create } from 'zustand';
import { immer } from 'zustand/middleware/immer';
import { v4 as uuid } from 'uuid';
import { getCardStatus, getStatusForStep } from '@/services/SRSService';
import type { Card, CreateCardInput, UpdateCardInput } from '@/types';
import { NeonService } from '@/services/NeonService';
import { DatabaseService } from '@/services/DatabaseService';
import { SyncQueueService } from '@/services/SyncQueueService';
import { log } from '@/utils/logger';
import { isLocalPhoto } from '@/services/photos';
import {
  queueCardPhotoUpload,
  cancelCardPhotoUpload,
  registerCardPhotoApplier,
} from './cardPhotoQueue';

// ==================== SYNC QUEUE EXECUTORS ====================

/** Локальный адрес фото (file://, blob:) серверу не нужен — ключ придёт задачей uploadCardPhoto */
function withoutLocalPhoto<T extends { frontImage?: string; backImage?: string }>(card: T): T {
  const front = isLocalPhoto(card.frontImage);
  const back = isLocalPhoto(card.backImage);
  if (!front && !back) return card;
  return {
    ...card,
    ...(front ? { frontImage: undefined } : {}),
    ...(back ? { backImage: undefined } : {}),
  };
}

/** Фото, выбранные на устройстве, — в очередь загрузки (обе стороны) */
function queueLocalPhotos(card: { id: string; frontImage?: string; backImage?: string }): void {
  if (isLocalPhoto(card.frontImage)) queueCardPhotoUpload(card.id, card.frontImage, 'front');
  if (isLocalPhoto(card.backImage)) queueCardPhotoUpload(card.id, card.backImage, 'back');
}

SyncQueueService.registerExecutor('createCard', (p) =>
  NeonService.createCard(withoutLocalPhoto(p as Card))
);

SyncQueueService.registerExecutor('createCardsBatch', (p) =>
  NeonService.createCardsBatch((p as Card[]).map(withoutLocalPhoto))
);

SyncQueueService.registerExecutor('updateCard', (p) => {
  const { cardId, input } = p as { cardId: string; input: UpdateCardInput };
  return NeonService.updateCard(cardId, input);
});

SyncQueueService.registerExecutor('deleteCard', (p) => NeonService.deleteCard(p as string));

// Старые задачи из очереди (до серверного SRS): уровень больше не пишется клиентом — просто выбрасываем
SyncQueueService.registerExecutor('updateCardSRS', async () => true);

export type SubmitAnswerPayload = {
  answerId: string;
  cardId: string;
  mode: 'test' | 'builder' | 'flashcard';
  chosen?: string;
  selfRating?: number;
  answeredAt: number;
  timeSpentMs?: number;
};

// Ответ ученика → api/progress.js; сервер считает уровень, мы выравниваем локальную карточку по нему
SyncQueueService.registerExecutor('submitAnswer', async (p) => {
  const answer = p as SubmitAnswerPayload;
  const results = await NeonService.submitAnswers([answer]);
  if (results === null) return false; // нет сети/сессии — повторим позже
  const result = results[0];
  if (result && result.learningStep !== null && result.nextReview !== null) {
    const card = useCardsStore.getState().cards[answer.cardId];
    // Если по карточке уже есть более новый локальный ответ — его состояние придёт со следующей задачей
    if (card && card.lastReviewDate <= answer.answeredAt) {
      useCardsStore.getState().updateCardSRS(answer.cardId, {
        learningStep: result.learningStep,
        nextReviewDate: result.nextReview,
        lastReviewDate: result.lastReviewed ?? answer.answeredAt,
        status: getStatusForStep(result.learningStep),
      });
    }
  }
  return true;
});

interface CardsState {
  // Данные - храним в объекте для O(1) доступа
  cards: Record<string, Card>;
  cardsBySet: Record<string, string[]>; // setId -> cardIds для быстрого поиска

  // Загрузка
  isLoading: boolean;
  error: string | null;
}

interface CardsActions {
  // CRUD операции
  addCard: (input: CreateCardInput) => Card;
  updateCard: (cardId: string, input: UpdateCardInput) => void;
  deleteCard: (cardId: string) => void;

  // Пакетные операции
  addCards: (inputs: CreateCardInput[]) => Card[];
  // Заменить карточки read-only набора данными с сервера (официальные наборы), без синка в Neon
  replaceSetCards: (setId: string, cards: Card[]) => void;
  deleteCardsBySet: (setId: string) => void;

  // SRS обновления
  updateCardSRS: (
    cardId: string,
    srsData: Partial<Pick<Card, 'learningStep' | 'nextReviewDate' | 'lastReviewDate' | 'status'>>
  ) => void;
  resetCardProgress: (cardId: string) => void;

  // Селекторы (встроенные геттеры)
  getCard: (cardId: string) => Card | undefined;
  getCardsBySet: (setId: string) => Card[];
  getDueCards: (setId: string) => Card[];
  getNewCards: (setId: string) => Card[];

  // Состояние
  setLoading: (isLoading: boolean) => void;
  setError: (error: string | null) => void;
  clearCards: () => void;
}

const createDefaultSRSData = (): Pick<
  Card,
  'learningStep' | 'nextReviewDate' | 'lastReviewDate' | 'status'
> => ({
  learningStep: 0,
  nextReviewDate: Date.now(), // Доступна сразу
  lastReviewDate: 0,
  status: 'new',
});

export const useCardsStore = create<CardsState & CardsActions>()(
  immer((set, get) => ({
    // Начальное состояние
    cards: {},
    cardsBySet: {},
    isLoading: false,
    error: null,

    // ==================== CRUD ====================

    addCard: (input) => {
      const now = Date.now();
      const card: Card = {
        id: uuid(),
        ...input,
        createdAt: now,
        updatedAt: now,
        ...createDefaultSRSData(),
      };

      set((state) => {
        state.cards[card.id] = card;

        if (!state.cardsBySet[input.setId]) {
          state.cardsBySet[input.setId] = [];
        }
        state.cardsBySet[input.setId].push(card.id);
      });

      // Сохраняем локально сразу
      DatabaseService.saveCards();

      if (NeonService.isEnabled()) {
        SyncQueueService.enqueue('createCard', card);
        queueLocalPhotos(card);
      }

      return card;
    },

    updateCard: (cardId, input) => {
      const { removeImage, removeBackImage, ...fields } = input;
      set((state) => {
        const card = state.cards[cardId];
        if (card) {
          Object.assign(card, fields, { updatedAt: Date.now() });
          if (removeImage) card.frontImage = undefined;
          if (removeBackImage) card.backImage = undefined;
        }
      });

      // Сохраняем изменения локально сразу
      DatabaseService.saveCards();

      // Синхронизируем изменения с Neon (через очередь с retry).
      // Новое фото с устройства — отдельной задачей загрузки; на сервер уходит уже ключ R2.
      if (NeonService.isEnabled()) {
        const localFront = isLocalPhoto(fields.frontImage) ? fields.frontImage : null;
        const localBack = isLocalPhoto(fields.backImage) ? fields.backImage : null;
        const serverInput: UpdateCardInput = withoutLocalPhoto(input);
        if (removeImage) cancelCardPhotoUpload(cardId, 'front');
        if (removeBackImage) cancelCardPhotoUpload(cardId, 'back');
        if (Object.values(serverInput).some((v) => v !== undefined)) {
          SyncQueueService.enqueue('updateCard', { cardId, input: serverInput });
        }
        if (localFront) queueCardPhotoUpload(cardId, localFront, 'front');
        if (localBack) queueCardPhotoUpload(cardId, localBack, 'back');
      }
    },

    deleteCard: (cardId) => {
      let deletedCard: Card | undefined;

      set((state) => {
        const card = state.cards[cardId];
        if (card) {
          deletedCard = card;
          // Удаляем из индекса setId -> cardIds
          const setCards = state.cardsBySet[card.setId];
          if (setCards) {
            const index = setCards.indexOf(cardId);
            if (index > -1) {
              setCards.splice(index, 1);
            }
          }
          // Удаляем саму карточку
          delete state.cards[cardId];
        }
      });

      if (deletedCard) {
        // Сохраняем локально
        DatabaseService.saveCards();
        log.debug('Cards', 'Карточка удалена локально', cardId);

        // Удаляем из Neon (через очередь с retry)
        if (NeonService.isEnabled()) {
          cancelCardPhotoUpload(cardId);
          SyncQueueService.enqueue('deleteCard', cardId);
        }
      }
    },

    // ==================== ПАКЕТНЫЕ ====================

    addCards: (inputs) => {
      const now = Date.now();
      const newCards: Card[] = inputs.map((input) => ({
        id: uuid(),
        ...input,
        createdAt: now,
        updatedAt: now,
        ...createDefaultSRSData(),
      }));

      set((state) => {
        for (const card of newCards) {
          state.cards[card.id] = card;

          if (!state.cardsBySet[card.setId]) {
            state.cardsBySet[card.setId] = [];
          }
          state.cardsBySet[card.setId].push(card.id);
        }
      });

      // Сохраняем локально сразу (после импорта)
      DatabaseService.saveCards();

      if (NeonService.isEnabled()) {
        SyncQueueService.enqueue('createCardsBatch', newCards);
        for (const card of newCards) queueLocalPhotos(card);
      }

      return newCards;
    },

    deleteCardsBySet: (setId) => {
      set((state) => {
        const cardIds = state.cardsBySet[setId] || [];
        for (const cardId of cardIds) {
          delete state.cards[cardId];
        }
        delete state.cardsBySet[setId];
      });

      // Сохраняем локально
      DatabaseService.saveCards();
      log.debug('Cards', 'Карточки набора удалены локально', setId);
    },

    // ==================== SRS ====================

    updateCardSRS: (cardId, srsData) => {
      set((state) => {
        const card = state.cards[cardId];
        if (card) {
          Object.assign(card, srsData, { updatedAt: Date.now() });
        }
      });

      // Только локально: на сервер уходит сам ответ (ProgressService.recordAnswer),
      // уровень карточки в базе считает и пишет сервер (api/progress.js)
    },

    resetCardProgress: (cardId) => {
      set((state) => {
        const card = state.cards[cardId];
        if (card) {
          Object.assign(card, createDefaultSRSData(), { updatedAt: Date.now() });
        }
      });
    },

    // ==================== СЕЛЕКТОРЫ ====================

    getCard: (cardId) => {
      return get().cards[cardId];
    },

    getCardsBySet: (setId) => {
      const state = get();
      const cardIds = state.cardsBySet[setId] || [];
      return cardIds.map((id) => state.cards[id]).filter(Boolean);
    },

    getDueCards: (setId) => {
      const state = get();
      const cardIds = state.cardsBySet[setId] || [];
      const now = Date.now();

      return cardIds
        .map((id) => state.cards[id])
        .filter((card) => card && card.nextReviewDate <= now && card.status !== 'new');
    },

    getNewCards: (setId) => {
      const state = get();
      const cardIds = state.cardsBySet[setId] || [];

      return cardIds.map((id) => state.cards[id]).filter((card) => card && card.status === 'new');
    },

    // ==================== СОСТОЯНИЕ ====================

    setLoading: (isLoading) => {
      set((state) => {
        state.isLoading = isLoading;
      });
    },

    setError: (error) => {
      set((state) => {
        state.error = error;
      });
    },

    replaceSetCards: (setId, cards) => {
      set((state) => {
        (state.cardsBySet[setId] || []).forEach((id) => {
          delete state.cards[id];
        });
        cards.forEach((card) => {
          state.cards[card.id] = card;
        });
        state.cardsBySet[setId] = cards.map((card) => card.id);
      });
    },

    clearCards: () => {
      set((state) => {
        state.cards = {};
        state.cardsBySet = {};
        state.error = null;
      });
    },
  }))
);

// ==================== МЕМОИЗИРОВАННЫЕ СЕЛЕКТОРЫ ====================

/**
 * Селектор для получения количества карточек по статусам для набора.
 * Статус — по шагу слова (getCardStatus): new 0, learning 1–2, young 3–4, mature 5+
 * (plan/new/word_status_colors.md). Выученная — young + mature; к повторению — время повторения пришло.
 */
export const selectSetStats = (setId: string) => {
  const state = useCardsStore.getState();
  const cardIds = state.cardsBySet[setId] || [];

  const byStatus = { new: 0, learning: 0, young: 0, mature: 0 };
  let dueCount = 0; // К повторению (nextReview <= сейчас)
  const now = Date.now();

  for (const id of cardIds) {
    const card = state.cards[id];
    if (!card) continue;
    const status = getCardStatus(card);
    byStatus[status === 'relearning' ? 'learning' : status]++;
    if (card.nextReviewDate <= now) dueCount++;
  }

  const total = cardIds.length;
  const learnedCount = byStatus.young + byStatus.mature;

  return {
    total,
    newCount: byStatus.new,
    learningCount: byStatus.learning,
    youngCount: byStatus.young,
    matureCount: byStatus.mature,
    masteredCount: learnedCount, // Выученные (шаг ≥ 3)
    dueCount, // К повторению
    learnedCount, // Выученные
    reviewCount: dueCount, // Для совместимости
  };
};

// Ключ загруженного фото → в локальную карточку (без новой задачи: сервер уже записал)
registerCardPhotoApplier((cardId, key, side) => {
  useCardsStore.setState((state) => {
    const card = state.cards[cardId];
    if (!card) return;
    if (side === 'back') card.backImage = key;
    else card.frontImage = key;
  });
  DatabaseService.saveCards();
});
