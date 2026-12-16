/**
 * Монитор теста на уроке и итоги (plan/new/test_builder.md, Tests 13–14): подписи учеников,
 * порядок, время до общего конца. Чистые функции — проверяются тестами.
 */
import type { ResultStudent } from '../data/worksheet';

export type StudentTone = 'primary' | 'success' | 'warning' | 'neutral';

/** Секунды до конца (не меньше 0) */
export function secondsLeft(dueAt: string, now: number): number {
  const due = Date.parse(dueAt);
  if (Number.isNaN(due)) return 0;
  return Math.max(0, Math.floor((due - now) / 1000));
}

/** «12:05», «0:09», «1:02:00» */
export function formatLeft(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

export function studentBadge(s: ResultStudent): { label: string; tone: StudentTone } {
  if (s.status === 'submitted' && s.exitEnded) {
    return { label: `Вышел — тест завершён · ${s.score ?? 0} %`, tone: 'warning' };
  }
  if (s.status === 'submitted') return { label: `Сдал · ${s.score ?? 0} %`, tone: 'success' };
  if (s.status === 'writing') {
    return s.away
      ? { label: 'Вне приложения', tone: 'warning' }
      : { label: 'Пишет', tone: 'primary' };
  }
  return { label: 'Не открыл', tone: 'neutral' };
}

/** «заполнено 23 из 64» / «не открыл» / «сдал за 12 мин» */
export function studentProgressText(s: ResultStudent): string {
  if (s.status === 'not_started') return 'ещё не открыл тест';
  if (s.status === 'submitted') {
    return s.minutes !== null && s.minutes >= 0 ? `сдал за ${s.minutes} мин` : 'сдал';
  }
  return `заполнено ${s.filled} из ${s.total ?? '?'}`;
}

export function progressPct(s: ResultStudent): number {
  if (s.status === 'submitted') return 100;
  if (!s.total) return 0;
  return Math.max(0, Math.min(100, Math.round((100 * s.filled) / s.total)));
}

const RANK: Record<string, number> = { away: 0, writing: 1, not_started: 2, submitted: 3 };

/** Монитор: сначала те, кто вне приложения, потом пишут (меньше заполнено — выше), не открыли, сдали */
export function sortForMonitor(list: ResultStudent[]): ResultStudent[] {
  const rank = (s: ResultStudent) => RANK[s.status === 'writing' && s.away ? 'away' : s.status];
  return [...list].sort(
    (a, b) => rank(a) - rank(b) || a.filled - b.filled || a.name.localeCompare(b.name, 'ru')
  );
}

export type ResultSort = 'name' | 'score' | 'status';

/** Итоги: по имени, по баллу (лучшие сверху, без балла — в конце) или по статусу */
export function sortForResults(list: ResultStudent[], by: ResultSort): ResultStudent[] {
  const name = (a: ResultStudent, b: ResultStudent) => a.name.localeCompare(b.name, 'ru');
  if (by === 'name') return [...list].sort(name);
  if (by === 'score') {
    return [...list].sort((a, b) => (b.score ?? -1) - (a.score ?? -1) || name(a, b));
  }
  return [...list].sort((a, b) => RANK[b.status] - RANK[a.status] || name(a, b));
}

/** Сколько нужно внимания: вне приложения сейчас */
export function awayNow(list: ResultStudent[]): number {
  return list.filter((s) => s.status === 'writing' && s.away).length;
}
