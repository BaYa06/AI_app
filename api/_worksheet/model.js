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
 * Банк слов (Tests 29, решения 18–25): у упражнения mode: 'bank', bank: { distractors: [...] }
 *   (0–6 лишних слов). Пропуски «пишет» внутри заполняются нажатием плиток: в банк идёт основная
 *   форма answers[0] каждого пропуска (повторы — отдельными плитками) и лишние слова. Пропуски
 *   «выбор» в упражнении-банке остаются выбором. Проверка — как «пишет», но без полбалла за
 *   опечатку: соседняя плитка (habt вместо hat) — ошибка, а не опечатка.
 *
 * «Собери предложение» (Tests 30, решение 20): у упражнения mode: 'order' (+ hideTranslation?,
 *   strict?), его предложения — без parts:
 *   { id, kind: 'order', prompt: 'Вчера я позвонил друзьям.', words: ['Gestern', 'habe', …],
 *     acceptOrders?: [[…]], distractors?: ['habt'], comment?, accepted?: [[…]] }
 *   words — верный порядок (слово = плитка, знаки препинания — часть слова; большая буква — нет:
 *   «Heute» и «heute» — одна плитка, Tests 37.1, см. tileKey);
 *   acceptOrders — другие верные порядки тех же слов; distractors — 0–4 лишних плитки;
 *   accepted — порядки, которые учитель «засчитал всем» после выдачи. Ответ ученика по id
 *   предложения: { w: ['Gestern', …], done: true } (done: false — черновик «Собираешь…»).
 *
 * Разметка текста (вставка и импорт из фото):
 *   # Название упражнения
 *   > Задание для ученика
 *   1. Du [hast] zwei Jahre Englisch [gelernt]. (lernen)
 *   [a/b] — пишет сам, несколько верных; {верный|неверный|…} — выбор, первый верный;
 *   (…) в самом конце строки — подсказка; номер в начале строки убирается.
 *   + habt / gehören — лишние слова: упражнение становится банком слов (Tests 32);
 *   Вчера я позвонил друзьям. = Gestern habe ich Freunde angerufen. | Ich habe gestern Freunde
 *     angerufen. + habt / hast — «Собери предложение»: перевод = верный порядок | другой верный
 *     порядок … + лишние плитки; без перевода — строка начинается с «=». Другие порядки и лишние
 *     можно писать и следующими строками (Tests 37.1): «… | Ich habe gestern …», «… + habt / hast»
 *     («...» или просто «| …» — тоже). В одном упражнении либо пропуски, либо сборка.
 *     Комментарий, «всё или ничего» и «скрыть перевод» — только в редакторе.
 *   Anna wohnt in Berlin. = T — «True / False» (Tests 42): утверждение, после последнего « = »
 *     одна буква: T или R — верно, F — неверно, ? — нет в тексте (включает третий вариант).
 *
 * «True / False» (Tests 42): у упражнения mode: 'tf' (+ notGiven?: true — третий вариант).
 *   Утверждение — обычное предложение [текст, пропуск-выбор]: options — подписи языка теста
 *   (TF_LABELS: True / False / Not given; Richtig / Falsch / Steht nicht im Text), порядок всегда
 *   этот (shuffle: false), correct — номер верного. Проверка, итоги, Excel — как у выбора.
 *   Язык теста после создания не меняется (worksheet-save), поэтому подписи хранятся в документе.
 */

/*
 * Диалог (Tests 47, этап 11):
 *   Строка без пропуска — { id, parts: ['текст'], context: true }: не нумеруется, баллов не даёт,
 *   в итогах не видна. Разрешена в любом упражнении, кроме «Собери»; хотя бы один вопрос в
 *   упражнении должен остаться.
 *   Вид «Диалог» — exercise.layout: 'dialog' (только оформление, способ ответа любой): у реплики
 *   speaker — имя говорящего (без «:»), необязательный translation — перевод реплики;
 *   exercise.showTranslation: true — перевод виден ученику (по умолчанию нет).
 *   Разметка: «Kellner: Guten Abend!» — реплика; включается сама, если строки «Имя: …» — больше
 *   половины, и хотя бы два говорящих встречаются по 2 раза. Строка целиком «*…*» или «(…)» сразу
 *   после реплики — её перевод; «*(später)*» — ремарка (строка без имени). «**» убираются.
 *   Банк: ответ пропуска и лишняя фраза — до LIMITS.bankAnswer (150) знаков, «пишет» — до 60.
 *   Старое приложение (v < 3) получает имя в тексте реплики и перевод подсказкой (studentView).
 */

/*
 * Сопоставление (Tests 53, этап 12): упражнение-банк (mode: 'bank') с layout: 'match' — только
 *   оформление. Пара = предложение [левая часть, пропуск «пишет» в конце]: ответ — плитка банка,
 *   проверка как у банка (1 балл за пару, без полбалла). 3–12 пар, лишние — «+ …».
 *   Разметка: «der Hund -> собака» (или «→»): ровно одна стрелка, без «[» и «{». Две колонки из
 *   Excel / Word: если в каждой строке блока (до следующего «#») ровно одна табуляция — это пары.
 *   Старое приложение (v < 3) видит обычный банк «der Hund [ ]».
 */

/*
 * Аудио задания (Tests 58, этап 13): у упражнения необязательное
 *   audio: { key: 's/<uuid>.mp3|m4a', durationSec, plays: 1 | 2 | null, script?, showScript?,
 *            liveOnly? }
 *   plays — сколько раз можно слушать (null — без ограничений); script — текст аудио (ученик видит
 *   только в разборе и только при showScript); liveOnly — «На уроке включаю сам» (только выдача
 *   «На уроке»). Ученику до сдачи script не отдаём.
 *
 * Уровни приложения (общее правило 1): 1 — пропуски, 2 — банк и «Собери», 3 — диалог и
 *   сопоставление (без блокировки: старым отдаём упрощённый вид), 4 — аудио, 5 — картинки.
 *   requiredLevel — какой нужен тесту; приложение шлёт свой уровень (v, worksheets).
 */

/*
 * Картинки в вопросах (Tests 66, этап 14): у предложения (не «Собери», не строки без пропуска)
 *   необязательное image: { key: 'p/<uuid>.jpg', alt? } — ключ как у фото карточек; alt —
 *   «описание для незрячих» (без ответа). У упражнения imageLayout: 'above' (картинка над вопросом)
 *   или 'tiles' (плитки 2 в ряд: картинка обязательна у каждого вопроса, текст может быть пустым).
 *   Не больше LIMITS.images разных картинок на тест. Копия варианта и дубликат ссылаются на те же
 *   файлы. Старое приложение (v < 5) такой тест не открывает (426).
 */

