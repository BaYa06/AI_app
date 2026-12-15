/**
 * «Подобрать неверные (ИИ)» для пропуска с выбором (plan/new/test_builder.md, Tests 22).
 * ИИ предлагает неверные формы того же слова, код отбрасывает лишнее. Чистый модуль: сеть и лимит —
 * в api/_ai/worksheet-distractors.js.
 */

import { languageName } from '../_ai/prompts.js';
import { checkGap } from './check.js';
import { LIMITS } from './model.js';

export const WANT = 3;

export function buildPrompt({ lang, sentence, answer, hint }) {
  const name = languageName(lang, 'the language of the sentence');
  return `You write wrong options for a multiple-choice gap in a ${name} grammar test for school students.
Sentence (the gap is ___): ${sentence}
Correct answer: ${answer}${hint ? `\nBase word given to the student: ${hint}` : ''}

Give ${WANT + 2} WRONG options: other forms of the same word that students typically confuse with the correct one (wrong ending, wrong tense or person, wrong auxiliary, regular form of an irregular verb, misspelt form). Each must be clearly wrong in this sentence. Never the correct answer, never a form that is also correct here, never a word unrelated to the answer.

Reply ONLY with a JSON array of strings, best options first: ["…", "…"]`;
}

const clean = (v) =>
  String(v ?? '')
    .replace(/\s+/g, ' ')
    .trim();

/** Тот же ответ по правилам проверки (регистр, умлауты у немецкого) */
function same(a, b, lang) {
  return checkGap({ kind: 'write', answers: [a] }, b, lang).verdict === 'correct';
}

/**
 * Ответ ИИ → до WANT неверных вариантов: без совпадений с верным ответом и уже стоящими вариантами,
 * без повторов, пустых и слишком длинных.
 */
export function pickDistractors(raw, { answer, existing = [], lang }) {
  const list = Array.isArray(raw) ? raw : [];
  const taken = [answer, ...existing].map(clean).filter(Boolean);
  const picked = [];
  for (const item of list) {
    if (picked.length === WANT) break;
    const w = clean(typeof item === 'string' ? item : item?.text);
    if (!w || w.length > LIMITS.answer || /[[\]{}|]/.test(w)) continue;
    if ([...taken, ...picked].some((t) => same(t, w, lang))) continue;
    picked.push(w);
  }
  return picked;
}
