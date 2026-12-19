/**
 * Учебник из библиотеки (plan/new/web_redesign.md, WebUI 8): модули учебника и «Подключить к курсам».
 * Курсы, где учебник уже есть, отмечены и не снимаются (отключить — во вкладке «Материалы» курса).
 * Модули после подключения закрыты: учитель открывает их по ходу уроков.
 */
import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { BookOpen } from 'lucide-react-native';
import { useThemeColors } from '@/store';
import { spacing, teachAccents } from '@/constants';
import { Text } from '@/components/common/Text';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { toast } from '@/components/ui/Toast';
import { pluralize } from '@/utils';
import { navigate, useQuery } from '../router';
import { useLoad } from '../useLoad';
import { LibraryData, describeAttachError } from '../data/library';
import { useCourses } from '../data/CoursesContext';
import { courseColor } from '../theme';
import { ErrorPage, LoadingPage } from '../ui/states';
import { CheckRow, CourseIcon, IconSquare, PageHeader, SectionLabel } from '../ui/kit';
import { courseQuery } from './LibraryPage';

export function LibraryBookPage({ bookId }: { bookId: string }) {
  const colors = useThemeColors();
  const courseId = useQuery().get('course');
  const { courses } = useCourses();
  const data = useLoad(() => LibraryData.book(bookId), [bookId]);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);

  const attached = new Set(data.data?.attachedCourseIds ?? []);
  // Пришли из курса — он отмечен заранее (если учебника там ещё нет)
  useEffect(() => {
    if (courseId && data.data && !data.data.attachedCourseIds.includes(courseId)) {
      setPicked(new Set([courseId]));
    }
  }, [courseId, data.data]);

  if (data.error && !data.data) return <ErrorPage error={data.error} onRetry={data.reload} />;
  if (!data.data) return <LoadingPage />;
  const { book, units } = data.data;
  const words = units.reduce((n, u) => n + u.sets.reduce((m, s) => m + s.totalCards, 0), 0);

  const toggle = (id: string) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const attach = async () => {
    setBusy(true);
    try {
      const ids = [...picked];
      await LibraryData.attachBook(book.id, ids);
      const n = ids.length;
      toast.success(
        n === 1
          ? `«${book.title}» подключён. Откройте модули по ходу уроков`
          : `«${book.title}» подключён к ${n} ${pluralize(n, 'курсу', 'курсам', 'курсам')}`
      );
      setPicked(new Set());
      if (n === 1) navigate(`/courses/${ids[0]}`);
      else data.reload();
    } catch (e) {
      toast.error(describeAttachError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View>
      <PageHeader
        title={book.title}
        subtitle={[
          book.level,
          book.publisher,
          `${units.length} ${pluralize(units.length, 'модуль', 'модуля', 'модулей')}`,
          `${words} ${pluralize(words, 'слово', 'слова', 'слов')}`,
        ]
          .filter(Boolean)
          .join(' · ')}
        back={{ label: 'Библиотека', path: `/library${courseQuery(courseId)}` }}
      />

      <View style={styles.columns}>
        <View style={styles.main}>
          <SectionLabel>Модули</SectionLabel>
          <Card padding="none">
            {units.map((u, i) => {
              const cards = u.sets.reduce((m, s) => m + s.totalCards, 0);
              return (
                <View
                  key={u.id}
                  style={[
                    styles.unit,
                    i > 0 && { borderTopWidth: 1, borderTopColor: colors.borderLight },
                  ]}
                >
                  <View style={[styles.num, { backgroundColor: colors.surfaceMuted }]}>
                    <Text variant="label" color="secondary">
                      {u.number}
                    </Text>
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text variant="body" numberOfLines={1}>
                      {u.title}
                    </Text>
                    <Text variant="bodySmall" color="secondary">
                      {[
                        u.pages ? `стр. ${u.pages}` : null,
                        `${cards} ${pluralize(cards, 'слово', 'слова', 'слов')}`,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </Text>
                  </View>
                </View>
              );
            })}
          </Card>
        </View>

        <View style={styles.side}>
          <Card>
            <View style={styles.sideHead}>
              <IconSquare icon={BookOpen} color={teachAccents.nav.library} size={40} />
              <Text variant="h3" style={{ flex: 1 }}>
                Подключить к курсам
              </Text>
            </View>
            {courses && courses.length > 0 ? (
              <View style={styles.courseList}>
                {courses.map((c, i) => (
                  <CheckRow
                    key={c.id}
                    checked={attached.has(c.id) || picked.has(c.id)}
                    disabled={attached.has(c.id)}
                    onToggle={() => toggle(c.id)}
                    title={c.title}
                    subtitle={attached.has(c.id) ? 'уже подключён' : null}
                    leading={<CourseIcon color={courseColor(i)} />}
                  />
                ))}
              </View>
            ) : (
              <Text variant="bodySmall" color="secondary">
                Сначала создайте курс на странице «Обзор».
              </Text>
            )}
            <Button
              title={picked.size > 1 ? `Подключить к ${picked.size} курсам` : 'Подключить'}
              disabled={picked.size === 0}
              loading={busy}
              onPress={attach}
            />
            <Text variant="bodySmall" color="secondary" style={styles.hint}>
              Модули будут закрыты — открывайте их во вкладке «Материалы» по ходу уроков.
            </Text>
          </Card>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  columns: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.l, alignItems: 'flex-start' },
  main: { flexGrow: 2, flexBasis: 420, gap: spacing.s },
  side: { flexGrow: 1, flexBasis: 300, maxWidth: 420 },
  sideHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.s, marginBottom: spacing.s },
  courseList: { marginHorizontal: -spacing.m, marginBottom: spacing.m },
  unit: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.s,
    paddingHorizontal: spacing.m,
    paddingVertical: spacing.s,
  },
  num: { width: 32, height: 32, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  hint: { marginTop: spacing.s },
});
