/**
 * Аудио задания (plan/new/test_builder.md, этап 13, Tests 58): поле audio у упражнения, validate,
 * ученику без текста, текст в разборе по настройке, уровни приложения, копия варианта.
 */
import { describe, expect, it } from '@jest/globals';

import { minAppVersionOf, PUSH_TYPES, WORKSHEET_V4_MIN_APP_VERSION } from '../push/_registry.js';
import { studentReview } from '../_worksheet/results.js';
import {
  APP_LEVELS,
  audioKeys,
  copyVariant,
  needsNewApp,
  parseMarkup,
  requiredLevel,
  studentView,
  validate,
} from '../_worksheet/model.js';

const KEY = 's/0b6f2a52-1c3d-4e5f-8a9b-0c1d2e3f4a5b.mp3';
const AUDIO = { key: KEY, durationSec: 134, plays: 2, script: 'Anna: Hallo!', showScript: true };

const withAudio = (audio = AUDIO, text = '# Hören\nAnna ist [zu Hause].') => {
  const { exercises } = parseMarkup(text, { lang: 'de' });
  exercises[0].audio = audio;
  return { v: 1, lang: 'de', variants: [{ id: 'A', exercises }] };
};
const codes = (content) => validate(content).map((e) => e.code);

describe('validate', () => {
  it('хорошее аудио — без ошибок; 1, 2 и без ограничений', () => {
    expect(codes(withAudio())).toEqual([]);
    expect(codes(withAudio({ ...AUDIO, plays: 1 }))).toEqual([]);
    expect(codes(withAudio({ ...AUDIO, plays: null }))).toEqual([]);
    expect(codes(withAudio({ key: KEY, durationSec: 30 }))).toEqual([]);
  });

  it('чужой ключ, длительность, число прослушиваний, длинный текст', () => {
    expect(codes(withAudio({ ...AUDIO, key: 'https://evil/x.mp3' }))).toEqual(['bad_audio']);
    expect(codes(withAudio({ ...AUDIO, key: KEY.replace('.mp3', '.wav') }))).toEqual(['bad_audio']);
    expect(codes(withAudio({ ...AUDIO, durationSec: 0 }))).toEqual(['bad_audio']);
    expect(codes(withAudio({ ...AUDIO, durationSec: 601 }))).toEqual(['long_audio']);
    expect(codes(withAudio({ ...AUDIO, plays: 3 }))).toEqual(['bad_plays']);
    expect(codes(withAudio({ ...AUDIO, script: 'x'.repeat(3001) }))).toEqual(['long_script']);
    expect(codes(withAudio('a.mp3'))).toEqual(['bad_audio']);
  });
});

describe('ученик', () => {
  it('до сдачи — плеер без текста; разбор — текст, только при showScript', () => {
    const c = withAudio();
    const view = studentView(c.variants[0], 1, { v: 4 }).exercises[0];
    expect(view.audio).toEqual({ key: KEY, durationSec: 134, plays: 2 });
    expect(JSON.stringify(view)).not.toContain('Hallo');
    const live = withAudio({ ...AUDIO, liveOnly: true });
    expect(studentView(live.variants[0], 1).exercises[0].audio.liveOnly).toBe(true);

    const att = { variant_id: 'A', answers: {} };
    expect(studentReview(c, att).exercises[0].audioScript).toBe('Anna: Hallo!');
    const hidden = withAudio({ ...AUDIO, showScript: false });
    expect(studentReview(hidden, att).exercises[0].audioScript).toBeUndefined();
  });
});

describe('уровни приложения и копии', () => {
  it('аудио — уровень 4, банк — 2, обычный тест — 1', () => {
    expect(requiredLevel(withAudio())).toBe(APP_LEVELS.audio);
    expect(needsNewApp(withAudio())).toBe(true);
    const plain = withAudio(undefined);
    delete plain.variants[0].exercises[0].audio;
    expect(requiredLevel(plain)).toBe(1);
    const bank = withAudio(undefined, '# B\nIch [bin] hier.\n+ bist');
    delete bank.variants[0].exercises[0].audio;
    expect(requiredLevel(bank)).toBe(2);
    expect(audioKeys(withAudio())).toEqual([KEY]);
  });

  it('копия варианта сохраняет аудио (ключ тот же)', () => {
    const copy = copyVariant(withAudio(), 'A');
    expect(copy.content.variants[1].exercises[0].audio).toEqual(AUDIO);
    expect(audioKeys(copy.content)).toEqual([KEY, KEY]);
  });

  it('пуш о тесте с аудио — только версиям, которые его играют', () => {
    const def = PUSH_TYPES.worksheet_assigned;
    expect(minAppVersionOf(def, { audio: true, newApp: true })).toBe(WORKSHEET_V4_MIN_APP_VERSION);
    expect(minAppVersionOf(def, { newApp: true })).not.toBe(WORKSHEET_V4_MIN_APP_VERSION);
  });
});
