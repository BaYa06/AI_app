/**
 * Тест с пропусками у ученика (plan/new/test_builder.md, Tests 15): подписи карточки на главной
 * и экрана перед началом. Без RN, чтобы проверять тестами.
 */
import {
  dueRelative,
  formatDue,
  type StudentHomework,
  type StudentWorksheetInfo,
} from '@/services/homework';
import { pluralize } from '@/utils';

type Worksheet = StudentHomework & { worksheet: StudentWorksheetInfo };

const pad = (n: number) => String(n).padStart(2, '0');
const clock = (iso: string) => {
  const d = new Date(iso);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

export const gapsText = (n: number) => `${n} ${pluralize(n, 'пропуск', 'пропуска', 'пропусков')}`;

/** Минут до конца попытки (время на тест или общий конец урока); null — без ограничения */
export function minutesLeft(hw: Worksheet, now: number = Date.now()): number | null {
  const ends = [hw.worksheet.attempt?.deadlineAt, hw.worksheet.mode === 'live' ? hw.dueAt : null]
    .filter((x): x is string => !!x)
    .map(Date.parse);
  if (ends.length === 0) return null;
  return Math.max(0, Math.ceil((Math.min(...ends) - now) / 60000));
}

/** «64 пропуска · 20 мин» */
export function worksheetVolume(hw: Worksheet): string {
  const { gaps, timeLimitMin } = hw.worksheet;
  return [gapsText(gaps), timeLimitMin ? `${timeLimitMin} мин` : 'без ограничения времени'].join(
    ' · '
  );
}

/** Карточка на главной вместо «Урока дня» */
export function worksheetCardTexts(hw: Worksheet, now: number = Date.now()) {
  const ws = hw.worksheet;
  const live = ws.mode === 'live';
  const started = !!ws.attempt;
  const left = minutesLeft(hw, now);
  return {
    from: `Тест от: ${hw.teacher || 'учителя'}`,
    title: hw.title,
    due: live
      ? `Идёт на уроке · до ${clock(hw.dueAt)}`
      : ws.status === 'overdue'
        ? `Срок прошёл: ${formatDue(hw.dueAt)} · сдать ещё можно`
        : `до: ${formatDue(hw.dueAt)} · ${dueRelative(hw.dueAt, now)}`,
    progress:
      started && left !== null
        ? `Начат · осталось ${left} мин`
        : started
          ? 'Начат — ответы сохранены'
          : worksheetVolume(hw),
    button: started ? 'Продолжить тест' : 'Начать тест',
    live,
    isNew: !started && now - Date.parse(hw.createdAt) < 2 * 24 * 60 * 60 * 1000,
  };
}

/** Экран перед началом: что за тест и правила */
export function worksheetIntroTexts(hw: Worksheet, now: number = Date.now()) {
  const ws = hw.worksheet;
  const live = ws.mode === 'live';
  const rules: string[] = [];
  if (ws.timeLimitMin) {
    rules.push(
      live
        ? `Тест закончится у всех в ${clock(hw.dueAt)} — что успеешь заполнить, то и сдашь.`
        : `На тест ${ws.timeLimitMin} мин с момента начала. Когда время выйдет, тест сдастся сам.`
    );
  }
  rules.push('Ответы сохраняются сразу — можно закрыть приложение и вернуться.');
  if (ws.exitControl) rules.push('Учитель увидит, если ты выйдешь из приложения во время теста.');
  if (ws.lang === 'de') rules.push('Над клавиатурой будут кнопки ä ö ü ß.');
  rules.push(
    ws.reveal === 'full'
      ? 'После сдачи увидишь балл и разбор ошибок.'
      : ws.reveal === 'score'
        ? 'После сдачи увидишь балл.'
        : 'Итоги покажут после срока.'
  );
  const left = minutesLeft(hw, now);
  return {
    title: hw.title,
    subtitle: `Тест от: ${hw.teacher || 'учителя'}`,
    when: live
      ? `Идёт на уроке · до ${clock(hw.dueAt)}`
      : `Сдать до: ${formatDue(hw.dueAt)} · ${dueRelative(hw.dueAt, now)}`,
    volume: worksheetVolume(hw),
    rules,
    button: ws.attempt ? 'Продолжить тест' : 'Начать тест',
    left: ws.attempt && left !== null ? `Осталось ${left} мин` : null,
    closed: ws.status === 'closed',
  };
}
