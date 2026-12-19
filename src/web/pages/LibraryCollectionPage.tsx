/**
 * Подборка библиотеки (plan/new/web_redesign.md, WebUI 7): наборы с галочками → «Добавить в курс»,
 * или вся подборка сразу (import-collection). Уже лежащие в этом курсе сервер пропускает сам.
 */
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Plus } from 'lucide-react-native';
import { useThemeColors } from '@/store';
import { spacing } from '@/constants';
import { Text } from '@/components/common/Text';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { toast } from '@/components/ui/Toast';
import { pluralize } from '@/utils';
import { navigate, useQuery } from '../router';
import { useLoad } from '../useLoad';
import { LibraryData } from '../data/library';
import { useCourses } from '../data/CoursesContext';
import { describeApiError } from '../api';
import { ErrorPage, LoadingPage } from '../ui/states';
import { CheckRow, PageHeader } from '../ui/kit';
import { CoursePickerDialog } from '../courses/CoursePickerDialog';
import { courseQuery } from './LibraryPage';

const setsLabel = (n: number) => `${n} ${pluralize(n, 'набор', 'набора', 'наборов')}`;

export function LibraryCollectionPage({ collectionId }: { collectionId: string }) {
  const colors = useThemeColors();
  const courseId = useQuery().get('course');
  const { courses } = useCourses();
  const data = useLoad(() => LibraryData.collection(collectionId), [collectionId]);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [mode, setMode] = useState<'picked' | 'all' | null>(null);
  const [busy, setBusy] = useState(false);

  if (data.error && !data.data) return <ErrorPage error={data.error} onRetry={data.reload} />;
  if (!data.data) return <LoadingPage />;
  const { collection, sets } = data.data;

  const toggle = (id: string) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const add = async (target: string) => {
    const title = courses?.find((c) => c.id === target)?.title ?? 'курс';
    setBusy(true);
    try {
      if (mode === 'all') {
        const res = await LibraryData.importCollection(collection.id, target);
        const added = res.imported.length;
        toast.success(
          added > 0
            ? `${setsLabel(added)} — в курсе «${title}»${res.skipped ? `, ${res.skipped} уже были` : ''}`
            : `Все наборы уже есть в курсе «${title}»`
        );
      } else {
        let added = 0;
        let skipped = 0;
        // По одному: сервер добавляет набор целиком, повтор в тот же курс — не ошибка
        for (const id of picked) {
          if (await LibraryData.importSet(id, target)) added++;
          else skipped++;
        }
        toast.success(
          added > 0
            ? `${setsLabel(added)} — в курсе «${title}»${skipped ? `, ${skipped} уже были` : ''}`
            : `Эти наборы уже есть в курсе «${title}»`
        );
        setPicked(new Set());
      }
      setMode(null);
      navigate(`/courses/${target}`);
    } catch (e) {
      toast.error(`Не удалось добавить. ${describeApiError(e)}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View>
      <PageHeader
        title={collection.title}
        subtitle={[
          collection.subjectTitle,
          collection.level,
          setsLabel(collection.setsCount),
          `${collection.cardsCount} ${pluralize(collection.cardsCount, 'слово', 'слова', 'слов')}`,
        ]
          .filter(Boolean)
          .join(' · ')}
        back={{ label: 'Библиотека', path: `/library${courseQuery(courseId)}` }}
        actions={
          <Button title="Добавить всю подборку" icon={Plus} onPress={() => setMode('all')} />
        }
      />
      {collection.description ? (
        <Text variant="body" color="secondary" style={styles.desc}>
          {collection.description}
        </Text>
      ) : null}

      <Card padding="none">
        {sets.map((s, i) => (
          <View
            key={s.id}
            style={i > 0 ? { borderTopWidth: 1, borderTopColor: colors.borderLight } : null}
          >
            <CheckRow
              checked={picked.has(s.id)}
              onToggle={() => toggle(s.id)}
              title={s.position ? `${s.position}. ${s.title}` : s.title}
              subtitle={[
                `${s.cardsCount} ${pluralize(s.cardsCount, 'слово', 'слова', 'слов')}`,
                s.isImported ? 'уже добавляли' : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            />
          </View>
        ))}
      </Card>

      {picked.size > 0 ? (
        <View style={[styles.bar, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Text variant="label" style={{ flex: 1 }}>
            Выбрано: {setsLabel(picked.size)}
          </Text>
          <Button
            variant="quiet"
            tone="secondary"
            size="s"
            title="Снять выбор"
            onPress={() => setPicked(new Set())}
          />
          <Button size="s" title="Добавить в курс" onPress={() => setMode('picked')} />
        </View>
      ) : null}

      <CoursePickerDialog
        visible={mode !== null}
        title={mode === 'all' ? 'Добавить всю подборку' : 'Добавить наборы'}
        message="Ученики курса увидят наборы сразу. Скрыть можно во вкладке «Материалы»."
        confirmText="Добавить"
        initialCourseId={courseId}
        busy={busy}
        onConfirm={add}
        onClose={() => setMode(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  desc: { marginTop: -spacing.s, marginBottom: spacing.l },
  bar: {
    position: 'sticky' as 'relative',
    bottom: spacing.m,
    marginTop: spacing.m,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.s,
    padding: spacing.s,
    paddingLeft: spacing.m,
    borderRadius: 12,
    borderWidth: 1,
  },
});
