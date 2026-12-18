/**
 * Фото карточек (plan/new/card_photos.md, Photo 6): адреса и отложенная загрузка.
 */
import { beforeEach, describe, expect, it, jest } from '@jest/globals';

const mockStore: Record<string, unknown> = {};
jest.mock('../StorageService', () => ({
  STORAGE_KEYS: {
    PHOTO_BASE_URL: 'photo_base_url',
    PHOTO_PENDING: 'photo_pending',
    SYNC_QUEUE: 'sync_queue',
  },
  StorageService: {
    getString: (k: string) => mockStore[k] as string | undefined,
    setString: (k: string, v: string) => {
      mockStore[k] = v;
    },
    getObject: (k: string) => mockStore[k],
    setObject: (k: string, v: unknown) => {
      mockStore[k] = JSON.parse(JSON.stringify(v));
    },
  },
}));
jest.mock('@/utils/logger', () => ({ log: { warn: () => {}, debug: () => {}, error: () => {} } }));
jest.mock('../neon/core', () => ({ callDataApi: jest.fn() }));

const mockUpdateCard = jest.fn<(id: string, input: unknown) => Promise<boolean>>();
jest.mock('../NeonService', () => ({
  NeonService: { updateCard: (id: string, input: unknown) => mockUpdateCard(id, input) },
}));
const mockEnqueue = jest.fn();
jest.mock('../SyncQueueService', () => ({
  SyncQueueService: { registerExecutor: () => {}, enqueue: (...a: unknown[]) => mockEnqueue(...a) },
}));
jest.mock('@/utils/photoPicker', () => ({ discardLocalPhoto: async () => {} }));
jest.mock('@/services/analytics', () => ({ Analytics: { photoUploadFailed: () => {} } }));

const mockUpload = jest.fn<(uri: string) => Promise<string>>();
jest.mock('../photos', () => {
  const actual = jest.requireActual('../photos') as object;
  return { ...actual, uploadPhoto: (uri: string) => mockUpload(uri) };
});

const KEY = 'p/0f0e8a3c-1b2d-4e5f-8a9b-0c1d2e3f4a5b.jpg';

beforeEach(() => {
  for (const k of Object.keys(mockStore)) delete mockStore[k];
  mockUpload.mockReset();
  mockUpdateCard.mockReset();
  mockEnqueue.mockReset();
});

describe('photoUrl', () => {
  it('ключ → базовый адрес + ключ; без базового адреса — null', () => {
    jest.isolateModules(() => {
      const { photoUrl, setPhotoBaseUrl } = require('../photos');
      expect(photoUrl(KEY)).toBeNull();
      setPhotoBaseUrl('https://pub-x.r2.dev/');
      expect(photoUrl(KEY)).toBe(`https://pub-x.r2.dev/${KEY}`);
    });
  });

  it('подписчики узнают о новом адресе бакета; тот же адрес повторно не будит', () => {
    jest.isolateModules(() => {
      const { setPhotoBaseUrl, subscribePhotoBaseUrl, getPhotoBaseUrl } = require('../photos');
      const listener = jest.fn();
      const unsubscribe = subscribePhotoBaseUrl(listener);
      expect(getPhotoBaseUrl()).toBeNull();
      setPhotoBaseUrl('https://pub-x.r2.dev');
      expect(listener).toHaveBeenCalledTimes(1);
      expect(getPhotoBaseUrl()).toBe('https://pub-x.r2.dev');
      setPhotoBaseUrl('https://pub-x.r2.dev/');
      expect(listener).toHaveBeenCalledTimes(1);
      unsubscribe();
      setPhotoBaseUrl('https://img.example.app');
      expect(listener).toHaveBeenCalledTimes(1);
    });
  });

  it('локальные и внешние адреса — как есть, мусор — null', () => {
    const { photoUrl, isLocalPhoto } = require('../photos');
    expect(photoUrl('file:///docs/card-photos/a.jpg')).toBe('file:///docs/card-photos/a.jpg');
    expect(photoUrl('https://example.com/a.jpg')).toBe('https://example.com/a.jpg');
    expect(photoUrl('p/../evil.jpg')).toBeNull();
    expect(photoUrl(undefined)).toBeNull();
    expect(isLocalPhoto('blob:https://x/1')).toBe(true);
    expect(isLocalPhoto(KEY)).toBe(false);
  });
});

