/**
 * Реестр push-уведомлений (plan/new/push_notifications.md, шаг 2.1) — источник правды по типам пушей.
 * Файл начинается с «_», поэтому Vercel не публикует его как отдельный роут.
 *
 * На тип: category — для журнала и переключателей в настройках (2.4); priority — меньше = важнее,
 * арбитр (2.2) берёт самый важный; transactional — уходит и на паузе, и мимо дневного лимита;
 * minIntervalDays — не чаще раза в N дней; link — куда ведёт тап; variants — тексты (A/B — этап 4).
 *
 * Вариант получает ctx = { userId, name, displayName, streak, longest, secPerAnswer, data } и возвращает { title, body }.
 * Вариантов несколько (4.1) — выбирается variantIndex(userId, type); правила тона — plan/done/brandbook.md, 9.1.
 * Правило реестра (принцип 3 плана): в тексте должно быть число или имя, иначе пуш не собирается.
 * Исключение — anyText: текст пишет человек (ответ команды), конкретика в нём уже есть.
 * minAppVersion — тап ведёт на экран, которого нет в старых версиях: шлём только на устройства не старше.
 *   Строка или функция от data (тест с банком или сборкой — новее): см. minAppVersionOf.
 */

function plural(n, one, few, many) {
  const m10 = n % 10,
    m100 = n % 100;
  if (m100 >= 11 && m100 <= 19) return many;
  if (m10 === 1) return one;
  if (m10 >= 2 && m10 <= 4) return few;
  return many;
}

/**
 * Примерное время повторения: секунд на слово — из профиля привычек (2.9, медиана ответа человека),
 * без профиля — ~15 секунд.
 */
const DEFAULT_SEC_PER_WORD = 15;
/** Ответ — не весь урок: переходы и чтение тоже занимают время, поэтому не меньше 4 и не больше 30 секунд */
const MIN_SEC_PER_WORD = 4;
const MAX_SEC_PER_WORD = 30;
/** Новое слово дольше повторения: ~22 секунды (как estimateMinutes в LessonService) */
const SEC_PER_NEW_WORD = 22;
function newWordsMinutes(count) {
  return Math.max(1, Math.round(((count || 0) * SEC_PER_NEW_WORD) / 60));
}

function minutesFor(count, secPerAnswer) {
  const sec =
    Number(secPerAnswer) > 0
      ? Math.min(MAX_SEC_PER_WORD, Math.max(MIN_SEC_PER_WORD, Number(secPerAnswer)))
      : DEFAULT_SEC_PER_WORD;
  return Math.max(1, Math.round(((count || 0) * sec) / 60));
}

const LESSON_LINK = () => 'flashly://lesson?from=push';

/** Первая версия приложения с экраном «Мои обращения» (Support 4) — она же присылает app_version токена */
export const SUPPORT_MIN_APP_VERSION = '1.6.10';
const SUPPORT_BODY_MAX = 120;

/**
 * Первая версия приложения с экраном задания (plan/done/teacher_cabinet.md, Teacher 27) — тап по пушу
 * задания ведёт туда; на старые версии такие пуши не шлём. Поднять, если этап 2 выйдет позже.
 */
export const HOMEWORK_MIN_APP_VERSION = '1.8.9';
/**
 * Первая версия, которая открывает тест с пропусками (plan/new/test_builder.md, Tests 15): на старые
 * пуш о тесте не шлём — там его нет в списке заданий. Поднять, если тесты выйдут в другой версии.
 */
export const WORKSHEET_MIN_APP_VERSION = '2.6.0';
/**
 * Первая версия с банком слов и «Собери предложение» (Tests 35: шлёт worksheets=2). Пуш о тесте
 * с ними (data.newApp) старым версиям не шлём — там его нет в списке. Поднять, если выйдет позже.
 */
export const WORKSHEET_V2_MIN_APP_VERSION = '2.6.7';
/**
 * Первая версия с аудио в тесте (Tests 62, шлёт worksheets=4): следующая после 2.7.9. Поднять,
 * если аудио выйдет в другой версии.
 */
export const WORKSHEET_V4_MIN_APP_VERSION = '2.8.0';
/**
 * Первая версия с картинками в вопросах (Tests 69, шлёт worksheets=5): следующая после 2.8.0.
 * Поднять, если картинки выйдут в другой версии.
 */
