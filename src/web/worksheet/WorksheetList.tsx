/**
 * Список тестов (plan/new/test_builder.md, Tests 8; макет T1): поиск, фильтр «черновики / выданные»,
 * курс и метки (на общей странице), строки со статусом, итогом последней выдачи и группами, куда
 * тест выдавали («Мои тесты», Tests 25), меню строки. Один компонент для страницы «Тесты» и вкладки
 * «Тесты» курса (там — тесты, созданные в курсе или выданные ему).
 */
import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import {
  BarChart3,
  Copy,
  MoreHorizontal,
  NotebookPen,
  Pencil,
  Plus,
  Send,
  Trash2,
} from 'lucide-react-native';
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
  allTags,
  filterRows,
  groupsText,
  issueText,
  rowCourses,
  rowStatus,
  rowTarget,
  statusBadge,
  summaryText,
  type StatusFilter,
} from './listLogic';

export function newWorksheetPath(courseId?: string | null): string {
  return courseId ? `/worksheets/new?courseId=${courseId}` : '/worksheets/new';
}

/** «Выдать»: с курсом — он сразу выбран на странице выдачи */
export function assignPath(worksheetId: string, courseId?: string | null): string {
  return `/worksheets/${worksheetId}/assign${courseId ? `?courseId=${courseId}` : ''}`;
}

export function WorksheetList({ courseId }: { courseId?: string }) {
  const list = useLoad(() => WorksheetData.list(courseId), [courseId ?? '']);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<StatusFilter>('all');
  const [course, setCourse] = useState<string | null>(null);
  const [tag, setTag] = useState<string | null>(null);
  const [menu, setMenu] = useState<WorksheetRow | null>(null);
  const [deleting, setDeleting] = useState<WorksheetRow | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const once = useSingleFlight();

  const rows = useMemo(() => list.data ?? [], [list.data]);
  const courses = useMemo(() => rowCourses(rows), [rows]);
  const tags = useMemo(() => allTags(rows), [rows]);
  const shown = useMemo(
    () => filterRows(rows, { query, status, courseId: course, tag }),
    [rows, query, status, course, tag]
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
      {tags.length > 0 ? (
        <View style={styles.filters}>
          <Chip label="Все метки" selected={tag === null} onPress={() => setTag(null)} />
          {tags.map((t) => (
            <Chip
              key={t}
              label={t}
              selected={tag === t}
              onPress={() => setTag(tag === t ? null : t)}
            />
          ))}
        </View>
      ) : null}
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
              courseId={courseId}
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
            icon={Send}
            title={courseId ? 'Выдать этому курсу' : 'Выдать группам'}
            onPress={() => {
              const id = menu?.id;
              setMenu(null);
              if (id) navigate(assignPath(id, courseId));
            }}
          />
          {menu && menu.groups.length > 1 ? (
            <Button
              variant="quiet"
              tone="secondary"
              icon={BarChart3}
              title="Сравнить группы"
              onPress={() => {
                const id = menu.id;
                setMenu(null);
                navigate(`/worksheets/${id}/compare`);
              }}
            />
          ) : null}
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
  courseId,
  onMenu,
}: {
  row: WorksheetRow;
  first: boolean;
  showCourse: boolean;
  courseId?: string;
  onMenu: () => void;
}) {
  const colors = useThemeColors();
  const badge = statusBadge(rowStatus(row.issue));
  const meta = [summaryText(row.summary), issueText(row.issue)].filter(Boolean).join(' · ');
  // На общей странице — все группы; в курсе — остальные группы, если тест выдавали ещё кому-то
  const groups = groupsText(
    courseId ? row.groups.filter((g) => g.courseId !== courseId) : row.groups
  );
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
            {row.tags.length > 0 ? (
              <Text variant="body" color="secondary">
                {` · ${row.tags.join(', ')}`}
              </Text>
            ) : null}
          </Text>
          <Text variant="caption" color="secondary" numberOfLines={1}>
            {meta}
          </Text>
          {groups ? (
            <Text variant="caption" color="secondary" numberOfLines={1}>
              {courseId ? groups.replace(/^Выдан:/, 'Ещё выдан:') : groups}
            </Text>
          ) : showCourse && !row.issue ? (
            <Text variant="caption" color="secondary" numberOfLines={1}>
              {row.courseTitle ? `Создан в курсе ${row.courseTitle}` : 'Ещё не выдавали'}
            </Text>
          ) : null}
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
  pick: { gap: spacing.xxs, paddingVertical: spacing.s, paddingHorizontal: spacing.xs },
});

/**
 * «Выдать из моих тестов» во вкладке курса (Tests 25): выбрать тест из библиотеки → страница выдачи,
 * где этот курс уже выбран.
 */
export function IssueFromLibraryButton({ courseId }: { courseId: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        variant="secondary"
        size="s"
        icon={Send}
        title="Выдать из моих тестов"
        onPress={() => setOpen(true)}
      />
      {open ? <PickWorksheetDialog courseId={courseId} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function PickWorksheetDialog({ courseId, onClose }: { courseId: string; onClose: () => void }) {
  const colors = useThemeColors();
  const list = useLoad(() => WorksheetData.list(), []);
  const [query, setQuery] = useState('');
  const rows = useMemo(
    () =>
      filterRows(list.data ?? [], { query, status: 'all', courseId: null }).filter(
        // Тест только из «Собери предложение» — без пропусков, но с вопросами
        (r) => (r.summary?.gaps ?? 0) + (r.summary?.order ?? 0) > 0
      ),
    [list.data, query]
  );
  return (
    <Dialog visible onClose={onClose} title="Какой тест выдать?">
      <View style={{ paddingHorizontal: spacing.m, paddingBottom: spacing.m, gap: spacing.s }}>
        <TextField
          variant="search"
          value={query}
          onChangeText={setQuery}
          placeholder="Название или метка"
          accessibilityLabel="Найти тест"
          autoFocus
        />
        {list.error && !list.data ? (
          <Text variant="bodySmall" color="error">
            {describeApiError(list.error)}
          </Text>
        ) : !list.data ? (
          <Text variant="body" color="secondary">
            Загружаю тесты…
          </Text>
        ) : rows.length === 0 ? (
          <Text variant="body" color="secondary">
            {query
              ? 'Ничего не нашлось.'
              : 'Пока нет готовых тестов. Создай первый — «Новый тест».'}
          </Text>
        ) : (
          <View style={{ maxHeight: 420, overflow: 'scroll' as 'hidden' }}>
            {rows.map((r, i) => {
              const done = r.groups.find((g) => g.courseId === courseId);
              return (
                <Pressable
                  key={r.id}
                  accessibilityRole="button"
                  accessibilityLabel={`Выдать тест ${r.title}`}
                  onPress={() => {
                    onClose();
                    navigate(assignPath(r.id, courseId));
                  }}
                  style={(state) => [
                    styles.pick,
                    i > 0 && { borderTopWidth: 1, borderTopColor: colors.border },
                    (state as { hovered?: boolean }).hovered && {
                      backgroundColor: colors.surfaceMuted,
                    },
                  ]}
                >
                  <Text variant="body" numberOfLines={1}>
                    {r.title}
                    {r.tags.length ? (
                      <Text variant="body" color="secondary">{` · ${r.tags.join(', ')}`}</Text>
                    ) : null}
                  </Text>
                  <Text variant="caption" color="secondary" numberOfLines={1}>
                    {[
                      summaryText(r.summary),
                      done ? 'этой группе уже выдавали' : groupsText(r.groups),
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        )}
      </View>
    </Dialog>
  );
}
