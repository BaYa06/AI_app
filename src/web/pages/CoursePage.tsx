/**
 * Страница курса (plan/new/web_cabinet.md, Web 7, 10): шапка, вкладки в адресе (?tab=), действия курса.
 * «Задания» — список, новое задание и сдача (HomeworkTab); «Тесты» — тесты с пропусками курса
 * (plan/new/test_builder.md, Tests 8); «Отчёт родителям» — пока заглушка.
 */
import React, { useState } from 'react';
import { FileText, GraduationCap, MoreHorizontal, UserPlus, Zap } from 'lucide-react-native';
import { View } from 'react-native';
import { spacing } from '@/constants';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { toast } from '@/components/ui/Toast';
import { formatScheduleLabel } from '@/screens/teacherCourseStats/courseOverview';
import { navigate, useQuery } from '../router';
import { useCourseColor, useCourses } from '../data/CoursesContext';
import { TeacherData } from '../data/teacher';
import { useLoad } from '../useLoad';
import { studentsCountLabel } from '../teacherLogic';
import { Centered, ErrorPage, LoadingPage, NotFoundPage } from '../ui/states';
import { CourseIcon, PageHeader, TabBar, type TabItem } from '../ui/kit';
import { StudentsTab } from '../courses/StudentsTab';
import { HomeworkTab } from '../courses/HomeworkTab';
import { MaterialsTab } from '../courses/MaterialsTab';
import { ProgressTab } from '../courses/ProgressTab';
import { ExamData } from '../data/exam';
import { ExamList } from '../exam/ExamList';
import { NewExamButton } from './ExamsPage';
import { QuickHistory } from '../exam/QuickHistory';
import {
  IssueFromLibraryButton,
  NewWorksheetButton,
  WorksheetList,
} from '../worksheet/WorksheetList';
import {
  CourseMenuDialog,
  DeleteCourseDialog,
  InviteDialog,
  RenameCourseDialog,
} from '../courses/CourseDialogs';

type TabKey =
  | 'materials'
  | 'progress'
  | 'students'
  | 'homework'
  | 'worksheets'
  | 'exams'
  | 'report';
const TABS: TabItem<TabKey>[] = [
  { key: 'materials', label: 'Материалы' },
  { key: 'progress', label: 'Прогресс' },
  { key: 'students', label: 'Ученики' },
  { key: 'homework', label: 'Задания' },
  { key: 'worksheets', label: 'Тесты' },
  { key: 'exams', label: 'Экзамены' },
  { key: 'report', label: 'Отчёт родителям' },
];

const STUBS: Record<
  Exclude<TabKey, 'materials' | 'progress' | 'students' | 'exams' | 'homework' | 'worksheets'>,
  { icon: typeof FileText; title: string }
> = {
  report: { icon: FileText, title: 'Отчёт родителям скоро будет в кабинете' },
};

/** Вкладка «Экзамены» курса: список этого курса и «Новый экзамен» */
function CourseExams({ courseId }: { courseId: string }) {
  const list = useLoad(() => ExamData.list(courseId), [courseId]);
  if (list.error && !list.data) return <ErrorPage error={list.error} onRetry={list.reload} />;
  if (!list.data) return <LoadingPage />;
  return (
    <View style={{ gap: spacing.m }}>
      <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: spacing.s }}>
        <Button
          variant="secondary"
          size="s"
          icon={Zap}
          title="Быстрый тест"
          onPress={() => navigate(`/courses/${courseId}/tests/new`)}
        />
        <NewExamButton courseId={courseId} />
      </View>
      <ExamList
        items={list.data}
        showCourse={false}
        empty={
          <Centered>
            <EmptyState
              icon={GraduationCap}
              title="В этом курсе ещё не было экзаменов"
              description="Нажми «Новый экзамен»: выбери набор, число слов и форматы — кабинет соберёт вопросы."
            />
          </Centered>
        }
      />
      <QuickHistory courseId={courseId} />
    </View>
  );
}

