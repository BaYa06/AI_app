/** Код входа на уроке (Tests 82) */
import { describe, expect, it } from '@jest/globals';
import { liveCodeDigits } from '../liveCodeLogic';

describe('liveCodeDigits', () => {
  it('диктор читает код по цифре', () => {
    expect(liveCodeDigits('4821')).toBe('4 8 2 1');
  });
});
