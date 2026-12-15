/**
 * Модель теста с пропусками (plan/new/test_builder.md, Tests 2).
 * Чистый модуль без сети и базы: сервер (сохранение, выдача, проверка) и веб-редактор
 * пользуются одними правилами. Файл в папке с "_" — Vercel не публикует его как роут.
 *
 * Документ теста (worksheets.content, homework.worksheet_snapshot):
 *   { v: 1, lang: 'en' | 'de', variants: [ { id: 'A', exercises: [ {
 *       id, title, instruction, defaultKind: 'write' | 'choice',
 *       items: [ { id, hint?, parts: [ 'текст', gap, 'текст', … ] } ] } ] } ] }
 *
 * Пропуск «пишет сам»: { gap, kind: 'write', answers: ['hast'], rules?, accepted? }
 *   rules — только отличия от defaultRules(lang): { caseSensitive, umlaut, typoHalf }.
 * Пропуск «выбор»:     { gap, kind: 'choice', options: ['gelesen', 'gelest'], correct: 0,
 *                        shuffle?: true, accepted? }  — accepted у выбора: номера вариантов.
 * accepted — ответы, которые учитель «засчитал всем» после выдачи (Tests 6).
 *
 * Разметка текста (вставка и импорт из фото):
 *   # Название упражнения
 *   > Задание для ученика
 *   1. Du [hast] zwei Jahre Englisch [gelernt]. (lernen)
 *   [a/b] — пишет сам, несколько верных; {верный|неверный|…} — выбор, первый верный;
 *   (…) в самом конце строки — подсказка; номер в начале строки убирается.
 */

import { makeRng, shuffleWith } from '../_exam/rng.js';

export const LANGS = ['en', 'de'];

export const LIMITS = {
  variants: 5,
  exercises: 20,
  gaps: 300, // на один вариант
  minOptions: 2,
  maxOptions: 4,
  sentence: 500, // символов текста в предложении (без ответов)
  answer: 60,
  hint: 60,
  title: 120,
  instruction: 300,
};

/** Секунды на пропуск для совета по времени (T5 «Советуем N мин») */
export const SECONDS_PER_GAP = { write: 30, choice: 15 };

const VARIANT_IDS = ['A', 'B', 'C', 'D', 'E'];

/** Правила проверки «пишет сам» по умолчанию (решение 7 плана) */
export function defaultRules(lang) {
  return { caseSensitive: false, umlaut: lang === 'de', typoHalf: false };
}

/** Итоговые правила пропуска: умлауты есть только у немецкого, что бы ни лежало в rules */
export function gapRules(gap, lang) {
  const rules = { ...defaultRules(lang), ...(gap?.rules || {}) };
  if (lang !== 'de') rules.umlaut = false;
  return rules;
}

export function isGap(part) {
  return part !== null && typeof part === 'object' && typeof part.gap === 'string';
}

export function emptyContent(lang = 'de') {
  return { v: 1, lang, variants: [{ id: 'A', exercises: [] }] };
}

// ---------- id ----------

/**
 * Выдаёт новые id, которых ещё нет в документе: e7, i31, g64…
 * id пропуска — ключ ответа ученика, поэтому он уникален во всём документе (во всех вариантах).
 */
export function makeIdFactory(content) {
  const max = { e: 0, i: 0, g: 0 };
  const see = (id) => {
    const m = /^([eig])(\d+)$/.exec(String(id ?? ''));
    if (m) max[m[1]] = Math.max(max[m[1]], Number(m[2]));
  };
  for (const variant of content?.variants || []) {
    for (const ex of variant.exercises || []) {
      see(ex.id);
      for (const item of ex.items || []) {
        see(item.id);
        for (const part of item.parts || []) if (isGap(part)) see(part.gap);
      }
    }
  }
  return { next: (prefix) => `${prefix}${++max[prefix]}` };
}

// ---------- разметка → документ ----------

