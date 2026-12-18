/**
 * Итоги теста (plan/new/test_builder.md, Tests 14): подписи, «Засчитать всем», ответы ученика.
 * Чистые функции — проверяются в __tests__/resultsLogic.test.ts.
 */
import { pluralize } from '@/utils';
import { WebApiError } from '../api';
import type {
  AcceptPlan,
  AttemptGap,
  ResultGap,
  ResultStudent,
  WorksheetResults,
} from '../data/worksheet';
import { shortDate } from '../exam/listLogic';
import { studentBadge, type StudentTone } from './liveLogic';

const pad = (n: number) => String(n).padStart(2, '0');
const time = (iso: string) => {
  const d = new Date(iso);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

/** «На уроке · 15 декабря, 10:00–10:20 · закончен» / «Домашнее · срок 18 декабря · идёт» */
export function resultsSubtitle(issue: WorksheetResults['issue']): string {
  const parts: string[] = [];
  if (issue.mode === 'live') {
    parts.push(
      `На уроке · ${shortDate(issue.issuedAt)}, ${time(issue.issuedAt)}–${time(issue.closedAt ?? issue.dueAt)}`
    );
  } else {
    parts.push(issue.dueAt ? `Домашнее · срок ${shortDate(issue.dueAt)}` : 'Домашнее');
  }
  parts.push(
    issue.status === 'running'
      ? 'идёт'
      : issue.status === 'canceled'
        ? 'выдача отменена'
        : 'закончен'
  );
  return parts.join(' · ');
}

/** Балл в таблице: «75 %» или прочерк */
export function scoreText(s: ResultStudent): string {
  return s.score === null ? '—' : `${s.score} %`;
}

/** «3 из 4» / пусто */
export function pointsText(s: ResultStudent): string {
  if (s.points === null || s.total === null) return '';
  return `${String(s.points).replace('.', ',')} из ${s.total}`;
}

/** Время работы: «12 мин» / пусто */
export function minutesText(s: ResultStudent): string {
  return s.minutes === null ? '' : `${s.minutes} мин`;
}

/** Цвет балла: от 80 — хорошо, от 50 — средне, ниже — плохо */
export function scoreTone(score: number | null): 'success' | 'warning' | 'error' | 'neutral' {
  if (score === null) return 'neutral';
  if (score >= 80) return 'success';
  if (score >= 50) return 'warning';
  return 'error';
}

/** Пропуски, где есть что показать: сдавшие есть и кто-то ошибся */
export function hardGaps(gaps: ResultGap[]): ResultGap[] {
  return gaps.filter((g) => g.total > 0 && g.errorPct > 0);
}

// ---------- сборка в итогах (Tests 33) ----------

type UnitLike = { kind: string; number: number; tf?: boolean };

/** «пропуск 3», «предложение 3» (сборка) или «утверждение 3» (верно / неверно) — номер вопроса */
export function unitLabel(g: UnitLike): string {
  if (g.kind === 'order') return `предложение ${g.number}`;
  return g.tf ? `утверждение ${g.number}` : `пропуск ${g.number}`;
}

/** «Верно: …»: у сборки порядки через « · » (в предложениях бывают запятые) */
export function answersText(g: Pick<ResultGap, 'kind' | 'answer' | 'accepted'>): string {
  return [g.answer, ...g.accepted].join(g.kind === 'order' ? ' · ' : ', ');
}

/** Подпись строки «где ошибаются»: доля ошибок, у сборки — сколько собрали частично */
export function errorCaption(g: ResultGap, variantPrefix: string): string {
  const partial = g.kind === 'order' && g.half > 0 ? ` · частично ${g.half}` : '';
  return `${variantPrefix}${unitLabel(g)} · ошибок ${g.errorPct} %${partial}`;
}

/** Кнопка «Засчитать всем»: у сборки последовательность длинная — без кавычек */
export function acceptButtonText(g: ResultGap): string {
  if (g.kind === 'order') return 'Засчитать этот порядок всем';
  // Фраза диалога (Tests 51) длинная — в кнопку не помещается, она видна строкой выше
  const text = g.topWrong?.text ?? '';
  return text.length > 30 ? 'Засчитать этот ответ всем' : `Засчитать «${text}» всем`;
}

export function acceptTitle(g: ResultGap): string {
  return g.kind === 'order'
    ? 'Засчитать этот порядок всем?'
    : `Засчитать «${g.topWrong?.text ?? ''}» всем?`;
}

/** Можно ли «Засчитать … всем»: есть частый неверный ответ */
export function canAccept(g: ResultGap): boolean {
  return !!g.topWrong;
}

/** Текст окна подтверждения по расчёту сервера */
export function acceptMessage(plan: AcceptPlan, g: ResultGap): string {
  const answer = `«${g.topWrong?.text ?? ''}»`;
  const what = g.kind === 'order' ? 'Порядок' : 'Ответ';
  if (plan.affected === 0) {
    return `${what} ${answer} будет засчитан как верный. У сдавших баллы не изменятся — он пригодится тем, кто сдаст позже.`;
  }
  const up = plan.changes.filter((c) => c.score > c.oldScore).length;
  return (
    `${what} ${answer} будет засчитан как верный. Балл изменится у ${plan.affected} ${pluralize(plan.affected, 'ученика', 'учеников', 'учеников')}` +
    (up === plan.affected ? ' — у всех вырастет.' : '.')
  );
}

/** Ошибка «Засчитать всем» понятными словами */
export function acceptErrorText(e: unknown): string | null {
  if (!(e instanceof WebApiError)) return null;
  if (e.status === 409) {
    return 'Итоги изменились, пока окно было открыто. Обновили — попробуй ещё раз.';
  }
  if (e.serverError === 'already') return 'Этот ответ уже засчитывается.';
  if (e.serverError === 'answer') return 'Такой ответ нельзя засчитать.';
  if (e.serverError === 'gap') return 'Этого вопроса больше нет в тесте.';
  return null;
}

/** Вердикт по пропуску в карточке ученика */
export function verdictLabel(g: AttemptGap): {
  label: string;
  tone: 'success' | 'warning' | 'error' | 'neutral';
} {
  if (g.verdict === 'correct') {
    return { label: g.accepted ? 'засчитано' : 'верно', tone: 'success' };
  }
  if (g.verdict === 'half') return { label: 'опечатка, ½', tone: 'warning' };
  // Сборка (Tests 31): часть слов на местах — доля балла
  if (g.verdict === 'partial') {
    return { label: `частично, ${String(g.points).replace('.', ',')}`, tone: 'warning' };
  }
  if (g.verdict === 'wrong') return { label: 'неверно', tone: 'error' };
  return { label: 'без ответа', tone: 'neutral' };
}

/** Статус в таблице итогов: балл стоит в своей колонке, в значке его не повторяем */
export function resultBadge(s: ResultStudent): { label: string; tone: StudentTone } {
  if (s.status === 'submitted' && s.exitEnded)
    return { label: 'Вышел — завершён', tone: 'warning' };
  return s.status === 'submitted' ? { label: 'Сдал', tone: 'success' } : studentBadge(s);
}

/** «Wir [haben] gestern …» → части: до пропуска, ответ в пропуске, после (для подсветки) */
export function splitSentence(text: string): { before: string; gap: string | null; after: string } {
  const m = /\[([^\]]*)\]/.exec(text);
  if (!m) return { before: text, gap: null, after: '' };
  return { before: text.slice(0, m.index), gap: m[1], after: text.slice(m.index + m[0].length) };
}