export const WORKSHEET_V5_MIN_APP_VERSION = '2.8.1';
/**
 * Первая версия с текстом для чтения (Tests 73, шлёт worksheets=6). Пока в приложении текста нет —
 * заведомо недостижимая версия: пуш о тесте с текстом не уходит никому. Номер — в Tests 75.
 */
export const WORKSHEET_V6_MIN_APP_VERSION = '99.0.0';
/** Минимальная версия теста по данным пуша: текст, картинки, аудио, банк или сборка — всё новее */
const worksheetMinVersion = (data) =>
  data?.text
    ? WORKSHEET_V6_MIN_APP_VERSION
    : data?.image
      ? WORKSHEET_V5_MIN_APP_VERSION
      : data?.audio
        ? WORKSHEET_V4_MIN_APP_VERSION
        : data?.newApp
          ? WORKSHEET_V2_MIN_APP_VERSION
          : WORKSHEET_MIN_APP_VERSION;
/** Первая версия с экраном «Мой результат» экзамена (plan/new/live_exam.md, LiveExam 20) */
export const EXAM_MIN_APP_VERSION = '1.9.6';
const examLink = (data) =>
  data?.sessionId
    ? `flashly://exam-result/${encodeURIComponent(data.sessionId)}?from=push`
    : LESSON_LINK();

const homeworkLink = (data) =>
  data?.homeworkId
    ? `flashly://homework/${encodeURIComponent(data.homeworkId)}?from=push`
    : LESSON_LINK();

function excerpt(text, max) {
  const t = String(text ?? '')
    .replace(/\s+/g, ' ')
    .trim();
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
}

/**
 * Первая версия приложения с экранами учителя, куда ведут его пуши (plan/done/teacher_cabinet.md,
 * этап 4): «Перед уроком», колокольчик, экран ученика. Поднять, если этап 4 выйдет позже.
 */
export const TEACHER_PUSH_MIN_APP_VERSION = '1.8.10';
const enc = encodeURIComponent;
/**
 * Ссылки пушей учителя — пути из NATIVE_LINKING приложения (src/navigation/AppNavigator.tsx).
 * «Перед уроком» при выключенном этапе 3 клиент сам заменяет на страницу курса.
 */
const teacherLink = {
  prep: (data) => (data?.courseId ? `flashly://lesson-prep/${enc(data.courseId)}?from=push` : null),
  course: (data) => (data?.courseId ? `flashly://teacher/${enc(data.courseId)}?from=push` : null),
  students: (data) =>
    data?.courseId ? `flashly://teacher/${enc(data.courseId)}/students?from=push` : null,
  homework: (data) =>
    data?.homeworkId && data?.courseId
      ? `flashly://teacher-homework/${enc(data.courseId)}/${enc(data.homeworkId)}?from=push`
      : null,
  student: (data) =>
    data?.courseId && data?.studentId
      ? `flashly://teacher-student/${enc(data.courseId)}/${enc(data.studentId)}?from=push`
      : null,
};
/** Нет курса в данных и «Итоги недели» — список уведомлений учителя */
const TEACHER_HOME_LINK = 'flashly://teacher-notifications?from=push';
const teacherLinkOr = (make) => (data) => make(data) || TEACHER_HOME_LINK;

/** Минимальная версия приложения для пуша (строка или функция от data); нет — null */
export function minAppVersionOf(def, data) {
  const v =
    typeof def?.minAppVersion === 'function' ? def.minAppVersion(data || {}) : def?.minAppVersion;
  return v || null;
}

/** '1.6.10' >= '1.6.9' — по числам, а не по строке */
export function versionAtLeast(version, min) {
  const a = String(version || '')
    .split('.')
    .map(Number);
  const b = String(min).split('.').map(Number);
  if (a.some(Number.isNaN) || !version) return false;
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (a[i] || 0) - (b[i] || 0);
    if (d !== 0) return d > 0;
  }
  return true;
}

/** Рейтинг курса; без courseId — урок дня (старые записи без курса) */
function ratingLink(week) {
  return (data) =>
    data?.courseId
      ? `flashly://rating/${encodeURIComponent(data.courseId)}?from=push${week ? `&week=${week}` : ''}`
      : LESSON_LINK();
}

