/**
 * Тест с пропусками у ученика (plan/new/test_builder.md, этап 4): типы ответа сервера
 * (api/_handlers/worksheet/student.js) и чистые правила экрана. Проверяет ответы сервер —
 * в телефоне верных ответов нет (studentView).
 */
import { pluralize } from '@/utils';

/** Пропуск в предложении: «пишет» или «выбор» (варианты уже в порядке ученика) */
export type ViewGap =
  | { gap: string; kind: 'write' }
  | { gap: string; kind: 'choice'; options: { i: number; text: string }[] };
export type ViewPart = string | ViewGap;

export interface ViewItem {
  id: string;
  hint?: string;
  parts: ViewPart[];
  /** Диалог (Tests 47, сервер шлёт при v ≥ 3): имя говорящего, перевод, строка без пропуска */
  speaker?: string;
  translation?: string;
  context?: boolean;
  /** Картинка вопроса (Tests 66): ключ R2 и описание для незрячих */
  image?: { key: string; alt?: string };
}
/** «Собери предложение»: мест = slots, плитки уже перемешаны (одинаковые слова — свой id) */
export interface ViewOrderItem {
  id: string;
  kind: 'order';
  prompt?: string;
  slots: number;
  tiles: { id: string; text: string }[];
}
export interface ViewExercise {
  id: string;
  title: string;
  instruction: string;
  items: (ViewItem | ViewOrderItem)[];
  /** Банк слов (Tests 29): пропуски «пишет» заполняются плитками (экран 5, Tests 34).
   *  'order' — «Собери предложение» (Tests 30): items — ViewOrderItem (экраны 7–8, Tests 35).
   *  'tf' — «Верно / неверно» (Tests 42): в предложении текст и один выбор, кнопки — TfStatement */
  mode?: 'bank' | 'order' | 'tf';
  /** Вид «Диалог» (Tests 47): реплики с именами */
  layout?: 'dialog' | 'match';
  /** Аудио задания (Tests 58): ключ R2, длительность, сколько раз слушать (null — без ограничений) */
  audio?: { key: string; durationSec: number; plays: 1 | 2 | null; liveOnly?: boolean };
  /** Картинки (Tests 66): над вопросом или плитками 2 в ряд */
  imageLayout?: 'above' | 'tiles';
  /** Текст для чтения (Tests 73): строки через «\n», пустая — между абзацами */
  text?: { title?: string; body: string };
  /** Плитки в порядке ученика; одинаковые слова — разные плитки (свой id) */
  bank?: { id: string; text: string }[];
  /** В банке есть лишние слова — «Есть лишние» */
  hasExtra?: boolean;
}
export interface WorksheetView {
  id: string;
  exercises: ViewExercise[];
}

/** Ответ на сборку (Tests 35): слова по местам; done — нажал «Готово» (иначе черновик) */
export interface OrderAnswer {
  w: string[];
  done: boolean;
}
export type AnswerValue = string | number | OrderAnswer;
/** Ответы: «пишет» — текст, «выбор» — исходный номер варианта, сборка — по id предложения */
export type WorksheetAnswers = Record<string, AnswerValue>;

export interface WorksheetSession {
  attempt: {
    variant: string;
    startedAt: string;
    deadlineAt: string | null;
    submittedAt: string | null;
    answers: WorksheetAnswers;
    awayCount: number;
    /** Тест закончился из-за выхода из приложения (Tests 28); старый сервер не присылает */
    exitEnded?: boolean;
    /** Сколько раз включали аудио задания: { exerciseId: n } (Tests 59) */
    plays?: Record<string, number>;
  };
  test: {
    title: string;
    lang: 'en' | 'de' | null;
    mode: 'homework' | 'live';
    dueAt: string;
    reveal: 'full' | 'score' | 'none';
    exitControl: boolean;
    /** «Выход завершает тест» (Tests 28): на уроке ушёл дольше 3 с — тест сдан */
    exitLock?: boolean;
    gaps: number;
    /** null — тест уже сдан */
    view: WorksheetView | null;
  };
  serverNow: string;
}

