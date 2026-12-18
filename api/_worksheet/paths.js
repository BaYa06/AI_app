/**
 * Пути jsonpath по снимку теста (homework.worksheet_snapshot) для SQL: список заданий ученика
 * (api/_handlers/homework/student.js) и пуши (api/push/_arbiter.js). Отдельный маленький модуль —
 * чтобы пуши не тянули model.js.
 */

/** Тест с банком слов или сборкой (как needsNewApp в model.js) — только для worksheets=2 */
export const NEW_MODES_PATH =
  '$.variants[*].exercises[*] ? (@.mode == "bank" || @.mode == "order")';

/** Тест с аудио (как requiredLevel = 4 в model.js) — только для worksheets=4 (Tests 58) */
export const AUDIO_PATH = '$.variants[*].exercises[*] ? (exists(@.audio))';

/** Пропусков в варианте A снимка (у вариантов поровну — в вебе это предупреждение, не ошибка) */
export const GAPS_PATH = '$.variants[0].exercises[*].items[*].parts[*] ? (exists(@.gap))';

/** Предложений-сборок в варианте A — тоже по вопросу на каждое (Tests 31) */
export const ORDER_PATH = '$.variants[0].exercises[*].items[*] ? (@.kind == "order")';

/** Ключи аудио всех вариантов — уборщик файлов s/ (Tests 59) */
export const AUDIO_KEYS_PATH = '$.variants[*].exercises[*].audio.key';

/** Тест с картинками (как requiredLevel = 5 в model.js) — только для worksheets=5 (Tests 66) */
export const IMAGE_PATH =
  '$.variants[*].exercises[*] ? (exists(@.imageLayout) || exists(@.items[*].image))';

/** Тест с текстом для чтения (как requiredLevel = 6 в model.js) — только для worksheets=6 (Tests 73) */
export const TEXT_PATH = '$.variants[*].exercises[*] ? (exists(@.text))';

/** Ключи картинок вопросов — уборщик фото p/ (Tests 67) */
export const IMAGE_KEYS_PATH = '$.variants[*].exercises[*].items[*].image.key';