const NUMBER_RE = /^\s*\d{1,3}\s*[.)]\s+/;
const HINT_RE = /\s*\(([^()]*)\)\s*$/;

function lineError(line, code, message) {
  return { line, code, message: `Строка ${line}: ${message}` };
}

/**
 * Разбирает одну строку-предложение. Возвращает { parts, hint } или { error }.
 * ids — фабрика id для пропусков.
 */
function parseSentence(raw, lineNo, ids) {
  let text = raw.replace(NUMBER_RE, '');
  let hint;
  const hm = HINT_RE.exec(text);
  if (hm && text.slice(0, hm.index).trim()) {
    hint = hm[1].trim() || undefined;
    text = text.slice(0, hm.index);
  }
  text = text.trim();

  const parts = [];
  let buf = '';
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (ch === ']' || ch === '}') {
      return { error: lineError(lineNo, 'stray_close', `лишняя скобка «${ch}»`) };
    }
    if (ch !== '[' && ch !== '{') {
      buf += ch;
      i++;
      continue;
    }
    const close = ch === '[' ? ']' : '}';
    const end = text.indexOf(close, i + 1);
    if (end === -1) {
      return { error: lineError(lineNo, 'unclosed', `нет закрывающей скобки «${close}»`) };
    }
    const inner = text.slice(i + 1, end);
    if (/[[\]{}]/.test(inner)) {
      return { error: lineError(lineNo, 'nested', 'скобки пропуска вложены друг в друга') };
    }
    if (buf) parts.push(buf);
    buf = '';
    if (ch === '[') {
      const answers = inner
        .split('/')
        .map((s) => s.trim())
        .filter(Boolean);
      if (!answers.length) return { error: lineError(lineNo, 'empty_gap', 'пустой пропуск «[ ]»') };
      parts.push({ gap: ids.next('g'), kind: 'write', answers });
    } else {
      const options = inner
        .split('|')
        .map((s) => s.trim())
        .filter(Boolean);
      if (options.length < LIMITS.minOptions) {
        return { error: lineError(lineNo, 'few_options', 'у выбора меньше двух вариантов') };
      }
      parts.push({ gap: ids.next('g'), kind: 'choice', options, correct: 0, shuffle: true });
    }
    i = end + 1;
  }
  if (buf) parts.push(buf);
  if (!parts.some(isGap)) {
    return { error: lineError(lineNo, 'no_gap', 'в предложении нет пропуска') };
  }
  return { parts, hint };
}

/**
 * Текст в разметке → упражнения одного варианта.
 * @param text — разметка (см. шапку файла)
 * @param opts.ids — фабрика id (makeIdFactory документа, куда вставляем); по умолчанию с нуля
 * @returns { exercises, errors: [{ line, code, message }] } — строки с ошибкой пропускаются
 */
