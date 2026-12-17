import { createSql } from './_sql.js';
import { getAuthedUser, hasBearerSecret } from './_auth.js';
import { ensureDatabaseInitialized } from './_db-init.js';
import { HttpError } from './_access.js';
import { notifyCoursesChanged } from './_realtime.js';
import { getPublicNews } from './_whatsNew.js';
import { getAppVersion } from './_appVersion.js';
import { log } from './_log.js';
import {
  loadSets,
  loadCardsBySet,
  loadAllCards,
  updateCard,
  createSet,
  createCard,
  createCardsBatch,
  deleteSet,
  deleteCard,
  updateSetMeta,
  updateSetCourse,
} from './_handlers/data/sets.js';
import {
  upsertDailyActivity,
  updateUserStatsStreak,
  buyStreakFreeze,
  logStreakEvent,
  getWeekActivity,
  getUserStats,
  getDailyActivity,
} from './_handlers/data/streak.js';
import {
  ensureUserExists,
  getProfile,
  updateDisplayName,
  updateUserName,
  updateLanguagePreferences,
  getAboutMe,
  saveAboutMe,
  saveOnboardingData,
  bootstrap,
} from './_handlers/data/profile.js';
import { loadCourses, createCourse, loadStudentCourses } from './_handlers/data/courses.js';
import { createStarterSet } from './_handlers/data/starter.js';
import {
  getOnboardingTasks,
  completeOnboardingTask,
  startCourseStudentTasks,
} from './_handlers/data/onboardingTasks.js';
import {
  submitFeedback,
  myFeedback,
  feedbackThread,
  replyFeedback,
  feedbackUnreadCount,
} from './_handlers/data/feedback.js';
import {
  adminDashboard,
  adminMarkFeedbackRead,
  adminFeedbackThread,
  adminReplyFeedback,
  adminCloseFeedback,
} from './_handlers/data/admin.js';
import { deleteAccount } from './_handlers/data/account.js';
import { platformFromRequest } from './_platform.js';

/** Фото карточек (plan/new/card_photos.md) — модуль с aws4fetch грузим только по запросу. */
const lazyPhotos =
  (name) =>
  async (...args) =>
    (await import('./_handlers/data/photos.js'))[name](...args);

/** Своя аватарка (plan/new/avatar.md) — тоже R2, тоже лениво. */
const lazyAvatar =
  (name) =>
  async (...args) =>
    (await import('./_handlers/data/avatar.js'))[name](...args);

/**
 * API данных пользователя: профиль, наборы, карточки, курсы, прогресс, серия.
 *
 * Раньше всё это делал клиент (src/services/NeonService.ts) напрямую в Neon со строкой
 * подключения, встроенной в сборку приложения, — любой, кто распакует приложение, мог читать и
 * менять любые данные. Теперь клиент ходит только сюда: userId берётся из Supabase JWT
 * (Authorization: Bearer), права на набор/карточку/курс проверяются на сервере.
 * См. plan/course_rating_and_review_plan.md, этап 0.
 *
 * GET|POST /api/data?action=<имя>  — параметры в query (GET) или JSON-теле (POST).
 * GET /api/data?action=news — исключение: без входа (новости «Что нового», api/_whatsNew.js).
 * GET /api/data?action=app-version&platform=ios — тоже без входа (последняя версия, api/_appVersion.js).
 * Ответ: { data } или { error }. Имена действий совпадают с методами NeonService.
 *
 * Прогресс по карточкам (уровень, дата повторения) здесь не пишется — только api/progress.js,
 * который сам считает уровень по ответу ученика.
 */

const ACTIONS = {
  photoUploadUrl: lazyPhotos('photoUploadUrl'),
  reportPhoto: lazyPhotos('reportPhoto'),
  reportTestImage: lazyPhotos('reportTestImage'),
  adminRemovePhoto: lazyPhotos('adminRemovePhoto'),
  avatarUploadUrl: lazyAvatar('avatarUploadUrl'),
  setAvatar: lazyAvatar('setAvatar'),
  removeAvatar: lazyAvatar('removeAvatar'),
  ensureUserExists,
  getProfile,
  updateDisplayName,
  updateUserName,
  updateLanguagePreferences,
  saveOnboardingData,
  createStarterSet,
  getOnboardingTasks,
  completeOnboardingTask,
  startCourseStudentTasks,
  getAboutMe,
  saveAboutMe,
  loadSets,
  loadCardsBySet,
  loadAllCards,
  updateCard,
  createSet,
  createCard,
  createCardsBatch,
  deleteSet,
  deleteCard,
  updateSetMeta,
  updateSetCourse,
  loadCourses,
  createCourse,
  loadStudentCourses,
  upsertDailyActivity,
  updateUserStatsStreak,
  buyStreakFreeze,
  logStreakEvent,
  getWeekActivity,
  getUserStats,
  bootstrap,
  getDailyActivity,
  deleteAccount,
  submitFeedback,
  myFeedback,
  feedbackThread,
  replyFeedback,
  feedbackUnreadCount,
  adminDashboard,
  adminMarkFeedbackRead,
  adminFeedbackThread,
  adminReplyFeedback,
  adminCloseFeedback,
};

// ─── Сигнал ученикам об изменениях в курсе ─────────────────────────────────

/**
 * Курсы, которых касается действие (для сигнала ученикам через Realtime). Считается ДО действия:
 * у удаляемого набора/карточки курс потом уже не узнать, а при переносе набора нужен и старый курс.
 */
