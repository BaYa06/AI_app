/**
 * Логика редактора теста (plan/new/test_builder.md, Tests 10). Чистые функции, документ не мутируют:
 * каждая правка возвращает новый Content. Предложение редактируется строкой разметки
 * («Du [hast] zwei Jahre … (lernen)») — так её же можно вставить и скопировать; при разборе
 * настройки пропусков (правила, перемешивание) переносятся на пропуск того же вида на том же месте.
 */
import {
  copyVariant,
  isGap,
  makeIdFactory,
  parseMarkup,
  type ChoiceGap,
  type Content,
  type Exercise,
  type Gap,
  type GapKind,
  type Item,
  type MarkupError,
  type ValidationError,
  type Variant,
  type WriteGap,
} from './model';

// ---------- строка разметки ----------

export function gapToMarkup(gap: Gap): string {
  if (gap.kind === 'choice') {
    const correct = gap.options[gap.correct] ?? '';
    const rest = gap.options.filter((_, i) => i !== gap.correct);
    return `{${[correct, ...rest].join('|')}}`;
  }
  return `[${gap.answers.join('/')}]`;
}

/** Предложение → строка разметки (без номера) */
export function itemToLine(item: Item): string {
  const body = item.parts.map((p) => (isGap(p) ? gapToMarkup(p) : p)).join('');
  return item.hint ? `${body} (${item.hint})` : body;
}

// Выбор с одним вариантом («{gelesen}», «{gelesen|}») parseMarkup не принимает. В редакторе это
// нормальный промежуточный шаг: учитель отметил верный, неверные допишет справа. Подставляем
// невидимую метку вместо пустого варианта и после разбора превращаем её в пустую строку.
const EMPTY = '⁣';

function padChoices(text: string): string {
  return text.replace(/\{([^{}[\]|]*)\|?\}/g, (_, one: string) => `{${one}|${EMPTY}}`);
}

function unpad(gap: Gap): Gap {
  if (gap.kind !== 'choice') return gap;
  return { ...gap, options: gap.options.map((o) => (o === EMPTY ? '' : o)) };
}

/** Перенос настроек старого пропуска на новый того же вида (id тоже сохраняем — так выделение не теряется) */
function keepSettings(next: Gap, old: Gap | undefined): Gap {
  if (!old || old.kind !== next.kind) return next;
  if (next.kind === 'write') {
    const o = old as WriteGap;
    return { ...next, gap: o.gap, ...(o.rules ? { rules: o.rules } : {}) };
  }
  const o = old as ChoiceGap;
  return { ...next, gap: o.gap, ...(o.shuffle === false ? { shuffle: false } : {}) };
}

/**
 * Текст (одна или несколько строк) → предложения. Пропуски получают новые id из фабрики документа,
 * а если это правка существующего предложения — пропуски на тех же местах сохраняют id и настройки.
 * Строки «# …» и «> …» здесь не нужны и пропускаются.
 */
