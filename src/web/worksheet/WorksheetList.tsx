/**
 * Список тестов (plan/new/test_builder.md, Tests 8; макет T1): поиск, фильтр «черновики / выданные»,
 * курс (на общей странице), строки со статусом и итогом последней выдачи, меню строки.
 * Один компонент для страницы «Тесты» и вкладки «Тесты» курса.
 */
import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Copy, MoreHorizontal, NotebookPen, Pencil, Plus, Trash2 } from 'lucide-react-native';
import { useThemeColors } from '@/store';
import { spacing } from '@/constants';
import { Text } from '@/components/common/Text';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Badge, Chip } from '@/components/ui/Controls';
import { EmptyState } from '@/components/ui/EmptyState';
import { Dialog } from '@/components/ui/Sheet';
import { TextField } from '@/components/ui/TextField';
import { toast } from '@/components/ui/Toast';
import { describeApiError } from '../api';
import { navigate } from '../router';
import { WorksheetData, type WorksheetRow } from '../data/worksheet';
import { useLoad } from '../useLoad';
import { ConfirmDialog } from '../ui/dialogs';
import { Centered, ErrorPage, LoadingPage } from '../ui/states';
import { useShowMore } from '../ui/useShowMore';
import { useSingleFlight } from '../ui/useSingleFlight';
import {
  STATUS_FILTERS,
  filterRows,
  issueText,
  rowStatus,
  rowTarget,
  statusBadge,
  summaryText,
  type StatusFilter,
} from './listLogic';

export function newWorksheetPath(courseId?: string | null): string {
  return courseId ? `/worksheets/new?courseId=${courseId}` : '/worksheets/new';
}

export function WorksheetList({ courseId }: { courseId?: string }) {
  const list = useLoad(() => WorksheetData.list(courseId), [courseId ?? '']);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<StatusFilter>('all');
  const [course, setCourse] = useState<string | null>(null);
  const [menu, setMenu] = useState<WorksheetRow | null>(null);
  const [deleting, setDeleting] = useState<WorksheetRow | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const once = useSingleFlight();

  const rows = useMemo(() => list.data ?? [], [list.data]);
  const courses = useMemo(() => {
    const seen = new Map<string, string>();
    for (const r of rows) seen.set(r.courseId, r.courseTitle);
    return [...seen].map(([id, title]) => ({ id, title }));
  }, [rows]);
  const shown = useMemo(
    () => filterRows(rows, { query, status, courseId: course }),
    [rows, query, status, course]
  );
  const more = useShowMore(shown.length);

  if (list.error && !list.data) return <ErrorPage error={list.error} onRetry={list.reload} />;
  if (!list.data) return <LoadingPage />;

  if (rows.length === 0) {
    return (
      <Centered>
        <EmptyState
          icon={NotebookPen}
          title="Тестов пока нет"
          description="Собери тест как на распечатке: предложения с пропусками, ученик пишет ответ сам или выбирает из вариантов. Проверит Flashly."
          action={{ label: 'Новый тест', onPress: () => navigate(newWorksheetPath(courseId)) }}
        />
      </Centered>
    );
  }

  const duplicate = (row: WorksheetRow) =>
    once(async () => {
      setMenu(null);
      try {
        const copy = await WorksheetData.duplicate(row.id);
        toast.success('Копия готова');
        navigate(`/worksheets/${copy.id}`);
      } catch (e) {
        toast.error(describeApiError(e));
      }
    });

  const remove = () =>
    once(async () => {
      if (!deleting) return;
      setBusy(true);
      setError(null);
      try {
        await WorksheetData.remove(deleting.id);
        setDeleting(null);
        toast.success('Тест удалён');
        list.reload();
      } catch (e) {
        setError(describeApiError(e));
      } finally {
        setBusy(false);
      }
    });

  return (
    <View style={{ gap: spacing.m }}>
      <View style={styles.filters}>
        <View style={{ width: 280 }}>
          <TextField
            variant="search"
            value={query}
            onChangeText={setQuery}
            placeholder="Найти тест"
            accessibilityLabel="Найти тест по названию"
          />
        </View>
        {STATUS_FILTERS.map((f) => (
          <Chip
            key={f.key}
            label={f.label}
            selected={status === f.key}
            onPress={() => setStatus(f.key)}
          />
        ))}
      </View>
      {!courseId && courses.length > 1 ? (
        <View style={styles.filters}>
          <Chip label="Все курсы" selected={course === null} onPress={() => setCourse(null)} />
          {courses.map((c) => (
            <Chip
              key={c.id}
              label={c.title}
              selected={course === c.id}
              onPress={() => setCourse(c.id)}
            />
          ))}
        </View>
      ) : null}

      {shown.length === 0 ? (
        <Text variant="body" color="secondary">
          Ничего не нашлось. Попробуй другое слово или фильтр.
        </Text>
      ) : (
        <Card padding="none">
          {shown.slice(0, more.shown).map((row, i) => (
            <Row
              key={row.id}
              row={row}
              first={i === 0}
              showCourse={!courseId}
              onMenu={() => setMenu(row)}
            />
          ))}
        </Card>
      )}
      {more.hasMore ? (
        <Button
          variant="quiet"
          size="s"
          title={`Показать ещё ${more.next}`}
          onPress={more.showMore}
        />
      ) : null}

      <Dialog visible={!!menu} onClose={() => setMenu(null)} title={menu?.title ?? 'Тест'}>
        <View style={{ paddingHorizontal: spacing.m, paddingBottom: spacing.m, gap: spacing.xs }}>
          <Button
            variant="quiet"
            tone="secondary"
            icon={Pencil}
            title="Открыть редактор"
            onPress={() => {
              const id = menu?.id;
              setMenu(null);
              if (id) navigate(`/worksheets/${id}`);
            }}
          />
          <Button
            variant="quiet"
            tone="secondary"
            icon={Copy}
            title="Сделать копию"
            onPress={() => {
              if (menu) duplicate(menu).catch(() => undefined);
            }}
          />
          <Button
            variant="danger"
            icon={Trash2}
            title="Удалить тест"
            onPress={() => {
              setError(null);
              setDeleting(menu);
              setMenu(null);
            }}
          />
        </View>
      </Dialog>
      <ConfirmDialog
        visible={!!deleting}
        title="Удалить тест?"
        message={
          deleting?.issue
            ? 'Тест пропадёт из списка. Уже выданные задания и итоги учеников останутся.'
            : 'Тест пропадёт из списка.'
        }
        confirmText="Удалить"
        destructive
        busy={busy}
        error={error}
        onConfirm={() => {
          remove().catch(() => undefined);
        }}
        onClose={() => setDeleting(null)}
      />
    </View>
  );
}

