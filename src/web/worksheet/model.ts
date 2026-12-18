/**
 * Модель теста с пропусками для веб-кабинета (plan/new/test_builder.md, этап 3).
 * Правила одни с сервером: берём чистые модули api/_worksheet/* как есть и даём им типы.
 * Сервер проверяет документ ещё раз при сохранении и выдаче — веб только показывает то же заранее.
 */
import { pluralize } from '@/utils';
import * as M from '../../../api/_worksheet/model.js';
import * as C from '../../../api/_worksheet/check.js';
import * as S from '../../../api/_worksheet/settings.js';

export type Lang = 'en' | 'de';
export type GapKind = 'write' | 'choice';
export type GapRules = { caseSensitive: boolean; umlaut: boolean; typoHalf: boolean };

export type WriteGap = {
  gap: string;
  kind: 'write';
  answers: string[];
  rules?: Partial<GapRules>;
  accepted?: string[];
};
export type ChoiceGap = {
  gap: string;
  kind: 'choice';
  options: string[];
  correct: number;
  shuffle?: boolean;
  accepted?: number[];
};
export type Gap = WriteGap | ChoiceGap;
export type Part = string | Gap;
export type Item = {
  id: string;
  hint?: string;
  parts: Part[];
  /** Строка без пропуска (Tests 47): не нумеруется, баллов не даёт */
  context?: boolean;
  /** Диалог: имя говорящего (без «:») и перевод реплики */
  speaker?: string;
  translation?: string;
  /** Картинка вопроса (Tests 66): ключ R2 p/<uuid>.jpg, описание для незрячих */
  image?: ItemImage;
};
export type ItemImage = { key: string; alt?: string };
/** Текст для чтения у упражнения (Tests 73) */
export type ExerciseText = { title?: string; body: string };

export type ImageLayout = 'above' | 'tiles';
/** «Собери предложение» (Tests 30): слова по местам, допустимые порядки, лишние плитки */
export type OrderItem = {
  id: string;
  kind: 'order';
  prompt?: string;
  words: string[];
  acceptOrders?: string[][];
  distractors?: string[];
  comment?: string;
  /** «Засчитать всем» — порядки, принятые учителем */
  accepted?: string[][];
};
export type AnyItem = Item | OrderItem;
export const isOrderItem = (item: AnyItem): item is OrderItem =>
  (item as OrderItem).kind === 'order';
/** «3 пропуска» или, если есть сборка, «5 вопросов» (пропуски + предложения) */
export function questionsText(gaps: number, order = 0): string {
  const n = gaps + order;
  return order
    ? `${n} ${pluralize(n, 'вопрос', 'вопроса', 'вопросов')}`
    : `${n} ${pluralize(n, 'пропуск', 'пропуска', 'пропусков')}`;
}

/** Части предложения с пропусками; у сборки — пусто */
export const partsOf = (item: AnyItem): Part[] => (isOrderItem(item) ? [] : item.parts);
/** Вопросов в предложении: пропусков в нём или 1 у сборки */
export const unitsOf = (item: AnyItem): number =>
  isOrderItem(item) ? 1 : item.parts.filter((p) => typeof p !== 'string').length;
export type Exercise = {
  id: string;
  title: string;
  instruction?: string;
  defaultKind?: GapKind;
  /** Банк слов (Tests 29), «Собери предложение» (Tests 30) или «True / False» (Tests 42) */
  mode?: 'bank' | 'order' | 'tf';
  /** «True / False»: третий вариант «нет в тексте» */
  notGiven?: boolean;
  bank?: { distractors: string[] };
  /** «Собери»: перевод не показываем */
  hideTranslation?: boolean;
  /** «Собери»: всё или ничего, без доли балла */
  strict?: boolean;
  /** Вид (только оформление): «Диалог» (Tests 47) или «Сопоставление» (Tests 53, с банком) */
  layout?: 'dialog' | 'match';
  /** Диалог: перевод реплик виден ученику (по умолчанию нет) */
  showTranslation?: boolean;
  /** Аудио задания (Tests 58) */
  audio?: ExerciseAudio;
  /** Картинки (Tests 66): над вопросом или плитками 2 в ряд */
  imageLayout?: ImageLayout;
  /** Текст для чтения (Tests 73): строки через «\n», пустая — между абзацами */
  text?: ExerciseText;
  /** Пропуски или (в mode 'order') предложения-сборки */
  items: AnyItem[];
};
/** Аудио задания (Tests 58): plays — сколько раз слушать (null — без ограничений) */
export type ExerciseAudio = {
  key: string;
  durationSec: number;
  plays: 1 | 2 | null;
  script?: string;
  showScript?: boolean;
  liveOnly?: boolean;
};
export type Variant = { id: string; exercises: Exercise[] };
export type Content = { v: 1; lang: Lang; variants: Variant[] };

