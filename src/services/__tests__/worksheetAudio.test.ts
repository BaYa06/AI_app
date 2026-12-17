/** Аудио в задании на телефоне (plan/new/test_builder.md, Tests 62) */
import { describe, expect, it } from '@jest/globals';
import {
  audioA11yLabel,
  audioClock,
  audioFileName,
  audioLeft,
  audioLeftText,
  canStartAudio,
  mergePlays,
  type ViewAudio,
} from '../worksheet';

const KEY = 's/0b6f2a52-1c3d-4e5f-8a9b-0c1d2e3f4a5b.mp3';
const two: ViewAudio = { key: KEY, durationSec: 134, plays: 2 };
const free: ViewAudio = { key: KEY, durationSec: 45, plays: null };
const live: ViewAudio = { key: KEY, durationSec: 60, plays: 1, liveOnly: true };

describe('прослушивания', () => {
  it('осталось и можно ли включить с начала', () => {
    expect(audioLeft(two, 0)).toBe(2);
    expect(audioLeft(two, 3)).toBe(0);
    expect(audioLeft(free, 9)).toBeNull();
    expect(canStartAudio(two, 1)).toBe(true);
    expect(canStartAudio(two, 2)).toBe(false);
    expect(canStartAudio(free, 50)).toBe(true);
    expect(canStartAudio(live, 0)).toBe(false);
  });

  it('подписи и VoiceOver', () => {
    expect(audioLeftText(two, 1)).toBe('осталось 1 прослушивание');
    expect(audioLeftText(two, 0)).toBe('осталось 2 прослушивания');
    expect(audioLeftText(two, 2)).toBe('прослушивания закончились');
    expect(audioLeftText(free, 3)).toBe('слушать можно сколько угодно');
    expect(audioLeftText(live, 0)).toBe('аудио включит учитель');
    expect(audioA11yLabel(two, 1)).toBe('Аудио, 2 минуты 14 секунд, осталось 1 прослушивание');
    expect(audioA11yLabel({ ...two, durationSec: 60 }, 0)).toBe(
      'Аудио, 1 минута, осталось 2 прослушивания'
    );
    expect(audioA11yLabel(free, 0)).toBe('Аудио, 45 секунд, слушать можно сколько угодно');
  });

  it('счётчик телефона и сервера — большее', () => {
    expect(mergePlays({ e1: 1 }, { e1: 2, e2: 1 })).toEqual({ e1: 2, e2: 1 });
    expect(mergePlays({ e1: 2 }, { e1: 1 })).toEqual({ e1: 2 });
    expect(mergePlays(undefined, null)).toEqual({});
  });

  it('время и имя файла', () => {
    expect(audioClock(134.9)).toBe('2:14');
    expect(audioClock(0)).toBe('0:00');
    expect(audioFileName(KEY)).toBe('0b6f2a52-1c3d-4e5f-8a9b-0c1d2e3f4a5b.mp3');
  });
});