function Row({
  row,
  first,
  showCourse,
  onMenu,
}: {
  row: WorksheetRow;
  first: boolean;
  showCourse: boolean;
  onMenu: () => void;
}) {
  const colors = useThemeColors();
  const badge = statusBadge(rowStatus(row.issue));
  const meta = [summaryText(row.summary), issueText(row.issue)].filter(Boolean).join(' · ');
  return (
    <View style={[styles.row, !first && { borderTopWidth: 1, borderTopColor: colors.border }]}>
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={`${row.title}. ${badge.label}. ${meta}`}
        onPress={() => navigate(rowTarget(row))}
        style={(state) => [
          styles.main,
          (state as { hovered?: boolean }).hovered && { backgroundColor: colors.surfaceMuted },
        ]}
      >
        <View style={{ flex: 1, gap: spacing.xxs }}>
          <Text variant="body" numberOfLines={1}>
            {row.title}
            {showCourse ? (
              <Text variant="body" color="secondary">
                {` · ${row.courseTitle}`}
              </Text>
            ) : null}
          </Text>
          <Text variant="caption" color="secondary" numberOfLines={1}>
            {meta}
          </Text>
        </View>
        <View style={{ alignSelf: 'center' }}>
          <Badge label={badge.label} tone={badge.tone} />
        </View>
      </Pressable>
      <View style={styles.more}>
        <Button
          variant="icon"
          icon={MoreHorizontal}
          background="none"
          accessibilityLabel={`Действия с тестом ${row.title}`}
          onPress={onMenu}
        />
      </View>
    </View>
  );
}

/** «Новый тест» для шапки страницы */
export function NewWorksheetButton({ courseId }: { courseId?: string }) {
  return (
    <Button
      title="Новый тест"
      icon={Plus}
      size="s"
      onPress={() => navigate(newWorksheetPath(courseId))}
    />
  );
}

const styles = StyleSheet.create({
  filters: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.xs },
  row: { flexDirection: 'row', alignItems: 'stretch' },
  main: {
    flex: 1,
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.s,
    paddingLeft: spacing.m,
    paddingRight: spacing.xs,
    paddingVertical: spacing.s,
  },
  more: { justifyContent: 'center', paddingRight: spacing.xs },
});