/*
 * Текст для чтения (Tests 73, этап 15): у упражнения необязательное text: { title?, body } —
 *   материал задания, как аудио; вопросы под ним любые. body — строки через «\n» (пустая строка —
 *   между абзацами), ≤ LIMITS.text знаков. Не секрет: ученик видит его сразу. Аудио и текст в одном
 *   упражнении нельзя (audio_and_text). Разметка: строки «>> …», «>> # Заголовок». Уровень 6.
 */

import { makeRng, shuffleWith } from '../_exam/rng.js';
import { isAudioKey, isPhotoKey } from '../_photoKey.js';

export const LANGS = ['en', 'de'];

export const LIMITS = {
  variants: 5,
  exercises: 20,
  gaps: 300, // на один вариант
  minOptions: 2,
  maxOptions: 5, // решение 24 (было 4)
  bankDistractors: 6, // лишних слов в банке упражнения (Tests 29)
  orderWords: 15, // слов в предложении «Собери предложение» (Tests 30)
  orderDistractors: 4,
  orderOrders: 5, // допустимых порядков, кроме основного
  prompt: 200, // перевод предложения
  comment: 300,
  sentence: 500, // символов текста в предложении (без ответов)
  answer: 60,
  bankAnswer: 150, // ответ-фраза и лишняя фраза в банке (Tests 47)
  audioSec: 600, // длительность аудио задания (Tests 58)
  audioScript: 3000, // текст аудио
  text: 3000, // текст для чтения (Tests 73)
  textTitle: 100,
  images: 30, // разных картинок на тест (Tests 66)
  imageAlt: 150, // описание картинки для незрячих
  matchMin: 3, // пар в сопоставлении (Tests 53)
  matchMax: 12,
  speaker: 24, // имя говорящего в диалоге
  translation: 200, // перевод реплики
  hint: 60,
  title: 120,
  instruction: 300,
};

/** Секунды на пропуск для совета по времени (T5 «Советуем N мин»); банк — нажатие, как выбор */
export const SECONDS_PER_GAP = { write: 30, choice: 15, bank: 15, order: 45 };

/** Знаков текста для чтения в минуту — для совета по времени (Tests 73): медленно, не родной язык */
export const TEXT_CHARS_PER_MIN = 600;

/** Подписи вариантов «True / False» по языку теста (Tests 42) */
export const TF_LABELS = {
  en: ['True', 'False', 'Not given'],
  de: ['Richtig', 'Falsch', 'Steht nicht im Text'],
};

/** Варианты утверждения: 2 или 3 подписи языка теста */
export function tfOptions(lang, notGiven) {
  const labels = TF_LABELS[lang] || TF_LABELS.en;
  return labels.slice(0, notGiven ? 3 : 2);
}

/** Упражнение «True / False» (Tests 42) */
export function isTf(exercise) {
  return exercise?.mode === 'tf';
}

/** Упражнение «Собери предложение» (Tests 30) */
/** Строка без пропуска (Tests 47): текст для понимания, не вопрос */
export function isContext(item) {
  return !!item?.context;
}

/** Уровень приложения ученика, который умеет диалог: имя, перевод, строки без пропуска */
export const DIALOG_APP_LEVEL = 3;

export function isOrder(exercise) {
  return exercise?.mode === 'order';
}

/** Предложение «Собери предложение» (Tests 30) */
export function isOrderItem(item) {
  return item?.kind === 'order';
}

/** Плитки предложения-сборки в исходном порядке: слова верного порядка, потом лишние */
export function orderTiles(item) {
  return [...(item?.words || []), ...(item?.distractors || [])].map((w) => String(w));
}

/**
 * Предложения-сборки варианта по порядку: [{ item, number, exercise, index }] — number сквозной
 * («Предложение 3»), exercise и index (номер в упражнении) с 1.
 */
export function listOrderItems(variant) {
  const out = [];
  (variant?.exercises || []).forEach((ex, ei) => {
    if (!isOrder(ex)) return;
    (ex.items || []).forEach((item, ii) => {
      if (isOrderItem(item)) {
        out.push({ item, number: out.length + 1, exercise: ei + 1, index: ii + 1, ex });
      }
    });
  });
  return out;
}

/**
 * Единицы проверки варианта (Tests 31) в порядке документа: пропуск или предложение-сборка.
 * Номера сквозные по обоим видам. { id, kind: 'write'|'choice'|'order', number, exercise, item,
 * gap? (пропуск), bank? (пропуск в банке), order? (предложение), ex }
 */
export function listUnits(variant) {
  const out = [];
  (variant?.exercises || []).forEach((ex, ei) => {
    (ex.items || []).forEach((item, ii) => {
      const at = { exercise: ei + 1, item: ii + 1, ex };
      if (isOrderItem(item)) {
        if (isOrder(ex)) {
          out.push({ id: item.id, kind: 'order', number: out.length + 1, order: item, ...at });
        }
        return;
      }
      for (const part of item.parts || []) {
        if (isGap(part)) {
          const bank = isBank(ex) && part.kind === 'write';
          out.push({
            id: part.gap,
            kind: part.kind,
            number: out.length + 1,
            gap: part,
            bank,
            ...at,
          });
        }
      }
    });
  });
  return out;
}

/** Уровни приложения (см. шапку): какой номер у какой возможности */
export const APP_LEVELS = { base: 1, bank: 2, dialog: 3, audio: 4, image: 5, text: 6 };

/**
 * Какой уровень приложения нужен тесту (общее правило 1): текст для чтения — 6, картинки — 5,
 * аудио — 4, банк или «Собери» — 2, иначе 1. Диалог и сопоставление уровень не поднимают: старому —
 * упрощённый вид.
 */
export function requiredLevel(content) {
  let level = APP_LEVELS.base;
  for (const v of content?.variants || []) {
    for (const ex of v.exercises || []) {
      if (ex.text) return APP_LEVELS.text;
      if (ex.imageLayout || (ex.items || []).some((it) => it?.image)) {
        level = Math.max(level, APP_LEVELS.image);
      }
      if (ex.audio) level = Math.max(level, APP_LEVELS.audio);
      if (ex.mode === 'bank' || ex.mode === 'order') level = Math.max(level, APP_LEVELS.bank);
    }
  }
  return level;
}

/** Ключи картинок документа без повторов (Tests 66): лимит, уборщик, загрузка до таймера */
export function imageKeys(content) {
  const keys = new Set();
  for (const v of content?.variants || []) {
    for (const ex of v.exercises || []) {
      for (const it of ex.items || []) if (it?.image?.key) keys.add(it.image.key);
    }
  }
  return [...keys];
}

/** Тесту нужно приложение новее первого (Tests 31): банк, сборка или аудио */
export function needsNewApp(content) {
  return requiredLevel(content) > APP_LEVELS.base;
}

/** Ключи аудио документа (Tests 59): для уборщика и списка файлов варианта */
export function audioKeys(content) {
  const keys = [];
  for (const v of content?.variants || []) {
    for (const ex of v.exercises || []) if (ex.audio?.key) keys.push(ex.audio.key);
  }
  return keys;
}

