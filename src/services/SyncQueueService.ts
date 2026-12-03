/**
 * Sync Queue Service
 * @description Очередь синхронизации с retry и offline-поддержкой.
 * Все мутации (create/update/delete) добавляются в очередь и
 * отправляются на сервер с retry (1s, 3s, 10s). При отсутствии
 * сети очередь сохраняется в localStorage и обрабатывается при
 * восстановлении соединения.
 */
import { Platform } from 'react-native';
import { StorageService, STORAGE_KEYS } from './StorageService';
import { log } from '@/utils/logger';

// ==================== TYPES ====================

interface SyncTask {
  id: string;
  type: string; // 'createSet' | 'createCard' | 'updateCardSRS' | ...
  payload: unknown;
  createdAt: number;
  retries: number;
  maxRetries: number;
}

type TaskExecutor = (payload: unknown) => Promise<boolean>;

interface ExecutorOptions {
  /**
   * Задача не зависит от тех, что стоят перед ней (загрузка фото в R2): если очередь встала на
   * чужой задаче, такие задачи всё равно пробуют по одному разу — фото не ждут чужой набор.
   */
  independent?: boolean;
}

/**
 * Сервер окончательно отказал задаче (403 «Not your set», 404…) — повтор не поможет.
 * since — начало попытки: учитывать только отказы, случившиеся после него.
 */
type RejectionCheck = (taskType: string, since: number) => boolean;

/** Задача не прошла: сколько раз уже пробовали и снята ли она (для аналитики) */
export interface SyncTaskFailure {
  type: string;
  retries: number;
  dropped: boolean;
}
type FailureListener = (failure: SyncTaskFailure) => void;

// ==================== RETRY DELAYS ====================

const RETRY_DELAYS = [1000, 3000, 10000]; // 1s, 3s, 10s

// ==================== SERVICE ====================

let queue: SyncTask[] = [];
let isProcessing = false;
let onlineListener: (() => void) | null = null;
let queueLoaded = false;
let failureListener: FailureListener | null = null;
let rejectionCheck: RejectionCheck | null = null;
const executors: Record<string, TaskExecutor> = {};
const independentTypes = new Set<string>();

function isRejected(type: string, since: number): boolean {
  try {
    return rejectionCheck?.(type, since) === true;
  } catch {
    return false;
  }
}

function reportFailure(failure: SyncTaskFailure): void {
  try {
    failureListener?.(failure);
  } catch {
    // аналитика не должна ломать очередь
  }
}

/**
 * Генерировать простой ID
 */
function generateId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Сохранить очередь в localStorage
 */
function persistQueue(): void {
  try {
    StorageService.setObject(STORAGE_KEYS.SYNC_QUEUE, queue);
  } catch {
    // localStorage может быть полон — не критично
  }
}

/**
 * Загрузить очередь из localStorage
 */
function loadQueue(): void {
  const saved = StorageService.getObject<SyncTask[]>(STORAGE_KEYS.SYNC_QUEUE);
  if (saved && Array.isArray(saved)) {
    queue = saved;
  }
  queueLoaded = true;
}

/**
 * Подождать указанное время
 */
function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Проверить доступность сети
 */
function isOnline(): boolean {
  if (Platform.OS === 'web' && typeof navigator !== 'undefined') {
    return navigator.onLine !== false;
  }
  return true; // На нативных платформах считаем что онлайн
}

/**
 * Обработать одну задачу с retry.
 * 'rejected' — сервер окончательно отказал (повторы не помогут): задачу снимаем сразу.
 */
async function executeTask(task: SyncTask): Promise<boolean | 'rejected'> {
  const executor = executors[task.type];
  if (!executor) {
    log.warn('SyncQueue', `No executor for type: ${task.type}`);
    return true; // Удаляем задачу без исполнителя
  }

  for (let attempt = 0; attempt <= task.maxRetries; attempt++) {
    const startedAt = Date.now();
    try {
      const ok = await executor(task.payload);
      if (ok) return true;
    } catch (error) {
      // Ошибка сети или сервера
    }
    if (isRejected(task.type, startedAt)) return 'rejected';

    // Если не последняя попытка — ждём
    if (attempt < task.maxRetries) {
      const delayMs = RETRY_DELAYS[Math.min(attempt, RETRY_DELAYS.length - 1)];
      await delay(delayMs);
    }
  }

  return false;
}

/**
 * Очередь встала на задаче, которая пока не проходит: независимые задачи за ней (фото) пробуем по
 * одному разу без пауз. Удалась — убираем; нет — остаётся на своём месте до следующего прохода.
 */