export function parseMarkup(text, opts = {}) {
  const ids = opts.ids || makeIdFactory(null);
  const exercises = [];
  const errors = [];
  let current = null;

  const startExercise = (title) => {
    current = {
      id: ids.next('e'),
      title: title || `Упражнение ${exercises.length + 1}`,
      instruction: '',
      defaultKind: 'write',
      items: [],
    };
    exercises.push(current);
  };

  String(text ?? '')
    .split(/\r?\n/)
    .forEach((rawLine, index) => {
      const lineNo = index + 1;
      const line = rawLine.trim();
      if (!line) return;
      if (line.startsWith('#')) {
        startExercise(line.replace(/^#+/, '').trim());
        return;
      }
      if (line.startsWith('>')) {
        if (!current) startExercise('');
        const instr = line.replace(/^>+/, '').trim();
        current.instruction = current.instruction ? `${current.instruction} ${instr}` : instr;
        return;
      }
      const res = parseSentence(line, lineNo, ids);
      if (res.error) {
        errors.push(res.error);
        return;
      }
      if (!current) startExercise('');
      const item = { id: ids.next('i'), parts: res.parts };
      if (res.hint) item.hint = res.hint;
      current.items.push(item);
    });

  for (const ex of exercises) {
    const gaps = ex.items.flatMap((it) => it.parts.filter(isGap));
    if (gaps.length && gaps.every((g) => g.kind === 'choice')) ex.defaultKind = 'choice';
  }
  return { exercises: exercises.filter((ex) => ex.items.length || ex.instruction), errors };
}

// ---------- документ → разметка ----------

function gapToMarkup(gap) {
  if (gap.kind === 'choice') {
    const opts = gap.options || [];
    const correct = opts[gap.correct];
    return `{${[correct, ...opts.filter((_, i) => i !== gap.correct)].join('|')}}`;
  }
  return `[${(gap.answers || []).join('/')}]`;
}

/**
 * Упражнения → разметка (для «Вставить текст» с уже набранным и для копирования).
 * Правила проверки и принятые ответы в разметку не попадают — только текст.
 */
export function toMarkup(exercises) {
  return (exercises || [])
    .map((ex) => {
      const lines = [`# ${ex.title}`];
      if (ex.instruction) lines.push(`> ${ex.instruction}`);
      for (const item of ex.items || []) {
        const body = item.parts.map((p) => (isGap(p) ? gapToMarkup(p) : p)).join('');
        lines.push(item.hint ? `${body} (${item.hint})` : body);
      }
      return lines.join('\n');
    })
    .join('\n\n');
}

// ---------- обход и подсчёт ----------

/**
 * Все пропуски варианта по порядку с номерами, как их видит ученик («Пропуск 6»).
 * @returns [{ gap, number, exercise, item }] — exercise/item с 1
 */
export function listGaps(variant) {
  const out = [];
  (variant?.exercises || []).forEach((ex, ei) => {
    (ex.items || []).forEach((item, ii) => {
      for (const part of item.parts || []) {
        if (isGap(part)) {
          out.push({ gap: part, number: out.length + 1, exercise: ei + 1, item: ii + 1 });
        }
      }
    });
  });
  return out;
}

/** Цифры варианта: упражнения, предложения, пропуски, сколько «пишет» и «выбор» */
export function stats(variant) {
  const gaps = listGaps(variant).map((g) => g.gap);
  const choice = gaps.filter((g) => g.kind === 'choice').length;
  return {
    exercises: (variant?.exercises || []).length,
    items: (variant?.exercises || []).reduce((n, ex) => n + (ex.items || []).length, 0),
    gaps: gaps.length,
    write: gaps.length - choice,
    choice,
    maxPoints: gaps.length,
  };
}

/** Совет по времени, минуты (не меньше 1) */
export function recommendedMinutes(variant) {
  const s = stats(variant);
  const sec = s.write * SECONDS_PER_GAP.write + s.choice * SECONDS_PER_GAP.choice;
  return Math.max(1, Math.ceil(sec / 60));
}

export function findVariant(content, variantId) {
  return (content?.variants || []).find((v) => v.id === variantId) || null;
}

/** Свободная буква для нового варианта (A → B → …) или null, если варианты кончились */
export function nextVariantId(content) {
  const used = new Set((content?.variants || []).map((v) => v.id));
  return VARIANT_IDS.find((id) => !used.has(id)) || null;
}

// ---------- проверка документа ----------

function sameText(a, b) {
  return String(a).trim().toLowerCase() === String(b).trim().toLowerCase();
}

/**
 * Проверка документа перед сохранением и выдачей.
 * @returns [{ code, message, where: { variant, exercise?, item?, gap? } }] — пусто, если всё хорошо.
 *   message уже по-русски и с адресом: «Вариант A, упражнение 2, предложение 5: …».
 */
export function validate(content) {
  const errors = [];
  const push = (code, where, text) => {
    const addr = [
      where.variant && `Вариант ${where.variant}`,
      where.exercise && `упражнение ${where.exercise}`,
      where.item && `предложение ${where.item}`,
    ]
      .filter(Boolean)
      .join(', ');
    errors.push({ code, where, message: addr ? `${addr}: ${text}` : text });
  };

  if (!content || typeof content !== 'object') {
    push('bad_content', {}, 'тест пустой или повреждён');
    return errors;
  }
  if (!LANGS.includes(content.lang)) push('bad_lang', {}, 'язык теста — английский или немецкий');

  const variants = Array.isArray(content.variants) ? content.variants : [];
  if (!variants.length) push('no_variants', {}, 'в тесте нет ни одного варианта');
  if (variants.length > LIMITS.variants) {
    push('too_many_variants', {}, `вариантов больше ${LIMITS.variants}`);
  }

  const seenVariant = new Set();
  const seenGap = new Set();
  for (const variant of variants) {
    const v = variant?.id;
    if (!VARIANT_IDS.includes(v) || seenVariant.has(v)) {
      push('bad_variant_id', { variant: v }, 'неверная или повторная буква варианта');
    }
    seenVariant.add(v);

    const exercises = Array.isArray(variant?.exercises) ? variant.exercises : [];
    if (!exercises.length) push('no_exercises', { variant: v }, 'нет ни одного упражнения');
    if (exercises.length > LIMITS.exercises) {
      push('too_many_exercises', { variant: v }, `упражнений больше ${LIMITS.exercises}`);
    }

    let gapCount = 0;
    exercises.forEach((ex, ei) => {
      const w = { variant: v, exercise: ei + 1 };
      if (!String(ex?.title ?? '').trim()) push('no_title', w, 'нет названия');
      if (String(ex?.title ?? '').length > LIMITS.title) {
        push('long_title', w, 'слишком длинное название');
      }
      if (String(ex?.instruction ?? '').length > LIMITS.instruction) {
        push('long_instruction', w, 'слишком длинное задание');
      }
      const items = Array.isArray(ex?.items) ? ex.items : [];
      if (!items.length) push('no_items', w, 'нет ни одного предложения');

      items.forEach((item, ii) => {
        const wi = { ...w, item: ii + 1 };
        const parts = Array.isArray(item?.parts) ? item.parts : [];
        if (parts.some((p) => typeof p !== 'string' && !isGap(p))) {
          push('bad_part', wi, 'повреждённая часть предложения');
          return;
        }
        const textLen = parts.filter((p) => typeof p === 'string').join('').length;
        if (textLen > LIMITS.sentence) push('long_sentence', wi, 'слишком длинное предложение');
        if (String(item?.hint ?? '').length > LIMITS.hint) {
          push('long_hint', wi, 'слишком длинная подсказка');
        }

        const gaps = parts.filter(isGap);
        if (!gaps.length) push('no_gap', wi, 'в предложении нет пропуска');
        for (const gap of gaps) {
          gapCount++;
          const wg = { ...wi, gap: gap.gap };
          if (seenGap.has(gap.gap)) push('dup_gap_id', wg, 'повторный номер пропуска');
          seenGap.add(gap.gap);

          if (gap.kind === 'write') {
            const answers = Array.isArray(gap.answers)
              ? gap.answers.map((a) => String(a).trim())
              : [];
            if (!answers.length || answers.some((a) => !a)) {
              push('no_answer', wg, 'у пропуска нет верного ответа');
            }
            if (answers.some((a) => a.length > LIMITS.answer)) {
              push('long_answer', wg, 'слишком длинный ответ');
            }
          } else if (gap.kind === 'choice') {
            const options = Array.isArray(gap.options)
              ? gap.options.map((o) => String(o).trim())
              : [];
            if (options.length < LIMITS.minOptions || options.length > LIMITS.maxOptions) {
              push(
                'options_count',
                wg,
                `у выбора должно быть от ${LIMITS.minOptions} до ${LIMITS.maxOptions} вариантов`
              );
            }
            if (options.some((o) => !o)) push('empty_option', wg, 'пустой вариант ответа');
            if (options.some((o) => o.length > LIMITS.answer)) {
              push('long_answer', wg, 'слишком длинный вариант');
            }
            if (options.some((o, i) => o && options.findIndex((x) => sameText(x, o)) !== i)) {
              push('dup_option', wg, 'варианты повторяются');
            }
            if (
              !Number.isInteger(gap.correct) ||
              gap.correct < 0 ||
              gap.correct >= options.length
            ) {
              push('no_correct', wg, 'не отмечен верный вариант');
            }
          } else {
            push('bad_kind', wg, 'неизвестный вид пропуска');
          }
        }
      });
    });
    if (gapCount > LIMITS.gaps) {
      push('too_many_gaps', { variant: v }, `пропусков больше ${LIMITS.gaps}`);
    }
  }
  return errors;
}

// ---------- что получает ученик ----------

/**
 * Вариант для телефона ученика — без ответов (Tests 14).
 * «Пишет» → { gap, kind: 'write' }; «выбор» → { gap, kind: 'choice', options: [{ i, text }] },
 * где i — исходный номер варианта (его ученик и присылает), порядок — свой у каждого ученика
 * (seed попытки + id пропуска), если shuffle не выключен. Верный вариант не отмечается.
 */
export function studentView(variant, seed) {
  return {
    id: variant.id,
    exercises: (variant.exercises || []).map((ex) => ({
      id: ex.id,
      title: ex.title,
      instruction: ex.instruction || '',
      items: (ex.items || []).map((item) => ({
        id: item.id,
        ...(item.hint ? { hint: item.hint } : {}),
        parts: item.parts.map((p) => {
          if (!isGap(p)) return p;
          if (p.kind !== 'choice') return { gap: p.gap, kind: 'write' };
          const options = p.options.map((text, i) => ({ i, text }));
          const shuffled =
            p.shuffle === false ? options : shuffleWith(makeRng(`${seed}:${p.gap}`), options);
          return { gap: p.gap, kind: 'choice', options: shuffled };
        }),
      })),
    })),
  };
}

// ---------- сводка, копия варианта, поиск пропуска (Tests 4) ----------

/** Сводка для списка тестов (worksheets.summary): цифры первого варианта + число вариантов */
export function summarize(content) {
  const variants = Array.isArray(content?.variants) ? content.variants : [];
  const first = variants[0] || { exercises: [] };
  return { lang: content?.lang ?? null, variants: variants.length, ...stats(first) };
}

/**
 * Новый вариант — копия варианта fromId с новыми id упражнений, предложений и пропусков
 * (id пропуска — ключ ответа, он уникален во всём документе). Исходный документ не меняется.
 * @returns { content, variantId } или null, если варианта нет или буквы кончились
 */
export function copyVariant(content, fromId) {
  const from = findVariant(content, fromId);
  const variantId = nextVariantId(content);
  if (!from || !variantId) {
    return null;
  }
  const ids = makeIdFactory(content);
  const copy = {
    id: variantId,
    exercises: (from.exercises || []).map((ex) => ({
      ...JSON.parse(JSON.stringify(ex)),
      id: ids.next('e'),
      items: (ex.items || []).map((item) => ({
        ...JSON.parse(JSON.stringify(item)),
        id: ids.next('i'),
        parts: (item.parts || []).map((p) => {
          if (!isGap(p)) {
            return p;
          }
          const { accepted, ...gap } = JSON.parse(JSON.stringify(p));
          return { ...gap, gap: ids.next('g') };
        }),
      })),
    })),
  };
  return { content: { ...content, variants: [...content.variants, copy] }, variantId };
}

/** Пропуск по id во всём документе: { variant, gap } или null */
export function findGap(content, gapId) {
  for (const variant of content?.variants || []) {
    for (const { gap } of listGaps(variant)) {
      if (gap.gap === gapId) {
        return { variant, gap };
      }
    }
  }
  return null;
}
