import { describe, expect, it } from '@jest/globals';
import {
  cardChanged,
  remindResultText,
  sideLabels,
  summarizeStudents,
  toSetCard,
  toSetInfo,
  type SetStudent,
} from '../courses/setLogic';

const card = { id: 'c', front: 'dog', back: 'собака', example: null, image: null, backImage: null };

describe('setLogic', () => {
  it('строки сервера → типы страницы', () => {
    expect(
      toSetInfo({
        id: 's',
        course_id: 'c1',
        title: null,
        is_hidden_from_students: null,
        kind: 'subject',
      })
    ).toMatchObject({ title: 'Без названия', hidden: false, kind: 'subject', languageFrom: null });
    expect(
      toSetCard({
        id: 'x',
        front: null,
        back: 'b',
        example: '',
        image_url: 'p/1.jpg',
        back_image_url: null,
      })
    ).toEqual({ id: 'x', front: '', back: 'b', example: null, image: 'p/1.jpg', backImage: null });
  });

  it('подписи столбцов по типу набора', () => {
    expect(sideLabels('language')).toEqual({ front: 'Слово', back: 'Перевод' });
    expect(sideLabels('subject').front).toBe('Термин');
  });

  it('сводка «кто учит»', () => {
    const st = (id: string, status: SetStudent['status']): SetStudent => ({
      id,
      name: id,
      avatarKey: null,
      status,
    });
    const s = summarizeStudents([
      st('a', 'completed'),
      st('b', 'started'),
      st('c', 'not_opened'),
      st('d', 'not_opened'),
    ]);
    expect(s).toMatchObject({ completed: 1, started: 1, total: 4 });
    expect(s.notOpened.map((x) => x.id)).toEqual(['c', 'd']);
  });

  it('сохранять ли правку ячейки', () => {
    expect(cardChanged(card, 'front', ' dog ')).toBe(false);
    expect(cardChanged(card, 'front', '')).toBe(false);
    expect(cardChanged(card, 'back', 'пёс')).toBe(true);
    expect(cardChanged({ ...card, example: 'A dog.' }, 'example', '')).toBe(true);
    expect(cardChanged(card, 'example', '')).toBe(false);
  });

  it('итог напоминания', () => {
    expect(remindResultText(3, 0)).toBe('Напомнили: 3 ученика');
    expect(remindResultText(2, 1)).toBe('Напомнили: 2 ученика. 1 — уже напоминали сегодня');
    expect(remindResultText(0, 2)).toBe('Им уже напоминали за последние сутки');
  });
});
