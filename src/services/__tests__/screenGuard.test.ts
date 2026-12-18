/** Обёртка защиты экрана теста (plan/new/test_builder.md, Tests 86–87) */
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import type { Mock } from 'jest-mock';

jest.mock('react-native', () => ({
  Platform: { OS: 'android' },
  NativeModules: {
    ScreenGuard: { setSecure: jest.fn(), isCaptured: jest.fn(async () => true as boolean) },
  },
  NativeEventEmitter: jest.fn(() => ({
    addListener: jest.fn(() => ({ remove: jest.fn() })),
  })),
}));

import * as RN from 'react-native';
import {
  holdScreenSecure,
  isScreenCaptured,
  setScreenSecure,
  subscribeScreenGuard,
} from '../screenGuard';

type MockRN = {
  Platform: { OS: string };
  NativeModules: { ScreenGuard: { setSecure: Mock; isCaptured: Mock } };
  NativeEventEmitter: Mock;
};
const mockRN = RN as unknown as MockRN;

const native = mockRN.NativeModules.ScreenGuard;

beforeEach(() => {
  jest.clearAllMocks();
});

describe('screenGuard', () => {
  it('Android: setSecure доходит до модуля', () => {
    mockRN.Platform.OS = 'android';
    setScreenSecure(true);
    setScreenSecure(false);
    expect(native.setSecure.mock.calls).toEqual([[true], [false]]);
  });

  it('iOS и веб: setSecure ничего не делает', () => {
    mockRN.Platform.OS = 'ios';
    setScreenSecure(true);
    mockRN.Platform.OS = 'web';
    setScreenSecure(true);
    expect(native.setSecure).not.toHaveBeenCalled();
  });

  it('isCaptured спрашивает модуль только на iOS', async () => {
    mockRN.Platform.OS = 'android';
    await expect(isScreenCaptured()).resolves.toBe(false);
    mockRN.Platform.OS = 'ios';
    await expect(isScreenCaptured()).resolves.toBe(true);
    native.isCaptured.mockImplementationOnce(() => Promise.reject(new Error('x')));
    await expect(isScreenCaptured()).resolves.toBe(false);
  });

  it('подписка: веб — ничего, Android — только скриншот, iOS — скриншот и запись', () => {
    const listeners = () =>
      (
        mockRN.NativeEventEmitter.mock.results.at(-1)?.value as { addListener: Mock }
      ).addListener.mock.calls.map((c) => c[0]);
    mockRN.Platform.OS = 'web';
    subscribeScreenGuard({ onCapture: jest.fn(), onScreenshot: jest.fn() })();
    expect(mockRN.NativeEventEmitter).not.toHaveBeenCalled();
    mockRN.Platform.OS = 'android';
    subscribeScreenGuard({ onCapture: jest.fn(), onScreenshot: jest.fn() })();
    expect(listeners()).toEqual(['screenshot']);
    mockRN.Platform.OS = 'ios';
    subscribeScreenGuard({ onCapture: jest.fn(), onScreenshot: jest.fn() })();
    expect(listeners()).toEqual(['screenshot', 'captureChanged']);
  });

  it('тест → итог через replace: защита не снимается, пока её держит хоть один экран', () => {
    mockRN.Platform.OS = 'android';
    const test = holdScreenSecure();
    const result = holdScreenSecure(); // итог смонтирован раньше, чем ушёл тест
    test();
    test(); // повторное «отпустить» не считается
    expect(native.setSecure.mock.calls).toEqual([[true]]);
    result();
    expect(native.setSecure.mock.calls).toEqual([[true], [false]]);
  });
});
