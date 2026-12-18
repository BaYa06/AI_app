/**
 * «Итоги теста в Excel» (plan/new/test_builder.md, Tests 14).
 * Файл начинается с "_", поэтому Vercel не публикует его как отдельный роут.
 *
 * Лист «Ученики»: по ученику — статус, вариант, оценка, баллы, начал, сдал, минут, выходил.
 * Лист «Пропуски»: по пропуску — сколько верно, с опечаткой, неверно, без ответа и частая ошибка.
 * Даты — строками в поясе курса: у Excel нет поясов, а учитель ждёт своё время.
 */
import ExcelJS from 'exceljs';
import { formatInZone } from './_timezone.js';

// Тяжёлый модуль (exceljs): грузить только через await import() в момент выгрузки (CPU 2).

const STATUS = { submitted: 'Сдал', writing: 'Пишет', not_started: 'Не начал' };

/** Сдавшие сверху по оценке, затем пишущие, затем не начавшие; внутри — по имени */
export function worksheetExportRows(students) {
  const rank = { submitted: 0, writing: 1, not_started: 2 };
  return [...students].sort(
    (a, b) =>
      (rank[a.status] ?? 3) - (rank[b.status] ?? 3) ||
      (b.score ?? -1) - (a.score ?? -1) ||
      String(a.name).localeCompare(String(b.name), 'ru')
  );
}

/** Имя файла без символов, которые не любят файловые системы */
export function worksheetFilename(title, courseTitle) {
  const clean = (s) =>
    String(s || '')
      .replace(/[\\/:*?"<>|]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  return `Тест — ${clean(courseTitle)} — ${clean(title)}.xlsx`.slice(0, 120);
}

function styleHeader(row) {
  row.font = { bold: true };
  row.eachCell((cell) => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
    cell.border = { bottom: { style: 'thin', color: { argb: 'FFDBDBE6' } } };
  });
}

/**
 * data — ответ worksheet-results ({ issue, totals, students, gaps }).
 * @returns {Promise<{ filename: string, base64: string }>}
 */
export async function buildWorksheetWorkbook(data, { courseTitle, timeZone }) {
  const { issue, totals, students, gaps } = data;
  const variants = new Set(gaps.map((g) => g.variant));
  const several = variants.size > 1;
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Flashly';

  const ws = wb.addWorksheet('Ученики');
  ws.addRow([`Тест: ${issue.title}`]).font = { bold: true, size: 14 };
  ws.addRow([`Курс: ${courseTitle || ''}`]);
  ws.addRow([`Выдан: ${formatInZone(issue.issuedAt, timeZone)}`]);
  if (issue.dueAt) ws.addRow([`Срок: ${formatInZone(issue.dueAt, timeZone)}`]);
  ws.addRow([
    `Сдали: ${totals.submitted} из ${totals.assigned}` +
      (totals.avgScore != null ? `, средний балл ${totals.avgScore}%` : ''),
  ]);
  ws.addRow([]);
  styleHeader(
    ws.addRow([
      'Ученик',
      'Статус',
      ...(several ? ['Вариант'] : []),
      'Оценка, %',
      'Баллы',
      'Начал',
      'Сдал',
      'Минут',
      'Выходил из теста',
      'Скриншотов',
    ])
  );
  for (const s of worksheetExportRows(students)) {
    ws.addRow([
      s.name,
      STATUS[s.status] || s.status,
      ...(several ? [s.variant || ''] : []),
      s.score ?? '',
      s.points != null ? `${s.points} из ${s.total ?? ''}` : '',
      formatInZone(s.startedAt, timeZone),
      formatInZone(s.submittedAt, timeZone),
      s.minutes ?? '',
      s.awayCount || '',
      s.captures || '',
    ]);
  }
  ws.columns.forEach((col, i) => {
    col.width = i === 0 ? 28 : 14;
  });

  const gs = wb.addWorksheet('Пропуски');
  styleHeader(
    gs.addRow([
      ...(several ? ['Вариант'] : []),
      '№',
      'Упражнение',
      'Предложение',
      'Верный ответ',
      'Верно',
      'С опечаткой / частично',
      'Неверно',
      'Без ответа',
      'Ошибок, %',
      'Частая ошибка',
    ])
  );
  for (const g of gaps) {
    gs.addRow([
      ...(several ? [g.variant] : []),
      g.number,
      g.exercise,
      // Картинок в Excel нет (Tests 71): помечаем, что у вопроса была картинка
      g.image ? `${g.sentence} [картинка]` : g.sentence,
      // У сборки порядки через « | »: в предложениях бывают запятые (Tests 33)
      [g.answer, ...(g.accepted || [])].join(g.kind === 'order' ? ' | ' : ', '),
      g.correct,
      g.half,
      g.wrong,
      g.none,
      g.errorPct,
      g.topWrong ? `${g.topWrong.text} (${g.topWrong.count})` : '',
    ]);
  }
  const sentenceCol = several ? 3 : 2;
  // Ответы-фразы диалога до 150 знаков (Tests 51): колонки текста шире и с переносом
  const textCols = new Set([sentenceCol, sentenceCol + 1, sentenceCol + 7]);
  gs.columns.forEach((col, i) => {
    col.width = i === sentenceCol ? 50 : textCols.has(i) ? 30 : 14;
    if (textCols.has(i)) col.alignment = { wrapText: true, vertical: 'top' };
  });

  const buffer = await wb.xlsx.writeBuffer();
  return {
    filename: worksheetFilename(issue.title, courseTitle),
    base64: Buffer.from(buffer).toString('base64'),
  };
}