export const PUSH_TYPES = {
  teacher_review: {
    category: 'course',
    priority: 1,
    transactional: true,
    minIntervalDays: 0,
    link: LESSON_LINK,
    variants: [
      ({ data, secPerAnswer }) => ({
        title: `${data.teacher || 'Учитель'} просит повторить слова`,
        // count = 0 — «Напомнить» выбранным (Teacher 36): ученик ещё не открывал слова курса
        body:
          data.count > 0
            ? `${data.count} ${plural(data.count, 'слово ждёт', 'слова ждут', 'слов ждут')} повторения · ~${minutesFor(data.count, secPerAnswer)} мин`
            : 'Открой курс и позанимайся перед уроком',
      }),
    ],
  },
  // Задания учителя (plan/done/teacher_cabinet.md, Teacher 15 и 29): при выдаче, вечером накануне
  // срока (если не сдано) и «Напомнить» учителя. Тап — экран задания.
  homework_assigned: {
    category: 'course',
    priority: 1,
    transactional: true,
    minIntervalDays: 0,
    minAppVersion: HOMEWORK_MIN_APP_VERSION,
    link: homeworkLink,
    variants: [
      ({ data }) => ({
        title: data.teacher ? `Новое задание от: ${data.teacher}` : 'Новое задание',
        body: `${data.title ? `«${data.title}» · ` : ''}${data.count} ${plural(data.count, 'слово', 'слова', 'слов')}${data.dueText ? ` · до: ${data.dueText}` : ''}`,
      }),
    ],
  },
  // Тест с пропусками (plan/new/test_builder.md, Tests 15): выдан (задание со сроком или «на уроке,
  // сейчас») и «Завтра срок». Тап — экран задания, он сам откроет тест.
  worksheet_assigned: {
    category: 'course',
    priority: 1,
    transactional: true,
    minIntervalDays: 0,
    minAppVersion: worksheetMinVersion,
    link: homeworkLink,
    variants: [
      ({ data }) =>
        data.mode === 'live'
          ? {
              title: 'Тест на уроке — начинаем',
              body: `${data.title ? `«${data.title}» · ` : ''}${data.minutes} мин. Открой и начинай`,
            }
          : {
              title: data.teacher ? `Новый тест от: ${data.teacher}` : 'Новый тест',
              body: `${data.title ? `«${data.title}» · ` : ''}${data.count} ${
                data.unit === 'question'
                  ? plural(data.count, 'вопрос', 'вопроса', 'вопросов')
                  : plural(data.count, 'пропуск', 'пропуска', 'пропусков')
              }${data.dueText ? ` · до: ${data.dueText}` : ''}`,
            },
    ],
  },
  worksheet_due: {
    category: 'course',
    priority: 1,
    transactional: true,
    minIntervalDays: 0,
    minAppVersion: worksheetMinVersion,
    link: homeworkLink,
    variants: [
      ({ data }) => ({
        title: `Завтра срок теста${data.title ? `: ${data.title}` : ''}`,
        body: `${data.minutes ? `Тест займёт ${data.minutes} мин` : 'Тест ещё не сдан'}${data.dueText ? `. Сдать до: ${data.dueText}` : ''}`,
      }),
    ],
  },
  homework_due: {
    category: 'course',
    priority: 1,
    transactional: true,
    minIntervalDays: 0,
    minAppVersion: HOMEWORK_MIN_APP_VERSION,
    link: homeworkLink,
    variants: [
      ({ data }) => ({
        title: `Завтра срок${data.title ? `: ${data.title}` : ''}`,
        body: `Осталось ${data.count} ${plural(data.count, 'слово', 'слова', 'слов')} · ~${newWordsMinutes(data.count)} мин${data.dueText ? `. Сдать до: ${data.dueText}` : ''}`,
      }),
    ],
  },
  homework_reminder: {
    category: 'course',
    priority: 1,
    transactional: true,
    minIntervalDays: 0,
    minAppVersion: HOMEWORK_MIN_APP_VERSION,
    link: homeworkLink,
    variants: [
      ({ data }) => ({
        title: `${data.teacher || 'Учитель'} напоминает о задании`,
        body: `${data.title ? `«${data.title}»: о` : 'О'}сталось ${data.count} ${plural(data.count, 'слово', 'слова', 'слов')} · ~${newWordsMinutes(data.count)} мин`,
      }),
    ],
  },
  // «Повтори перед занятием» (2.8): по расписанию курса от учителя или по занятиям из «о себе»
  class_prep: {
    category: 'course',
    priority: 2,
    transactional: false,
    minIntervalDays: 0,
    link: LESSON_LINK,
    variants: [
      ({ data, secPerAnswer }) => ({
        title: data.course ? `Скоро занятие: «${data.course}»` : 'Скоро занятие',
        body: `${data.inHours === 1 ? 'Через час' : 'Через 2 часа'} — повтори ${data.count} ${plural(data.count, 'слово', 'слова', 'слов')}${data.course ? ' курса' : ''} · ~${minutesFor(data.count, secPerAnswer)} мин`,
      }),
    ],
  },
  // Вечером, если серия ≥ 3 и урок не сделан (3.3) — второй пуш дня, не чаще 2 раз в неделю
  streak_risk: {
    category: 'streak',
    priority: 2,
    transactional: false,
    minIntervalDays: 0,
    link: LESSON_LINK,
    variants: [
      ({ data }) => ({
        title: `Серия ${data.streak} ${plural(data.streak, 'день', 'дня', 'дней')} сгорит в полночь`,
        body: 'Хватит 2 минут, чтобы её сохранить',
      }),
    ],
  },
  // Учитель добавил набор в курс (3.5) — транзакционный, всем ученикам курса
  course_new_set: {
    category: 'course',
    priority: 1,
    transactional: true,
    minIntervalDays: 0,
    link: (data) =>
      data?.setId ? `flashly://set/${encodeURIComponent(data.setId)}?from=push` : LESSON_LINK(),
    variants: [
      ({ data }) => ({
        title: `Новый набор в курсе «${data.course}»`,
        body: `${data.set}: ${data.count} ${plural(data.count, 'слово', 'слова', 'слов')}`,
      }),
    ],
  },
  // Тебя обогнали в рейтинге курса (3.5): вт–сб, в обычное время, не чаще раза в неделю. Только имя
  rating_overtaken: {
    category: 'rating',
    priority: 4,
    transactional: false,
    minIntervalDays: 7,
    link: ratingLink(null),
    variants: [
      ({ data }) => ({
        title: 'Тебя обогнали в рейтинге',
        body: data.rival
          ? `${data.rival} теперь впереди на ${data.gap} ${plural(data.gap, 'очко', 'очка', 'очков')}. До конца недели ещё есть время`
          : `Тебя обогнали на ${data.gap} ${plural(data.gap, 'очко', 'очка', 'очков')}. До конца недели ещё есть время`,
      }),
    ],
  },
  rating_sunday: {
    category: 'rating',
    priority: 3,
    transactional: false,
    minIntervalDays: 0,
    link: ratingLink(null),
    variants: [
      ({ data }) => ({
        title: 'Последний день недели',
        body:
          data.gap != null
            ? `Ты на ${data.place}-м месте, до ${data.place - 1}-го — ${data.gap} ${plural(data.gap, 'очко', 'очка', 'очков')}. Рейтинг закроется в полночь`
            : `Ты на ${data.place}-м месте в рейтинге курса. Удержи его до полуночи!`,
      }),
    ],
  },
  weekly_result: {
    category: 'rating',
    priority: 3,
    transactional: false,
    minIntervalDays: 0,
    link: ratingLink('previous'),
    variants: [
      ({ data }) => ({
        title: 'Итоги недели',
        body: `${data.place}-е место в курсе${data.reward > 0 ? `, +${data.reward} ${plural(data.reward, 'алмаз', 'алмаза', 'алмазов')}` : ''}. Новая неделя началась!`,
      }),
    ],
  },
  words_fading: {
    category: 'lesson',
    priority: 5,
    transactional: false,
    minIntervalDays: 0,
    link: LESSON_LINK,
    variants: [
      ({ data, secPerAnswer }) => ({
        title: 'Слова начинают забываться',
        body: `${data.count} ${plural(data.count, 'слово', 'слова', 'слов')} давно без повторения — спаси их за ${minutesFor(data.count, secPerAnswer)} мин`,
      }),
      ({ data, secPerAnswer }) => ({
        title: `${data.count} ${plural(data.count, 'слово начинает', 'слова начинают', 'слов начинают')} забываться`,
        body: `Повтори их за ~${minutesFor(data.count, secPerAnswer)} мин, пока они ещё в памяти`,
      }),
    ],
  },
  review_due: {
    category: 'lesson',
    priority: 6,
    transactional: false,
    minIntervalDays: 0,
    link: LESSON_LINK,
    variants: [
      ({ data, secPerAnswer }) => ({
        title: 'Пора повторить',
        body: `${data.count} ${plural(data.count, 'слово ждёт', 'слова ждут', 'слов ждут')} повторения · ~${minutesFor(data.count, secPerAnswer)} мин`,
      }),
      ({ data, secPerAnswer }) => ({
        title: `${data.count} ${plural(data.count, 'слово', 'слова', 'слов')} на повторение`,
        body: `Займёт ~${minutesFor(data.count, secPerAnswer)} мин — лучше сейчас, пока помнишь`,
      }),
      ({ data, secPerAnswer }) => ({
        title: `~${minutesFor(data.count, secPerAnswer)} мин на повторение`,
        body: `${data.count} ${plural(data.count, 'слово', 'слова', 'слов')} как раз пора повторить`,
      }),
    ],
  },
  // Повторять нечего, но в текущем наборе есть новые слова (3.2)
  lesson_new_words: {
    category: 'lesson',
    priority: 7,
    transactional: false,
    minIntervalDays: 0,
    link: LESSON_LINK,
    variants: [
      ({ data }) => ({
        title: 'Новые слова на сегодня',
        body: `${data.count} ${plural(data.count, 'новое слово', 'новых слова', 'новых слов')} из «${data.set}» · ~${newWordsMinutes(data.count)} мин`,
      }),
    ],
  },
  streak_reminder: {
    category: 'streak',
    priority: 8,
    transactional: false,
    minIntervalDays: 0,
    link: LESSON_LINK,
    variants: [
      ({ name, streak }) => ({
        title: 'Не теряй серию!',
        body: `${name}, у тебя ${streak} ${plural(streak, 'день', 'дня', 'дней')} подряд. Позанимайся сегодня`,
      }),
      ({ streak }) => ({
        title: `Серия: ${streak} ${plural(streak, 'день', 'дня', 'дней')}`,
        body: `Сделай сегодняшний урок — и будет ${streak + 1}`,
      }),
    ],
  },
  // Лестница возврата (3.4): 2 / 4 / 7 / 14 / 30 дней без занятий, дальше — тишина.
  // reactivation_3d — старая ступень, остаётся для отложенных и журнала, арбитр её больше не выбирает.
  reactivation_2d: {
    category: 'reactivation',
    priority: 9,
    transactional: false,
    minIntervalDays: 0,
    link: LESSON_LINK,
    variants: [
      ({ data, secPerAnswer }) => ({
        title: 'Слова ждут',
        body: `${data.count} ${plural(data.count, 'слово ждёт', 'слова ждут', 'слов ждут')} повторения · ~${minutesFor(data.count, secPerAnswer)} мин`,
      }),
      ({ data, secPerAnswer }) => ({
        title: `${data.count} ${plural(data.count, 'слово ждёт', 'слова ждут', 'слов ждут')} тебя`,
        body: `~${minutesFor(data.count, secPerAnswer)} мин — и повторение сделано`,
      }),
    ],
  },
  reactivation_4d: {
    category: 'reactivation',
    priority: 9,
    transactional: false,
    minIntervalDays: 0,
    link: LESSON_LINK,
    variants: [
      ({ data }) => ({
        title: 'Слова скоро забудутся',
        body: `Без повторения ${data.count} ${plural(data.count, 'слово скоро забудется', 'слова скоро забудутся', 'слов скоро забудутся')}`,
      }),
      ({ data }) => ({
        title: 'Пора освежить слова',
        body: `${data.count} ${plural(data.count, 'слово', 'слова', 'слов')} без повторения — хватит пары минут`,
      }),
    ],
  },
  reactivation_14d: {
    category: 'reactivation',
    priority: 9,
    transactional: false,
    minIntervalDays: 0,
    link: LESSON_LINK,
    variants: [
      () => ({ title: 'Лёгкий вход', body: 'Начни с 5 слов — займёт минуту' }),
      () => ({ title: 'Вернись с 5 слов', body: 'Одна минута — и ты снова в ритме' }),
    ],
  },
  reactivation_30d: {
    category: 'reactivation',
    priority: 9,
    transactional: false,
    minIntervalDays: 0,
    link: LESSON_LINK,
    variants: [
      ({ data }) => ({
        title: data.sets === 1 ? 'Твой набор на месте' : 'Твои наборы на месте',
        body: `${data.sets} ${plural(data.sets, 'набор ждёт', 'набора ждут', 'наборов ждут')}. Вернёшься — продолжим с того же места`,
      }),
      ({ data }) => ({
        title: `${data.sets} ${plural(data.sets, 'набор', 'набора', 'наборов')} на месте`,
        body: 'Продолжим с того же места в любой момент',
      }),
    ],
  },
  reactivation_3d: {
    category: 'reactivation',
    priority: 9,
    transactional: false,
    minIntervalDays: 0,
    link: LESSON_LINK,
    variants: [
      ({ name }) => ({
        title: 'Давно не виделись',
        body: `${name}, прошло 3 дня. Карточки ждут тебя!`,
      }),
    ],
  },
  // Ступень 7 дней (3.4): прогресс. Без выученных слов — прежний текст про рекорд серии
  reactivation_7d: {
    category: 'reactivation',
    priority: 9,
    transactional: false,
    minIntervalDays: 0,
    link: LESSON_LINK,
    variants: [
      ({ longest, data }) =>
        data.learned > 0
          ? {
              title: 'Не дай словам пропасть',
              body: `Выучено ${data.learned} ${plural(data.learned, 'слово', 'слова', 'слов')}. Не дай ${data.learned === 1 ? 'ему' : 'им'} пропасть`,
            }
          : {
              title: 'Вернись к учёбе',
              body: `Твой рекорд был ${longest} ${plural(longest, 'день', 'дня', 'дней')}. Начни новую серию!`,
            },
      ({ longest, data }) =>
        data.learned > 0
          ? {
              title: `${data.learned} ${plural(data.learned, 'слово уже твоё', 'слова уже твои', 'слов уже твои')}`,
              body: 'Неделя без повторения — самое время освежить',
            }
          : {
              title: `Рекорд серии — ${longest} ${plural(longest, 'день', 'дня', 'дней')}`,
              body: 'Начни новую серию сегодня',
            },
    ],
  },
  // Онбординг (3.1): зарегистрировался, но урок не начат — через 3 часа (тихие часы — в 19:00)
  onboarding_first_lesson: {
    category: 'onboarding',
    priority: 5,
    transactional: false,
    minIntervalDays: 0,
    link: LESSON_LINK,
    variants: [
      ({ data }) => ({
        title: `Первый урок — ~${newWordsMinutes(data.count)} мин`,
        body: `${data.count} ${plural(data.count, 'слово', 'слова', 'слов')} из «${data.set}» уже ${plural(data.count, 'готово', 'готовы', 'готовы')}`,
      }),
    ],
  },
  // Онбординг (3.1): первый урок был вчера, сегодня не учился — в час вчерашнего урока
  onboarding_day2: {
    category: 'onboarding',
    priority: 5,
    transactional: false,
    minIntervalDays: 0,
    link: LESSON_LINK,
    variants: [
      // «Второй день решает» (plan/new/new_user_activation.md, Start 5.1): число слов и время
      ({ data, secPerAnswer }) => ({
        title: 'Повтори вчерашние слова',
        body: `${data.count} ${plural(data.count, 'слово ждёт', 'слова ждут', 'слов ждут')} повторения · ~${minutesFor(data.count, secPerAnswer)} мин — так ${data.count === 1 ? 'оно запомнится' : 'они запомнятся'}`,
      }),
    ],
  },
  // Шлёт data.js при сохранении прогресса. По плану это пуш утра следующего дня (этап 3)
  streak_lost: {
    category: 'streak',
    priority: 9,
    transactional: false,
    minIntervalDays: 0,
    link: LESSON_LINK,
    variants: [
      ({ data }) => ({
        title: 'Серия прервана',
        body: `Серия в ${data.prevStreak} ${plural(data.prevStreak, 'день', 'дня', 'дней')} потеряна. Начни сегодня заново!`,
      }),
    ],
  },
  // Шлёт data.js. По плану — награда внутри приложения, а пушем только 7 / 30 / 100 / 365 (этап 3)
  streak_milestone: {
    category: 'streak',
    priority: 9,
    transactional: false,
    minIntervalDays: 0,
    link: LESSON_LINK,
    variants: [
      ({ name, data }) => ({
        title: `${data.days} ${plural(data.days, 'день', 'дня', 'дней')} подряд!`,
        body: `${name}, это твой личный рекорд. Так держать`,
      }),
    ],
  },
  // ── Пуши учителю (plan/done/teacher_cabinet.md, этап 4). Отправляет api/push/_teacher.js, не арбитр:
  // свой лимит (2 в день), тихие часы по поясу курса, запись в журнал остаётся для колокольчика.
  // П1 «Урок через 2 часа» (Teacher 46): цифры задания или готовности + 2–3 трудных слова.
  teacher_lesson_soon: {
    category: 'teacher_lesson',
    priority: 1,
    transactional: true,
    minIntervalDays: 0,
    minAppVersion: TEACHER_PUSH_MIN_APP_VERSION,
    link: teacherLinkOr(teacherLink.prep),
    variants: [
      ({ data }) => ({
        title: `Урок ${data.course} в ${data.time}`,
        body: [
          data.total > 0 ? `${data.readyLabel || 'Готовы'} ${data.ready} из ${data.total}` : null,
          Array.isArray(data.hardWords) && data.hardWords.length > 0
            ? `Трудные слова: ${data.hardWords.slice(0, 3).join(', ')}`
            : null,
        ]
          .filter(Boolean)
          .join(' · '),
      }),
    ],
  },
  // «Итоги недели» (Teacher 47): понедельник 09:00 по поясу учителя, по всем его курсам
  teacher_week_summary: {
    category: 'teacher_week',
    priority: 2,
    transactional: true,
    minIntervalDays: 0,
    minAppVersion: TEACHER_PUSH_MIN_APP_VERSION,
    link: () => TEACHER_HOME_LINK,
    variants: [
      ({ data }) => ({
        title: `Итоги недели: занимались ${data.active} из ${data.total}`,
        body: [
          data.answers > 0
            ? `${data.answers} ${plural(data.answers, 'ответ', 'ответа', 'ответов')} · ${data.correctPct}% верных`
            : null,
          data.inactive > 0
            ? `${data.inactive} ${plural(data.inactive, 'не заходит', 'не заходят', 'не заходят')} неделю`
            : null,
        ]
          .filter(Boolean)
          .join(' · '),
      }),
    ],
  },
  // «N не заходят 7+ дней» — сводно по курсу, не чаще раза в 3 дня
  teacher_inactive: {
    category: 'teacher_students',
    priority: 3,
    transactional: true,
    minIntervalDays: 3,
    minAppVersion: TEACHER_PUSH_MIN_APP_VERSION,
    link: teacherLinkOr(teacherLink.students),
    variants: [
      ({ data }) => {
        const names = Array.isArray(data.names) ? data.names : [];
        const more = data.count - Math.min(names.length, 2);
        return {
          title: `${data.course}: ${data.count} ${plural(data.count, 'не заходит', 'не заходят', 'не заходят')} 7+ дней`,
          body: `${names.slice(0, 2).join(', ')}${more > 0 ? ` и ещё ${more}` : ''}`,
        };
      },
    ],
  },
  // Задание: все сдали / срок прошёл
  teacher_homework_done: {
    category: 'teacher_students',
    priority: 2,
    transactional: true,
    minIntervalDays: 0,
    minAppVersion: TEACHER_PUSH_MIN_APP_VERSION,
    link: teacherLinkOr(teacherLink.homework),
    variants: [
      ({ data }) => ({
        title: `Все сдали задание: ${data.total} из ${data.total}`,
        body: `«${data.title}» · ${data.course}`,
      }),
    ],
  },
  teacher_homework_due: {
    category: 'teacher_students',
    priority: 2,
    transactional: true,
    minIntervalDays: 0,
    minAppVersion: TEACHER_PUSH_MIN_APP_VERSION,
    link: teacherLinkOr(teacherLink.homework),
    variants: [
      ({ data }) => ({
        title: `Срок задания прошёл: сдали ${data.submitted} из ${data.total}`,
        body: `«${data.title}» · ${data.course}`,
      }),
    ],
  },
  // Только колокольчик, без пуша (решение 2 этапа 4): похвала ученику и «юнит открыт 2 дня»
  teacher_streak_praise: {
    category: 'teacher_students',
    priority: 4,
    transactional: true,
    minIntervalDays: 0,
    bellOnly: true,
    link: teacherLinkOr(teacherLink.student),
    variants: [
      ({ data }) => ({
        title: `${data.student}: ${data.streak} ${plural(data.streak, 'день', 'дня', 'дней')} подряд`,
        body: `Лучшая серия в группе ${data.course} — можно похвалить`,
      }),
    ],
  },
  teacher_unit_open: {
    category: 'teacher_students',
    priority: 4,
    transactional: true,
    minIntervalDays: 0,
    bellOnly: true,
    link: teacherLinkOr(teacherLink.course),
    variants: [
      ({ data }) => ({
        title: `${data.unit} открыт 2 дня`,
        body: `Начали ${data.started} из ${data.total} · ${data.course}. Задать срок?`,
      }),
    ],
  },
  // Учитель открыл результаты экзамена (plan/new/live_exam.md, LiveExam 20). Шлёт api/test.js
  exam_results: {
    category: 'course',
    priority: 1,
    transactional: true,
    minIntervalDays: 0,
    minAppVersion: EXAM_MIN_APP_VERSION,
    link: examLink,
    variants: [
      ({ data }) => ({
        title: Number.isFinite(data.score)
          ? `Результат экзамена: ${data.score} из 100`
          : 'Учитель открыл результаты экзамена',
        body: `${data.title ? `«${data.title}» · ` : ''}посмотри, где были ошибки`,
      }),
    ],
  },
  // Ответ команды на обращение (plan/new/support_threads.md, Support 3). Отправляет админка, не арбитр
  support_reply: {
    category: 'support',
    priority: 0,
    transactional: true,
    minIntervalDays: 0,
    anyText: true,
    minAppVersion: SUPPORT_MIN_APP_VERSION,
    link: (data) => `flashly://support/${encodeURIComponent(data.feedbackId)}?from=push`,
    variants: [
      ({ data }) => ({
        title: 'Команда Flashly ответила',
        body: excerpt(data.text, SUPPORT_BODY_MAX),
      }),
    ],
  },
};

