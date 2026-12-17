/**
 * Блок «Аудио» в веб-редакторе (plan/new/test_builder.md, этап 13, Tests 61): проверка файла,
 * настройки, голоса говорящих, ошибки, подпись у ученика.
 */
import { describe, expect, it } from '@jest/globals';
import {
  AUDIO_MAX_BYTES,
  audioErrorText,
  audioFileProblem,
  audioFileType,
  audioUrl,
  defaultVoices,
  formatDuration,
  liveAudioTitle,
  nextAudio,
  patchAudio,
  playsCaption,
  scriptSpeakers,
  studentAudioCaption,
  voiceOptions,
} from '../audioLogic';
import { assignErrorText } from '../assignLogic';
import { updateExercise } from '../editorLogic';
import { parseMarkup, studentView, validate, type Content, type ExerciseAudio } from '../model';

const KEY = 's/0b6f2a52-1c3d-4e5f-8a9b-0c1d2e3f4a5b.mp3';
const KEY2 = 's/1b6f2a52-1c3d-4e5f-8a9b-0c1d2e3f4a5b.m4a';

describe('файл аудио', () => {
  it('тип по браузеру или по расширению', () => {
    expect(audioFileType({ name: 'a.bin', type: 'audio/mpeg' })).toBe('audio/mpeg');
    expect(audioFileType({ name: 'a.m4a', type: 'audio/x-m4a' })).toBe('audio/mp4');
    expect(audioFileType({ name: 'Track.MP3', type: '' })).toBe('audio/mpeg');
    expect(audioFileType({ name: 'a.wav', type: 'audio/wav' })).toBeNull();
  });

  it('размер, длительность, нечитаемый файл', () => {
    const f = { name: 'a.mp3', type: 'audio/mpeg', size: 1000 };
    expect(audioFileProblem(f, 120)).toBeNull();
    expect(audioFileProblem({ ...f, size: AUDIO_MAX_BYTES + 1 }, 120)).toContain('10 МБ');
    expect(audioFileProblem(f, 601)).toContain('10 минут');
    expect(audioFileProblem(f, null)).toContain('Не удалось прочитать');
    expect(audioFileProblem({ ...f, name: 'a.wav', type: 'audio/wav' }, 10)).toContain('MP3');
  });

  it('длительность и адрес', () => {
    expect(formatDuration(134)).toBe('2:14');
    expect(formatDuration(5.4)).toBe('0:05');
    expect(audioUrl('https://img.example/', KEY)).toBe(`https://img.example/${KEY}`);
    expect(audioUrl(null, KEY)).toBeNull();
  });
});

describe('настройки аудио', () => {
  it('первое аудио — 2 прослушивания; замена сохраняет настройки учителя', () => {
    const first = nextAudio(undefined, { key: KEY, durationSec: 61.6 });
    expect(first).toEqual({ key: KEY, durationSec: 62, plays: 2 });
    const prev: ExerciseAudio = {
      ...first,
      plays: 1,
      script: 'Hallo',
      showScript: true,
      liveOnly: true,
    };
    expect(nextAudio(prev, { key: KEY2, durationSec: 30 })).toEqual({
      key: KEY2,
      durationSec: 30,
      plays: 1,
      script: 'Hallo',
      showScript: true,
      liveOnly: true,
    });
    // Озвучка — новый текст аудио
    expect(nextAudio(prev, { key: KEY2, durationSec: 30 }, 'Neu').script).toBe('Neu');
  });

  it('пустой текст убирает «текст в разборе»; выключенные флаги не хранятся', () => {
    const a: ExerciseAudio = { key: KEY, durationSec: 60, plays: 2, script: 'x', showScript: true };
    expect(patchAudio(a, { script: '  ' })).toEqual({ key: KEY, durationSec: 60, plays: 2 });
    expect(patchAudio(a, { showScript: false })).toEqual({
      key: KEY,
      durationSec: 60,
      plays: 2,
      script: 'x',
    });
    expect(patchAudio(a, { plays: null }).plays).toBeNull();
    expect(patchAudio(a, { liveOnly: false })).not.toHaveProperty('liveOnly');
  });

  it('подписи', () => {
    expect(playsCaption(2)).toBe('Ученик слушает 2 раза');
    expect(playsCaption(1)).toBe('Ученик слушает 1 раз');
    expect(playsCaption(null)).toBe('Ученик слушает сколько угодно');
    expect(studentAudioCaption({ durationSec: 134, plays: 2 })).toBe(
      '2:14 · можно прослушать 2 раза'
    );
    expect(studentAudioCaption({ durationSec: 60, plays: 1, liveOnly: true })).toBe(
      '1:00 · аудио включит учитель'
    );
  });

  it('аудио в задании: проходит validate, ученику — без текста', () => {
    const content: Content = {
      v: 1,
      lang: 'de',
      variants: [{ id: 'A', exercises: parseMarkup('# Hören\nIch [bin] hier.').exercises }],
    };
    const ex = content.variants[0].exercises[0];
    const withAudio = updateExercise(content, 'A', ex.id, {
      audio: { key: KEY, durationSec: 60, plays: 2, script: 'secret', showScript: true },
    });
    expect(validate(withAudio)).toEqual([]);
    const view = studentView(withAudio.variants[0], 1, { v: 4 });
    expect(view.exercises[0].audio).toEqual({ key: KEY, durationSec: 60, plays: 2 });
    // Убрать аудио
    const removed = updateExercise(withAudio, 'A', ex.id, { audio: undefined });
    expect(JSON.parse(JSON.stringify(removed)).variants[0].exercises[0]).not.toHaveProperty(
      'audio'
    );
  });
});

describe('озвучка', () => {
  const DIALOG = 'Im Café.\nKellner: Guten Tag!\nGast: Einen Kaffee.\nKellner: Gern.';

  it('говорящие по порядку и голоса как у сервера', () => {
    expect(scriptSpeakers(DIALOG)).toEqual(['Kellner', 'Gast']);
    expect(defaultVoices('de', ['Kellner', 'Gast'])).toEqual({
      Kellner: 'de-DE-ConradNeural',
      Gast: 'de-DE-AmalaNeural',
    });
    expect(voiceOptions('de')[0]).toEqual({ id: 'de-DE-KatjaNeural', label: 'Katja, жен.' });
    expect(voiceOptions('de')[1].label).toBe('Conrad, муж.');
  });

  it('ошибки сервера — понятный текст', () => {
    expect(audioErrorText('tts_limit', 429)).toContain('Загрузи готовый файл');
    expect(audioErrorText('azure_limit', 429)).toBe(
      'Лимит озвучки исчерпан. Загрузи готовый файл.'
    );
    expect(audioErrorText('audio_limit', 429)).toContain('50 аудио');
    expect(audioErrorText(undefined, 0)).toContain('интернет');
    expect(assignErrorText('liveOnly')).toContain('только «На уроке»');
  });
});

describe('«Урок идёт»: аудио для класса (Tests 63)', () => {
  it('подпись задания, варианты — только если их несколько', () => {
    const a = { key: KEY, durationSec: 90, exercise: 2, title: 'Hören', variants: ['A', 'B'] };
    expect(liveAudioTitle(a, false)).toBe('Задание 2 · Hören');
    expect(liveAudioTitle(a, true)).toBe('Задание 2 · Hören (вариант A, B)');
    expect(liveAudioTitle({ ...a, title: '' }, false)).toBe('Задание 2');
  });
});