export function CoursePage({ courseId }: { courseId: string }) {
  const { courses, coursesError, reloadCourses } = useCourses();
  const color = useCourseColor(courseId);
  const query = useQuery();
  const tab = (TABS.find((t) => t.key === query.get('tab'))?.key ?? 'materials') as TabKey;

  const [inviting, setInviting] = useState(false);
  const [menu, setMenu] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const members = useLoad(() => TeacherData.members(courseId), [courseId]);
  const schedule = useLoad(() => TeacherData.schedule(courseId), [courseId]);

  if (!courses) {
    return coursesError ? (
      <ErrorPage error={coursesError} onRetry={reloadCourses} />
    ) : (
      <LoadingPage />
    );
  }
  const course = courses.find((c) => c.id === courseId);
  if (!course) return <NotFoundPage />;

  const scheduleLabel = schedule.data ? formatScheduleLabel(schedule.data) : null;
  const subtitle = [members.data ? studentsCountLabel(members.data.length) : null, scheduleLabel]
    .filter(Boolean)
    .join(' · ');

  return (
    <View>
      <PageHeader
        title={course.title}
        subtitle={subtitle || null}
        back={{ label: 'Обзор', path: '/' }}
        leading={<CourseIcon color={color} size={40} />}
        actions={
          <>
            <Button
              variant="icon"
              icon={MoreHorizontal}
              accessibilityLabel="Ещё"
              onPress={() => setMenu(true)}
            />
            <Button
              variant="secondary"
              title="Подготовка к уроку"
              icon={Zap}
              size="s"
              onPress={() => navigate(`/courses/${courseId}/prep`)}
            />
            <Button title="Пригласить" icon={UserPlus} size="s" onPress={() => setInviting(true)} />
          </>
        }
      />
      <TabBar
        tabs={TABS}
        active={tab}
        onChange={(key) =>
          navigate(`/courses/${courseId}${key === 'materials' ? '' : `?tab=${key}`}`, {
            replace: true,
          })
        }
      />
      {tab === 'materials' ? (
        <MaterialsTab
          courseId={courseId}
          courseTitle={course.title}
          studentsTotal={members.data ? members.data.length : null}
        />
      ) : tab === 'progress' ? (
        <ProgressTab courseId={courseId} />
      ) : tab === 'students' ? (
        <StudentsTab course={course} members={members} />
      ) : tab === 'exams' ? (
        <CourseExams courseId={courseId} />
      ) : tab === 'homework' ? (
        <HomeworkTab courseId={courseId} />
      ) : tab === 'worksheets' ? (
        <View style={{ gap: spacing.m }}>
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: spacing.s }}>
            <IssueFromLibraryButton courseId={courseId} />
            <NewWorksheetButton courseId={courseId} />
          </View>
          <WorksheetList courseId={courseId} />
        </View>
      ) : (
        <Centered>
          <EmptyState
            icon={STUBS.report.icon}
            title={STUBS.report.title}
            description="Пока это есть в приложении Flashly."
          />
        </Centered>
      )}

      <InviteDialog visible={inviting} course={course} onClose={() => setInviting(false)} />
      <CourseMenuDialog
        visible={menu}
        onClose={() => setMenu(false)}
        onRename={() => {
          setMenu(false);
          setRenaming(true);
        }}
        onDelete={() => {
          setMenu(false);
          setDeleting(true);
        }}
      />
      <RenameCourseDialog
        visible={renaming}
        course={course}
        onClose={() => setRenaming(false)}
        onRenamed={() => {
          setRenaming(false);
          reloadCourses();
          toast.success('Название сохранено');
        }}
      />
      <DeleteCourseDialog
        visible={deleting}
        course={course}
        studentsCount={members.data?.length ?? null}
        onClose={() => setDeleting(false)}
        onDeleted={() => {
          setDeleting(false);
          reloadCourses();
          toast.success('Курс удалён');
          navigate('/', { replace: true });
        }}
      />
    </View>
  );
}