export type MarkupError = { line: number; code: string; message: string };
export type ValidationError = {
  code: string;
  message: string;
  where: { variant?: string; exercise?: number; item?: number; gap?: string };
};
export type GapRef = {
  gap: Gap;
  number: number;
  exercise: number;
  item: number;
  /** «Пишет» в упражнении-банке (Tests 29) */
  bank: boolean;
};
export type Stats = {
  exercises: number;
  items: number;
  gaps: number;
  write: number;
  choice: number;
  /** Сколько из write заполняются плитками банка (Tests 29) */
  bank: number;
  /** Предложений «Собери» — по баллу каждое (Tests 30) */
  order: number;
  maxPoints: number;
};
export type Verdict = 'correct' | 'half' | 'wrong' | 'none';
export type GapCheck = { verdict: Verdict; accepted: boolean; points: number };
export type StudentGap =
  | { gap: string; kind: 'write' }
  | { gap: string; kind: 'choice'; options: { i: number; text: string }[] };
export type StudentItem = {
  id: string;
  hint?: string;
  parts: (string | StudentGap)[];
  /** Диалог (Tests 47): приложению уровня 3 */
  speaker?: string;
  translation?: string;
  context?: boolean;
  image?: ItemImage;
};
/** «Собери» у ученика: мест столько, сколько слов; плитки уже перемешаны */
export type StudentOrderItem = {
  id: string;
  kind: 'order';
  prompt?: string;
  slots: number;
  tiles: { id: string; text: string }[];
};
/** Ответ на «Собери»: слова по местам; done — ученик нажал «Готово» */
export type OrderAnswer = { w: string[]; done: boolean };
export type OrderCheck = {
  verdict: 'correct' | 'partial' | 'wrong' | 'none';
  accepted: boolean;
  points: number;
  right: number;
  total: number;
  order: string[];
};
export type StudentExercise = {
  id: string;
  title: string;
  instruction: string;
  items: (StudentItem | StudentOrderItem)[];
  /** Банк слов (Tests 29): плитки в порядке ученика; 'order' — «Собери» (Tests 30); 'tf' —
   * «True / False» (Tests 42), варианты в постоянном порядке */
  mode?: 'bank' | 'order' | 'tf';
  /** Вид «Диалог» (Tests 47) */
  layout?: 'dialog' | 'match';
  /** Аудио задания (Tests 58): без текста */
  audio?: { key: string; durationSec: number; plays: 1 | 2 | null; liveOnly?: boolean };
  imageLayout?: ImageLayout;
  text?: ExerciseText;
  bank?: { id: string; text: string }[];
  hasExtra?: boolean;
};
export type StudentVariant = { id: string; exercises: StudentExercise[] };

type IdFactory = { next: (prefix: 'e' | 'i' | 'g') => string };

export const LANGS = M.LANGS as unknown as Lang[];
export const LIMITS = M.LIMITS as unknown as {
  variants: number;
  exercises: number;
  gaps: number;
  minOptions: number;
  maxOptions: number;
  bankDistractors: number;
  orderWords: number;
  orderDistractors: number;
  orderOrders: number;
  prompt: number;
  comment: number;
  sentence: number;
  answer: number;
  bankAnswer: number;
  audioSec: number;
  audioScript: number;
  text: number;
  textTitle: number;
  images: number;
  imageAlt: number;
  matchMin: number;
  matchMax: number;
  speaker: number;
  translation: number;
  hint: number;
  title: number;
  instruction: number;
};
export const TIME_PRESETS = S.TIME_PRESETS as unknown as number[];
export const TIME_LIMIT_MIN = S.TIME_LIMIT_MIN as unknown as number;
export const TIME_LIMIT_MAX = S.TIME_LIMIT_MAX as unknown as number;