async function coursesTouchedBy(sql, action, p) {
  try {
    const setCourse = async (setId) => {
      if (!setId) return [];
      const rows = await sql`SELECT course_id FROM card_sets WHERE id = ${setId}::uuid`;
      return rows.map((r) => r.course_id);
    };
    const cardCourse = async (cardId) => {
      if (!cardId) return [];
      const rows = await sql`
        SELECT s.course_id FROM cards c JOIN card_sets s ON s.id = c.set_id WHERE c.id = ${cardId}::uuid
      `;
      return rows.map((r) => r.course_id);
    };
    switch (action) {
      case 'createSet':
        return [p.courseId];
      case 'updateSetMeta':
      case 'deleteSet':
        return setCourse(p.setId);
      case 'updateSetCourse':
        return [...(await setCourse(p.setId)), p.courseId];
      case 'updateCard':
      case 'deleteCard':
        return cardCourse(p.cardId);
      case 'createCard':
        return setCourse(p.card?.setId);
      case 'createCardsBatch': {
        const setIds = [...new Set((p.cards || []).map((c) => c?.setId).filter(Boolean))];
        if (setIds.length === 0) return [];
        const rows =
          await sql`SELECT DISTINCT course_id FROM card_sets WHERE id = ANY(${setIds}::uuid[])`;
        return rows.map((r) => r.course_id);
      }
      default:
        return [];
    }
  } catch {
    // Кривой id и т.п. — действие само вернёт 400, сигнал не нужен
    return [];
  }
}

export default async function handler(req, res) {
  const { action } = req.query;

  // «Что нового» (plan/new/whats_new.md, News 5) — одинаково для всех, без входа и с кэшем на CDN.
  // Отдельной функции Vercel не заводим: их уже 11 из 12.
  if (action === 'news') {
    if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
    try {
      const sql = createSql();
      await ensureDatabaseInitialized(sql);
      res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600');
      return res.status(200).json({ data: await getPublicNews(sql) });
    } catch (error) {
      log.error('data', 'news failed', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  }
  // Уборщик фото (plan/new/card_photos.md, Photo 5) — Vercel Cron раз в сутки, только с CRON_SECRET
  if (action === 'photo-gc') {
    if (!hasBearerSecret(req, process.env.CRON_SECRET)) {
      return res.status(401).json({ error: 'Unauthorized' });
    }
    try {
      const sql = createSql();
      await ensureDatabaseInitialized(sql);
      const { photoGc } = await import('./_handlers/data/photos.js');
      const data = await photoGc(sql);
      // Аватарки (plan/new/avatar.md, Avatar 3) — свой префикс a/; сбой не мешает фото карточек
      try {
        const { avatarGc } = await import('./_handlers/data/avatar.js');
        data.avatars = await avatarGc(sql);
      } catch (e) {
        log.error('data', 'avatar-gc failed', e);
        data.avatars = { error: true };
      }
      // Аудио тестов (plan/new/test_builder.md, Tests 59) — папка s/
      try {
        const { audioGc } = await import('./_handlers/worksheet/audio.js');
        data.audio = await audioGc(sql);
      } catch (e) {
        log.error('data', 'audio-gc failed', e);
        data.audio = { error: true };
      }
      log.info('data', `photo-gc ${JSON.stringify(data)}`);
      return res.status(200).json({ data });
    } catch (error) {
      log.error('data', 'photo-gc failed', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  }
  // Последняя версия в магазине (plan/done/app_update_prompt.md, Update 1) — тоже без входа и без БД:
  // окно «Обязательно обновить» должно работать даже тогда, когда вход сломан
  if (action === 'app-version') {
    if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
    try {
      const data = await getAppVersion({
        platform: req.query.platform,
        onError: (e) => log.warn('data', `app-version lookup failed: ${e.message}`),
      });
      // Apple не ответил и запасного ответа нет — пустоту на час не кэшируем, через минуту спросим снова
      const failed = req.query.platform === 'ios' && data.latest === null;
      res.setHeader(
        'Cache-Control',
        failed ? 'public, s-maxage=60' : 'public, s-maxage=3600, stale-while-revalidate=86400'
      );
      return res.status(200).json({ data });
    } catch (error) {
      if (error instanceof HttpError) {
        return res.status(error.status).json({ error: error.message });
      }
      log.error('data', 'app-version failed', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  }
  if (!Object.hasOwn(ACTIONS, action || ''))
    return res.status(400).json({ error: 'Unknown action' });
  if (req.method !== 'GET' && req.method !== 'POST')
    return res.status(405).json({ error: 'Method not allowed' });

  const user = await getAuthedUser(req);
  if (!user) return res.status(401).json({ error: 'Unauthorized' });

  const sql = createSql();
  await ensureDatabaseInitialized(sql);

  const params = req.method === 'GET' ? { ...req.query } : { ...(req.body || {}) };
  try {
    const touchedCourses = await coursesTouchedBy(sql, action, params);
    // platform — по User-Agent, для админки (активные по Android / iPhone)
    const data = await ACTIONS[action](sql, user.id, params, {
      ...user,
      platform: platformFromRequest(req),
    });
    // Ждём сигнал до ответа: после ответа Vercel может заморозить функцию (не дольше 2 с)
    if (touchedCourses.length > 0) await notifyCoursesChanged(touchedCourses);
    return res.status(200).json({ data });
  } catch (error) {
    if (error instanceof HttpError) return res.status(error.status).json({ error: error.message });
    log.error('data', `${action} failed`, error);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// Для проверки без HTTP (скрипты/тесты): вызвать действие напрямую
export const __actions = ACTIONS;
