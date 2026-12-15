import { describe, expect, it } from '@jest/globals';
import { nearestActiveHomework, type StudentHomework } from '@/services/homework';
import { minutesLeft, worksheetCardTexts, worksheetIntroTexts } from '../worksheetText';

const NOW = new Date(2026, 11, 15, 10, 0, 0).getTime();
const at = (min: number) => new Date(NOW + min * 60000).toISOString();

const hw = (ws: Partial<NonNullable<StudentHomework['worksheet']>> = {}, extra = {}) =>
  ({
    id: 'h',
    kind: 'worksheet',
    courseId: 'c',
    courseTitle: 'Немецкий',
    title: 'Perfekt mit haben',
    teacher: 'Айжан',
    cardIds: [],
    setIds: [],
    words: 0,
    creditedCardIds: [],
    wrongCardIds: [],
    score: null,
    minScore: null,
    dueAt: at(20),
    createdAt: at(-1),
    submitted: null,
    group: { assigned: 10, submitted: 0 },
    worksheet: {
      mode: 'live',
      status: 'running',
      gaps: 64,
      timeLimitMin: 20,
      lang: 'de',
      reveal: 'full',
      exitControl: true,
      attempt: null,
      ...ws,
    },
    ...extra,
  }) as StudentHomework & { worksheet: NonNullable<StudentHomework['worksheet']> };

describe('тест у ученика: подписи', () => {
  it('урок: «Идёт на уроке · до 10:20», объём, «Начать тест»', () => {
    const t = worksheetCardTexts(hw(), NOW);
    expect(t.due).toBe('Идёт на уроке · до 10:20');
    expect(t.progress).toBe('64 пропуска · 20 мин');
    expect(t.button).toBe('Начать тест');
  });

  it('начат: осталось до своего конца, но не дальше конца урока', () => {
    const started = hw({ attempt: { startedAt: at(-5), deadlineAt: at(30) } });
    expect(minutesLeft(started, NOW)).toBe(20);
    expect(worksheetCardTexts(started, NOW)).toMatchObject({
      progress: 'Начат · осталось 20 мин',
      button: 'Продолжить тест',
    });
    const free = hw({
      mode: 'homework',
      timeLimitMin: null,
      attempt: { startedAt: at(-5), deadlineAt: null },
    });
    expect(minutesLeft(free, NOW)).toBeNull();
    expect(worksheetCardTexts(free, NOW).progress).toBe('Начат — ответы сохранены');
  });

  it('правила перед началом: время, выходы, умлауты, что видно после', () => {
    const t = worksheetIntroTexts(hw(), NOW);
    expect(t.rules).toEqual([
      'Тест закончится у всех в 10:20 — что успеешь заполнить, то и сдашь.',
      'Ответы сохраняются сразу — можно закрыть приложение и вернуться.',
      'Учитель увидит, если ты выйдешь из приложения во время теста.',
      'Над клавиатурой будут кнопки ä ö ü ß.',
      'После сдачи увидишь балл и разбор ошибок.',
    ]);
    const en = worksheetIntroTexts(
      hw({ mode: 'homework', lang: 'en', exitControl: false, reveal: 'none', timeLimitMin: 15 }),
      NOW
    );
    expect(en.rules[0]).toBe(
      'На тест 15 мин с момента начала. Когда время выйдет, тест сдастся сам.'
    );
    expect(en.rules).not.toContain('Над клавиатурой будут кнопки ä ö ü ß.');
    expect(en.rules.at(-1)).toBe('Итоги покажут после срока.');
  });

  it('на главной: идущий урок важнее задания с более ранним сроком; закончившийся — мимо', () => {
    const learn = {
      ...hw(),
      id: 'learn',
      kind: 'learn',
      worksheet: undefined,
      dueAt: at(5),
    } as StudentHomework;
    const live = hw({}, { id: 'live', dueAt: at(20) });
    const closed = hw({ status: 'closed' }, { id: 'closed', dueAt: at(1) });
    expect(nearestActiveHomework([learn, live, closed])?.id).toBe('live');
    expect(nearestActiveHomework([learn, closed])?.id).toBe('learn');
    const unknown = { ...learn, id: 'old', kind: 'worksheet' } as StudentHomework; // кэш без worksheet
    expect(nearestActiveHomework([unknown])).toBeNull();
  });
});
