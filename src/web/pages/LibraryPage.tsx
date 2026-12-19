/**
 * Библиотека (plan/new/web_redesign.md, WebUI 7): учебники и подборки наборов от Flashly.
 * Учебник → своя страница с «Подключить к курсам»; подборка → наборы с выбором и «Добавить в курс».
 * Пришли из курса (`?course=`) — этот курс выбран заранее, «назад» ведёт в его материалы.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { BookOpen, Layers, SearchX } from 'lucide-react-native';
import { useThemeColors } from '@/store';
import { spacing, teachAccents } from '@/constants';
import { Text } from '@/components/common/Text';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { TextField } from '@/components/ui/TextField';
import type { CatalogBook, CatalogCollection } from '@/types/library';
import { navigate, useQuery } from '../router';
import { useLoad } from '../useLoad';
import { LibraryData } from '../data/library';
import { useCourses } from '../data/CoursesContext';
import { ErrorPage, LoadingPage } from '../ui/states';
import { IconSquare, PageHeader, SectionLabel, TabBar } from '../ui/kit';
import { pluralize } from '@/utils';

/** Хвост адреса, чтобы выбранный курс не терялся при переходах внутри библиотеки */
export function courseQuery(courseId: string | null): string {
  return courseId ? `?course=${encodeURIComponent(courseId)}` : '';
}

export function LibraryPage() {
  const query = useQuery();
  const courseId = query.get('course');
  const { courses } = useCourses();
  const course = courses?.find((c) => c.id === courseId) ?? null;

  const catalog = useLoad(() => LibraryData.catalog(), []);
  const [subject, setSubject] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [q, setQ] = useState('');

  // Поиск — после паузы в наборе, от двух букв
  useEffect(() => {
    const id = setTimeout(() => setQ(text.trim().length >= 2 ? text.trim() : ''), 300);
    return () => clearTimeout(id);
  }, [text]);

  const subjects = catalog.data?.subjects ?? [];
  const activeSubject = subject ?? subjects[0]?.slug ?? null;
  const subjectData = useLoad(
    () => (activeSubject ? LibraryData.subject(activeSubject) : Promise.resolve(null)),
    [activeSubject]
  );
  const search = useLoad(() => (q ? LibraryData.search(q) : Promise.resolve(null)), [q]);

  const back = course ? { label: course.title, path: `/courses/${course.id}` } : undefined;

  if (catalog.error && !catalog.data) {
    return <ErrorPage error={catalog.error} onRetry={catalog.reload} />;
  }
  if (!catalog.data) return <LoadingPage />;

  return (
    <View>
      <PageHeader
        title="Библиотека"
        subtitle={
          course
            ? `Добавляйте в курс «${course.title}» — ученики увидят сразу`
            : 'Учебники и готовые наборы от Flashly'
        }
        back={back}
      />
      <TextField
        variant="search"
        placeholder="Учебник, тема или подборка"
        value={text}
        onChangeText={setText}
        accessibilityLabel="Поиск по библиотеке"
        style={styles.search}
      />

      {q ? (
        search.data ? (
          search.data.books.length + search.data.collections.length === 0 ? (
            <EmptyState
              icon={SearchX}
              title="Ничего не нашлось"
              description="Попробуйте другое слово: название учебника, тему или уровень."
            />
          ) : (
            <View style={styles.sections}>
              {search.data.books.length > 0 ? (
                <BookGrid books={search.data.books} courseId={courseId} />
              ) : null}
              {search.data.collections.length > 0 ? (
                <CollectionGrid items={search.data.collections} courseId={courseId} />
              ) : null}
            </View>
          )
        ) : (
          <LoadingPage />
        )
      ) : (
        <View style={styles.sections}>
          {catalog.data.books.length > 0 ? (
            <BookGrid books={catalog.data.books} courseId={courseId} />
          ) : null}
          {subjects.length > 0 && activeSubject ? (
            <View style={styles.section}>
              <SectionLabel>Подборки наборов</SectionLabel>
              <TabBar
                tabs={subjects.map((s) => ({ key: s.slug, label: s.title }))}
                active={activeSubject}
                onChange={setSubject}
              />
              {subjectData.data ? (
                <CollectionGrid items={subjectData.data.collections} courseId={courseId} bare />
              ) : subjectData.error ? (
                <ErrorPage error={subjectData.error} onRetry={subjectData.reload} />
              ) : (
                <LoadingPage />
              )}
            </View>
          ) : null}
        </View>
      )}
    </View>
  );
}

function BookGrid({ books, courseId }: { books: CatalogBook[]; courseId: string | null }) {
  return (
    <View style={styles.section}>
      <SectionLabel>Учебники</SectionLabel>
      <View style={styles.grid}>
        {books.map((b) => (
          <Tile
            key={b.id}
            icon={<IconSquare icon={BookOpen} color={teachAccents.nav.library} size={40} />}
            title={b.title}
            meta={[
              b.level,
              `${b.unitsCount} ${pluralize(b.unitsCount, 'модуль', 'модуля', 'модулей')}`,
              b.publisher,
            ]}
            onPress={() => navigate(`/library/books/${b.id}${courseQuery(courseId)}`)}
          />
        ))}
        <GridFill />
      </View>
    </View>
  );
}

function CollectionGrid({
  items,
  courseId,
  bare,
}: {
  items: CatalogCollection[];
  courseId: string | null;
  bare?: boolean;
}) {
  const grid = (
    <View style={styles.grid}>
      {items.map((c) => (
        <Tile
          key={c.id}
          icon={<IconSquare icon={Layers} color={teachAccents.nav.today} size={40} />}
          title={c.title}
          meta={[
            c.level,
            `${c.setsCount} ${pluralize(c.setsCount, 'набор', 'набора', 'наборов')}`,
            `${c.cardsCount} ${pluralize(c.cardsCount, 'слово', 'слова', 'слов')}`,
          ]}
          onPress={() => navigate(`/library/collections/${c.id}${courseQuery(courseId)}`)}
        />
      ))}
      <GridFill />
    </View>
  );
  if (bare) return grid;
  return (
    <View style={styles.section}>
      <SectionLabel>Подборки</SectionLabel>
      {grid}
    </View>
  );
}

/** Пустые ячейки в конце сетки: последний ряд не растягивается шире остальных */
function GridFill() {
  return (
    <>
      <View style={styles.tileFill} />
      <View style={styles.tileFill} />
    </>
  );
}

function Tile({
  icon,
  title,
  meta,
  onPress,
}: {
  icon: React.ReactNode;
  title: string;
  meta: (string | null | undefined)[];
  onPress: () => void;
}) {
  const colors = useThemeColors();
  const line = useMemo(() => meta.filter(Boolean).join(' · '), [meta]);
  return (
    <View style={styles.tileWrap}>
      <Card onPress={onPress} accessibilityLabel={`${title}. ${line}`}>
        <View style={styles.tile}>
          {icon}
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text variant="label" numberOfLines={2} style={{ color: colors.textPrimary }}>
              {title}
            </Text>
            <Text variant="bodySmall" color="secondary" numberOfLines={1}>
              {line}
            </Text>
          </View>
        </View>
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  search: { maxWidth: 480, marginBottom: spacing.l },
  sections: { gap: spacing.xl },
  section: { gap: spacing.s },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.s },
  tileWrap: { flexBasis: 280, flexGrow: 1, maxWidth: 420 },
  tileFill: { flexBasis: 280, flexGrow: 1, maxWidth: 420, height: 0 },
  tile: { flexDirection: 'row', alignItems: 'center', gap: spacing.s },
});
