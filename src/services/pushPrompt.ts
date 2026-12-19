/**
 * Лист «Напомнить завтра повторить эти слова?» (plan/new/push_notifications.md, шаг 1.2)
 * @description Системный диалог iOS бывает один раз, поэтому спрашиваем не сразу после онбординга,
 * а на итогах урока дня, когда человек только что увидел пользу. «Не сейчас» — следующая попытка
 * не раньше чем через 3 дня, снова после пройденного урока; всего не больше 3 попыток.
 * Только нативное приложение: в вебе свой баннер (App.tsx).
 */
import { readCache, writeCache } from './localCache';
import { getAccessToken } from './auth/session';
import { apiFetch } from './api/client';
import { log } from '@/utils/logger';

const CACHE_NAME = 'push_prompt';
export const PUSH_PROMPT_MAX_ATTEMPTS = 3;
export const PUSH_PROMPT_RETRY_DAYS = 3;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface PushPromptState {
  /** Даты показа листа (YYYY-MM-DD) */
  shownDays: string[];
}

const EMPTY: PushPromptState = { shownDays: [] };

/** Пора ли показать лист: разрешение ещё не спрашивали, попытки остались, прошло 3 дня с прошлой */
export function shouldShowPushPrompt(
  state: PushPromptState,
  today: string,
  opts: { permission: string; supported: boolean }
): boolean {
  if (!opts.supported || opts.permission !== 'default') return false;
  if (state.shownDays.length >= PUSH_PROMPT_MAX_ATTEMPTS) return false;
  const last = state.shownDays[state.shownDays.length - 1];
  if (!last) return true;
  return (
    Date.parse(`${today}T00:00:00Z`) - Date.parse(`${last}T00:00:00Z`) >=
    PUSH_PROMPT_RETRY_DAYS * DAY_MS
  );
}

export function markPushPromptShown(state: PushPromptState, date: string): PushPromptState {
  if (state.shownDays.includes(date)) return state;
  return { shownDays: [...state.shownDays, date] };
}

export function loadPushPromptState(): PushPromptState {
  return readCache<PushPromptState>(CACHE_NAME) ?? EMPTY;
}

export function savePushPromptState(state: PushPromptState): void {
  writeCache(CACHE_NAME, state);
}

// ==================== Время напоминания ====================

export type ReminderSlot = 'morning' | 'day' | 'evening';

export const REMINDER_SLOTS: { key: ReminderSlot; label: string; hour: number }[] = [
  { key: 'morning', label: 'Утром', hour: 9 },
  { key: 'day', label: 'Днём', hour: 13 },
  { key: 'evening', label: 'Вечером', hour: 19 },
];

/** Предлагаем время, близкое к тому, когда человек учится сейчас: кто учится вечером, тому вечером */
export function suggestedSlot(hourNow: number): ReminderSlot {
  if (hourNow < 11) return 'morning';
  if (hourNow < 16) return 'day';
  return 'evening';
}

/**
 * Сохранить выбранный час на сервере, не трогая остальные настройки (дни, серия).
 * POST settings перезаписывает всё — поэтому сначала читаем текущие.
 */
export async function saveReminderHour(hour: number): Promise<boolean> {
  try {
    const accessToken = await getAccessToken();
    if (!accessToken) return false;
    const headers = { Authorization: `Bearer ${accessToken}` };
    // Голый fetch без таймаута; статус GET не проверяется, невалидный JSON — в catch (как раньше)
    const got = await apiFetch('push', {
      query: { action: 'settings' },
      headers,
      auth: 'none',
      timeoutMs: false,
      parse: 'none',
    });
    if (!got.response) throw got.error.original;
    const current = await got.response.json();
    const days = typeof current?.notifDays === 'string' ? current.notifDays : undefined;
    const res = await apiFetch('push', {
      method: 'POST',
      query: { action: 'settings' },
      // Authorization перед Content-Type — как раньше
      headers: { ...headers, 'Content-Type': 'application/json' },
      auth: 'none',
      timeoutMs: false,
      parse: 'none',
      body: {
        notifEnabled: true,
        notifHour: hour,
        notifMinute: 0,
        notifDays: days,
        // Дни, выбранные раньше самим человеком, остаются его выбором
        notifDaysExplicit: !!days && days !== 'mon,tue,wed,thu,fri,sat,sun',
        notifStreak: current?.notifStreak ?? true,
        // Время выбрано в листе — оно важнее привычек (plan/new/push_notifications.md, 2.9)
        notifTimeExplicit: true,
      },
    });
    if (!res.response) throw res.error.original;
    return res.ok;
  } catch (error) {
    log.warn('PushPrompt', 'save hour failed', error);
    return false;
  }
}

// ==================== Строка на главной (шаг 1.3) ====================

const NUDGE_CACHE_NAME = 'push_streak_nudge';
export const STREAK_NUDGE_MIN_STREAK = 3;
export const STREAK_NUDGE_INTERVAL_DAYS = 14;

/**
 * «Включи напоминания, чтобы не потерять серию»: серия от 3 дней, пушей нет (отказал в iOS или
 * так и не разрешил), не чаще раза в 14 дней.
 */
export function shouldShowStreakNudge(
  lastShownDay: string | undefined,
  today: string,
  opts: { streak: number; permission: string; supported: boolean }
): boolean {
  if (!opts.supported || opts.permission === 'granted' || opts.permission === 'unsupported')
    return false;
  if (opts.streak < STREAK_NUDGE_MIN_STREAK) return false;
  if (!lastShownDay) return true;
  return (
    Date.parse(`${today}T00:00:00Z`) - Date.parse(`${lastShownDay}T00:00:00Z`) >=
    STREAK_NUDGE_INTERVAL_DAYS * DAY_MS
  );
}

export function loadStreakNudgeDay(): string | undefined {
  return readCache<string>(NUDGE_CACHE_NAME);
}

export function saveStreakNudgeDay(day: string): void {
  writeCache(NUDGE_CACHE_NAME, day);
}

// ==================== Тексты листа по поводу показа ====================

/**
 * Повод показать лист «Напомнить?». lesson — итоги урока дня (1.2); homework — «Задание сдано!»
 * (1.5): ученик курса чаще учит задания учителя, чем урок дня, и иначе лист не увидит.
 */
export type PushPromptTrigger = 'lesson' | 'homework';

export interface PushPromptTexts {
  title: string;
  subtitle: string;
  accept: string;
  /** Выбор времени напоминания: у задания время пушей задаёт сервер (новое задание, срок завтра) */
  showSlots: boolean;
}

export function pushPromptTexts(
  trigger: PushPromptTrigger,
  wordCount: number,
  pluralWords: (n: number) => string
): PushPromptTexts {
  if (trigger === 'homework') {
    return {
      title: 'Узнавать о новых заданиях сразу?',
      // Честно, только то, что сервер действительно шлёт: «Новое задание» и «срок завтра»
      subtitle: 'Сообщим, когда учитель задаст новое задание, и напомним за день до срока.',
      accept: 'Включить',
      showSlots: false,
    };
  }
  return {
    title:
      wordCount > 1
        ? `Напомнить завтра повторить эти ${wordCount} ${pluralWords(wordCount)}?`
        : 'Напомнить завтра про урок?',
    subtitle:
      'Слова забываются через 1–2 дня. Мы напомним, когда слово начнёт забываться — одно напоминание в день.',
    accept: 'Напомнить',
    showSlots: true,
  };
}