export const isViewGap = (p: ViewPart): p is ViewGap => typeof p !== 'string';
export const isViewOrder = (it: ViewItem | ViewOrderItem): it is ViewOrderItem =>
  (it as ViewOrderItem).kind === 'order';
export const isOrderAnswer = (v: AnswerValue | undefined): v is OrderAnswer =>
  typeof v === 'object' && v !== null && Array.isArray(v.w);

/** Ответ worksheet-submit (Tests 18) */
export interface WorksheetSubmitResult {
  submitted: true;
  /** Сервер сдал раньше (время вышло, учитель закончил урок) */
  already: boolean;
  reveal: 'full' | 'score' | 'none';
  /** null — учитель скрыл итоги до срока */
  score: number | null;
  late: boolean;
  diamonds: number;
  /** Можно пройти ещё раз */
  retake: boolean;
}

/** Пропуск по порядку: номер (1…), где стоит, вид */
export interface GapRef {
  gap: ViewGap;
  number: number;
  exercise: number;
  item: number;
  /** «Пишет» в упражнении-банке (Tests 34): заполняется плиткой, без клавиатуры */
  bank: boolean;
  /** Утверждение «Верно / неверно» (Tests 44): кнопки в списке, без шторки */
  tf?: boolean;
}

/** Утверждение «Верно / неверно»: единственный выбор предложения */
export function tfGapOf(item: ViewItem): Extract<ViewGap, { kind: 'choice' }> | null {
  const gap = item.parts.find(isViewGap);
  return gap && gap.kind === 'choice' ? gap : null;
}
/** Текст утверждения без пропуска */
export const tfTextOf = (item: ViewItem): string =>
  item.parts
    .filter((p): p is string => typeof p === 'string')
    .join('')
    .trim();

/** Предложение-сборка по порядку: номер — сквозной вместе с пропусками */
export interface OrderRef {
  item: ViewOrderItem;
  number: number;
  exercise: number;
  index: number;
}

/** Пропуски и сборки в порядке документа — номера сквозные, как у учителя (listUnits) */
function walkUnits(view: WorksheetView) {
  const gaps: GapRef[] = [];
  const orders: OrderRef[] = [];
  let n = 0;
  view.exercises.forEach((ex, e) =>
    ex.items.forEach((it, i) => {
      if (isViewOrder(it)) {
        orders.push({ item: it, number: ++n, exercise: e, index: i });
        return;
      }
      it.parts.forEach((p) => {
        if (isViewGap(p)) {
          const bank = ex.mode === 'bank' && p.kind === 'write';
          const tf = ex.mode === 'tf';
          gaps.push({ gap: p, number: ++n, exercise: e, item: i, bank, ...(tf ? { tf } : {}) });
        }
      });
    })
  );
  return { gaps, orders };
}

/** Все пропуски варианта по порядку — нумерация как у учителя (сквозная, со сборками) */
export function listViewGaps(view: WorksheetView): GapRef[] {
  return walkUnits(view).gaps;
}

/** Все предложения-сборки варианта (Tests 35) */
export function listViewOrders(view: WorksheetView): OrderRef[] {
  return walkUnits(view).orders;
}

/** Вопросов всего: пропуски + сборки («Заполнено N из M») */
export function unitCount(view: WorksheetView): number {
  const { gaps, orders } = walkUnits(view);
  return gaps.length + orders.length;
}

/** Есть ли ответ: пустая строка и пробелы — нет; сборка — хоть одно слово (черновик тоже) */
export const isFilled = (v: AnswerValue | undefined): boolean =>
  typeof v === 'number' ||
  (typeof v === 'string' && v.trim() !== '') ||
  (isOrderAnswer(v) && v.w.length > 0);

/** Заполнено: пропуски с ответом и сборки после «Готово» (черновик не считается) */
export function filledCount(view: WorksheetView, answers: WorksheetAnswers): number {
  const { gaps, orders } = walkUnits(view);
  const g = gaps.filter((x) => isFilled(answers[x.gap.gap])).length;
  const o = orders.filter((x) => orderStatus(answers[x.item.id]) === 'done').length;
  return g + o;
}

