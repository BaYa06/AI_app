/**
 * Своя аватарка (plan/new/avatar.md, Avatar 6): адрес, ключ с сервера, загрузка и откат.
 */
import { beforeEach, describe, expect, it, jest } from '@jest/globals';

const mockStore: Record<string, unknown> = {};
jest.mock('../StorageService', () => ({
  STORAGE_KEYS: { PHOTO_BASE_URL: 'photo_base_url', MY_AVATAR_KEY: 'my_avatar_key' },
  StorageService: {
    getString: (k: string) => mockStore[k] as string | undefined,
    setString: (k: string, v: string) => {
      mockStore[k] = v;
    },
    delete: (k: string) => {
      delete mockStore[k];
    },
  },
}));
jest.mock('@/utils/logger', () => ({ log: { warn: () => {}, debug: () => {}, error: () => {} } }));

const mockCall = jest.fn<(action: string, params?: unknown) => Promise<unknown>>();
jest.mock('../neon/core', () => ({
  callDataApi: (action: string, params?: unknown) => mockCall(action, params),
}));

const mockUploadToR2 = jest.fn<(uri: string, action: string) => Promise<string>>();
jest.mock('../photos', () => {
  const actual = jest.requireActual('../photos') as object;
  return {
    ...actual,
    uploadToR2: (uri: string, action: string) => mockUploadToR2(uri, action),
  };
});

const KEY = 'a/0f0e8a3c-1b2d-4e5f-8a9b-0c1d2e3f4a5b.jpg';
const OLD = 'a/11111111-2222-4333-8444-555555555555.jpg';

function load() {
  let mod!: typeof import('../avatar');
  let photos!: typeof import('../photos');
  jest.isolateModules(() => {
    photos = require('../photos');
    mod = require('../avatar');
  });
  return { mod, photos };
}

beforeEach(() => {
  for (const k of Object.keys(mockStore)) delete mockStore[k];
  mockCall.mockReset();
  mockUploadToR2.mockReset();
});

describe('avatarUrl', () => {
  it('ключ a/… → адрес бакета; локальный снимок как есть; фото карточки и чужие ссылки — нет', () => {
    mockStore.photo_base_url = 'https://img.test';
    const { mod } = load();
    expect(mod.avatarUrl(KEY)).toBe(`https://img.test/${KEY}`);
    expect(mod.avatarUrl('file:///tmp/x.jpg')).toBe('file:///tmp/x.jpg');
    expect(mod.avatarUrl('p/0f0e8a3c-1b2d-4e5f-8a9b-0c1d2e3f4a5b.jpg')).toBeNull();
    expect(mod.avatarUrl('https://evil.example/a.jpg')).toBeNull();
    expect(mod.avatarUrl(null)).toBeNull();
  });

  it('адрес бакета ещё неизвестен — буква', () => {
    const { mod } = load();
    expect(mod.avatarUrl(KEY)).toBeNull();
  });
});

describe('ключ с сервера', () => {
  it('сохраняется на телефоне; undefined (старый сервер) ничего не меняет; null — убрать', () => {
    const { mod } = load();
    mod.setMyAvatarKey(KEY);
    expect(mod.getMyAvatar().key).toBe(KEY);
    expect(mockStore.my_avatar_key).toBe(KEY);
    mod.setMyAvatarKey(undefined);
    expect(mod.getMyAvatar().key).toBe(KEY);
    mod.setMyAvatarKey(null);
    expect(mod.getMyAvatar().key).toBeNull();
    expect(mockStore.my_avatar_key).toBeUndefined();
  });

  it('при запуске берётся с телефона, мусор не принимается', () => {
    mockStore.my_avatar_key = KEY;
    expect(load().mod.getMyAvatar().key).toBe(KEY);
    mockStore.my_avatar_key = 'https://evil.example/a.jpg';
    expect(load().mod.getMyAvatar().key).toBeNull();
  });

  it('выход из аккаунта стирает аватарку', () => {
    const { mod } = load();
    mod.setMyAvatarKey(KEY);
    mod.resetMyAvatar();
    expect(mod.getMyAvatar()).toEqual({ key: null, localUri: null });
    expect(mockStore.my_avatar_key).toBeUndefined();
  });
});

describe('uploadMyAvatar', () => {
  it('пока грузится — локальный снимок, потом ключ с сервера', async () => {
    const { mod } = load();
    mod.setMyAvatarKey(OLD);
    let seenLocal: string | null = null;
    mockUploadToR2.mockImplementation(async () => {
      seenLocal = mod.getMyAvatar().localUri;
      return KEY;
    });
    mockCall.mockResolvedValue({ avatarKey: KEY });
    await expect(mod.uploadMyAvatar('file:///tmp/new.jpg')).resolves.toBe(KEY);
    expect(seenLocal).toBe('file:///tmp/new.jpg');
    expect(mockUploadToR2).toHaveBeenCalledWith('file:///tmp/new.jpg', 'avatarUploadUrl');
    expect(mockCall).toHaveBeenCalledWith('setAvatar', { key: KEY });
    expect(mod.getMyAvatar()).toEqual({ key: KEY, localUri: null });
  });

  it('ответ запуска не перебивает снимок, пока он грузится', async () => {
    const { mod } = load();
    let release!: () => void;
    mockUploadToR2.mockImplementation(
      () => new Promise<string>((resolve) => (release = () => resolve(KEY)))
    );
    mockCall.mockResolvedValue({ avatarKey: KEY });
    const p = mod.uploadMyAvatar('file:///tmp/new.jpg');
    mod.setMyAvatarKey(null);
    expect(mod.getMyAvatar().localUri).toBe('file:///tmp/new.jpg');
    release();
    await p;
    expect(mod.getMyAvatar().key).toBe(KEY);
  });

  it('ошибка загрузки — прежняя аватарка и ошибка наружу', async () => {
    const { mod, photos } = load();
    mod.setMyAvatarKey(OLD);
    mockUploadToR2.mockRejectedValue(new photos.PhotoUploadError('limit'));
    await expect(mod.uploadMyAvatar('file:///tmp/new.jpg')).rejects.toMatchObject({
      reason: 'limit',
    });
    expect(mod.getMyAvatar()).toEqual({ key: OLD, localUri: null });
    expect(mockCall).not.toHaveBeenCalled();
  });

  it('сервер не принял ключ — прежняя аватарка', async () => {
    const { mod } = load();
    mod.setMyAvatarKey(OLD);
    mockUploadToR2.mockResolvedValue(KEY);
    mockCall.mockResolvedValue(null);
    await expect(mod.uploadMyAvatar('file:///tmp/new.jpg')).rejects.toMatchObject({
      reason: 'network',
    });
    expect(mod.getMyAvatar().key).toBe(OLD);
  });
});

describe('removeMyAvatar', () => {
  it('удалено на сервере → буква; нет сети → аватарка остаётся', async () => {
    const { mod } = load();
    mod.setMyAvatarKey(OLD);
    mockCall.mockResolvedValueOnce(null);
    await expect(mod.removeMyAvatar()).resolves.toBe(false);
    expect(mod.getMyAvatar().key).toBe(OLD);
    mockCall.mockResolvedValueOnce({ avatarKey: null });
    await expect(mod.removeMyAvatar()).resolves.toBe(true);
    expect(mod.getMyAvatar().key).toBeNull();
  });
});
