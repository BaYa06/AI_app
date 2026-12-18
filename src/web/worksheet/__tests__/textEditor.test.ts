/** Текст для чтения в веб-редакторе (plan/new/test_builder.md, Tests 74) */
import { describe, expect, it } from '@jest/globals';
import {
  audioBlockedNote,
  nextText,
  textBlockedNote,
  textCountText,
  textParagraphs,
} from '../editorLogic';
import type { Exercise } from '../model';

const ex = (patch: Partial<Exercise> = {}): Exercise =>
  ({
    id: 'e1',
    title: 'A',
    instruction: '',
    defaultKind: 'write',
    items: [],
    ...patch,
  }) as Exercise;

describe('текст для чтения в редакторе', () => {
  it('аудио и текст вместе нельзя', () => {
    const audio = { key: 's/x.mp3', durationSec: 10, plays: 2 as const };
    expect(textBlockedNote(ex({ audio }))).toContain('аудио');
    expect(audioBlockedNote(ex({ text: { body: 'Hallo' } }))).toContain('текст');
    expect(textBlockedNote(ex())).toBeNull();
    expect(audioBlockedNote(ex())).toBeNull();
  });

  it('правка: пустые заголовок и текст — текста нет', () => {
    expect(nextText(undefined, { body: 'Hallo' })).toEqual({ body: 'Hallo' });
    expect(nextText({ body: 'Hallo' }, { title: 'Anna' })).toEqual({
      title: 'Anna',
      body: 'Hallo',
    });
    expect(nextText({ title: 'Anna', body: '' }, { title: '' })).toBeUndefined();
    expect(nextText({ title: 'Anna', body: 'x' }, { body: '' })).toEqual({
      title: 'Anna',
      body: '',
    });
  });

  it('счётчик и абзацы', () => {
    expect(textCountText('x'.repeat(1240))).toBe('1 240 из 3 000');
    expect(textCountText(undefined)).toBe('0 из 3 000');
    expect(textParagraphs('Eins.\n\nZwei.')).toEqual(['Eins.', null, 'Zwei.']);
  });
});
