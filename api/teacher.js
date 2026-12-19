import { createSql } from './_sql.js';
import { getAuthedUserId } from './_auth.js';
import { log } from './_log.js';
import {
  deleteCourse,
  renameCourse,
  getSchedule,
  setSchedule,
} from './_handlers/teacher/courses.js';
import {
  createInvite,
  regenerateInvite,
  inviteInfoByCode,
  inviteInfoByToken,
  joinByCode,
  joinByToken,
  leaveCourse,
  removeStudent,
} from './_handlers/teacher/invites.js';
import {
  listMembers,
  studentStats,
  checkOwner,
  toggleSetHidden,
  remindReview,
} from './_handlers/teacher/roster.js';
import {
  courseActivityChart,
  courseSetStats,
  setHardCards,
  courseHardCards,
  courseSetStudents,
  courseSetsByMembership,
  courseProgressMatrix,
} from './_handlers/teacher/stats.js';
import {
  homeworkCreate,
  homeworkList,
  homeworkStatus,
  homeworkCancel,
  homeworkDue,
  homeworkRemind,
  homeworkExport,
} from './_handlers/teacher/homework.js';

import {
  teacherNotifications,
  teacherNotificationsSeen,
} from './_handlers/teacher/notifications.js';

import { reportData, reportCreate, reportRevoke, reportPdf } from './_handlers/teacher/reports.js';
import {
  worksheetList,
  worksheetGet,
  worksheetCreate,
  worksheetSave,
  worksheetDuplicate,
  worksheetDelete,
  worksheetCopyVariant,
  worksheetAssign,
  worksheetResults,
  worksheetCompare,
  worksheetAttempt,
  worksheetAccept,
  worksheetClose,
  worksheetExtend,
  worksheetExport,
} from './_handlers/worksheet/teacher.js';