async function runIndependentTasks(): Promise<void> {
  const waiting = queue.slice(1).filter((t) => independentTypes.has(t.type));
  for (const task of waiting) {
    let ok = false;
    try {
      ok = (await executors[task.type]?.(task.payload)) === true;
    } catch {
      ok = false;
    }
    if (ok) queue = queue.filter((t) => t.id !== task.id);
  }
  // Исполнитель мог дописать в задачу результат (ключ загруженного фото) — сохраняем и его
  persistQueue();
}

/**
 * Обработать всю очередь
 */
async function processQueue(): Promise<void> {
  if (isProcessing || queue.length === 0 || !isOnline()) return;
  isProcessing = true;

  while (queue.length > 0 && isOnline()) {
    const task = queue[0];
    const result = await executeTask(task);

    if (result === true) {
      queue.shift();
      persistQueue();
    } else if (result === 'rejected') {
      // Сервер отказал навсегда (чужой набор, нет такой записи) — задача не должна держать очередь
      task.retries++;
      log.warn('SyncQueue', `Dropping task rejected by server: ${task.type}`, task.id);
      queue.shift();
      persistQueue();
      reportFailure({ type: task.type, retries: task.retries, dropped: true });
    } else {
      // Не удалось выполнить — задача остаётся в очереди,
      // увеличиваем retries для отслеживания
      task.retries++;
      if (task.retries > task.maxRetries * 2) {
        // Слишком много попыток — удаляем безнадёжную задачу
        log.warn('SyncQueue', `Dropping task after too many retries: ${task.type}`, task.id);
        queue.shift();
        persistQueue();
        reportFailure({ type: task.type, retries: task.retries, dropped: true });
      } else {
        persistQueue();
        reportFailure({ type: task.type, retries: task.retries, dropped: false });
        await runIndependentTasks();
        // Прерываем обработку, попробуем позже
        break;
      }
    }
  }

  isProcessing = false;
}

// ==================== PUBLIC API ====================

export const SyncQueueService = {
  /**
   * Инициализировать очередь: загрузить из localStorage,
   * подписаться на online-событие.
   */
  init(): void {
    loadQueue();

    // Подписка на восстановление сети (только web)
    if (Platform.OS === 'web' && typeof window !== 'undefined' && !onlineListener) {
      onlineListener = () => {
        log.debug('SyncQueue', 'Back online, processing queue...');
        processQueue();
      };
      window.addEventListener('online', onlineListener);
    }

    // Обработать накопленную очередь
    if (queue.length > 0) {
      processQueue();
    }
  },

  /**
   * Зарегистрировать исполнитель для типа задачи
   */
  registerExecutor(type: string, executor: TaskExecutor, options: ExecutorOptions = {}): void {
    executors[type] = executor;
    if (options.independent) independentTypes.add(type);
    else independentTypes.delete(type);
  },

  /** Как узнать, что сервер отказал задаче навсегда (App: последний отказ api/data) */
  setRejectionCheck(check: RejectionCheck | null): void {
    rejectionCheck = check;
  },

  /**
   * Добавить задачу в очередь
   */
  enqueue(type: string, payload: unknown, maxRetries = 3): void {
    const task: SyncTask = {
      id: generateId(),
      type,
      payload,
      createdAt: Date.now(),
      retries: 0,
      maxRetries,
    };

    queue.push(task);
    persistQueue();

    // Попробовать обработать сразу
    processQueue();
  },

  /** Сообщать о неудачных задачах (аналитика: видно, на чём застряла отправка) */
  onTaskFailed(listener: FailureListener | null): void {
    failureListener = listener;
  },

  /**
   * id наборов и карточек, которые созданы на устройстве и ещё ждут отправки на сервер.
   * При запуске их нельзя выбрасывать как «устаревшие»: на сервере их пока нет.
   */
  pendingCreatedIds(): { setIds: Set<string>; cardIds: Set<string> } {
    if (!queueLoaded) loadQueue();
    const setIds = new Set<string>();
    const cardIds = new Set<string>();
    const idOf = (v: unknown) =>
      v && typeof v === 'object' && typeof (v as { id?: unknown }).id === 'string'
        ? (v as { id: string }).id
        : null;
    for (const task of queue) {
      if (task.type === 'createSet') {
        const id = idOf(task.payload);
        if (id) setIds.add(id);
      } else if (task.type === 'createCard') {
        const id = idOf(task.payload);
        if (id) cardIds.add(id);
      } else if (task.type === 'createCardsBatch' && Array.isArray(task.payload)) {
        for (const card of task.payload) {
          const id = idOf(card);
          if (id) cardIds.add(id);
        }
      }
    }
    return { setIds, cardIds };
  },

  /**
   * Количество задач в очереди
   */
  get pendingCount(): number {
    return queue.length;
  },

  /**
   * Очистить ресурсы
   */
  destroy(): void {
    if (onlineListener && Platform.OS === 'web' && typeof window !== 'undefined') {
      window.removeEventListener('online', onlineListener);
      onlineListener = null;
    }
  },
};
