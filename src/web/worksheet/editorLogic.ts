/**
 * Логика редактора теста (plan/new/test_builder.md, Tests 10). Чистые функции, документ не мутируют:
 * каждая правка возвращает новый Content. Предложение редактируется строкой разметки
 * («Du [hast] zwei Jahre … (lernen)») — так её же можно вставить и скопировать; при разборе
 * настройки пропусков (правила, перемешивание) переносятся на пропуск того же вида на том же месте.
 */
import {
  bankWords,
  copyVariant,
  findVariant,
  imageKeys,
  isGap,
  isOrderItem,
  LIMITS,
  makeIdFactory,
  parseMarkup,
  splitSpeaker,
  tfOptions,
  validate,
  type AnyItem,
  type ChoiceGap,
  type Content,
  type Exercise,
  type Gap,
  type GapKind,
  type ImageLayout,
  type Item,
  type ItemImage,
  type Lang,
  type MarkupError,
  type OrderItem,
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
  const line = item.hint ? `${body} (${item.hint})` : body;
  // Реплика диалога (Tests 48): имя — в начале строки, как в разметке
  return item.speaker ? `${item.speaker}: ${line}` : line;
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
  old?: Item,
  opts: { dialog?: boolean; translation?: string } = {}
): { items: Item[]; errors: MarkupError[] } {
  const lines = text
    .split(/\r?\n/)
    .filter((l) => !/^\s*[#>]/.test(l))
    .join('\n');
  // Строка без пропуска (Tests 48) — строка контекста; в диалоге «Имя: …» — реплика
  const parsed = parseMarkup(padChoices(lines), {
    ids: makeIdFactory(content),
    lang: content.lang,
    dialog: !!opts.dialog,
    keepContext: true,
  });
  const oldGaps = old ? old.parts.filter(isGap) : [];
  const items: Item[] = [];
  const errors = [...parsed.errors];
  parsed.exercises.forEach((ex) =>
    ex.items.forEach((item) => {
      if (isOrderItem(item)) {
        errors.push({ line: 0, code: 'mixed', message: ORDER_IN_GAPS });
        return;
      }
      const first = items.length === 0;
      let n = 0;
      const parts = item.parts.map((p) => {
        if (!isGap(p)) return p;
        const g = unpad(p);
        return first ? keepSettings(g, oldGaps[n++]) : g;
      });
      const next: Item = { ...item, id: first && old ? old.id : item.id, parts };
      // Перевод реплики — из своего поля редактора; без поля — прежний
      const tr = first ? (opts.translation ?? old?.translation) : item.translation;
      if (opts.dialog && tr?.trim()) next.translation = tr.trim();
      else delete next.translation;
      // Картинка вопроса (Tests 66) — правка текста её не теряет
      if (first && old?.image) next.image = old.image;
      items.push(next);
    })
  );
  return { items, errors };
}

// ---------- диалог (Tests 48) ----------

/**
 * Включить / выключить вид «Диалог». Включить: «Имя: …» в начале строки → speaker. Выключить:
 * имя возвращается в текст строки, «Показывать перевод» снимается (перевод остаётся в документе).
 */
export function setDialog(content: Content, variantId: string, exId: string, on: boolean): Content {
  return mapExercise(content, variantId, exId, (ex) => {
    const { layout: _l, showTranslation: _s, ...rest } = ex;
    const items = ex.items.map((it) => {
      if (isOrderItem(it)) return it;
      if (on) {
        if (it.speaker || typeof it.parts[0] !== 'string') return it;
        const sp = splitSpeaker(it.parts[0]);
        if (!sp) return it;
        const parts = sp.rest ? [sp.rest, ...it.parts.slice(1)] : it.parts.slice(1);
        return { ...it, speaker: sp.name, parts };
      }
      if (!it.speaker) return it;
      const { speaker, ...plain } = it;
      const parts =
        typeof it.parts[0] === 'string'
          ? [`${speaker}: ${it.parts[0]}`, ...it.parts.slice(1)]
          : [`${speaker}: `, ...it.parts];
      return { ...plain, parts };
    });
    return on ? { ...rest, layout: 'dialog' as const, items } : { ...rest, items };
  });
}

/** В банке и слова, и фразы (больше двух слов) — предупреждение учителю */
export function bankMixNote(ex: Exercise): string | null {
  if (ex.mode !== 'bank') return null;
  const sizes = bankWords(ex).map((w) => w.trim().split(/\s+/).length);
  const phrases = sizes.filter((n) => n > 2).length;
  return phrases && phrases < sizes.length
    ? 'В банке и слова, и фразы — ученику сложнее: фразы на телефоне идут списком, а слова — плитками.'
    : null;
}

const ORDER_IN_GAPS =
  'Строка с «=» — это «Собери предложение». Добавь для неё отдельное упражнение этого типа.';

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

export type ExercisePatch = Partial<
  Pick<
    Exercise,
    | 'title'
    | 'instruction'
    | 'defaultKind'
    | 'bank'
    | 'hideTranslation'
    | 'strict'
    | 'showTranslation'
    | 'audio'
    | 'text'
  >
>;

export function updateExercise(
  content: Content,
  variantId: string,
  exId: string,
  patch: ExercisePatch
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
  items: AnyItem[]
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
  items: AnyItem[],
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

/** Правка предложений с пропусками; предложения-сборки не трогаем */
function mapItems(content: Content, fn: (item: Item) => Item): Content {
  return {
    ...content,
    variants: content.variants.map((v) => ({
      ...v,
      exercises: v.exercises.map((ex) => ({
        ...ex,
        items: ex.items.map((it) => (isOrderItem(it) ? it : fn(it))),
      })),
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
        if (isOrderItem(item)) continue;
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

// ---------- тип упражнения (Tests 32) ----------

/**
 * Типы упражнения в редакторе: пишет сам, банк слов, выбирает, собрать предложение,
 * верно / неверно (Tests 43)
 */
export type ExerciseType = 'write' | 'bank' | 'choice' | 'order' | 'tf' | 'match';

export const EXERCISE_TYPES: { type: ExerciseType; label: string }[] = [
  { type: 'write', label: 'Пишет сам' },
  { type: 'bank', label: 'Банк слов' },
  { type: 'choice', label: 'Выбирает' },
  { type: 'order', label: 'Собрать предложение' },
  { type: 'tf', label: 'Верно / неверно' },
  { type: 'match', label: 'Сопоставление' },
];

export function exerciseType(ex: Exercise): ExerciseType {
  if (ex.mode === 'tf') return 'tf';
  if (ex.mode === 'order') return 'order';
  if (ex.mode === 'bank') return ex.layout === 'match' ? 'match' : 'bank';
  return ex.defaultKind === 'choice' ? 'choice' : 'write';
}

/**
 * Можно ли сменить тип: пропуски и «Собери» друг в друга не превращаются — только в пустом
 * упражнении. null — можно, иначе — почему нельзя.
 */
export function typeBlocked(ex: Exercise, to: ExerciseType): string | null {
  const from = exerciseType(ex);
  if (from === to || !ex.items.length) return null;
  if (from === 'order' || to === 'order') {
    return from === 'order'
      ? 'Сначала удали предложения для сборки — пропуски в них не превращаются.'
      : 'Сначала удали предложения с пропусками — или добавь «Собрать предложение» отдельным упражнением.';
  }
  if (from === 'tf' || to === 'tf') {
    return from === 'tf'
      ? 'Сначала удали утверждения — в пропуски они не превращаются.'
      : 'Сначала удали предложения — или добавь «Верно / неверно» отдельным упражнением.';
  }
  // Сопоставление (Tests 54): каждая строка — пара «слово → один ответ «пишет» в конце»
  if (to === 'match' && !ex.items.every((it) => !isOrderItem(it) && isPairShape(it))) {
    return 'В сопоставлении каждая строка — пара: слово и один ответ в конце («der Hund [собака]»). Поправь строки или добавь «Сопоставление» отдельным упражнением.';
  }
  return null;
}

// ---------- сопоставление (Tests 54) ----------

/** Строка подходит как пара: текст слева и один пропуск «пишет» в конце */
export function isPairShape(item: Item): boolean {
  const gaps = item.parts.filter(isGap);
  const last = item.parts[item.parts.length - 1];
  return (
    !item.context &&
    gaps.length === 1 &&
    isGap(last) &&
    last.kind === 'write' &&
    pairLeft(item) !== ''
  );
}

/** Левая часть пары */
export const pairLeft = (item: Item): string =>
  item.parts
    .filter((p): p is string => typeof p === 'string')
    .join('')
    .trim();

/** Правая часть пары — основной ответ */
export function pairRight(item: Item): string {
  const gap = item.parts.find(isGap);
  return gap && gap.kind === 'write' ? (gap.answers[0] ?? '') : '';
}

/** Новая пара «left → right» */
export function newPairItem(content: Content, left: string, right: string): Item {
  const ids = makeIdFactory(content);
  const id = ids.next('i');
  return {
    id,
    parts: [`${left.trim()} `, { gap: ids.next('g'), kind: 'write', answers: [right.trim()] }],
  };
}

/** Поправить пару: id пропуска (ключ ответов) и другие верные ответы сохраняются */
export function updatePairItem(
  content: Content,
  variantId: string,
  exId: string,
  itemId: string,
  left: string,
  right: string
): Content {
  return mapExercise(content, variantId, exId, (ex) => ({
    ...ex,
    items: ex.items.map((it) => {
      if (it.id !== itemId || isOrderItem(it)) return it;
      const old = it.parts.find(isGap);
      const gap: WriteGap =
        old && old.kind === 'write'
          ? { ...old, answers: [right.trim(), ...old.answers.slice(1)] }
          : { gap: makeIdFactory(content).next('g'), kind: 'write', answers: [right.trim()] };
      return { ...it, parts: [`${left.trim()} `, gap] };
    }),
  }));
}

/**
 * Вставка нескольких пар (Tests 54): две колонки из Excel (табуляция) или строки «a -> b».
 * → { items } или { error } — когда ни одной пары не нашлось.
 */
export function pairsFromText(
  text: string,
  content: Content
): { items: Item[] } | { error: string } {
  const parsed = parseMarkup(text, { ids: makeIdFactory(content), lang: content.lang });
  const ex = parsed.exercises.find((e) => e.layout === 'match');
  const items = (ex?.items ?? []).filter((it): it is Item => !isOrderItem(it));
  if (!items.length) {
    return { error: 'Не нашёл пар: нужны две колонки (из Excel) или строки «слово -> перевод».' };
  }
  return { items };
}

/** Одинаковые ответы у пар — подсказка учителю (в банке будет две плитки) */
export function pairDupNote(ex: Exercise): string | null {
  if (ex.layout !== 'match') return null;
  const seen = new Set<string>();
  for (const it of ex.items) {
    if (isOrderItem(it)) continue;
    const r = pairRight(it).trim().toLowerCase();
    if (r && seen.has(r)) {
      return `Ответ «${pairRight(it)}» у нескольких пар — в банке будет столько же одинаковых плиток, засчитается любая.`;
    }
    seen.add(r);
  }
  return null;
}

/**
 * Сменить тип упражнения. Пропуски внутри не переделываем: «выбирает» и «пишет сам» — вид новых
 * пропусков (как раньше); банк — пропуски «пишет» заполняются плитками; лишние слова банка
 * сохраняются, пока упражнение остаётся банком.
 */
export function setExerciseType(
  content: Content,
  variantId: string,
  exId: string,
  to: ExerciseType
): Content {
  return mapExercise(content, variantId, exId, (ex) => {
    if (typeBlocked(ex, to)) return ex;
    const { mode: _m, bank, hideTranslation: _h, strict: _s, notGiven: _n, ...rest } = ex;
    // «Диалог» — только у пропусков (Tests 48): у «Собери» и «Верно / неверно» его нет
    const { layout: _l, showTranslation: _t, ...plain } = rest;
    if (to === 'tf') {
      return { ...plain, defaultKind: 'choice', mode: 'tf' };
    }
    if (to === 'order') {
      return { ...plain, defaultKind: 'write', mode: 'order' };
    }
    if (to === 'match') {
      return {
        ...plain,
        defaultKind: 'write',
        mode: 'bank',
        layout: 'match',
        bank: bank ?? { distractors: [] },
      };
    }
    // Из сопоставления — обычные пропуски: вид «match» снимаем
    const base = rest.layout === 'match' ? plain : rest;
    if (to === 'bank') {
      return { ...base, defaultKind: 'write', mode: 'bank', bank: bank ?? { distractors: [] } };
    }
    return { ...base, defaultKind: to };
  });
}

// ---------- «Верно / неверно» (Tests 43) ----------

/** Текст утверждения (без пропуска-ответа) */
export function tfText(item: Item): string {
  return item.parts
    .filter((p): p is string => typeof p === 'string')
    .join('')
    .trim();
}

/** Ответ утверждения — его единственный выбор */
export function tfGap(item: Item): ChoiceGap | undefined {
  return item.parts.find((p): p is ChoiceGap => isGap(p) && p.kind === 'choice');
}

/** Новое утверждение: текст и выбор с подписями языка теста, порядок не перемешивается */
export function newTfItem(
  content: Content,
  text: string,
  correct: number,
  lang: Lang,
  notGiven?: boolean
): Item {
  const ids = makeIdFactory(content);
  const id = ids.next('i');
  return {
    id,
    parts: [
      `${text.trim()} `,
      {
        gap: ids.next('g'),
        kind: 'choice',
        options: tfOptions(lang, notGiven),
        correct,
        shuffle: false,
      },
    ],
  };
}

/** Поменять текст или верный ответ утверждения; id ответа не меняется (итоги и «засчитать») */
export function updateTfItem(
  content: Content,
  variantId: string,
  exId: string,
  itemId: string,
  patch: { text?: string; correct?: number }
): Content {
  return mapExercise(content, variantId, exId, (ex) => ({
    ...ex,
    items: ex.items.map((it) => {
      if (it.id !== itemId || isOrderItem(it)) return it;
      const gap = tfGap(it);
      if (!gap) return it;
      const text = patch.text !== undefined ? patch.text.trim() : tfText(it);
      return {
        ...it,
        parts: [`${text} `, { ...gap, correct: patch.correct ?? gap.correct }],
      };
    }),
  }));
}

/**
 * Третий вариант «нет в тексте» у всего упражнения: меняет подписи у всех утверждений. Выключить
 * нельзя, пока у какого-то утверждения верный — третий: { error } с номерами.
 */
export function setTfNotGiven(
  content: Content,
  variantId: string,
  exId: string,
  on: boolean
): { content: Content } | { error: string } {
  const ex = findVariant(content, variantId)?.exercises.find((e) => e.id === exId);
  if (!ex) return { content };
  if (!on) {
    const busy = ex.items
      .map((it, i) => (!isOrderItem(it) && tfGap(it)?.correct === 2 ? i + 1 : 0))
      .filter(Boolean);
    if (busy.length) {
      return {
        error: `Сначала поменяй ответ «нет в тексте» у утверждений: ${busy.join(', ')}.`,
      };
    }
  }
  const options = tfOptions(content.lang, on);
  return {
    content: mapExercise(content, variantId, exId, (e) => {
      const { notGiven: _n, ...rest } = e;
      return {
        ...rest,
        ...(on ? { notGiven: true } : {}),
        items: e.items.map((it) => {
          if (isOrderItem(it)) return it;
          return {
            ...it,
            parts: it.parts.map((p) =>
              isGap(p) && p.kind === 'choice' ? { ...p, options: [...options] } : p
            ),
          };
        }),
      };
    }),
  };
}

/** Лишние слова банка: по одному, без пустых и повторов, не больше LIMITS.bankDistractors */
export function setBankDistractors(
  content: Content,
  variantId: string,
  exId: string,
  words: string[]
): Content {
  const clean: string[] = [];
  for (const w of words.map((x) => x.trim())) {
    if (w && !clean.includes(w) && clean.length < LIMITS.bankDistractors) clean.push(w);
  }
  return updateExercise(content, variantId, exId, { bank: { distractors: clean } });
}

/** Для «Подобрать (ИИ)» банка: предложения с ответами в [скобках] и слова, что уже в банке */
export function bankAiInput(ex: Exercise): { sentences: string[]; answers: string[] } {
  const sentences: string[] = [];
  const answers: string[] = [];
  for (const item of ex.items) {
    if (isOrderItem(item)) continue;
    sentences.push(
      item.parts
        .map((p) =>
          isGap(p) ? `[${p.kind === 'choice' ? p.options[p.correct] : p.answers[0]}]` : p
        )
        .join('')
        .replace(/\s+/g, ' ')
        .trim()
    );
    for (const p of item.parts) {
      if (isGap(p) && p.kind === 'write' && p.answers[0]) answers.push(p.answers[0]);
    }
  }
  return { sentences, answers };
}

/** Лишние слова от ИИ → в банк: добавляем к своим, сколько влезет */
export function mergeBankWords(current: string[], picked: string[]): string[] {
  const out = [...current];
  for (const w of picked) {
    if (out.length >= LIMITS.bankDistractors) break;
    if (!out.includes(w)) out.push(w);
  }
  return out;
}

// ---------- «Собери предложение» (Tests 32) ----------

/** Поля формы предложения-сборки (строками, как их набирает учитель) */
export type OrderDraft = {
  prompt: string;
  sentence: string;
  /** Другие верные порядки — по строке на порядок */
  orders: string;
  /** Лишние плитки через «/» */
  distractors: string;
  comment: string;
};

const splitWords = (t: string) => t.trim().split(/\s+/).filter(Boolean);
const splitSlash = (t: string) =>
  t
    .split('/')
    .map((w) => w.trim())
    .filter(Boolean);

export function orderDraft(item?: OrderItem | null): OrderDraft {
  return {
    prompt: item?.prompt ?? '',
    sentence: (item?.words ?? []).join(' '),
    orders: (item?.acceptOrders ?? []).map((o) => o.join(' ')).join('\n'),
    distractors: (item?.distractors ?? []).join(' / '),
    comment: item?.comment ?? '',
  };
}

/** Форма → предложение-сборка. «Засчитано всем» (accepted) у правленого предложения сохраняем. */
export function orderFromDraft(d: OrderDraft, id: string, old?: OrderItem | null): OrderItem {
  const item: OrderItem = {
    id,
    kind: 'order',
    prompt: d.prompt.trim(),
    words: splitWords(d.sentence),
  };
  const orders = d.orders
    .split(/\r?\n/)
    .map(splitWords)
    .filter((o) => o.length);
  if (orders.length) item.acceptOrders = orders;
  const extra = splitSlash(d.distractors);
  if (extra.length) item.distractors = extra;
  if (d.comment.trim()) item.comment = d.comment.trim();
  if (old?.accepted?.length) item.accepted = old.accepted;
  return item;
}

/**
 * Ошибки одного предложения-сборки — теми же правилами, что при сохранении (validate),
 * без адреса: «В допустимом порядке 1 другие слова …».
 */
export function orderErrors(item: OrderItem, ex: Exercise, lang: Lang): string[] {
  const errors = validate({
    v: 1,
    lang,
    variants: [{ id: 'A', exercises: [{ ...ex, title: ex.title || 'x', items: [item] }] }],
  });
  return errors.filter((e) => e.where.item === 1).map((e) => shortMessage(e.message));
}

/** Слова предложения для «Подобрать (ИИ)» лишних плиток */
export function orderAiInput(d: OrderDraft): { sentences: string[]; answers: string[] } {
  const words = splitWords(d.sentence);
  return { sentences: [words.join(' ')], answers: words };
}

/** Лишние плитки от ИИ → в поле, сколько влезет (LIMITS.orderDistractors) */
export function mergeOrderWords(field: string, picked: string[]): string {
  const out = splitSlash(field);
  for (const w of picked) {
    if (out.length >= LIMITS.orderDistractors) break;
    if (!out.includes(w)) out.push(w);
  }
  return out.join(' / ');
}

// ---------- картинки в вопросах (Tests 68) ----------

/** Картинки можно у обычных вопросов, «Верно / неверно» и банка; не в «Собери» и не в парах */
export function imagesAllowed(ex: Exercise): boolean {
  const t = exerciseType(ex);
  return t !== 'order' && t !== 'match';
}

/** Картинки у упражнения включены: выбран вид или уже есть картинка */
export function imagesOn(ex: Exercise): boolean {
  return !!ex.imageLayout || ex.items.some((it) => !isOrderItem(it) && !!it.image);
}

/** Вид картинок; undefined — выключить: картинки вопросов упражнения убираются */
export function setImageLayout(
  content: Content,
  variantId: string,
  exId: string,
  layout: ImageLayout | undefined
): Content {
  return mapExercise(content, variantId, exId, (ex) => {
    if (layout) return { ...ex, imageLayout: layout };
    const { imageLayout: _l, ...rest } = ex;
    return {
      ...rest,
      items: ex.items.map((it) => {
        if (isOrderItem(it) || !it.image) return it;
        const { image: _i, ...plain } = it;
        return plain;
      }),
    };
  });
}

/** Поставить / убрать картинку вопроса; пустое описание не храним */
export function setItemImage(
  content: Content,
  variantId: string,
  exId: string,
  itemId: string,
  image: ItemImage | undefined
): Content {
  return mapExercise(content, variantId, exId, (ex) => ({
    ...ex,
    items: ex.items.map((it) => {
      if (it.id !== itemId || isOrderItem(it)) return it;
      if (!image) {
        const { image: _i, ...plain } = it;
        return plain;
      }
      const alt = (image.alt ?? '').slice(0, LIMITS.imageAlt);
      return { ...it, image: alt.trim() ? { key: image.key, alt } : { key: image.key } };
    }),
  }));
}

/**
 * «Загрузить несколько картинок»: по новому вопросу на картинку — картинка и пустой ответ, текст
 * учитель допишет («Верно / неверно» — утверждение без текста).
 */
export function newImageItems(content: Content, ex: Exercise, keys: string[], lang: Lang): Item[] {
  const ids = makeIdFactory(content);
  return keys.map((key) => {
    const id = ids.next('i');
    const gap: Gap =
      exerciseType(ex) === 'tf'
        ? {
            gap: ids.next('g'),
            kind: 'choice',
            options: tfOptions(lang, ex.notGiven),
            correct: 0,
            shuffle: false,
          }
        : { gap: ids.next('g'), kind: 'write', answers: [] };
    return { id, parts: [gap], image: { key } };
  });
}

/** Сколько ещё картинок можно добавить в тест (лимит на разные картинки) */
export function imagesLeft(content: Content): number {
  return Math.max(0, LIMITS.images - imageKeys(content).length);
}

/** «Картинок: 12 из 30» */
export function imageCountText(content: Content): string {
  return `Картинок: ${imageKeys(content).length} из ${LIMITS.images}`;
}

/** Файл картинки: HEIC вне Safari браузер не откроет — просим JPG */
export function imageFileProblem(file: { name: string; type: string }): string | null {
  const t = (file.type || '').toLowerCase();
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  if (t.includes('heic') || t.includes('heif') || ext === 'heic' || ext === 'heif') {
    return 'Этот браузер не открывает HEIC. Сохрани фото как JPG или загрузи с iPhone через Safari.';
  }
  if (!t.startsWith('image/') && !['jpg', 'jpeg', 'png', 'webp', 'gif'].includes(ext)) {
    return 'Нужна картинка: JPG, PNG или WebP.';
  }
  return null;
}

/** Ошибка загрузки (PhotoUploadError.reason) → текст */
export function imageUploadErrorText(reason: string | undefined): string {
  switch (reason) {
    case 'limit':
      return 'Сегодня загружено слишком много фото. Попробуй завтра.';
    case 'too_large':
      return 'Картинка слишком большая даже после сжатия. Возьми другую.';
    case 'decode':
      return 'Не удалось открыть картинку. Сохрани её как JPG и попробуй ещё раз.';
    case 'unavailable':
      return 'Загрузка картинок сейчас недоступна. Попробуй позже.';
    case 'blocked':
      return 'Хранилище картинок не принимает загрузку с этого адреса сайта (настройка CORS). Открой кабинет на flashlycards.app/teach или напиши нам.';
    default:
      return 'Картинка не загрузилась. Проверь интернет и попробуй ещё раз.';
  }
}

// ——— Текст для чтения (Tests 74) ———

/** Почему к заданию нельзя добавить текст: аудио и текст вместе нельзя (Tests 73) */
export function textBlockedNote(ex: Exercise): string | null {
  return ex.audio ? 'У задания уже есть аудио. Текст и аудио в одном задании — нельзя.' : null;
}

/** Почему к заданию нельзя добавить аудио: уже есть текст */
export function audioBlockedNote(ex: Exercise): string | null {
  return ex.text ? 'У задания уже есть текст. Текст и аудио в одном задании — нельзя.' : null;
}

/** Правка текста: пустые заголовок и текст — текста нет (undefined) */
export function nextText(
  current: Exercise['text'],
  patch: { title?: string; body?: string }
): Exercise['text'] {
  const title = patch.title ?? current?.title ?? '';
  const body = patch.body ?? current?.body ?? '';
  if (!title.trim() && !body.trim()) return undefined;
  return { ...(title ? { title } : {}), body };
}

/** «1 240 из 3 000» — счётчик знаков текста */
export function textCountText(body: string | undefined): string {
  const fmt = (n: number) => n.toLocaleString('ru-RU').replace(/\u00a0/g, ' ');
  return `${fmt((body ?? '').length)} из ${fmt(LIMITS.text)}`;
}

/** Абзацы текста для показа: строки, пустая строка — разрыв (null) */
export function textParagraphs(body: string): (string | null)[] {
  return body.split('\n').map((l) => (l.trim() ? l.trim() : null));
}