/**
 * Прослушивания аудио в карточке ученика (Tests 64): «Аудио: задание 2 — 2 из 2, задание 3 — 1 раз».
 * Подсказка, не балл. null — в варианте аудио нет.
 */
export function listensText(
  listens: { exercise: number; played: number; plays: 1 | 2 | null }[] | undefined
): string | null {
  if (!listens?.length) return null;
  const parts = listens.map((l) => {
    const n =
      l.plays === null
        ? `${l.played} ${pluralize(l.played, 'раз', 'раза', 'раз')}`
        : `${l.played} из ${l.plays}`;
    return listens.length > 1 ? `задание ${l.exercise} — ${n}` : n;
  });
  return `Слушал аудио: ${parts.join(', ')}`;
}

/**
 * Подпись под учеником: «выходил 2 раза · скриншот ×1» (Tests 18, 88). Пусто — нечего показать.
 * Скриншот на iPhone приходит после снимка, на Android 14+ — попытка (кадр чёрный).
 */
export function behaviorNote(awayCount: number, captures = 0): string {
  return [
    awayCount > 0 ? `выходил ${awayCount} ${pluralize(awayCount, 'раз', 'раза', 'раз')}` : null,
    captures > 0 ? `скриншот ×${captures}` : null,
  ]
    .filter(Boolean)
    .join(' · ');
}
