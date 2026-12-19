/**
 * Курс → «Прогресс» (plan/new/web_redesign.md, WebUI 10): таблица «ученики × наборы».
 * Слева имена (не прокручиваются), справа наборы курса с прокруткой вбок; ячейка — прошёл все слова
 * (зелёная галочка), учит (процент и полоска), не открывал (прочерк). Внизу — итог по набору.
 * Имя ведёт в карточку ученика, свой набор — на его страницу.
 */
import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Check, Users } from 'lucide-react-native';
import { useThemeColors } from '@/store';
import { alpha, borderRadius, spacing } from '@/constants';
import { Text } from '@/components/common/Text';
import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Controls';
import { EmptyState } from '@/components/ui/EmptyState';
import { navigate } from '../router';
import { useLoad } from '../useLoad';
import { ProgressData } from '../data/progress';
import { Centered, ErrorPage, LoadingPage } from '../ui/states';
import { Avatar } from '../ui/kit';
import {
  buildMatrix,
  cellLabel,
  setColumnTitle,
  sortRows,
  type Cell,
  type SortKey,
} from './progressLogic';

const ROW_H = 48;
const HEAD_H = 64;
const COL_W = 104;
const NAME_W = 280;

export function ProgressTab({ courseId }: { courseId: string }) {
  const colors = useThemeColors();
  const load = useLoad(() => ProgressData.matrix(courseId), [courseId]);
  const [sort, setSort] = useState<SortKey>('name');
  const built = useMemo(() => (load.data ? buildMatrix(load.data) : null), [load.data]);
  const rows = useMemo(() => (built ? sortRows(built.rows, sort) : []), [built, sort]);

  if (load.error && !load.data) return <ErrorPage error={load.error} onRetry={load.reload} />;
  if (!load.data || !built) return <LoadingPage />;
  const { sets, students } = load.data;

  if (students.length === 0 || sets.length === 0) {
    return (
      <Centered>
        <EmptyState
          icon={Users}
          title={students.length === 0 ? 'В курсе пока нет учеников' : 'Ученикам пока нечего учить'}
          description={
            students.length === 0
              ? 'Пригласите учеников — здесь появится, кто сколько прошёл.'
              : 'Откройте модуль учебника или покажите свой набор во вкладке «Материалы».'
          }
        />
      </Centered>
    );
  }

  const line = { borderTopWidth: 1, borderTopColor: colors.borderLight };

  return (
    <View style={styles.root}>
      <View style={styles.toolbar}>
        <View style={styles.legend}>
          <Legend kind="completed" label="прошёл все слова" />
          <Legend kind="started" label="учит" />
          <Legend kind="not_opened" label="не открывал" />
        </View>
        <View style={styles.chips}>
          <Chip label="По имени" selected={sort === 'name'} onPress={() => setSort('name')} />
          <Chip
            label="Сначала отстающие"
            selected={sort === 'behind'}
            onPress={() => setSort('behind')}
          />
        </View>
      </View>

      <Card padding="none" style={styles.card}>
        <View style={styles.table}>
          {/* Имена: не прокручиваются вбок */}
          <View style={[styles.names, { borderRightColor: colors.borderLight }]}>
            <View style={[styles.headCell, { width: NAME_W }]}>
              <Text variant="label" color="secondary">
                Ученик
              </Text>
            </View>
            {rows.map((r) => (
              <Pressable
                key={r.student.id}
                accessibilityRole="link"
                accessibilityLabel={`Карточка ученика ${r.student.name}`}
                onPress={() => navigate(`/courses/${courseId}/students/${r.student.id}`)}
                style={(state) => [
                  styles.nameCell,
                  line,
                  (state as { hovered?: boolean }).hovered && {
                    backgroundColor: colors.surfaceVariant,
                  },
                ]}
              >
                <Avatar name={r.student.name} avatarKey={r.student.avatarKey} size={28} />
                <Text variant="body" numberOfLines={1} style={{ flex: 1 }}>
                  {r.student.name}
                </Text>
                <Text variant="bodySmall" color="secondary">
                  {r.completed}/{sets.length}
                </Text>
              </Pressable>
            ))}
            <View style={[styles.nameCell, line]}>
              <Text variant="label" color="secondary">
                Прошли весь набор
              </Text>
            </View>
          </View>

          <ScrollView horizontal style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1 }}>
            <View style={{ flexGrow: 1 }}>
              <View style={styles.row}>
                {sets.map((s) => {
                  const own = !s.isOfficial;
                  return (
                    <Pressable
                      key={s.setId}
                      disabled={!own}
                      accessibilityRole={own ? 'link' : undefined}
                      accessibilityLabel={
                        own ? `Открыть набор «${s.title}»` : `${setColumnTitle(s)}: ${s.title}`
                      }
                      onPress={() => navigate(`/courses/${courseId}/sets/${s.setId}`)}
                      style={(state) => [
                        styles.headCell,
                        styles.col,
                        own &&
                          (state as { hovered?: boolean }).hovered && {
                            backgroundColor: colors.surfaceVariant,
                          },
                      ]}
                    >
                      <Text variant="label" numberOfLines={2} style={styles.center}>
                        {setColumnTitle(s)}
                      </Text>
                      <Text
                        variant="caption"
                        color="secondary"
                        numberOfLines={1}
                        style={styles.center}
                      >
                        {s.isOfficial ? s.title : `${s.totalCards} сл.`}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              {rows.map((r) => (
                <View key={r.student.id} style={[styles.row, styles.bodyRow, line]}>
                  {r.cells.map((c, i) => (
                    <View
                      key={sets[i].setId}
                      accessible
                      accessibilityLabel={cellLabel(
                        r.student.name,
                        setColumnTitle(sets[i]),
                        c,
                        sets[i].totalCards
                      )}
                      style={[styles.col, styles.cell]}
                    >
                      <CellView cell={c} />
                    </View>
                  ))}
                </View>
              ))}
              <View style={[styles.row, styles.bodyRow, line]}>
                {built.summary.map((s, i) => (
                  <View key={sets[i].setId} style={[styles.col, styles.cell]}>
                    <Text
                      variant="label"
                      style={{
                        color:
                          s.completed === rows.length ? colors.successText : colors.textPrimary,
                      }}
                    >
                      {s.completed}/{rows.length}
                    </Text>
                  </View>
                ))}
              </View>
            </View>
          </ScrollView>
        </View>
      </Card>
      <Text variant="bodySmall" color="secondary">
        Здесь наборы, которые видят ученики: открытые модули учебника и показанные свои наборы.
      </Text>
    </View>
  );
}

function CellView({ cell }: { cell: Cell }) {
  const colors = useThemeColors();
  if (cell.status === 'completed') {
    return (
      <View style={[styles.done, { backgroundColor: alpha(colors.success, 20) }]}>
        <Check size={14} color={colors.successText} strokeWidth={3} />
      </View>
    );
  }
  if (cell.status === 'not_opened') {
    return (
      <Text variant="body" color="tertiary">
        —
      </Text>
    );
  }
  return (
    <View style={styles.started}>
      <Text variant="bodySmall">{cell.pct}%</Text>
      <View style={[styles.track, { backgroundColor: colors.surfaceMuted }]}>
        <View
          style={[
            styles.fill,
            { width: `${Math.max(6, cell.pct)}%`, backgroundColor: colors.primary },
          ]}
        />
      </View>
    </View>
  );
}

function Legend({ kind, label }: { kind: Cell['status']; label: string }) {
  const cell: Cell =
    kind === 'completed'
      ? { status: 'completed', pct: 100, seen: 1 }
      : kind === 'started'
        ? { status: 'started', pct: 40, seen: 1 }
        : { status: 'not_opened', pct: 0, seen: 0 };
  return (
    <View style={styles.legendItem}>
      <View style={styles.legendCell}>
        <CellView cell={cell} />
      </View>
      <Text variant="bodySmall" color="secondary">
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: spacing.m },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: spacing.s,
  },
  legend: { flexDirection: 'row', gap: spacing.l, alignItems: 'center' },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  legendCell: { width: 48, alignItems: 'center' },
  chips: { flexDirection: 'row', gap: spacing.xs },
  card: { overflow: 'hidden' },
  table: { flexDirection: 'row' },
  names: { width: NAME_W, borderRightWidth: 1 },
  row: { flexDirection: 'row' },
  headCell: {
    height: HEAD_H,
    justifyContent: 'center',
    paddingHorizontal: spacing.m,
  },
  col: { width: COL_W, paddingHorizontal: spacing.xs, alignItems: 'center' },
  center: { textAlign: 'center' },
  nameCell: {
    height: ROW_H,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.s,
    paddingHorizontal: spacing.m,
  },
  // Высота строки — с рамкой сверху, как у строки имени: иначе столбцы расходятся по пикселю
  bodyRow: { height: ROW_H },
  cell: { justifyContent: 'center' },
  done: {
    width: 24,
    height: 24,
    borderRadius: borderRadius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  started: { alignItems: 'center', gap: spacing.xxs, width: 48 },
  track: { width: 48, height: 4, borderRadius: borderRadius.full, overflow: 'hidden' },
  fill: { height: 4, borderRadius: borderRadius.full },
});