/**
 * Следующий пустой пропуск после gapId (по кругу); все заполнены — null.
 * С exercise — только внутри этого задания (страницы, Tests 38).
 */
export function nextEmptyGap(
  view: WorksheetView,
  answers: WorksheetAnswers,
  gapId: string | null,
  exercise?: number
): GapRef | null {
  const all = listViewGaps(view).filter((g) => exercise === undefined || g.exercise === exercise);
  const from = gapId ? all.findIndex((g) => g.gap.gap === gapId) : -1;
  for (let k = 1; k <= all.length; k++) {
    const g = all[(from + k) % all.length];
    if (g.gap.gap !== gapId && !isFilled(answers[g.gap.gap])) return g;
  }
  return null;
}

// ─── Задание на странице (Tests 38) ───

/** Сколько вопросов в каждом задании и сколько заполнено (кружки заданий) */
export function exerciseProgress(
  view: WorksheetView,
  answers: WorksheetAnswers
): { total: number; filled: number }[] {
  const out = view.exercises.map(() => ({ total: 0, filled: 0 }));
  const { gaps, orders } = walkUnits(view);
  for (const g of gaps) {
    out[g.exercise].total++;
    if (isFilled(answers[g.gap.gap])) out[g.exercise].filled++;
  }
  for (const o of orders) {
    out[o.exercise].total++;
    if (orderStatus(answers[o.item.id]) === 'done') out[o.exercise].filled++;
  }
  return out;
}

/** Сохранённая страница в пределах теста (тест могли поменять — страниц стало меньше) */
export const clampPage = (page: unknown, pages: number): number =>
  typeof page === 'number' && Number.isInteger(page) && page >= 0 && page < pages ? page : 0;

// ─── Предложение в шторке выбора (Tests 39) ───

export interface SentenceSegment {
  text: string;
  /** text — слова; answer — ответ в другом пропуске; current — пропуск, который выбирают */
  kind: 'text' | 'answer' | 'current';
  /** Пропуск без ответа — показываем «___» */
  empty?: boolean;
}

/** Ответ в пропуске текстом: «пишет» — как написал, «выбор» — текст варианта */
function gapText(p: ViewGap, v: AnswerValue | undefined): string | null {
  if (p.kind === 'choice') return p.options.find((o) => o.i === v)?.text ?? null;
  return typeof v === 'string' && v.trim() ? v.trim() : null;
}

/**
 * Предложение целиком для шторки выбора: слова как есть, в других пропусках — ответы ученика
 * (пусто — «___»), текущий пропуск отдельно, подсказка в скобках в конце.
 */
export function sentenceSegments(
  item: ViewItem,
  answers: WorksheetAnswers,
  currentGap: string
): SentenceSegment[] {
  const out: SentenceSegment[] = [];
  for (const p of item.parts) {
    if (!isViewGap(p)) {
      if (p) out.push({ text: p, kind: 'text' });
      continue;
    }
    const given = gapText(p, answers[p.gap]);
    out.push({
      text: given ?? '___',
      kind: p.gap === currentGap ? 'current' : 'answer',
      ...(given ? {} : { empty: true }),
    });
  }
  if (item.hint) out.push({ text: ` (${item.hint})`, kind: 'text' });
  return out;
}

/** То же одной строкой — для VoiceOver: текущий пропуск — «пропуск» */
export function sentenceLabel(segments: SentenceSegment[]): string {
  return segments
    .map((s) => (s.kind === 'current' && s.empty ? 'пропуск' : s.text))
    .join('')
    .replace(/\s+/g, ' ')
    .trim();
}

// ─── Банк слов (Tests 34, экран 5) ───

/** Плитка банка: свободна или стоит в пропуске usedBy */
export interface BankTile {
  id: string;
  text: string;
  usedBy: string | null;
}

/** Пропуски «пишет» упражнения-банка по порядку */
export function bankGapIds(ex: ViewExercise): string[] {
  if (ex.mode !== 'bank') return [];
  const out: string[] = [];
  for (const it of ex.items) {
    if (isViewOrder(it)) continue;
    for (const p of it.parts) if (isViewGap(p) && p.kind === 'write') out.push(p.gap);
  }
  return out;
}