/** Упражнение «банк слов» (Tests 29) */
export function isBank(exercise) {
  return exercise?.mode === 'bank';
}

/**
 * Слова банка упражнения в исходном порядке: основная форма каждого пропуска «пишет» (повторы —
 * отдельными словами), потом лишние. Пустые ответы пропускаются.
 */
export function bankWords(exercise) {
  const words = [];
  for (const item of exercise?.items || []) {
    for (const part of item.parts || []) {
      if (isGap(part) && part.kind === 'write') {
        const word = String(part.answers?.[0] ?? '').trim();
        if (word) words.push(word);
      }
    }
  }
  for (const d of exercise?.bank?.distractors || []) {
    const word = String(d ?? '').trim();
    if (word) words.push(word);
  }
  return words;
}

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

const MIXED = (line) =>
  lineError(line, 'mixed', 'в одном упражнении — либо пропуски, либо «Собери»; начни новое с «#»');
const MIXED_MATCH = (line) =>
  lineError(line, 'mixed_match', 'пары «… -> …» — отдельным упражнением; начни новое с «#»');
const MIXED_TF = (line) =>
  lineError(line, 'mixed_tf', 'утверждения «= T / F» — отдельным упражнением; начни новое с «#»');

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
  // Строка без пропуска (Tests 47) — решает parseMarkup: в «Собери» это ошибка
  return { parts, hint, context: !parts.some(isGap) };
}

/** «habt / gehören» → ['habt', 'gehören'] */
function splitSlash(text) {
  return String(text)
    .split('/')
    .map((w) => w.trim())
    .filter(Boolean);
}

const splitWords = (text) => String(text).trim().split(/\s+/).filter(Boolean);

/**
 * Плитка сборки для сравнения (Tests 37.1): без учёта большой буквы. В немецком при перестановке
 * меняется заглавная первого слова («Heute kann ich…» → «Ich kann heute…»), а плитка одна.
 */
export const tileKey = (word) => String(word ?? '').toLowerCase();

/** Отделить «+ лишние / слова» в конце: → { rest, distractors } */
function splitDistractors(text) {
  const plus = text.search(/(^|\s)\+(\s|$)/);
  if (plus === -1) return { rest: text, distractors: [] };
  return {
    rest: text.slice(0, plus),
    distractors: splitSlash(text.slice(plus).trim().slice(1)),
  };
}

/**
 * Строка-продолжение предложения «Собери» (Tests 37.1): «… | другой порядок», «… + лишнее»
 * (или «...», или просто «| …»). → { orders, distractors } или null — это не продолжение.
 */
function parseContinuation(line) {
  const m = line.match(/^(?:…|\.{3})\s*(.*)$/);
  const body = m ? m[1] : line.startsWith('|') ? line : null;
  if (body === null || !/^[|+]/.test(body)) return null;
  const { rest, distractors } = splitDistractors(body);
  const orders = rest
    .split('|')
    .map(splitWords)
    .filter((o) => o.length);
  return { orders, distractors };
}

/** Буква ответа «True / False» → номер варианта */
const TF_LETTER = { t: 0, r: 0, f: 1, '?': 2 };
const TF_RE = /^(.*\S)\s*=\s*([TtRrFf?])\s*$/;

/**
 * Строка «утверждение = T / F / R / ?» (Tests 42) → { text, correct } или null. Делим по последнему
 * «=» («2 + 2 = 4 = T»); строка со скобками пропусков или «->» — не утверждение.
 */
function parseTfLine(raw) {
  const text = raw.replace(NUMBER_RE, '');
  if (/[[\]{}]/.test(text) || /->|→/.test(text)) return null;
  const m = TF_RE.exec(text);
  if (!m) return null;
  const statement = m[1].trim();
  if (!statement || statement.endsWith('=')) return null;
  return { text: statement, correct: TF_LETTER[m[2].toLowerCase()] };
}

/** Строка «Собери»: нет скобок пропусков, есть «=» */
function isOrderLine(line) {
  return !/[[\]{}]/.test(line) && line.replace(NUMBER_RE, '').includes('=');
}

/**
 * «перевод = слова | другой порядок + лишнее / лишнее» → предложение-сборка или { error }.
 * Проверки слов и порядков — в validate (там же тексты ошибок для редактора).
 */
function parseOrderLine(raw, lineNo, ids) {
  const text = raw.replace(NUMBER_RE, '');
  const eq = text.indexOf('=');
  const prompt = text.slice(0, eq).trim();
  const { rest, distractors } = splitDistractors(text.slice(eq + 1));
  const [main, ...alts] = rest.split('|').map(splitWords);
  if (!main || main.length < 2) {
    return { error: lineError(lineNo, 'few_words', 'в предложении для сборки меньше двух слов') };
  }
  const item = { id: ids.next('i'), kind: 'order', prompt, words: main };
  const acceptOrders = alts.filter((a) => a.length);
  if (acceptOrders.length) item.acceptOrders = acceptOrders;
  if (distractors.length) item.distractors = distractors;
  return { item };
}

/** Сопоставление (Tests 53): «der Hund -> собака» → { left, right } или null */
function parsePairLine(raw) {
  const text = raw.replace(NUMBER_RE, '');
  if (/[[\]{}]/.test(text)) return null;
  const arrows = text.match(/->|→/g);
  if (!arrows || arrows.length !== 1) return null;
  const [l, r] = text.split(/->|→/);
  const left = l.trim();
  const right = r.trim();
  return left && right ? { left, right } : null;
}

/**
 * Две колонки из Excel / Word (Tests 53): в блоке (до следующего «#») каждая строка с текстом —
 * ровно одна табуляция → «левая -> правая». Иначе табуляции — просто пробелы.
 */
