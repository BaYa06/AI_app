/**
 * Мягкое обновление через Google Play (plan/new/android_native.md, Kotlin 7)
 */
import { describe, expect, it, jest } from '@jest/globals';

jest.mock('react-native', () => ({
  NativeModules: {},
  NativeEventEmitter: jest.fn(),
  Platform: { OS: 'android' },
}));
jest.mock('../StorageService', () => ({
  StorageService: { getObject: jest.fn(), setObject: jest.fn() },
}));
jest.mock('@/config/apiBase', () => ({ API_BASE: 'https://api.test' }));

import { decideAndroidSoftUpdate, type PlayUpdateInfo } from '../playUpdate';

const HOUR = 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 5, 12);

const info = (patch: Partial<PlayUpdateInfo> = {}): PlayUpdateInfo => ({
  available: true,
  inProgress: false,
  downloaded: false,
  versionCode: 120,
  stalenessDays: 5,
  immediateAllowed: true,
  flexibleAllowed: true,
  ...patch,
});

describe('decideAndroidSoftUpdate', () => {
  it('версия новее, ей 3+ дня — обновляем', () => {
    expect(decideAndroidSoftUpdate(info(), undefined, NOW)).toBe(true);
    expect(decideAndroidSoftUpdate(info({ stalenessDays: 3 }), undefined, NOW)).toBe(true);
  });

  it('не из Google Play, обновления нет или мягкое нельзя — молчим', () => {
    expect(decideAndroidSoftUpdate(null, undefined, NOW)).toBe(false);
    expect(decideAndroidSoftUpdate(info({ available: false }), undefined, NOW)).toBe(false);
    expect(decideAndroidSoftUpdate(info({ flexibleAllowed: false }), undefined, NOW)).toBe(false);
  });

  it('уже скачано — не качаем заново (спросим «Перезапустить»)', () => {
    expect(decideAndroidSoftUpdate(info({ downloaded: true }), undefined, NOW)).toBe(false);
  });

  it('версии меньше 3 дней — ждём; сколько дней неизвестно — не ждём', () => {
    expect(decideAndroidSoftUpdate(info({ stalenessDays: 2 }), undefined, NOW)).toBe(false);
    expect(decideAndroidSoftUpdate(info({ stalenessDays: -1 }), undefined, NOW)).toBe(true);
  });

  it('6 часов после согласия — молчим', () => {
    expect(decideAndroidSoftUpdate(info(), { storeOpenedAt: NOW - 5 * HOUR }, NOW)).toBe(false);
    expect(decideAndroidSoftUpdate(info(), { storeOpenedAt: NOW - 6 * HOUR }, NOW)).toBe(true);
  });
});