/**
 * Какие плитки заняты. Ответ хранится текстом (как у «пишет»), поэтому одинаковые слова
 * раздаём по порядку: первый пропуск с «haben» занимает первую плитку «haben», второй — вторую.
 * Ответ, для которого плитки нет (старый черновик), плитку не занимает.
 */
export function bankTiles(ex: ViewExercise, answers: WorksheetAnswers): BankTile[] {
  const tiles: BankTile[] = (ex.bank ?? []).map((t) => ({ ...t, usedBy: null }));
  for (const gapId of bankGapIds(ex)) {
    const v = answers[gapId];
    if (typeof v !== 'string' || !v) continue;
    const free = tiles.find((t) => t.usedBy === null && t.text === v);
    if (free) free.usedBy = gapId;
  }
  return tiles;
}

/** Следующий пустой пропуск банка после from (по кругу, внутри упражнения); нет — null */
export function nextEmptyBankGap(
  ex: ViewExercise,
  answers: WorksheetAnswers,
  from: string | null
): string | null {
  const ids = bankGapIds(ex);
  const at = from ? ids.indexOf(from) : -1;
  for (let k = 1; k <= ids.length; k++) {
    const id = ids[(at + k) % ids.length];
    if (id !== from && !isFilled(answers[id])) return id;
  }
  return null;
}

/**
 * Нажали свободную плитку: слово встаёт в активный пропуск (или в первый пустой), активным
 * становится следующий пустой. Активный был заполнен — слово заменяется (старое вернётся в банк).
 * null — ставить некуда (все заполнены, активного нет).
 */
export function placeTile(
  ex: ViewExercise,
  answers: WorksheetAnswers,
  active: string | null,
  text: string
): { gapId: string; answers: WorksheetAnswers; next: string | null } | null {
  const ids = bankGapIds(ex);
  const gapId = active && ids.includes(active) ? active : nextEmptyBankGap(ex, answers, null);
  if (!gapId) return null;
  const next = { ...answers, [gapId]: text };
  return { gapId, answers: next, next: nextEmptyBankGap(ex, next, gapId) };
}

/** Подпись пропуска банка для VoiceOver: «Пропуск 3, пустой» / «Пропуск 3: haben» */
export function bankGapLabel(
  number: number,
  value: string | number | undefined,
  speaker?: string
): string {
  const gap = speaker ? `${speaker}: пропуск ${number}` : `Пропуск ${number}`;
  return typeof value === 'string' && value
    ? `${gap}: ${value}. Нажми, чтобы вернуть слово`
    : `${gap}, пустой`;
}

/** VoiceOver пары сопоставления (Tests 55): «Пара 2: die Katze — пусто» */
export function pairGapLabel(number: number, left: string, value: string | number | undefined) {
  return typeof value === 'string' && value
    ? `Пара ${number}: ${left} — ${value}. Нажми, чтобы вернуть`
    : `Пара ${number}: ${left} — пусто`;
}

/**
 * Банк фраз (Tests 49): есть плитка длиннее 2 слов — банк списком во всю ширину, пропуск-фраза
 * отдельной строкой. Короткие слова — как раньше, рядом плиток.
 */
export function isPhraseBank(ex: Pick<ViewExercise, 'mode' | 'bank'> | null | undefined): boolean {
  return ex?.mode === 'bank' && (ex.bank ?? []).some((t) => t.text.trim().split(/\s+/).length > 2);
}

/** Номера строк задания: у строк без пропуска (Tests 49) номера нет — null */
export function lineNumbers(items: ViewExercise['items']): (number | null)[] {
  let n = 0;
  return items.map((it) => (!isViewOrder(it) && it.context ? null : ++n));
}

// ─── «Собери предложение» (Tests 35, экраны 7–8) ───

export type OrderStatus = 'empty' | 'draft' | 'done';

