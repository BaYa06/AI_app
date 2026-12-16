/**
 * «Из фото» (plan/new/test_builder.md, Tests 21; макет T4): что делать с распознанным листом.
 * Сервер (worksheet-extract) отдаёт упражнения с ответами ИИ и для каждого пропуска — что на листе.
 * Учитель выбирает, откуда ответы, и решает спорные места; отсюда собираются упражнения для
 * worksheet-create. Чистые функции — проверяются тестами.
 */
import { isOrderItem, partsOf, type Exercise, type Gap } from './model';

export type ReviewReason = 'illegible' | 'crossed' | 'differs' | 'no_answer' | 'unsure';

/** Пропуск из ответа worksheet-extract */
export type ExtractGap = {
  gap: string;
  number: number;
  kind: 'write' | 'choice';
  sheet: string;
  ai: string;
  state: 'clear' | 'crossed' | 'illegible' | 'blank';
  sure: boolean;
  reason: ReviewReason | null;
  sentence: string;
};

export type ExtractResult = {
  title: string;
  exercises: Exercise[];
  gaps: ExtractGap[];
  errors: { line: number; code: string; message: string }[];
  sheetAnswers: number;
  usage?: { used: number; limit: number; resetAt: string };
};

/** Откуда ответы: с листа (ученик или учитель заполнил образец), ИИ подставит, впишу сам */
export type AnswerSource = 'sheet' | 'ai' | 'self';

/** Решение по месту из «Проверь»: текст ответа («пишет») или номер верного варианта («выбор») */
export type Decision = { answer: string } | { correct: number };

export const PHOTO_LIMITS = {
  pages: 3,
  /** Сумма base64 всех страниц — сервер принимает до 4 200 000 символов */
  totalChars: 4_000_000,
  /** Длинная сторона фото после сжатия, px */
  maxSide: 2000,
};

/** Лист пустой — «с листа» не предлагаем, по умолчанию «ИИ подставит» */
export function defaultSource(result: ExtractResult): AnswerSource {
  return result.sheetAnswers > 0 ? 'sheet' : 'ai';
}

function optionIndex(options: string[], text: string): number {
  const t = text.trim().toLowerCase();
  return t ? options.findIndex((o) => o.trim().toLowerCase() === t) : -1;
}

function sourceAnswer(gap: Gap, info: ExtractGap | undefined, source: AnswerSource): Gap {
  if (!info) return gap;
  if (gap.kind === 'choice') {
    if (source !== 'sheet') return gap;
    const i = optionIndex(gap.options, info.sheet);
    return i >= 0 ? { ...gap, correct: i } : gap;
  }
  if (source === 'self') return { ...gap, answers: [] };
  if (source === 'sheet' && info.sheet && info.state !== 'illegible') {
    return { ...gap, answers: [info.sheet] };
  }
  return gap;
}

function decided(gap: Gap, d: Decision | undefined): Gap {
  if (!d) return gap;
  if (gap.kind === 'choice') {
    return 'correct' in d && d.correct >= 0 && d.correct < gap.options.length
      ? { ...gap, correct: d.correct }
      : gap;
  }
  if ('answer' in d) {
    const answers = d.answer
      .split('/')
      .map((s) => s.trim())
      .filter(Boolean);
    return { ...gap, answers };
  }
  return gap;
}

/** Итоговые упражнения: ответы из выбранного источника, поверх — решения учителя */
export function buildExercises(
  result: ExtractResult,
  source: AnswerSource,
  decisions: Record<string, Decision>
): Exercise[] {
  const info = new Map(result.gaps.map((g) => [g.gap, g]));
  return result.exercises.map((ex) => ({
    ...ex,
    items: ex.items.map((item) =>
      isOrderItem(item)
        ? item
        : {
            ...item,
            parts: item.parts.map((p) =>
              typeof p === 'string'
                ? p
                : decided(sourceAnswer(p, info.get(p.gap), source), decisions[p.gap])
            ),
          }
    ),
  }));
}

/**
 * Места для «Проверь». «Впишу сам» — список не нужен: учитель впишет всё в редакторе.
 * «С листа» — расхождение с ИИ спорно и там (на листе может быть ошибка ученика).
 */
export function reviewList(result: ExtractResult, source: AnswerSource): ExtractGap[] {
  if (source === 'self') return [];
  return result.gaps.filter((g) => g.reason !== null);
}

/** Сколько спорных мест ещё без решения */
export function openCount(
  result: ExtractResult,
  source: AnswerSource,
  decisions: Record<string, Decision>
): number {
  return reviewList(result, source).filter((g) => !decisions[g.gap]).length;
}

export function reasonText(g: ExtractGap): string {
  switch (g.reason) {
    case 'illegible':
      return 'Не разобрать почерк';
    case 'crossed':
      return g.sheet ? `Зачёркнуто, сверху: «${g.sheet}»` : 'Ответ зачёркнут';
    case 'differs':
      return g.ai ? `На листе «${g.sheet}», ИИ считает «${g.ai}»` : `На листе «${g.sheet}»`;
    case 'no_answer':
      return 'ИИ не нашёл верный ответ';
    case 'unsure':
      return `ИИ не уверен в «${g.ai}»`;
    default:
      return '';
  }
}

/** Текущий ответ пропуска в итоговых упражнениях — подпись «Сейчас: …» */
export function currentAnswer(exercises: Exercise[], gapId: string): string {
  for (const ex of exercises) {
    for (const item of ex.items) {
      for (const p of partsOf(item)) {
        if (typeof p === 'string' || p.gap !== gapId) continue;
        return p.kind === 'choice' ? (p.options[p.correct] ?? '') : p.answers.join(' / ');
      }
    }
  }
  return '';
}

/** Текст ошибки распознавания для учителя */
export function extractErrorText(serverError: string | undefined, status: number): string {
  if (serverError === 'daily_limit') {
    return 'На сегодня распознавания закончились. Завтра можно снова, а пока вставь текст.';
  }
  if (serverError === 'ai_busy') return 'ИИ сейчас перегружен. Попробуй через минуту.';
  if (serverError === 'ai_timeout' || status === 504) {
    return 'ИИ не успел прочитать лист. Попробуй ещё раз или отправь меньше страниц.';
  }
  if (serverError === 'too_large') return 'Фото слишком большие. Отправь меньше страниц.';
  if (serverError === 'file_type') return 'Подходят фото (JPG, PNG, HEIC) и PDF.';
  if (serverError === 'too_many_files') return `Не больше ${PHOTO_LIMITS.pages} страниц за раз.`;
  if (status === 0) return 'Нет связи. Проверь интернет.';
  return 'Не получилось распознать лист. Попробуй ещё раз.';
}