function tabsToPairs(text) {
  const lines = String(text ?? '').split(/\r?\n/);
  const isBody = (l) => l.trim() && !/^\s*[#>+]/.test(l);
  let start = 0;
  const flush = (end) => {
    const body = lines.slice(start, end).filter(isBody);
    const pairs = body.length && body.every((l) => (l.match(/\t/g) || []).length === 1);
    for (let i = start; i < end; i++) {
      if (!isBody(lines[i])) continue;
      const parts = lines[i].split('\t');
      lines[i] =
        pairs && parts[0].trim() && parts[1].trim()
          ? `${parts[0].trim()} -> ${parts[1].trim()}`
          : lines[i].replace(/\t/g, ' ');
    }
  };
  lines.forEach((l, i) => {
    if (/^\s*#/.test(l)) {
      flush(i);
      start = i + 1;
    }
  });
  flush(lines.length);
  return lines.join('\n');
}

/** «Kellner: …» — имя с большой буквы, до 24 знаков, без цифр и скобок */
const SPEAKER_RE = /^(\p{Lu}[\p{L}\p{M}'’.\- ]{0,23}?)\s*:\s+(?=\S|$)/u;
const ITALIC_RE = /^\*([^*](?:.*[^*])?)\*$/;
const PAREN_RE = /^\(([^()]+)\)$/;

/** «Kellner: Guten Abend» → { name: 'Kellner', rest: 'Guten Abend' } или null (Tests 48) */
export function splitSpeaker(text) {
  const m = SPEAKER_RE.exec(String(text ?? ''));
  if (!m || m[1].trim().length > LIMITS.speaker) return null;
  return { name: m[1].trim(), rest: String(text).slice(m[0].length) };
}

/** Имя говорящего в начале строки или null */
function speakerOf(item) {
  const first = item.parts?.[0];
  if (typeof first !== 'string') return null;
  const m = SPEAKER_RE.exec(first);
  return m && m[1].trim().length <= LIMITS.speaker ? { name: m[1].trim(), cut: m[0].length } : null;
}

/**
 * Строка целиком «*…*» или «(…)» (Tests 47): кандидат в перевод реплики над ней. Вернёт
 * { tr, text } (text — строка без пропуска, если перевода не выйдет) или { remark } для
 * «*(später)*», или null.
 */
function translationLine(line) {
  const it = ITALIC_RE.exec(line);
  if (it) {
    const inner = it[1].trim();
    return PAREN_RE.test(inner) ? { remark: inner } : { tr: inner, text: inner };
  }
  const pa = PAREN_RE.exec(line);
  return pa ? { tr: pa[1].trim(), text: line } : null;
}

/**
 * Диалог (Tests 47): строки «Имя: …» — больше половины, и хотя бы два говорящих — по 2 раза и
 * больше. Тогда имя уходит в speaker, «*перевод*» под репликой — в translation. Иначе кандидаты
 * в перевод остаются строками без пропуска.
 */
function finishDialog(ex, force) {
  if (ex.layout === 'match') return;
  const lines = ex.items.filter((it) => !it._tr && !it._remark);
  const names = lines.map(speakerOf);
  const count = new Map();
  for (const n of names) if (n) count.set(n.name, (count.get(n.name) || 0) + 1);
  const often = [...count].filter(([, c]) => c >= 2).map(([name]) => name);
  const spoken = names.filter((n) => n && often.includes(n.name)).length;
  const dialog =
    !isOrder(ex) && !isTf(ex) && (force || (often.length >= 2 && spoken * 2 > lines.length));
  const out = [];
  for (const it of ex.items) {
    if (it._tr !== undefined) {
      const prev = out[out.length - 1];
      if (dialog && prev && prev.speaker && !prev.translation) {
        prev.translation = it._tr;
        continue;
      }
    }
    if (dialog && !it._tr && !it._remark) {
      const sp = speakerOf(it);
      if (sp) {
        it.speaker = sp.name;
        const rest = it.parts[0].slice(sp.cut);
        if (rest) it.parts[0] = rest;
        else it.parts.shift();
      }
    }
    out.push(it);
  }
  ex.items = out;
  if (dialog) ex.layout = 'dialog';
}

/**
 * Текст в разметке → упражнения одного варианта.
 * @param text — разметка (см. шапку файла)
 * @param opts.ids — фабрика id (makeIdFactory документа, куда вставляем); по умолчанию с нуля
 * @param opts.dialog — строки «Имя: …» — реплики без проверки «больше половины» (редактор диалога)
 * @param opts.keepContext — строки без пропуска не считать ошибкой, даже если вопросов нет
 * @returns { exercises, errors: [{ line, code, message }] } — строки с ошибкой пропускаются
 */
export function parseMarkup(text, opts = {}) {
  const ids = opts.ids || makeIdFactory(null);
  // Подписи «True / False» — по языку теста (Tests 42); без языка — английские
  const lang = LANGS.includes(opts.lang) ? opts.lang : 'en';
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

  const NO_GAP = (lineNo) => lineError(lineNo, 'no_gap', 'в предложении нет пропуска');

  tabsToPairs(text)
    .split(/\r?\n/)
    .forEach((rawLine, index) => {
      const lineNo = index + 1;
      // «**жирный**» из ChatGPT — просто текст (Tests 47)
      const line = rawLine.replace(/\*\*/g, '').trim();
      if (!line) return;
      if (line.startsWith('#')) {
        startExercise(line.replace(/^#+/, '').trim());
        return;
      }
      // Текст для чтения (Tests 73): «>> строка», «>> # Заголовок», пустая «>>» — между абзацами
      if (line.startsWith('>>')) {
        if (!current) startExercise('');
        const body = rawLine
          .trim()
          .replace(/^>>\s?/, '')
          .trimEnd();
        const reading = current.text || { body: '' };
        const head = /^#\s*(.*)$/.exec(body.trim());
        if (head && !reading.body && !reading.title) {
          reading.title = head[1].trim();
        } else {
          reading.body = reading.body ? `${reading.body}\n${body.trim()}` : body.trim();
        }
        current.text = reading;
        return;
      }
      if (line.startsWith('>')) {
        if (!current) startExercise('');
        const instr = line.replace(/^>+/, '').trim();
        current.instruction = current.instruction ? `${current.instruction} ${instr}` : instr;
        return;
      }
      const cont = parseContinuation(line);
      if (cont) {
        const last = current?.items[current.items.length - 1];
        if (!isOrderItem(last)) {
          errors.push(
            lineError(
              lineNo,
              'no_order_above',
              'строка «…» дополняет предложение для сборки — над ней его нет'
            )
          );
          return;
        }
        if (cont.orders.length) last.acceptOrders = [...(last.acceptOrders || []), ...cont.orders];
        if (cont.distractors.length) {
          last.distractors = [...(last.distractors || []), ...cont.distractors];
        }
        return;
      }
      if (line.startsWith('+')) {
        if (!current) startExercise('');
        if (isOrder(current)) {
          errors.push(
            lineError(lineNo, 'bank_in_order', 'у «Собери» лишние слова — в строке после «+»')
          );
          return;
        }
        current.mode = 'bank';
        current.bank = { distractors: splitSlash(line.slice(1)) };
        return;
      }
      const pair = parsePairLine(line);
      if (pair) {
        const other = current?.items.length && current.layout !== 'match';
        if (other || isOrder(current) || isTf(current)) {
          errors.push(MIXED_MATCH(lineNo));
          return;
        }
        if (!current) startExercise('');
        current.mode = 'bank';
        current.bank = current.bank || { distractors: [] };
        current.layout = 'match';
        current.items.push({
          id: ids.next('i'),
          parts: [`${pair.left} `, { gap: ids.next('g'), kind: 'write', answers: [pair.right] }],
        });
        return;
      }
      if (current?.layout === 'match') {
        errors.push(MIXED_MATCH(lineNo));
        return;
      }
      const tr = translationLine(line);
      if (tr) {
        if (isOrder(current)) {
          errors.push(NO_GAP(lineNo));
          return;
        }
        if (!current) startExercise('');
        current.items.push({
          id: ids.next('i'),
          parts: [tr.remark ?? tr.text],
          context: true,
          _line: lineNo,
          ...(tr.remark ? { _remark: true } : { _tr: tr.tr }),
        });
        return;
      }
      const tf = parseTfLine(line);
      if (tf) {
        const questions = current?.items.some((it) => !isContext(it));
        if ((questions && !isTf(current)) || isBank(current) || isOrder(current)) {
          errors.push(MIXED_TF(lineNo));
          return;
        }
        if (!current) startExercise('');
        current.mode = 'tf';
        current.defaultKind = 'choice';
        if (tf.correct === 2) current.notGiven = true;
        current.items.push({
          id: ids.next('i'),
          parts: [
            `${tf.text} `,
            {
              gap: ids.next('g'),
              kind: 'choice',
              options: [],
              correct: tf.correct,
              shuffle: false,
            },
          ],
        });
        return;
      }
      if (isOrderLine(line)) {
        if (isTf(current)) {
          errors.push(MIXED_TF(lineNo));
          return;
        }
        if (current?.items.some((it) => !isOrderItem(it)) || isBank(current)) {
          errors.push(MIXED(lineNo));
          return;
        }
        const res = parseOrderLine(line, lineNo, ids);
        if (res.error) {
          errors.push(res.error);
          return;
        }
        if (!current) startExercise('');
        current.mode = 'order';
        current.items.push(res.item);
        return;
      }
      const res = parseSentence(line, lineNo, ids);
      if (res.error) {
        errors.push(res.error);
        return;
      }
      if (isOrder(current)) {
        errors.push(res.context ? NO_GAP(lineNo) : MIXED(lineNo));
        return;
      }
      if (isTf(current) && !res.context) {
        errors.push(MIXED_TF(lineNo));
        return;
      }
      if (!current) startExercise('');
      const item = { id: ids.next('i'), parts: res.parts };
      if (res.hint) item.hint = res.hint;
      if (res.context) {
        item.context = true;
        item._line = lineNo;
      }
      current.items.push(item);
    });

  for (const ex of exercises) {
    finishDialog(ex, !!opts.dialog);
    // Упражнение из одних строк без пропуска — не упражнение: строки — ошибки, как раньше.
    // Редактор (opts.keepContext) добавляет строку в готовое упражнение — там это нормально
    if (!opts.keepContext && ex.items.length && ex.items.every(isContext)) {
      for (const it of ex.items) errors.push(NO_GAP(it._line));
      ex.items = [];
    }
    for (const it of ex.items) {
      delete it._line;
      delete it._tr;
      delete it._remark;
    }
    // Подписи вариантов «True / False» — когда известно, есть ли «?» хоть в одной строке
    if (isTf(ex)) {
      const options = tfOptions(lang, ex.notGiven);
      for (const it of ex.items) {
        for (const p of it.parts) if (isGap(p)) p.options = [...options];
      }
    }
    // Все строки «Собери» без перевода («= …») — значит, перевод не показываем
    if (isOrder(ex) && ex.items.length && ex.items.every((it) => !it.prompt)) {
      ex.hideTranslation = true;
    }
    const gaps = ex.items.flatMap((it) => (it.parts || []).filter(isGap));
    if (gaps.length && gaps.every((g) => g.kind === 'choice')) ex.defaultKind = 'choice';
  }
  errors.sort((a, b) => a.line - b.line);
  for (const ex of exercises) {
    if (ex.text) {
      ex.text.body = ex.text.body.trim();
      if (!ex.text.title) delete ex.text.title;
    }
  }
  return {
    exercises: exercises.filter((ex) => ex.items.length || ex.instruction || ex.text),
    errors,
  };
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

/** Утверждение строкой разметки: «текст = T / F / ?» (немецкий — R вместо T) */
export function tfToMarkup(item) {
  const gap = (item.parts || []).find(isGap);
  const text = (item.parts || [])
    .filter((p) => typeof p === 'string')
    .join('')
    .trim();
  const first = gap?.options?.[0] === TF_LABELS.de[0] ? 'R' : 'T';
  const letter = [first, 'F', '?'][gap?.correct] ?? first;
  return `${text} = ${letter}`;
}

/** Пара сопоставления строкой: «der Hund -> собака» (основной ответ) */
export function pairToMarkup(item) {
  const gap = (item.parts || []).find(isGap);
  const left = (item.parts || [])
    .filter((p) => typeof p === 'string')
    .join('')
    .trim();
  return `${left} -> ${gap?.answers?.[0] ?? ''}`;
}

/** Предложение-сборка строкой разметки: «перевод = слова | порядок + лишнее / лишнее» */
export function orderToMarkup(item) {
  const head = item.prompt ? `${item.prompt} = ` : '= ';
  const orders = [item.words, ...(item.acceptOrders || [])].map((o) => (o || []).join(' '));
  const extra = item.distractors?.length ? ` + ${item.distractors.join(' / ')}` : '';
  return `${head}${orders.join(' | ')}${extra}`;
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
      if (ex.text) lines.push(...textToMarkup(ex.text));
      if (isBank(ex)) lines.push(`+ ${(ex.bank?.distractors || []).join(' / ')}`.trimEnd());
      for (const item of ex.items || []) {
        if (isOrderItem(item)) {
          lines.push(orderToMarkup(item));
          continue;
        }
        if (isTf(ex)) {
          lines.push(tfToMarkup(item));
          continue;
        }
        if (ex.layout === 'match') {
          lines.push(pairToMarkup(item));
          continue;
        }
        const body = item.parts.map((p) => (isGap(p) ? gapToMarkup(p) : p)).join('');
        const line = item.hint ? `${body} (${item.hint})` : body;
        // Диалог (Tests 47): «Имя: реплика», перевод — строкой «*…*», ремарка «(…)» — «*(…)*»
        if (item.speaker) lines.push(`${item.speaker}: ${line}`);
        else if (ex.layout === 'dialog' && isContext(item) && PAREN_RE.test(line.trim())) {
          lines.push(`*${line.trim()}*`);
        } else lines.push(line);
        if (item.translation) lines.push(`*${item.translation}*`);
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
          out.push({
            gap: part,
            number: out.length + 1,
            exercise: ei + 1,
            item: ii + 1,
            // «Пишет» в упражнении-банке: ученик ставит плитку, а не печатает (Tests 29)
            bank: isBank(ex) && part.kind === 'write',
          });
        }
      }
    });
  });
  return out;
}

/**
 * Цифры варианта: упражнения, предложения, пропуски, сколько «пишет» и «выбор».
 * bank — сколько из «пишет» заполняются плитками банка (Tests 29); write их включает.
 */
export function stats(variant) {
  const all = listGaps(variant);
  const choice = all.filter((g) => g.gap.kind === 'choice').length;
  const bank = all.filter((g) => g.bank).length;
  const order = listOrderItems(variant).length;
  return {
    exercises: (variant?.exercises || []).length,
    items: (variant?.exercises || []).reduce((n, ex) => n + (ex.items || []).length, 0),
    gaps: all.length,
    write: all.length - choice,
    choice,
    bank,
    // Предложения «Собери предложение»: каждое — 1 балл (решение 20)
    order,
    maxPoints: all.length + order,
  };
}

/** Совет по времени, минуты (не меньше 1) */
export function recommendedMinutes(variant) {
  const s = stats(variant);
  const sec =
    (s.write - s.bank) * SECONDS_PER_GAP.write +
    s.choice * SECONDS_PER_GAP.choice +
    s.bank * SECONDS_PER_GAP.bank +
    s.order * SECONDS_PER_GAP.order +
    // Время на чтение текста (Tests 73)
    (variant?.exercises || []).reduce(
      (n, ex) => n + (ex.text ? (60 * String(ex.text.body ?? '').length) / TEXT_CHARS_PER_MIN : 0),
      0
    );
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

/** Банк слов упражнения (Tests 29): лишние слова и хотя бы один пропуск «пишет» */
function validateBank(ex, where, push, lang) {
  const raw = ex.bank?.distractors ?? [];
  if (!Array.isArray(raw)) {
    push('bad_bank', where, 'повреждён банк слов');
    return;
  }
  const extra = raw.map((d) => String(d ?? '').trim());
  if (extra.length > LIMITS.bankDistractors) {
    push('too_many_distractors', where, `лишних слов больше ${LIMITS.bankDistractors}`);
  }
  if (extra.some((d) => !d)) push('empty_distractor', where, 'пустое лишнее слово');
  if (extra.some((d) => d.length > LIMITS.bankAnswer)) {
    push('long_answer', where, `лишняя фраза длиннее ${LIMITS.bankAnswer} знаков`);
  }
  if (extra.some((d, i) => d && extra.findIndex((x) => sameText(x, d)) !== i)) {
    push('dup_distractor', where, 'лишние слова повторяются');
  }
  const answers = [];
  for (const item of ex.items || []) {
    for (const p of item.parts || []) {
      if (isGap(p) && p.kind === 'write') answers.push(...(p.answers || []));
    }
  }
  if (!answers.length) {
    push('bank_no_gaps', where, 'в банке слов нет пропусков «пишет» — нечего заполнять плитками');
  }
  // Лишнее слово, которое проверка засчитала бы верным, — не лишнее
  const fold = (t) => {
    const c = String(t).trim().toLowerCase();
    return lang === 'de'
      ? c.replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
      : c;
  };
  const right = new Set(answers.map(fold));
  const clash = extra.find((d) => d && right.has(fold(d)));
  if (clash) push('distractor_is_answer', where, `лишнее слово «${clash}» — это верный ответ`);
}

/** Предложение «Собери предложение» (Tests 30) */
function validateOrderItem(item, ex, where, push) {
  if (!isOrderItem(item)) {
    push('not_order', where, 'в «Собери предложение» все предложения собираются из слов');
    return;
  }
  const words = Array.isArray(item.words) ? item.words.map((x) => String(x ?? '')) : [];
  if (words.length < 2) push('few_words', where, 'в предложении меньше двух слов');
  if (words.length > LIMITS.orderWords) {
    push('many_words', where, `в предложении больше ${LIMITS.orderWords} слов`);
  }
  if (words.some((x) => !x.trim() || /\s/.test(x))) {
    push('bad_word', where, 'слово пустое или с пробелом внутри');
  }
  if (words.some((x) => x.length > LIMITS.answer)) {
    push('long_answer', where, 'слишком длинное слово');
  }

  const prompt = String(item.prompt ?? '').trim();
  if (!prompt && !ex.hideTranslation) push('no_prompt', where, 'нет перевода предложения');
  if (prompt.length > LIMITS.prompt) push('long_prompt', where, 'слишком длинный перевод');
  if (String(item.comment ?? '').length > LIMITS.comment) {
    push('long_comment', where, 'слишком длинный комментарий');
  }

  // Большая буква не в счёт: «Heute kann ich» и «Ich kann heute» — те же плитки (Tests 37.1)
  const key = (list) => list.map(tileKey).sort().join('\u0000');
  const same = (a, b) => a.length === b.length && a.every((x, i) => tileKey(x) === tileKey(b[i]));
  const orders = item.acceptOrders ?? [];
  if (!Array.isArray(orders) || orders.some((o) => !Array.isArray(o))) {
    push('bad_orders', where, 'повреждены допустимые порядки');
  } else {
    if (orders.length > LIMITS.orderOrders) {
      push('many_orders', where, `допустимых порядков больше ${LIMITS.orderOrders}`);
    }
    const base = key(words);
    if (orders.some((o) => key(o.map(String)) !== base)) {
      push('order_words', where, 'в допустимом порядке другие слова — нужны те же самые');
    }
    const all = [words, ...orders.map((o) => o.map(String))];
    if (all.some((o, i) => all.findIndex((x) => same(x, o)) !== i)) {
      push('dup_order', where, 'допустимый порядок повторяет другой');
    }
  }

  const extra = item.distractors ?? [];
  if (!Array.isArray(extra)) {
    push('bad_bank', where, 'повреждены лишние слова');
    return;
  }
  const ds = extra.map((x) => String(x ?? '').trim());
  if (ds.length > LIMITS.orderDistractors) {
    push('too_many_distractors', where, `лишних слов больше ${LIMITS.orderDistractors}`);
  }
  if (ds.some((x) => !x || /\s/.test(x))) {
    push('empty_distractor', where, 'лишнее слово пустое или с пробелом внутри');
  }
  if (ds.some((x, i) => x && ds.indexOf(x) !== i)) {
    push('dup_distractor', where, 'лишние слова повторяются');
  }
  // Плитка-двойник верного слова: ученик не отличит лишнюю от нужной
  const clash = ds.find((x) => words.includes(x));
  if (clash) push('distractor_is_answer', where, `лишнее слово «${clash}» уже есть в предложении`);
}

/**
 * «True / False» (Tests 42): в каждом утверждении текст и ровно один выбор в конце; варианты —
 * подписи языка теста (2 или 3 по notGiven), порядок не перемешивается. Остальное (верный отмечен,
 * длины) проверяет общая часть validate, как у любого выбора.
 */
function validateTf(ex, items, w, push, lang) {
  const want = tfOptions(lang, ex.notGiven);
  items.forEach((item, ii) => {
    const wi = { ...w, item: ii + 1 };
    if (isOrderItem(item) || isContext(item)) return; // скажет общая часть
    const parts = Array.isArray(item?.parts) ? item.parts : [];
    const gaps = parts.filter(isGap);
    const text = parts
      .filter((p) => typeof p === 'string')
      .join('')
      .trim();
    if (gaps.length !== 1 || gaps[0].kind !== 'choice' || !isGap(parts[parts.length - 1])) {
      push('tf_shape', wi, 'в утверждении нужен один ответ «верно / неверно» в конце');
      return;
    }
    if (!text) push('tf_no_text', wi, 'пустое утверждение');
    const gap = gaps[0];
    const options = Array.isArray(gap.options) ? gap.options.map(String) : [];
    if (options.length !== want.length || options.some((o, i) => o !== want[i])) {
      push('tf_options', wi, `варианты ответа должны быть «${want.join(' / ')}»`);
    }
    if (gap.shuffle !== false) {
      push('tf_shuffle', wi, 'у «верно / неверно» порядок не перемешивается');
    }
  });
}

/** Аудио задания (Tests 58): ключ R2, длительность, сколько раз слушать, текст */
/** Текст для чтения → строки разметки «>> …» (Tests 73) */
function textToMarkup(text) {
  const lines = text.title ? [`>> # ${text.title}`] : [];
  for (const l of String(text.body ?? '').split('\n')) {
    lines.push(l.trim() ? `>> ${l.trim()}` : '>>');
  }
  return lines;
}

function validateText(text, w, push) {
  if (!text || typeof text !== 'object' || typeof text.body !== 'string') {
    push('bad_text', w, 'повреждён текст для чтения');
    return;
  }
  if (!text.body.trim()) push('bad_text', w, 'пустой текст для чтения');
  if (text.body.length > LIMITS.text) {
    push('long_text', w, `текст для чтения длиннее ${LIMITS.text} знаков`);
  }
  if (text.title !== undefined && typeof text.title !== 'string') {
    push('bad_text', w, 'повреждён заголовок текста');
  } else if (String(text.title ?? '').length > LIMITS.textTitle) {
    push('long_text_title', w, `заголовок текста длиннее ${LIMITS.textTitle} знаков`);
  }
}

/** Текст ученику: заголовок, если есть, и сам текст */
export function textView(text) {
  const title = String(text.title ?? '').trim();
  return { ...(title ? { title } : {}), body: String(text.body ?? '') };
}

function validateAudio(audio, w, push) {
  if (!audio || typeof audio !== 'object') {
    push('bad_audio', w, 'повреждено аудио задания');
    return;
  }
  if (!isAudioKey(audio.key)) push('bad_audio', w, 'аудио не загружено');
  const sec = Number(audio.durationSec);
  if (!Number.isFinite(sec) || sec <= 0) push('bad_audio', w, 'неизвестна длительность аудио');
  else if (sec > LIMITS.audioSec) {
    push('long_audio', w, `аудио длиннее ${LIMITS.audioSec / 60} минут`);
  }
  if (![1, 2, null].includes(audio.plays ?? null)) {
    push('bad_plays', w, 'слушать можно 1 раз, 2 раза или без ограничений');
  }
  if (String(audio.script ?? '').length > LIMITS.audioScript) {
    push('long_script', w, `текст аудио длиннее ${LIMITS.audioScript} знаков`);
  }
}

/** Аудио ученику (Tests 58): без текста — он только в разборе */
function audioView(audio) {
  return {
    key: audio.key,
    durationSec: audio.durationSec,
    plays: audio.plays ?? null,
    ...(audio.liveOnly ? { liveOnly: true } : {}),
  };
}

/** Картинка вопроса (Tests 66): наш ключ p/<uuid>.jpg, описание ≤ 150 знаков */
function validateImage(image, wi, push) {
  if (!image || typeof image !== 'object' || !isPhotoKey(image.key)) {
    push('bad_image', wi, 'картинка не загружена');
    return;
  }
  if (String(image.alt ?? '').length > LIMITS.imageAlt) {
    push('long_alt', wi, `описание картинки длиннее ${LIMITS.imageAlt} знаков`);
  }
}

/** Картинка ученику и в разборе: ключ и описание */
function imageView(image) {
  const alt = String(image.alt ?? '').trim();
  return { key: image.key, ...(alt ? { alt } : {}) };
}

/** Сопоставление (Tests 53): 3–12 пар, в каждой — левая часть и один ответ «пишет» в конце */
function validateMatch(items, w, push) {
  if (items.length && items.length < LIMITS.matchMin) {
    push('match_few', w, `в сопоставлении нужно хотя бы ${LIMITS.matchMin} пары`);
  }
  if (items.length > LIMITS.matchMax) {
    push('match_many', w, `в сопоставлении больше ${LIMITS.matchMax} пар`);
  }
  items.forEach((item, ii) => {
    if (isOrderItem(item)) return; // скажет общая часть
    const parts = Array.isArray(item?.parts) ? item.parts : [];
    const gaps = parts.filter(isGap);
    const left = parts
      .filter((p) => typeof p === 'string')
      .join('')
      .trim();
    const last = parts[parts.length - 1];
    if (isContext(item) || gaps.length !== 1 || !isGap(last) || last.kind !== 'write' || !left) {
      push('match_shape', { ...w, item: ii + 1 }, 'в паре нужна левая часть и один ответ справа');
    }
  });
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
      if (ex?.mode !== undefined && !['bank', 'order', 'tf'].includes(ex.mode)) {
        push('bad_mode', w, 'неизвестный способ ответа');
      }
      if (ex?.layout === 'match') {
        if (!isBank(ex)) push('bad_layout', w, 'сопоставление — только с банком ответов');
        else validateMatch(items, w, push);
      } else if (ex?.layout !== undefined && (ex.layout !== 'dialog' || isOrder(ex))) {
        push('bad_layout', w, 'вид «Диалог» — только для упражнений с пропусками');
      }
      if (ex?.audio !== undefined) validateAudio(ex.audio, w, push);
      if (ex?.text !== undefined) {
        validateText(ex.text, w, push);
        if (ex.audio) {
          push('audio_and_text', w, 'в одном задании аудио и текст — оставь что-то одно');
        }
      }
      if (ex?.imageLayout !== undefined) {
        if (!['above', 'tiles'].includes(ex.imageLayout)) {
          push('bad_image_layout', w, 'неизвестный вид картинок');
        } else if (ex.imageLayout === 'tiles' && (isOrder(ex) || ex.layout)) {
          push('bad_image_layout', w, 'плитки — только для обычных вопросов (не диалог, не пары)');
        }
      }
      if (isTf(ex)) validateTf(ex, items, w, push, content.lang);
      if (isBank(ex)) validateBank(ex, w, push, content.lang);
      if (isOrder(ex)) {
        items.forEach((item, ii) => {
          gapCount++;
          validateOrderItem(item, ex, { ...w, item: ii + 1 }, push);
          if (item?.image !== undefined) {
            push('bad_image', { ...w, item: ii + 1 }, 'в «Собери предложение» картинок нет');
          }
        });
        return;
      }

      items.forEach((item, ii) => {
        const wi = { ...w, item: ii + 1 };
        if (isOrderItem(item)) {
          push('bad_part', wi, 'предложение «Собери» — только в упражнении «Собери предложение»');
          return;
        }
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

        if (item.speaker !== undefined) {
          const sp = String(item.speaker ?? '').trim();
          if (!sp) push('empty_speaker', wi, 'пустое имя говорящего');
          if (sp.length > LIMITS.speaker) {
            push('long_speaker', wi, 'слишком длинное имя говорящего');
          }
        }
        if (String(item?.translation ?? '').length > LIMITS.translation) {
          push('long_translation', wi, 'слишком длинный перевод реплики');
        }

        const gaps = parts.filter(isGap);
        if (item.image !== undefined) {
          if (isContext(item)) push('context_image', wi, 'картинка — только у вопроса с пропуском');
          else validateImage(item.image, wi, push);
        } else if (ex.imageLayout === 'tiles' && !isContext(item)) {
          push('no_image', wi, 'в плитках у каждого вопроса нужна картинка');
        }
        if (isContext(item)) {
          if (gaps.length) push('context_gap', wi, 'в строке без пропуска есть пропуск');
          if (!parts.join('').trim()) push('empty_line', wi, 'пустая строка');
        } else if (!gaps.length) {
          push('no_gap', wi, 'в предложении нет пропуска');
        }
        const answerMax = isBank(ex) ? LIMITS.bankAnswer : LIMITS.answer;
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
            if (answers.some((a) => a.length > answerMax)) {
              push('long_answer', wg, `ответ длиннее ${answerMax} знаков`);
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
      if (items.length && items.every(isContext)) {
        push('no_questions', w, 'в упражнении нет ни одного пропуска — только строки без пропуска');
      }
    });
    if (gapCount > LIMITS.gaps) {
      push('too_many_gaps', { variant: v }, `пропусков больше ${LIMITS.gaps}`);
    }
  }
  if (imageKeys(content).length > LIMITS.images) {
    push('too_many_images', {}, `картинок в тесте больше ${LIMITS.images}`);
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
export function studentView(variant, seed, opts = {}) {
  const v = Number(opts.v ?? DIALOG_APP_LEVEL);
  return {
    id: variant.id,
    exercises: (variant.exercises || []).map((ex) => ({
      id: ex.id,
      title: ex.title,
      instruction: ex.instruction || '',
      // Банк слов (Tests 29): плитки перемешаны своим порядком у ученика, id плитки — для повторов
      ...(isBank(ex)
        ? {
            mode: 'bank',
            bank: shuffleWith(
              makeRng(`${seed}:${ex.id}:bank`),
              bankWords(ex).map((text, i) => ({ id: `t${i + 1}`, text }))
            ),
            hasExtra: (ex.bank?.distractors || []).some((d) => String(d ?? '').trim()),
          }
        : {}),
      ...(isOrder(ex) ? { mode: 'order' } : {}),
      // «True / False» (Tests 42): варианты уже в постоянном порядке; старое приложение рисует выбор
      ...(isTf(ex) ? { mode: 'tf' } : {}),
      ...(ex.audio ? { audio: audioView(ex.audio) } : {}),
      ...(ex.text ? { text: textView(ex.text) } : {}),
      ...(ex.imageLayout ? { imageLayout: ex.imageLayout } : {}),
      // Диалог (Tests 47) и сопоставление (Tests 53) — только приложению, которое их рисует
      ...(ex.layout && v >= DIALOG_APP_LEVEL ? { layout: ex.layout } : {}),
      items: (ex.items || []).map((item) =>
        isOrderItem(item)
          ? orderView(item, ex, seed)
          : dialogLine(
              item,
              ex,
              v,
              item.parts.map((p) => {
                if (!isGap(p)) return p;
                if (p.kind !== 'choice') return { gap: p.gap, kind: 'write' };
                const options = p.options.map((text, i) => ({ i, text }));
                const shuffled =
                  p.shuffle === false ? options : shuffleWith(makeRng(`${seed}:${p.gap}`), options);
                return { gap: p.gap, kind: 'choice', options: shuffled };
              })
            )
      ),
    })),
  };
}

/**
 * Предложение ученику (и в разборе) с диалогом (Tests 47): speaker, перевод (если учитель
 * показывает), context. Старому приложению (v < 3) — имя в начале текста, перевод подсказкой.
 */
export function dialogLine(item, ex, v, parts) {
  const translation = ex.showTranslation && item.translation ? item.translation : null;
  if (v >= DIALOG_APP_LEVEL) {
    return {
      id: item.id,
      ...(item.hint ? { hint: item.hint } : {}),
      ...(item.image ? { image: imageView(item.image) } : {}),
      ...(item.speaker ? { speaker: item.speaker } : {}),
      ...(translation ? { translation } : {}),
      ...(isContext(item) ? { context: true } : {}),
      parts,
    };
  }
  const out = [...parts];
  if (item.speaker) {
    if (typeof out[0] === 'string') out[0] = `${item.speaker}: ${out[0]}`;
    else out.unshift(`${item.speaker}: `);
  }
  const hint = [item.hint, translation].filter(Boolean).join(' — ');
  return {
    id: item.id,
    ...(hint ? { hint } : {}),
    ...(item.image ? { image: imageView(item.image) } : {}),
    parts: out,
  };
}

/**
 * Предложение-сборка для телефона (Tests 30): перевод (если не скрыт), число мест и плитки — слова
 * и лишние, перемешанные своим порядком у ученика; одинаковые слова — разные плитки (свой id).
 * Верного порядка нет.
 */
function orderView(item, ex, seed) {
  const tiles = orderTiles(item).map((text, i) => ({ id: `t${i + 1}`, text }));
  return {
    id: item.id,
    kind: 'order',
    ...(ex.hideTranslation ? {} : { prompt: String(item.prompt ?? '') }),
    slots: (item.words || []).length,
    tiles: shuffleWith(makeRng(`${seed}:${item.id}`), tiles),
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
        // Сборка (Tests 30): без parts; «засчитано всем» к новому варианту не относится
        ...(isOrderItem(item)
          ? { accepted: undefined }
          : {
              parts: (item.parts || []).map((p) => {
                if (!isGap(p)) {
                  return p;
                }
                const { accepted, ...gap } = JSON.parse(JSON.stringify(p));
                return { ...gap, gap: ids.next('g') };
              }),
            }),
      })),
    })),
  };
  return { content: { ...content, variants: [...content.variants, copy] }, variantId };
}

/** Пропуск по id во всём документе: { variant, gap, bank } или null */
export function findGap(content, gapId) {
  for (const variant of content?.variants || []) {
    for (const { gap, bank } of listGaps(variant)) {
      if (gap.gap === gapId) {
        return { variant, gap, bank };
      }
    }
  }
  return null;
}
