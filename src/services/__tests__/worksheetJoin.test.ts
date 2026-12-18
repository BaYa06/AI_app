/** Вход в тест на уроке по коду (plan/new/test_builder.md, Tests 83) */
import { describe, expect, it } from '@jest/globals';
import { joinWorksheetError } from '../worksheet';

describe('joinWorksheetError', () => {
  it('старое приложение и чужая группа — понятный текст; остальное — общий', () => {
    expect(joinWorksheetError(426, 'update')).toContain('обнови');
    expect(joinWorksheetError(403, 'not_assigned')).toBe('Этот тест выдан другой группе.');
    expect(joinWorksheetError(500, undefined)).toBeNull();
  });
});