describe('очередь загрузки фото', () => {
  function load() {
    let mod: typeof import('../../store/cardPhotoQueue') | undefined;
    jest.isolateModules(() => {
      mod = require('../../store/cardPhotoQueue');
    });
    return mod!;
  }

  function lastPayload() {
    return mockEnqueue.mock.calls[mockEnqueue.mock.calls.length - 1][1] as {
      cardId: string;
      uri: string;
      token: string;
      key?: string;
    };
  }

  it('загружает, пишет ключ на сервер и в карточку', async () => {
    const q = load();
    const applied: string[] = [];
    q.registerCardPhotoApplier((_id, key) => applied.push(key));
    mockUpload.mockResolvedValue(KEY);
    mockUpdateCard.mockResolvedValue(true);
    q.queueCardPhotoUpload('c1', 'file:///a.jpg');
    expect(await q.runUploadCardPhoto(lastPayload())).toBe(true);
    expect(mockUpdateCard).toHaveBeenCalledWith('c1', { frontImage: KEY });
    expect(applied).toEqual([KEY]);
  });

  it('фото заменили до загрузки — старая задача пропускается', async () => {
    const q = load();
    q.queueCardPhotoUpload('c1', 'file:///old.jpg');
    const old = lastPayload();
    q.queueCardPhotoUpload('c1', 'file:///new.jpg');
    expect(await q.runUploadCardPhoto(old)).toBe(true);
    expect(mockUpload).not.toHaveBeenCalled();
  });

  it('фото убрали — задача пропускается', async () => {
    const q = load();
    q.queueCardPhotoUpload('c1', 'file:///a.jpg');
    const p = lastPayload();
    q.cancelCardPhotoUpload('c1');
    expect(await q.runUploadCardPhoto(p)).toBe(true);
    expect(mockUpload).not.toHaveBeenCalled();
  });

  it('нет сети — повторить; файл пропал — снять задачу', async () => {
    const q = load();
    const { PhotoUploadError } = require('../photos');
    q.queueCardPhotoUpload('c1', 'file:///a.jpg');
    mockUpload.mockRejectedValueOnce(new PhotoUploadError('network'));
    expect(await q.runUploadCardPhoto(lastPayload())).toBe(false);
    mockUpload.mockRejectedValueOnce(new PhotoUploadError('missing'));
    expect(await q.runUploadCardPhoto(lastPayload())).toBe(true);
  });

  it('фото оборота пишется в backImage и не мешает фото лица (Editor 5)', async () => {
    const q = load();
    const applied: string[] = [];
    q.registerCardPhotoApplier((_id, key, side) => applied.push(`${side}:${key}`));
    q.queueCardPhotoUpload('c1', 'file:///front.jpg');
    const front = lastPayload();
    q.queueCardPhotoUpload('c1', 'file:///back.jpg', 'back');
    const back = lastPayload();
    mockUpload.mockResolvedValue(KEY);
    mockUpdateCard.mockResolvedValue(true);
    expect(await q.runUploadCardPhoto(back)).toBe(true);
    expect(mockUpdateCard).toHaveBeenCalledWith('c1', { backImage: KEY });
    expect(await q.runUploadCardPhoto(front)).toBe(true);
    expect(mockUpdateCard).toHaveBeenCalledWith('c1', { frontImage: KEY });
    expect(applied).toEqual([`back:${KEY}`, `front:${KEY}`]);
  });

  it('убрали фото оборота — фото лица всё равно загрузится', async () => {
    const q = load();
    q.queueCardPhotoUpload('c1', 'file:///front.jpg');
    const front = lastPayload();
    q.queueCardPhotoUpload('c1', 'file:///back.jpg', 'back');
    const back = lastPayload();
    q.cancelCardPhotoUpload('c1', 'back');
    mockUpload.mockResolvedValue(KEY);
    mockUpdateCard.mockResolvedValue(true);
    expect(await q.runUploadCardPhoto(back)).toBe(true);
    expect(mockUpload).not.toHaveBeenCalled();
    expect(await q.runUploadCardPhoto(front)).toBe(true);
    expect(mockUpload).toHaveBeenCalledTimes(1);
  });

  it('задача до обновления (без side) — это фото лица', async () => {
    const q = load();
    q.queueCardPhotoUpload('c1', 'file:///a.jpg');
    const { side: _side, ...old } = lastPayload() as { side?: string } & ReturnType<
      typeof lastPayload
    >;
    mockUpload.mockResolvedValue(KEY);
    mockUpdateCard.mockResolvedValue(true);
    expect(await q.runUploadCardPhoto(old)).toBe(true);
    expect(mockUpdateCard).toHaveBeenCalledWith('c1', { frontImage: KEY });
  });

  it('сбой записи в карточку — повтор без второй загрузки', async () => {
    const q = load();
    q.queueCardPhotoUpload('c1', 'file:///a.jpg');
    const p = lastPayload();
    mockUpload.mockResolvedValue(KEY);
    mockUpdateCard.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    expect(await q.runUploadCardPhoto(p)).toBe(false);
    expect(await q.runUploadCardPhoto(p)).toBe(true);
    expect(mockUpload).toHaveBeenCalledTimes(1);
  });
});

describe('putFailureReason (Tests 72)', () => {
  it('браузер онлайн — хранилище не пустило (CORS), офлайн и телефон — сеть', () => {
    const { putFailureReason } = require('../photos');
    const e = new TypeError('Failed to fetch');
    expect(putFailureReason(e, { web: true, online: true })).toBe('blocked');
    expect(putFailureReason(e, { web: true, online: false })).toBe('network');
    expect(putFailureReason(e, { web: false, online: true })).toBe('network');
  });
});