/** Пусто / «Собираешь…» / собрано */
export function orderStatus(v: AnswerValue | undefined): OrderStatus {
  if (!isOrderAnswer(v) || !v.w.length) return 'empty';
  return v.done ? 'done' : 'draft';
}

/** Слова ответа (пусто — []) */
export const orderWords = (v: AnswerValue | undefined): string[] => (isOrderAnswer(v) ? v.w : []);

/** Плитка сборки: в банке (place null) или на месте place (0…) */
export interface OrderTile {
  id: string;
  text: string;
  place: number | null;
}

/**
 * Плитки предложения и где они стоят. Ответ хранится словами, поэтому одинаковые слова раздаём по
 * порядку: первое «die» на местах берёт первую плитку «die». Слово без плитки (чужой черновик) —
 * без плитки, его отбросит `cleanOrderWords`.
 */
export function orderTileState(item: ViewOrderItem, words: string[]): OrderTile[] {
  const tiles: OrderTile[] = item.tiles.map((t) => ({ ...t, place: null }));
  words.forEach((w, i) => {
    const free = tiles.find((t) => t.place === null && t.text === w);
    if (free) free.place = i;
  });
  return tiles;
}

/** Только слова из своих плиток (с повторами) и не больше мест — так примет сервер */
export function cleanOrderWords(item: ViewOrderItem, words: string[]): string[] {
  const left = new Map<string, number>();
  for (const t of item.tiles) left.set(t.text, (left.get(t.text) ?? 0) + 1);
  const out: string[] = [];
  for (const w of words) {
    const n = left.get(w) ?? 0;
    if (!n || out.length >= item.slots) continue;
    left.set(w, n - 1);
    out.push(w);
  }
  return out;
}

/** Плитка из банка — в первое пустое место (места заполняются по порядку). Мест нет — null */
export function addOrderWord(item: ViewOrderItem, words: string[], text: string): string[] | null {
  if (words.length >= item.slots) return null;
  const next = cleanOrderWords(item, [...words, text]);
  return next.length > words.length ? next : null;
}

/** Нажали слово на месте at — вернуть в банк, места справа сдвигаются */
export const removeOrderWord = (words: string[], at: number): string[] =>
  words.filter((_w, i) => i !== at);

/** Ответ после правки: изменили слова — снова черновик; пусто — ответа нет */
export function orderAnswer(words: string[], done = false): OrderAnswer | null {
  return words.length ? { w: words, done } : null;
}

/** Подпись поля в списке (экран 7) */
export function orderFieldText(v: AnswerValue | undefined, slots: number): string {
  const st = orderStatus(v);
  if (st === 'empty') return 'Нажми, чтобы собрать';
  const w = orderWords(v);
  return st === 'done' ? w.join(' ') : `Собираешь… ${w.length} из ${slots}`;
}

/** Подпись для VoiceOver: «Предложение 4: собрано. Ich habe …» */
export function orderFieldLabel(number: number, v: AnswerValue | undefined, slots: number): string {
  const st = orderStatus(v);
  const w = orderWords(v);
  if (st === 'empty') return `Предложение ${number}, не собрано. Нажми, чтобы собрать`;
  if (st === 'draft') {
    return `Предложение ${number}: собираешь, ${w.length} из ${slots}. ${w.join(' ')}`;
  }
  return `Предложение ${number}: собрано. ${w.join(' ')}`;
}

/** Вставить символ (ä ö ü ß) на место курсора/выделения; → новый текст и позиция курсора */
export function insertAt(
  text: string,
  selection: { start: number; end: number } | null,
  insert: string
): { text: string; cursor: number } {
  const start = Math.max(0, Math.min(selection?.start ?? text.length, text.length));
  const end = Math.max(start, Math.min(selection?.end ?? start, text.length));
  return { text: text.slice(0, start) + insert + text.slice(end), cursor: start + insert.length };
}

/**
 * Ответы при входе: с сервера и неотправленные из телефона. Локальные новее (сервер получает их
 * раз в 5 с), поэтому побеждают; пустая локальная строка — тоже ответ (ученик стёр).
 */
