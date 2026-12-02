/** События: Ошибки и технические события (Clean 9 — из Analytics без изменений). */
import { log } from './core';

export const errorsEvents = {
  // ═══════════════════════════════════════════════════════════════════════════
  // ОШИБКИ И ТЕХНИЧЕСКИЕ СОБЫТИЯ
  // Зачем: видим user-facing ошибки до того как они попадут в отзывы.
  // ═══════════════════════════════════════════════════════════════════════════

  /**
   * Произошла ошибка синхронизации с сервером.
   */
  syncError: (errorCode: string) => log('sync_error', { error_code: errorCode }),

  /**
   * Задача очереди отправки (создание набора, ответ, правка) не прошла на сервер.
   * Зачем: видно, почему данные с устройства не доходят (нет сессии, 4xx, сеть) и на какой задаче
   * застряла очередь. dropped — задачу сняли после всех попыток (данные на сервер не попали).
   */
  syncTaskFailed: (p: {
    type: string;
    retries: number;
    dropped: boolean;
    action?: string;
    status?: number;
    error?: string;
  }) =>
    log('sync_task_failed', {
      task_type: p.type,
      retries: p.retries,
      dropped: p.dropped,
      api_action: p.action ?? '',
      http_status: p.status ?? -2,
      api_error: p.error ?? '',
    }),

  /**
   * Юзер увидел экран ошибки (error boundary).
   */
  errorBoundaryTriggered: (screen: string) => log('error_boundary_triggered', { screen }),
};