export function linesToItems(
  text: string,
  content: Content,
  old?: Item
): { items: Item[]; errors: MarkupError[] } {
  const lines = text
    .split(/\r?\n/)
    .filter((l) => !/^\s*[#>]/.test(l))
    .join('\n');
  const parsed = parseMarkup(padChoices(lines), { ids: makeIdFactory(content) });
  const oldGaps = old ? old.parts.filter(isGap) : [];
  const items: Item[] = [];
  parsed.exercises.forEach((ex) =>
    ex.items.forEach((item) => {
      const first = items.length === 0;
      let n = 0;
      const parts = item.parts.map((p) => {
        if (!isGap(p)) return p;
        const g = unpad(p);
        return first ? keepSettings(g, oldGaps[n++]) : g;
      });
      items.push({ ...item, id: first && old ? old.id : item.id, parts });
    })
  );
  return { items, errors: parsed.errors };
}

// ---------- выделение → пропуск ----------

/** Границы слова вокруг курсора (буквы, цифры, апостроф, дефис) */
function wordAt(text: string, pos: number): [number, number] {
  const isWord = (ch: string | undefined) => !!ch && /[\p{L}\p{N}'’-]/u.test(ch);
  let s = pos;
  let e = pos;
  while (s > 0 && isWord(text[s - 1])) s--;
  while (e < text.length && isWord(text[e])) e++;
  return [s, e];
}

/**
 * Обернуть выделение (или слово под курсором) в пропуск: «пишет» — [слово], «выбор» — {слово|}
 * с курсором перед «}», чтобы сразу дописать неверный вариант. Пробелы по краям выделения остаются
 * снаружи. Внутри уже размеченного пропуска ничего не делаем.
 * @returns новый текст и позиция курсора, или null — оборачивать нечего
 */
export function wrapSelection(
  text: string,
  start: number,
  end: number,
  kind: GapKind
): { text: string; cursor: number } | null {
  let s = Math.min(start, end);
  let e = Math.max(start, end);
  if (s === e) [s, e] = wordAt(text, s);
  while (s < e && /\s/.test(text[s])) s++;
  while (e > s && /\s/.test(text[e - 1])) e--;
  if (s === e) return null;
  const inner = text.slice(s, e);
  if (/[[\]{}]/.test(inner)) return null;
  // Уже внутри скобок пропуска?
  const before = text.slice(0, s);
  const openSq = before.lastIndexOf('[') > before.lastIndexOf(']');
  const openCurly = before.lastIndexOf('{') > before.lastIndexOf('}');
  if (openSq || openCurly) return null;
  const wrapped = kind === 'write' ? `[${inner}]` : `{${inner}|}`;
  const next = text.slice(0, s) + wrapped + text.slice(e);
  const cursor = kind === 'write' ? s + wrapped.length : s + wrapped.length - 1;
  return { text: next, cursor };
}

// ---------- правки документа ----------

type VariantFn = (v: Variant) => Variant;

function mapVariant(content: Content, variantId: string, fn: VariantFn): Content {
  return { ...content, variants: content.variants.map((v) => (v.id === variantId ? fn(v) : v)) };
}

function mapExercise(
  content: Content,
  variantId: string,
  exId: string,
  fn: (ex: Exercise) => Exercise
): Content {
  return mapVariant(content, variantId, (v) => ({
    ...v,
    exercises: v.exercises.map((ex) => (ex.id === exId ? fn(ex) : ex)),
  }));
}

function move<T>(list: T[], index: number, delta: number): T[] {
  const to = index + delta;
  if (index < 0 || to < 0 || to >= list.length) return list;
  const next = [...list];
  const [it] = next.splice(index, 1);
  next.splice(to, 0, it);
  return next;
}

export function addExercise(
  content: Content,
  variantId: string
): { content: Content; exerciseId: string } {
  const id = makeIdFactory(content).next('e');
  const variant = content.variants.find((v) => v.id === variantId);
  const n = (variant?.exercises.length ?? 0) + 1;
  const ex: Exercise = {
    id,
    title: `Упражнение ${n}`,
    instruction: '',
    defaultKind: 'write',
    items: [],
  };
  return {
    content: mapVariant(content, variantId, (v) => ({ ...v, exercises: [...v.exercises, ex] })),
    exerciseId: id,
  };
}

export function updateExercise(
  content: Content,
  variantId: string,
  exId: string,
  patch: Partial<Pick<Exercise, 'title' | 'instruction' | 'defaultKind'>>
): Content {
  return mapExercise(content, variantId, exId, (ex) => ({ ...ex, ...patch }));
}

export function removeExercise(content: Content, variantId: string, exId: string): Content {
  return mapVariant(content, variantId, (v) => ({
    ...v,
    exercises: v.exercises.filter((ex) => ex.id !== exId),
  }));
}

export function moveExercise(
  content: Content,
  variantId: string,
  exId: string,
  delta: number
): Content {
  return mapVariant(content, variantId, (v) => ({
    ...v,
    exercises: move(
      v.exercises,
      v.exercises.findIndex((ex) => ex.id === exId),
      delta
    ),
  }));
}

/** Заменить предложение itemId на items (правка; несколько строк — несколько предложений) */
export function replaceItem(
  content: Content,
  variantId: string,
  exId: string,
  itemId: string,
  items: Item[]
): Content {
  return mapExercise(content, variantId, exId, (ex) => ({
    ...ex,
    items: ex.items.flatMap((it) => (it.id === itemId ? items : [it])),
  }));
}

/** Добавить предложения в конец упражнения (или после afterId) */
export function insertItems(
  content: Content,
  variantId: string,
  exId: string,
  items: Item[],
  afterId?: string | null
): Content {
  return mapExercise(content, variantId, exId, (ex) => {
    const at = afterId ? ex.items.findIndex((it) => it.id === afterId) + 1 : ex.items.length;
    const next = [...ex.items];
    next.splice(at <= 0 ? ex.items.length : at, 0, ...items);
    return { ...ex, items: next };
  });
}

export function removeItem(
  content: Content,
  variantId: string,
  exId: string,
  itemId: string
): Content {
  return mapExercise(content, variantId, exId, (ex) => ({
    ...ex,
    items: ex.items.filter((it) => it.id !== itemId),
  }));
}

export function moveItem(
  content: Content,
  variantId: string,
  exId: string,
  itemId: string,
  delta: number
): Content {
  return mapExercise(content, variantId, exId, (ex) => ({
    ...ex,
    items: move(
      ex.items,
      ex.items.findIndex((it) => it.id === itemId),
      delta
    ),
  }));
}

export function updateItemHint(content: Content, gapId: string, hint: string): Content {
  return mapItems(content, (item) => {
    if (!item.parts.some((p) => isGap(p) && p.gap === gapId)) return item;
    const next: Item = { id: item.id, parts: item.parts };
    if (hint.trim()) next.hint = hint;
    return next;
  });
}

function mapItems(content: Content, fn: (item: Item) => Item): Content {
  return {
    ...content,
    variants: content.variants.map((v) => ({
      ...v,
      exercises: v.exercises.map((ex) => ({ ...ex, items: ex.items.map(fn) })),
    })),
  };
}

/** Пропуск по id вместе с предложением и упражнением */
export function locateGap(
  content: Content,
  gapId: string
): { variant: Variant; exercise: Exercise; item: Item; gap: Gap } | null {
  for (const variant of content.variants) {
    for (const exercise of variant.exercises) {
      for (const item of exercise.items) {
        for (const p of item.parts) {
          if (isGap(p) && p.gap === gapId) return { variant, exercise, item, gap: p };
        }
      }
    }
  }
  return null;
}

export function updateGap(content: Content, gapId: string, fn: (gap: Gap) => Gap): Content {
  return mapItems(content, (item) =>
    item.parts.some((p) => isGap(p) && p.gap === gapId)
      ? { ...item, parts: item.parts.map((p) => (isGap(p) && p.gap === gapId ? fn(p) : p)) }
      : item
  );
}

/** Сменить вид пропуска: «пишет» или «выбор». Верный ответ сохраняется. */
export function setGapKind(gap: Gap, kind: GapKind): Gap {
  if (gap.kind === kind) return gap;
  if (kind === 'choice') {
    const correct = (gap as WriteGap).answers[0] ?? '';
    return { gap: gap.gap, kind: 'choice', options: [correct, ''], correct: 0, shuffle: true };
  }
  const g = gap as ChoiceGap;
  return { gap: g.gap, kind: 'write', answers: [g.options[g.correct] ?? ''] };
}

/** Убрать пропуск: на его месте остаётся верный ответ обычным текстом */
export function removeGap(content: Content, gapId: string): Content {
  return mapItems(content, (item) => {
    if (!item.parts.some((p) => isGap(p) && p.gap === gapId)) return item;
    const parts: Item['parts'] = [];
    for (const p of item.parts) {
      const piece = isGap(p) && p.gap === gapId ? plainAnswer(p) : p;
      const last = parts[parts.length - 1];
      if (typeof piece === 'string' && typeof last === 'string') {
        parts[parts.length - 1] = last + piece;
      } else {
        parts.push(piece);
      }
    }
    return { ...item, parts };
  });
}

function plainAnswer(gap: Gap): string {
  return gap.kind === 'choice' ? (gap.options[gap.correct] ?? '') : (gap.answers[0] ?? '');
}

// ---------- варианты ----------

/** Новый вариант — копия выбранного (новые id); null — больше вариантов нельзя */
export function addVariant(
  content: Content,
  fromId: string
): { content: Content; variantId: string } | null {
  return copyVariant(content, fromId);
}

export function removeVariant(content: Content, variantId: string): Content {
  if (content.variants.length <= 1) return content;
  return { ...content, variants: content.variants.filter((v) => v.id !== variantId) };
}

// ---------- ошибки ----------

/** Ключ места в документе для подсветки: «A:2:5» (вариант, упражнение, предложение с 1) */
export function placeKey(variant: string, exercise?: number, item?: number): string {
  return [variant, exercise, item].filter((x) => x !== undefined).join(':');
}

/** Ошибки validate по местам: предложения и пропуски, где что-то не так */
export function errorIndex(errors: ValidationError[]): {
  gaps: Set<string>;
  places: Map<string, string[]>;
} {
  const gaps = new Set<string>();
  const places = new Map<string, string[]>();
  for (const e of errors) {
    if (e.where.gap) gaps.add(e.where.gap);
    if (!e.where.variant) continue;
    const key = placeKey(e.where.variant, e.where.exercise, e.where.item);
    places.set(key, [...(places.get(key) ?? []), e.message]);
  }
  return { gaps, places };
}

/** Текст ошибки без адреса («Вариант A, упражнение 2, предложение 1: …» → «…») */
export function shortMessage(message: string): string {
  const i = message.indexOf(': ');
  return i >= 0 ? message.slice(i + 2) : message;
}

// ---------- «Подобрать неверные (ИИ)» (Tests 22) ----------

/**
 * Предложение для ИИ: нужный пропуск — «___», остальные пропуски — их верные ответы (контекст).
 */
export function sentenceForAi(item: Item, gapId: string): string {
  return item.parts
    .map((p) => {
      if (!isGap(p)) return p;
      if (p.gap === gapId) return '___';
      return p.kind === 'choice' ? (p.options[p.correct] ?? '') : (p.answers[0] ?? '');
    })
    .join('')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Сколько вариантов набирает «Подобрать неверные (ИИ)»: 4 (A–D), хотя вручную можно до
 * LIMITS.maxOptions = 5 (решение 24). Иначе повторное нажатие у заполненных A–D добавляло бы
 * пятый вариант вместо «подобрать заново».
 */
export const AI_OPTIONS = 4;

/**
 * Неверные варианты от ИИ → в поля пропуска. Верный остаётся на месте. Есть пустые поля или
 * вариантов меньше максимума — заполняем пустые и добавляем; все поля уже заполнены — заменяем
 * неверные (повторное нажатие = «подобрать заново»).
 */
export function mergeDistractors(gap: ChoiceGap, picked: string[]): ChoiceGap {
  const correct = gap.options[gap.correct] ?? '';
  const wrong = gap.options.filter((_, i) => i !== gap.correct);
  const full = wrong.length >= AI_OPTIONS - 1 && wrong.every((w) => w.trim());
  const queue = [...picked];
  let nextWrong: string[];
  if (full) {
    nextWrong = wrong.map((w) => queue.shift() ?? w);
  } else {
    nextWrong = wrong.filter((w) => w.trim());
    while (nextWrong.length < AI_OPTIONS - 1 && queue.length) {
      nextWrong.push(queue.shift() as string);
    }
  }
  const options = [...nextWrong];
  const at = Math.min(gap.correct, options.length);
  options.splice(at, 0, correct);
  return { ...gap, options, correct: at };
}

/** Текст ошибки «Подобрать неверные» для учителя */
export function distractorErrorText(serverError: string | undefined, status: number): string {
  if (serverError === 'hourly_limit') return 'Подбор на этот час закончился. Попробуй позже.';
  if (serverError === 'ai_busy') return 'ИИ сейчас перегружен. Попробуй через минуту.';
  if (serverError === 'ai_timeout' || status === 504) return 'ИИ не ответил. Попробуй ещё раз.';
  if (status === 0) return 'Нет связи. Проверь интернет.';
  return 'Не получилось подобрать варианты. Впиши их сам или попробуй ещё раз.';
}
