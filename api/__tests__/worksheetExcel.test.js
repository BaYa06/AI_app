/**
 * «Итоги теста в Excel» (plan/new/test_builder.md, Tests 14): файл собирается настоящим exceljs,
 * даты — в поясе курса, сдавшие сверху, колонка «Вариант» только при нескольких вариантах.
 */
import { describe, expect, it } from '@jest/globals';
import ExcelJS from 'exceljs';
import {
  buildWorksheetWorkbook,
  worksheetExportRows,
  worksheetFilename,
} from '../_worksheetExcel.js';

const student = (extra) => ({
  userId: 'u',
  variant: 'A',
  filled: 0,
  total: 4,
  score: null,
  points: null,
  startedAt: null,
  deadlineAt: null,
  submittedAt: null,
  minutes: null,
  awayCount: 0,
  away: false,
  ...extra,
});

const gap = (extra) => ({
  gapId: 'g',
  variant: 'A',
  number: 1,
  exercise: 1,
  item: 1,
  kind: 'write',
  answer: 'haben',
  sentence: 'Die Schüler ___ den Text gelesen.',
  accepted: [],
  total: 2,
  correct: 1,
  half: 0,
  wrong: 1,
  none: 0,
  errorPct: 50,
  topWrong: { text: 'hast', count: 1 },
  ...extra,
});

const data = (gaps) => ({
  issue: {
    title: 'Perfekt',
    issuedAt: '2026-12-15T04:00:00Z',
    dueAt: '2026-12-15T04:20:00Z',
    mode: 'live',
  },
  totals: { assigned: 3, submitted: 2, writing: 1, notStarted: 0, avgScore: 63 },
  students: [
    student({ name: 'Белек', status: 'writing', variant: 'B' }),
    student({
      name: 'Айгерим',
      status: 'submitted',
      score: 50,
      points: 2,
      startedAt: '2026-12-15T04:01:00Z',
      submittedAt: '2026-12-15T04:11:00Z',
      minutes: 10,
      awayCount: 2,
      captures: 1,
    }),
    student({ name: 'Данияр', status: 'submitted', score: 75, points: 3 }),
  ],
  gaps,
});

async function read(file) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(Buffer.from(file.base64, 'base64'));
  const rows = (name) =>
    wb
      .getWorksheet(name)
      .getSheetValues()
      .filter(Boolean)
      .map((r) => r.slice(1));
  return { students: rows('Ученики'), gaps: rows('Пропуски') };
}

describe('итоги теста в Excel', () => {
  it('порядок: сдавшие по оценке, затем пишущие', () => {
    expect(worksheetExportRows(data([]).students).map((s) => s.name)).toEqual([
      'Данияр',
      'Айгерим',
      'Белек',
    ]);
  });

  it('имя файла без запрещённых символов', () => {
    expect(worksheetFilename('A/B: тест', 'Курс*1')).toBe('Тест — Курс 1 — A B тест.xlsx');
  });

  it('один вариант: без колонки «Вариант», время в поясе курса', async () => {
    const file = await buildWorksheetWorkbook(data([gap()]), {
      courseTitle: 'Немецкий',
      timeZone: 'Asia/Bishkek',
    });
    const { students, gaps } = await read(file);
    expect(students[0][0]).toBe('Тест: Perfekt');
    const header = students.findIndex((r) => r[0] === 'Ученик');
    expect(students[header]).not.toContain('Вариант');
    expect(students[header + 2].slice(0, 5)).toEqual([
      'Айгерим',
      'Сдал',
      50,
      '2 из 4',
      '15.12.2026 10:01',
    ]);
    expect(students[header + 2][7]).toBe(2);
    // Скриншотов (Tests 88)
    expect(students[header][8]).toBe('Скриншотов');
    expect(students[header + 2][8]).toBe(1);
    expect(gaps[1]).toEqual([
      1,
      1,
      'Die Schüler ___ den Text gelesen.',
      'haben',
      1,
      0,
      1,
      0,
      50,
      'hast (1)',
    ]);
  });

  it('несколько вариантов: колонка «Вариант» на обоих листах', async () => {
    const file = await buildWorksheetWorkbook(
      data([gap(), gap({ variant: 'B', accepted: ['habe'] })]),
      {
        courseTitle: 'Немецкий',
        timeZone: 'Asia/Bishkek',
      }
    );
    const { students, gaps } = await read(file);
    expect(students.find((r) => r[0] === 'Ученик')).toContain('Вариант');
    expect(gaps[0][0]).toBe('Вариант');
    expect(gaps[2][4]).toBe('haben, habe');
  });
});