export function mergeAnswers(
  server: WorksheetAnswers,
  local: WorksheetAnswers | undefined
): WorksheetAnswers {
  const out: WorksheetAnswers = { ...server };
  for (const [k, v] of Object.entries(local || {})) {
    if (isFilled(v)) out[k] = v;
    else delete out[k];
  }
  return out;
}

/** Только непустые ответы — так шлём на сервер */
export function compactAnswers(answers: WorksheetAnswers): WorksheetAnswers {
  return Object.fromEntries(Object.entries(answers).filter(([, v]) => isFilled(v)));
}

/** Секунд до конца попытки по серверным часам; null — без ограничения */
export function secondsLeft(
  deadlineAt: string | null,
  now: number,
  offsetMs: number
): number | null {
  if (!deadlineAt) return null;
  return Math.max(0, Math.floor((Date.parse(deadlineAt) - (now + offsetMs)) / 1000));
}

/**
 * Окно «Сдать тест?»: сколько вопросов без ответа. С «Собери предложение» (orders) считаем
 * вопросы: несобранное предложение (без «Готово») тоже не заполнено.
 */
export function submitConfirm(empty: number, orders = false): { title: string; message: string } {
  if (empty === 0) {
    return {
      title: 'Сдать тест?',
      message: `${orders ? 'Все вопросы заполнены' : 'Все пропуски заполнены'}. Исправить после сдачи не получится.`,
    };
  }
  if (orders) {
    return {
      title: `Осталось ${empty} ${pluralize(empty, 'вопрос', 'вопроса', 'вопросов')} без ответа`,
      message:
        'Незаполненный пропуск — ноль баллов. Несобранное предложение проверим как есть. Сдать тест сейчас?',
    };
  }
  return {
    title: `Осталось ${empty} ${pluralize(empty, 'пустой пропуск', 'пустых пропуска', 'пустых пропусков')}`,
    message: 'Пустой пропуск — это ноль баллов. Сдать тест сейчас?',
  };
}

/** Пропуск в разборе (Tests 19): ответ ученика, верный ответ, вердикт */
export interface ReviewGap {
  gap: string;
  number: number;
  given: string | null;
  answer: string;
  verdict: 'correct' | 'half' | 'wrong' | 'none';
  points: number;
}
export interface ReviewItem {
  id: string;
  hint?: string;
  parts: (string | ReviewGap)[];
  speaker?: string;
  translation?: string;
  context?: boolean;
  image?: { key: string; alt?: string };
}
/**
 * Сборка в разборе (Tests 30, сервер studentReview): слова ученика с отметкой «на месте», верный
 * порядок, комментарий учителя. Полный экран — Tests 36; пока простая строка.
 */
export interface ReviewOrderItem {
  id: string;
  kind: 'order';
  number?: number;
  prompt?: string;
  given: { text: string; ok: boolean }[];
  answer: string[];
  verdict: 'correct' | 'partial' | 'wrong' | 'none';
  points: number;
  comment?: string;
}
export interface ReviewExercise {
  id: string;
  title: string;
  instruction: string;
  mode?: 'bank' | 'order' | 'tf';
  layout?: 'dialog' | 'match';
  imageLayout?: 'above' | 'tiles';
  /** Текст аудио — если учитель показывает его в разборе (Tests 58) */
  audioScript?: string;
  /** Текст для чтения (Tests 73) */
  text?: { title?: string; body: string };
  items: (ReviewItem | ReviewOrderItem)[];
}

/** Ответ worksheet-result */
export interface WorksheetResult {
  title: string;
  lang: 'en' | 'de' | null;
  submittedAt: string;
  /** Учитель скрыл итоги до срока */
  hidden: boolean;
  showAt: string | null;
  score: number | null;
  bestScore: number | null;
  points: number | null;
  maxPoints: number | null;
  late: boolean;
  diamonds: number;
  retake: boolean;
  /** Тест закончился из-за выхода из приложения (Tests 28) */
  exitEnded?: boolean;
  /** null — учитель показывает только балл (или итоги скрыты) */
  review: { exercises: ReviewExercise[] } | null;
  /** Адрес R2 для картинок в разборе (Tests 71); старый сервер не присылает */
  mediaBaseUrl?: string | null;
  /** Разбор уже показывали после сдачи — второй раз только балл (Tests 89); старый сервер не шлёт */
  reviewSeen?: boolean;
}