/** Описание типа или null для неизвестного */
export function pushType(type) {
  return Object.hasOwn(PUSH_TYPES, type) ? PUSH_TYPES[type] : null;
}

/**
 * Вариант текста (4.1): детерминированно по пользователю и типу (FNV-1a), чтобы человек не прыгал
 * между вариантами. Сравниваем варианты не по открытиям, а по «открыл → урок завершён».
 */
export function variantIndex(userId, type, count) {
  if (count <= 1 || !userId) return 0;
  let h = 0x811c9dc5;
  for (const ch of `${userId}:${type}`) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h % count;
}

/**
 * Собрать пуш: { title, body, link, variant } или null — неизвестный тип или текст без конкретики
 * (нет ни числа, ни имени: например, данные не пришли и вышло «undefined слов»).
 */
export function buildPush(type, ctx) {
  const def = pushType(type);
  if (!def) return null;
  const variant = variantIndex(ctx.userId, type, def.variants.length);
  const message = def.variants[variant]({ ...ctx, data: ctx.data || {} });
  const text = `${message.title} ${message.body}`;
  if (def.anyText) {
    if (!message.body) return null;
  } else {
    if (text.includes('undefined') || text.includes('NaN')) return null;
    const specific = /\d/.test(text) || (!!ctx.displayName && text.includes(ctx.displayName));
    if (!specific) return null;
  }
  return { ...message, link: def.link(ctx.data || {}), variant: `v${variant + 1}` };
}