/**
 * API для учительских мутаций (курсы, приглашения, ростер, видимость наборов)
 *
 * В отличие от остального приложения (которое подключается к Neon напрямую с клиента),
 * этот эндпоинт — единственный путь для перечисленных ниже операций. Он проверяет
 * подлинность вызывающего по Supabase JWT (Authorization: Bearer <access_token>) и сам
 * определяет userId из токена — тело/query запроса на userId/teacherId не полагается.
 *
 * POST /api/teacher?action=delete-course        { courseId, withSets? } — withSets: удалить и наборы
 *                                               курса (MySets 3); без флага они уходят в «Мои наборы»
 * POST /api/teacher?action=rename-course         { courseId, title }
 * POST /api/teacher?action=create-invite         { courseId }
 * POST /api/teacher?action=regenerate-invite      { courseId }  — старые token/join_code перестают работать
 * GET  /api/teacher?action=check-owner           ?courseId=
 * GET  /api/teacher?action=invite-info-by-code   ?code=
 * GET  /api/teacher?action=invite-info-by-token  ?token=
 * POST /api/teacher?action=join-by-code          { code }
 * POST /api/teacher?action=join-by-token         { token }
 * POST /api/teacher?action=leave-course          { courseId }
 * POST /api/teacher?action=remove-student        { courseId, studentUserId }
 * GET  /api/teacher?action=list-members          ?courseId=
 * GET  /api/teacher?action=student-stats         ?courseId=&studentId=
 * POST /api/teacher?action=toggle-set-hidden     { setId, hidden }
 * GET  /api/teacher?action=course-activity-chart ?courseId=&days=
 * GET  /api/teacher?action=course-set-stats      ?courseId=
 * GET  /api/teacher?action=set-hard-cards        ?setId=&courseId=
 * GET  /api/teacher?action=course-hard-cards     ?courseId=&days=14&limit=20 — трудные слова группы
 * GET  /api/teacher?action=course-set-students    ?courseId=&setId= — кто прошёл / начал / не открывал
 * GET  /api/teacher?action=course-progress-matrix ?courseId= — «ученики × наборы» одним запросом (WebUI 10)
 * GET  /api/teacher?action=course-sets-by-membership ?courseId= (ученик — курс, в котором состоит)
 * POST /api/teacher?action=remind-review       { courseId, studentId?, studentIds? } — пуш «повтори
 *                                               слова» (всему классу — не чаще раза в сутки;
 *                                               studentIds — каждому не чаще раза в 20 ч)
 * Задания (plan/done/teacher_cabinet.md, этап 2):
 * POST /api/teacher?action=homework-create  { courseId, title, cardIds, dueAt, minScore?, userIds? }
 * GET  /api/teacher?action=homework-list    ?courseId=
 * GET  /api/teacher?action=homework-status  ?homeworkId=
 * GET  /api/teacher?action=homework-list    ?courseId=&history=1 — с отменёнными (Teacher 57)
 * POST /api/teacher?action=homework-cancel  { homeworkId }
 * POST /api/teacher?action=homework-due     { homeworkId, dueAt } — перенести срок (Teacher 57)
 * POST /api/teacher?action=homework-remind  { homeworkId, userIds } — каждому не чаще раза в 20 ч
 * GET  /api/teacher?action=homework-export  ?homeworkId= → { filename, base64 } (xlsx)
 * Колокольчик учителя (этап 4):
 * GET  /api/teacher?action=teacher-notifications       → { notifications, unseen } за 30 дней
 * POST /api/teacher?action=teacher-notifications-seen  → отметить просмотренными
 * Отчёты (этап 4): родителям — по ученику, группе — по курсу
 * GET  /api/teacher?action=report-data    ?courseId=&kind=parent|group&studentId=&period=all|month|week
 * POST /api/teacher?action=report-create  { courseId, kind, studentId?, period, comment } → { code, url }
 * POST /api/teacher?action=report-revoke  { code }
 * POST /api/teacher?action=report-pdf     { courseId, kind, studentId?, period, comment } → { filename, base64 }
 * Тесты с пропусками (plan/new/test_builder.md, этап 2):
 * GET  /api/teacher?action=worksheet-list          ?courseId= (необязательно)
 * GET  /api/teacher?action=worksheet-get           ?id=
 * POST /api/teacher?action=worksheet-create        { courseId, title, lang, markup?, source? }
 * POST /api/teacher?action=worksheet-save          { id, version, content, title? } — 409 при чужой версии
 * POST /api/teacher?action=worksheet-duplicate     { id, courseId? }
 * POST /api/teacher?action=worksheet-delete        { id }
 * POST /api/teacher?action=worksheet-copy-variant  { id, version, from }
 * POST /api/teacher?action=worksheet-assign        { worksheetId, mode: homework|live, dueAt?, timeLimitMin?,
 *                                                   variants?, reveal?, retake?, exitControl?, userIds? }
 * GET  /api/teacher?action=worksheet-results       ?homeworkId= — итоги и монитор урока
 * GET  /api/teacher?action=worksheet-compare       ?id= — сравнить группы (последняя выдача в каждой)
 * GET  /api/teacher?action=worksheet-attempt       ?homeworkId=&studentId= — ответы ученика
 * POST /api/teacher?action=worksheet-accept        { homeworkId, gapId, answer, apply? } — засчитать всем
 * POST /api/teacher?action=worksheet-close         { homeworkId } — закончить для всех
 * POST /api/teacher?action=worksheet-extend        { homeworkId, minutes } — +N минут на уроке
 * GET  /api/teacher?action=worksheet-export        ?homeworkId= — итоги в Excel { filename, base64 }
 * POST /api/teacher?action=worksheet-audio-url     { worksheetId, contentType, size } — ссылка на загрузку аудио (Tests 59)
 */

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Credentials', true);
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  const userId = await getAuthedUserId(req);
  if (!userId) {
    return res.status(401).json({ error: 'Unauthorized', reason: 'unauthorized' });
  }

  const sql = createSql();
  const { action } = req.query;

  try {
    if (action === 'delete-course') return await deleteCourse(req, res, sql, userId);
    if (action === 'rename-course') return await renameCourse(req, res, sql, userId);
    if (action === 'get-schedule') return await getSchedule(req, res, sql, userId);
    if (action === 'set-schedule') return await setSchedule(req, res, sql, userId);
    if (action === 'create-invite') return await createInvite(req, res, sql, userId);
    if (action === 'regenerate-invite') return await regenerateInvite(req, res, sql, userId);
    if (action === 'invite-info-by-code') return await inviteInfoByCode(req, res, sql, userId);
    if (action === 'invite-info-by-token') return await inviteInfoByToken(req, res, sql);
    if (action === 'join-by-code') return await joinByCode(req, res, sql, userId);
    if (action === 'join-by-token') return await joinByToken(req, res, sql, userId);
    if (action === 'leave-course') return await leaveCourse(req, res, sql, userId);
    if (action === 'remove-student') return await removeStudent(req, res, sql, userId);
    if (action === 'list-members') return await listMembers(req, res, sql, userId);
    if (action === 'student-stats') return await studentStats(req, res, sql, userId);
    if (action === 'toggle-set-hidden') return await toggleSetHidden(req, res, sql, userId);
    if (action === 'check-owner') return await checkOwner(req, res, sql, userId);
    if (action === 'remind-review') return await remindReview(req, res, sql, userId);
    if (action === 'course-activity-chart') return await courseActivityChart(req, res, sql, userId);
    if (action === 'course-set-stats') return await courseSetStats(req, res, sql, userId);
    if (action === 'set-hard-cards') return await setHardCards(req, res, sql, userId);
    if (action === 'course-hard-cards') return await courseHardCards(req, res, sql, userId);
    if (action === 'course-set-students') return await courseSetStudents(req, res, sql, userId);
    if (action === 'course-progress-matrix') {
      return await courseProgressMatrix(req, res, sql, userId);
    }
    if (action === 'course-sets-by-membership') {
      return await courseSetsByMembership(req, res, sql, userId);
    }
    if (action === 'homework-create') return await homeworkCreate(req, res, sql, userId);
    if (action === 'homework-list') return await homeworkList(req, res, sql, userId);
    if (action === 'homework-status') return await homeworkStatus(req, res, sql, userId);
    if (action === 'homework-cancel') return await homeworkCancel(req, res, sql, userId);
    if (action === 'homework-due') return await homeworkDue(req, res, sql, userId);
    if (action === 'homework-remind') return await homeworkRemind(req, res, sql, userId);
    if (action === 'homework-export') return await homeworkExport(req, res, sql, userId);

    if (action === 'report-data') return await reportData(req, res, sql, userId);
    if (action === 'report-create') return await reportCreate(req, res, sql, userId);
    if (action === 'report-revoke') return await reportRevoke(req, res, sql, userId);
    if (action === 'report-pdf') return await reportPdf(req, res, sql, userId);
    if (action === 'worksheet-list') return await worksheetList(req, res, sql, userId);
    if (action === 'worksheet-get') return await worksheetGet(req, res, sql, userId);
    if (action === 'worksheet-create') return await worksheetCreate(req, res, sql, userId);
    if (action === 'worksheet-save') return await worksheetSave(req, res, sql, userId);
    if (action === 'worksheet-duplicate') return await worksheetDuplicate(req, res, sql, userId);
    if (action === 'worksheet-delete') return await worksheetDelete(req, res, sql, userId);
    if (action === 'worksheet-copy-variant') {
      return await worksheetCopyVariant(req, res, sql, userId);
    }
    if (action === 'worksheet-assign') return await worksheetAssign(req, res, sql, userId);
    if (action === 'worksheet-results') return await worksheetResults(req, res, sql, userId);
    if (action === 'worksheet-compare') return await worksheetCompare(req, res, sql, userId);
    if (action === 'worksheet-attempt') return await worksheetAttempt(req, res, sql, userId);
    if (action === 'worksheet-accept') return await worksheetAccept(req, res, sql, userId);
    if (action === 'worksheet-close') return await worksheetClose(req, res, sql, userId);
    if (action === 'worksheet-export') return await worksheetExport(req, res, sql, userId);
    if (action === 'worksheet-extend') return await worksheetExtend(req, res, sql, userId);
    if (action === 'worksheet-audio-url') {
      if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
      const { worksheetAudioUploadUrl } = await import('./_handlers/worksheet/audio.js');
      try {
        return res.status(200).json(await worksheetAudioUploadUrl(sql, userId, req.body || {}));
      } catch (e) {
        if (e.status) return res.status(e.status).json({ error: e.message });
        throw e;
      }
    }
    if (action === 'teacher-notifications') {
      return await teacherNotifications(req, res, sql, userId);
    }
    if (action === 'teacher-notifications-seen') {
      return await teacherNotificationsSeen(req, res, sql, userId);
    }

    return res.status(400).json({ error: 'Unknown action' });
  } catch (error) {
    log.error('teacher', 'Teacher API error', error);
    return res.status(500).json({ error: error.message });
  }
}