export const isReviewGap = (p: string | ReviewGap): p is ReviewGap => typeof p !== 'string';
export const isReviewOrder = (it: ReviewItem | ReviewOrderItem): it is ReviewOrderItem =>
  (it as ReviewOrderItem).kind === 'order';

/** Разбор: только предложения с ошибками (неверно, полбалла / частично, пусто) */
export function mistakesOnly(exercises: ReviewExercise[]): ReviewExercise[] {
  return exercises
    .map((ex) => ({
      ...ex,
      items: ex.items.filter((it) =>
        isReviewOrder(it)
          ? it.verdict !== 'correct'
          : it.parts.some((p) => isReviewGap(p) && p.verdict !== 'correct')
      ),
    }))
    .filter((ex) => ex.items.length > 0);
}

/** Счёт разбора: верно / полбалла (у сборки — частично) / неверно / пусто */
export function reviewCounts(exercises: ReviewExercise[]) {
  const out = { correct: 0, half: 0, wrong: 0, none: 0 };
  for (const ex of exercises) {
    for (const it of ex.items) {
      if (isReviewOrder(it)) out[it.verdict === 'partial' ? 'half' : it.verdict]++;
      else for (const p of it.parts) if (isReviewGap(p)) out[p.verdict]++;
    }
  }
  return out;
}

/** Оценка сборки в разборе (экран 9): «верно» / «0,7 из 1» / «неверно» / «не собрано» */
export function orderVerdictText(item: ReviewOrderItem): string {
  if (item.verdict === 'correct') return 'верно';
  if (item.verdict === 'partial') return `${String(item.points).replace('.', ',')} из 1`;
  return item.verdict === 'wrong' ? 'неверно' : 'не собрано';
}

/** Точка в конце фразы, если там ещё нет знака (предложения сами кончаются на «.», «?») */
const endDot = (t: string) => (/[.!?…]$/.test(t.trim()) ? t.trim() : `${t.trim()}.`);

/** Подпись сборки в разборе для VoiceOver: оценка, что собрал, сколько на месте, верно, учитель */
export function orderReviewLabel(item: ReviewOrderItem): string {
  const verdict = orderVerdictText(item);
  const out = [
    endDot(
      `Предложение${item.number ? ` ${item.number}` : ''}: ${
        item.verdict === 'partial' ? `частично, ${verdict}` : verdict
      }`
    ),
  ];
  if (item.prompt) out.push(endDot(`Перевод: ${item.prompt}`));
  if (item.given.length) {
    out.push(endDot(`Ты собрал: ${item.given.map((g) => g.text).join(' ')}`));
    if (item.verdict !== 'correct') {
      const ok = item.given.filter((g) => g.ok).length;
      out.push(`На месте ${ok} из ${item.answer.length}.`);
    }
  }
  if (item.verdict !== 'correct') out.push(endDot(`Правильно: ${item.answer.join(' ')}`));
  if (item.comment) out.push(endDot(`Учитель: ${item.comment}`));
  return out.join(' ');
}

/** «2,5 из 4» — баллы с половинками через запятую */
export const pointsText = (points: number, max: number) =>
  `${String(points).replace('.', ',')} из ${max}`;

// ─── Аудио в задании (Tests 62) ────────────────────────────────────────────

export type ViewAudio = NonNullable<ViewExercise['audio']>;

/** Ответ worksheet-prepare: аудио и картинки всех вариантов (Tests 69) и адрес R2 */
export interface WorksheetAudioFiles {
  files: { key: string; durationSec: number }[];
  /** Ключи картинок вопросов; старый сервер не присылает */
  images?: string[];
  baseUrl: string | null;
}

/** Сколько прослушиваний осталось; null — без ограничений */
export function audioLeft(audio: ViewAudio, played: number): number | null {
  return audio.plays === null ? null : Math.max(0, audio.plays - played);
}

