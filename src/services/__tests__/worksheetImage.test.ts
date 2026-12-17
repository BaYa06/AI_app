/** Картинки в тесте на телефоне (plan/new/test_builder.md, Tests 69) */
import { describe, expect, it } from '@jest/globals';
import { audioFileName, imageA11yLabel, testFileKeys } from '../worksheet';

describe('картинки вопросов', () => {
  it('скачиваем до таймера и аудио, и картинки', () => {
    const keys = testFileKeys({
      files: [{ key: 's/a.mp3', durationSec: 10 }],
      images: ['p/b.jpg', 'p/c.jpg'],
      baseUrl: 'https://img',
    });
    expect(keys).toEqual(['s/a.mp3', 'p/b.jpg', 'p/c.jpg']);
  });

  it('старый сервер без images — только аудио', () => {
    expect(testFileKeys({ files: [], baseUrl: null })).toEqual([]);
  });

  it('имя файла без префикса', () => {
    expect(audioFileName('p/b.jpg')).toBe('b.jpg');
    expect(audioFileName('s/a.mp3')).toBe('a.mp3');
  });

  it('подпись для VoiceOver', () => {
    expect(imageA11yLabel({ alt: ' Кот на крыше ' }, 3)).toBe('Картинка: Кот на крыше');
    expect(imageA11yLabel({}, 3)).toBe('Картинка к вопросу 3');
    expect(imageA11yLabel({ alt: '' }, null)).toBe('Картинка');
  });
});
