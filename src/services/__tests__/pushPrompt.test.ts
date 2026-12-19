import { describe, expect, it, jest } from '@jest/globals';

jest.mock('../localCache', () => ({ readCache: () => undefined, writeCache: () => {} }));
jest.mock('../auth/session', () => ({ getAccessToken: async () => null }));
jest.mock('@/config/apiBase', () => ({ API_BASE: '' }));

import {
  markPushPromptShown,
  pushPromptTexts,
  shouldShowPushPrompt,
  shouldShowStreakNudge,
  suggestedSlot,
} from '../pushPrompt';

const ask = { permission: 'default', supported: true };

describe('pushPrompt', () => {
  it('первый урок — показываем, если разрешение ещё не спрашивали', () => {
    expect(shouldShowPushPrompt({ shownDays: [] }, '2026-10-14', ask)).toBe(true);
    expect(
      shouldShowPushPrompt({ shownDays: [] }, '2026-10-14', { ...ask, permission: 'granted' })
    ).toBe(false);
    expect(
      shouldShowPushPrompt({ shownDays: [] }, '2026-10-14', { ...ask, permission: 'denied' })
    ).toBe(false);
    expect(
      shouldShowPushPrompt({ shownDays: [] }, '2026-10-14', { ...ask, supported: false })
    ).toBe(false);
  });

  it('«Не сейчас» — снова не раньше чем через 3 дня', () => {
    const state = markPushPromptShown({ shownDays: [] }, '2026-10-14');
    expect(shouldShowPushPrompt(state, '2026-10-14', ask)).toBe(false);
    expect(shouldShowPushPrompt(state, '2026-10-16', ask)).toBe(false);
    expect(shouldShowPushPrompt(state, '2026-10-17', ask)).toBe(true);
  });

  it('не больше 3 попыток', () => {
    const state = { shownDays: ['2026-10-01', '2026-10-05', '2026-10-09'] };
    expect(shouldShowPushPrompt(state, '2026-10-20', ask)).toBe(false);
  });

  it('время по умолчанию — близкое к текущему уроку', () => {
    expect(suggestedSlot(8)).toBe('morning');
    expect(suggestedSlot(14)).toBe('day');
    expect(suggestedSlot(21)).toBe('evening');
  });

  it('строка на главной: серия от 3 дней, без пушей, раз в 14 дней', () => {
    const denied = { streak: 5, permission: 'denied', supported: true };
    expect(shouldShowStreakNudge(undefined, '2026-10-14', denied)).toBe(true);
    expect(shouldShowStreakNudge(undefined, '2026-10-14', { ...denied, streak: 2 })).toBe(false);
    expect(
      shouldShowStreakNudge(undefined, '2026-10-14', { ...denied, permission: 'granted' })
    ).toBe(false);
    expect(shouldShowStreakNudge('2026-10-01', '2026-10-14', denied)).toBe(false);
    expect(shouldShowStreakNudge('2026-10-01', '2026-10-15', denied)).toBe(true);
  });
});

describe('pushPromptTexts (1.5)', () => {
  const words = (n: number) => (n === 1 ? 'слово' : n < 5 ? 'слова' : 'слов');

  it('урок дня — число слов и выбор времени', () => {
    const t = pushPromptTexts('lesson', 10, words);
    expect(t.title).toBe('Напомнить завтра повторить эти 10 слов?');
    expect(t.accept).toBe('Напомнить');
    expect(t.showSlots).toBe(true);
    expect(pushPromptTexts('lesson', 1, words).title).toBe('Напомнить завтра про урок?');
  });

  it('сданное задание — про новые задания и срок, без выбора времени', () => {
    const t = pushPromptTexts('homework', 0, words);
    expect(t.title).toBe('Узнавать о новых заданиях сразу?');
    expect(t.subtitle).toMatch(/новое задание/);
    expect(t.subtitle).toMatch(/за день до срока/);
    expect(t.accept).toBe('Включить');
    expect(t.showSlots).toBe(false);
  });
});
