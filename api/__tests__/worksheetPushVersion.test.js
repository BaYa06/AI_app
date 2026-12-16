/**
 * Пуш о тесте с банком слов или сборкой (plan/new/test_builder.md, Tests 37): только версиям,
 * которые такой тест видят (worksheets=2), и «вопросов» вместо «пропусков», если есть сборка.
 */
import { describe, expect, it } from '@jest/globals';
import {
  WORKSHEET_MIN_APP_VERSION,
  WORKSHEET_V2_MIN_APP_VERSION,
  buildPush,
  minAppVersionOf,
  pushType,
  versionAtLeast,
} from '../push/_registry.js';

const text = (data) => buildPush('worksheet_assigned', { name: '', displayName: null, data });

describe('версия приложения для пуша о тесте', () => {
  it('обычный тест — с 2.6.0, банк или сборка — с новой версии', () => {
    const def = pushType('worksheet_assigned');
    expect(minAppVersionOf(def, {})).toBe(WORKSHEET_MIN_APP_VERSION);
    expect(minAppVersionOf(def, { newApp: true })).toBe(WORKSHEET_V2_MIN_APP_VERSION);
    expect(minAppVersionOf(pushType('worksheet_due'), { newApp: true })).toBe(
      WORKSHEET_V2_MIN_APP_VERSION
    );
    expect(versionAtLeast(WORKSHEET_V2_MIN_APP_VERSION, WORKSHEET_MIN_APP_VERSION)).toBe(true);
    expect(versionAtLeast('2.6.6', WORKSHEET_V2_MIN_APP_VERSION)).toBe(false);
  });

  it('строка в реестре работает как раньше, без версии — null', () => {
    expect(minAppVersionOf({ minAppVersion: '1.8.9' }, {})).toBe('1.8.9');
    expect(minAppVersionOf({}, {})).toBeNull();
  });

  it('со сборкой — «вопросов», без неё — «пропусков»', () => {
    const base = { mode: 'homework', title: 'Perfekt', count: 5, dueText: '20 дек' };
    expect(text({ ...base, unit: 'question' }).body).toContain('5 вопросов');
    expect(text(base).body).toContain('5 пропусков');
  });
});