export const isGap = M.isGap as unknown as (part: unknown) => part is Gap;
export const defaultRules = M.defaultRules as unknown as (lang: Lang) => GapRules;
export const gapRules = M.gapRules as unknown as (gap: Gap, lang: Lang) => GapRules;
export const emptyContent = M.emptyContent as unknown as (lang?: Lang) => Content;
export const makeIdFactory = M.makeIdFactory as unknown as (content: Content) => IdFactory;
export const parseMarkup = M.parseMarkup as unknown as (
  text: string,
  opts?: { ids?: IdFactory; lang?: Lang; dialog?: boolean; keepContext?: boolean }
) => { exercises: Exercise[]; errors: MarkupError[] };
export const toMarkup = M.toMarkup as unknown as (exercises: Exercise[]) => string;
export const listGaps = M.listGaps as unknown as (variant: Variant | null | undefined) => GapRef[];
export const stats = M.stats as unknown as (variant: Variant | null | undefined) => Stats;
export const recommendedMinutes = M.recommendedMinutes as unknown as (variant: Variant) => number;
export const findVariant = M.findVariant as unknown as (
  content: Content,
  id: string
) => Variant | null;
export const nextVariantId = M.nextVariantId as unknown as (content: Content) => string | null;
export const validate = M.validate as unknown as (content: Content) => ValidationError[];
export const studentView = M.studentView as unknown as (
  variant: Variant,
  seed: number,
  opts?: { v?: number }
) => StudentVariant;
export const copyVariant = M.copyVariant as unknown as (
  content: Content,
  fromId: string
) => { content: Content; variantId: string } | null;

export const checkGap = C.checkGap as unknown as (
  gap: Gap,
  response: unknown,
  lang: Lang,
  opts?: { bank?: boolean }
) => GapCheck;
export const checkOrder = C.checkOrder as unknown as (
  item: OrderItem,
  response: unknown,
  opts?: { strict?: boolean }
) => OrderCheck;
/** Единица проверки (Tests 31): пропуск или предложение-сборка, номера сквозные */
export type UnitRef = {
  id: string;
  kind: GapKind | 'order';
  number: number;
  exercise: number;
  item: number;
  gap?: Gap;
  bank?: boolean;
  order?: OrderItem;
  ex: Exercise;
};
export const listUnits = M.listUnits as unknown as (
  variant: Variant | null | undefined
) => UnitRef[];
export const needsNewApp = M.needsNewApp as unknown as (
  content: Content | null | undefined
) => boolean;
export const orderToMarkup = M.orderToMarkup as unknown as (item: OrderItem) => string;
export const tfToMarkup = M.tfToMarkup as unknown as (item: Item) => string;
export const TF_LABELS = M.TF_LABELS as unknown as Record<Lang, string[]>;
export const tfOptions = M.tfOptions as unknown as (lang: Lang, notGiven?: boolean) => string[];
export const isTf = M.isTf as unknown as (exercise: Exercise | null | undefined) => boolean;
export const imageKeys = M.imageKeys as unknown as (content: Content) => string[];
export const requiredLevel = M.requiredLevel as unknown as (content: Content) => number;
export const isContext = M.isContext as unknown as (item: AnyItem | null | undefined) => boolean;
export const DIALOG_APP_LEVEL = M.DIALOG_APP_LEVEL as unknown as number;
export const splitSpeaker = M.splitSpeaker as unknown as (
  text: string
) => { name: string; rest: string } | null;
export const isBank = M.isBank as unknown as (exercise: Exercise | null | undefined) => boolean;
export const bankWords = M.bankWords as unknown as (exercise: Exercise) => string[];
export const scoreAnswers = C.scoreAnswers as unknown as (
  variant: Variant,
  answers: Record<string, unknown>,
  lang: Lang
) => { points: number; maxPoints: number; score: number; gaps: Record<string, GapCheck> };
