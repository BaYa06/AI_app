/**
 * Админка: активные за 30 дней по платформе (User-Agent) и по учебным центрам (4 + «Другие» + «Без центра»).
 */
import { describe, expect, it } from '@jest/globals';
import { platformFromUserAgent } from '../_platform.js';
import { centerSeries, splitActive } from '../_admin.js';

describe('platformFromUserAgent', () => {
  it('узнаёт iPhone, Android и веб по стандартным заголовкам', () => {
    expect(platformFromUserAgent('Flashly/245 CFNetwork/3826.500.111 Darwin/25.0.0')).toBe('ios');
    expect(platformFromUserAgent('okhttp/4.12.0')).toBe('android');
    expect(
      platformFromUserAgent(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1'
      )
    ).toBe('web');
  });

  it('не узнал — null («неизвестно»)', () => {
    expect(platformFromUserAgent(undefined)).toBeNull();
    expect(platformFromUserAgent('curl/8.0')).toBeNull();
  });
});

describe('центры', () => {
  const orgs = ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => ({ id, name: `Центр ${id}` }));
  const rows = [
    { day: '2026-12-11', key: 'a', count: 10 },
    { day: '2026-12-11', key: 'b', count: 8 },
    { day: '2026-12-11', key: 'c', count: 6 },
    { day: '2026-12-11', key: 'd', count: 4 },
    { day: '2026-12-11', key: 'e', count: 2 },
    { day: '2026-12-12', key: 'f', count: 1 },
    { day: '2026-12-12', key: null, count: 5 },
  ];

  it('4 крупнейших отдельно, остальные — «Другие центры», без курса — «Без центра»', () => {
    const series = centerSeries(rows, orgs);
    expect(series.map((s) => s.key)).toEqual(['a', 'b', 'c', 'd', 'other', 'none']);
    const split = splitActive(
      rows.map((r) => ({ ...r, key: r.key ?? 'none' })),
      series
    );
    expect(split.series.map((s) => s.label)).toEqual([
      'Центр a',
      'Центр b',
      'Центр c',
      'Центр d',
      'Другие центры',
      'Без центра',
    ]);
    expect(split.days).toEqual([
      { day: '2026-12-11', counts: { a: 10, b: 8, c: 6, d: 4, other: 2 } },
      { day: '2026-12-12', counts: { other: 1, none: 5 } },
    ]);
  });

  it('два центра — без «Других»', () => {
    const series = centerSeries(rows.slice(0, 2), orgs);
    expect(series.map((s) => s.key)).toEqual(['a', 'b', 'none']);
  });
});
