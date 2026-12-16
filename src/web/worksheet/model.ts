/**
 * Модель теста с пропусками для веб-кабинета (plan/new/test_builder.md, этап 3).
 * Правила одни с сервером: берём чистые модули api/_worksheet/* как есть и даём им типы.
 * Сервер проверяет документ ещё раз при сохранении и выдаче — веб только показывает то же заранее.
 */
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
export type Item = { id: string; hint?: string; parts: Part[] };
/**
 * «Собери предложение» (Tests 30): слова по местам, допустимые порядки, лишние плитки.
 * Живёт только в упражнении mode 'order'; в items редактора попадёт с этапом 31.
 */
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
export type Exercise = {
  id: string;
  title: string;
  instruction?: string;
  defaultKind?: GapKind;
  /** Банк слов (Tests 29) или «Собери предложение» (Tests 30) */
  mode?: 'bank' | 'order';
  bank?: { distractors: string[] };
  /** «Собери»: перевод не показываем */
  hideTranslation?: boolean;
  /** «Собери»: всё или ничего, без доли балла */
  strict?: boolean;
  items: Item[];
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
export type StudentItem = { id: string; hint?: string; parts: (string | StudentGap)[] };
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
  items: StudentItem[];
  /** Банк слов (Tests 29): плитки в порядке ученика; 'order' — «Собери» (Tests 30) */
  mode?: 'bank' | 'order';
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
  opts?: { ids?: IdFactory }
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
  seed: number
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
export const isBank = M.isBank as unknown as (exercise: Exercise | null | undefined) => boolean;
export const bankWords = M.bankWords as unknown as (exercise: Exercise) => string[];
export const scoreAnswers = C.scoreAnswers as unknown as (
  variant: Variant,
  answers: Record<string, unknown>,
  lang: Lang
) => { points: number; maxPoints: number; score: number; gaps: Record<string, GapCheck> };