/** Можно включить с начала (паузу продолжить можно всегда) */
export function canStartAudio(audio: ViewAudio, played: number): boolean {
  if (audio.liveOnly) return false;
  const left = audioLeft(audio, played);
  return left === null || left > 0;
}

/** 134 → «2:14» */
export function audioClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** «осталось 1 прослушивание» / «прослушивания закончились» / «без ограничений» */
export function audioLeftText(audio: ViewAudio, played: number): string {
  if (audio.liveOnly) return 'аудио включит учитель';
  const left = audioLeft(audio, played);
  if (left === null) return 'слушать можно сколько угодно';
  if (left === 0) return 'прослушивания закончились';
  return `осталось ${left} ${pluralize(left, 'прослушивание', 'прослушивания', 'прослушиваний')}`;
}

/** VoiceOver: «Аудио, 2 минуты 14 секунд, осталось 1 прослушивание» */
export function audioA11yLabel(audio: ViewAudio, played: number): string {
  const total = Math.max(0, Math.round(audio.durationSec));
  const m = Math.floor(total / 60);
  const s = total % 60;
  const parts = [
    m ? `${m} ${pluralize(m, 'минута', 'минуты', 'минут')}` : '',
    s || !m ? `${s} ${pluralize(s, 'секунда', 'секунды', 'секунд')}` : '',
  ].filter(Boolean);
  return `Аудио, ${parts.join(' ')}, ${audioLeftText(audio, played)}`;
}

/** Счётчик телефона и сервера: берём большее (не дошедшее прослушивание не возвращается) */
export function mergePlays(
  server: Record<string, number> | undefined,
  local: Record<string, number> | null | undefined
): Record<string, number> {
  const out: Record<string, number> = { ...(server || {}) };
  for (const [k, n] of Object.entries(local || {})) {
    if (Number.isFinite(n) && n > (out[k] ?? 0)) out[k] = n;
  }
  return out;
}

/** Имя файла в папке приложения: «s/<uuid>.mp3» → «<uuid>.mp3», «p/<uuid>.jpg» → «<uuid>.jpg» */
export function audioFileName(key: string): string {
  return key.replace(/^[sp]\//, '');
}

/** Все файлы теста для скачивания до таймера: аудио и картинки (Tests 69) */
export function testFileKeys(f: WorksheetAudioFiles): string[] {
  return [...f.files.map((x) => x.key), ...(f.images ?? [])];
}

/** Подпись картинки для VoiceOver: описание учителя или «Картинка к вопросу N» */
export function imageA11yLabel(image: { alt?: string }, number: number | null): string {
  const alt = image.alt?.trim();
  if (alt) return `Картинка: ${alt}`;
  return number ? `Картинка к вопросу ${number}` : 'Картинка';
}

// ——— Текст для чтения (Tests 75) ———

/** Вкладка задания с текстом: сам текст или вопросы */
export type ReadingTab = 'text' | 'questions';

/** Абзацы текста: пустые строки — только разрыв между абзацами (gap), не пустой абзац */
export function readingParagraphs(body: string): string[] {
  return body
    .split(/\n\s*\n/)
    .map((p) =>
      p
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean)
        .join('\n')
    )
    .filter(Boolean);
}

/** «Вопросы · 5» — подпись второй вкладки (строки диалога без пропуска не считаем) */
export function readingQuestionsLabel(items: object[]): string {
  const n = items.filter((it) => !(it as { context?: boolean }).context).length;
  return n ? `Вопросы · ${n}` : 'Вопросы';
}

// ——— Вход в тест на уроке по коду (Tests 83) ———

/** Текст ошибки входа по коду в тест на уроке; null — не наш случай (общий текст экзамена) */
export function joinWorksheetError(status: number, reason: string | undefined): string | null {
  if (status === 426) return 'Чтобы открыть этот тест, обнови Flashly.';
  if (status === 403 && reason === 'not_assigned') return 'Этот тест выдан другой группе.';
  return null;
}
