/**
 * «Сравнить группы» (plan/new/test_builder.md, Tests 27): один тест, разные группы. Последняя
 * выдача в каждой группе — сдали N из M и средний балл; пропуски, трудные всем, и пропуски,
 * трудные только одной группе; таблица долей ошибок по всем пропускам.
 */
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Send } from 'lucide-react-native';
import { useThemeColors } from '@/store';
import { alpha, borderRadius, spacing } from '@/constants';
import { Text } from '@/components/common/Text';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Controls';
import { navigate } from '../router';
import { WorksheetData, type CompareGap, type CompareGroup } from '../data/worksheet';
import { useLoad } from '../useLoad';
import { PageHeader, SectionLabel } from '../ui/kit';
import { ErrorPage, LoadingPage } from '../ui/states';
import { rowStatus, statusBadge } from '../worksheet/listLogic';
import { scoreTone, unitLabel } from '../worksheet/resultsLogic';
import {
  canCompare,
  cellText,
  compareHeadline,
  errorTone,
  everywhere,
  groupTitle,
  onlyOne,
  submittedText,
} from '../worksheet/compareLogic';
import { Sentence } from './WorksheetResultsPage';

export function WorksheetComparePage({ worksheetId }: { worksheetId: string }) {
  const data = useLoad(() => WorksheetData.compare(worksheetId), [worksheetId]);
  if (data.error && !data.data) return <ErrorPage error={data.error} onRetry={data.reload} />;
  if (!data.data) return <LoadingPage />;
  const { worksheet, groups, gaps } = data.data;

  return (
    <View>
      <PageHeader
        title="Сравнить группы"
        subtitle={worksheet.title}
        back={{ label: 'Тест', path: `/worksheets/${worksheet.id}` }}
      />
      {!canCompare(groups) ? (
        <Card style={{ gap: spacing.s, alignItems: 'flex-start', maxWidth: 560 }}>
          <Text variant="h3">Пока не с чем сравнить</Text>
          <Text variant="body" color="secondary">
            {groups.length === 0
              ? 'Тест ещё никому не выдавали. Выдай его двум группам — здесь будет видно, где ошибаются все, а где только одна группа.'
              : `Тест писала только ${groups[0].courseTitle}. Выдай его ещё одной группе — и здесь появится сравнение.`}
          </Text>
          <Button
            size="s"
            icon={Send}
            title="Выдать группам"
            onPress={() => navigate(`/worksheets/${worksheet.id}/assign`)}
          />
        </Card>
      ) : (
        <View style={{ gap: spacing.l }}>
          <Text variant="body" color="secondary">
            {compareHeadline(gaps, groups)}
          </Text>
          <GroupsTable worksheetId={worksheet.id} groups={groups} />
          <View style={styles.pair}>
            <GapList
              title="Трудно всем"
              empty="Нет пропусков, где ошибается каждая группа."
              gaps={everywhere(gaps)}
              groups={groups}
            />
            <GapList
              title="Трудно только одной группе"
              empty="Нет пропусков, трудных только одной группе."
              gaps={onlyOne(gaps)}
              groups={groups}
              showWho
            />
          </View>
          <AllGaps gaps={gaps} groups={groups} />
        </View>
      )}
    </View>
  );
}

function GroupsTable({ worksheetId, groups }: { worksheetId: string; groups: CompareGroup[] }) {
  const colors = useThemeColors();
  return (
    <Card padding="none">
      {groups.map((g, i) => {
        const badge = statusBadge(rowStatus(g));
        const tone = scoreTone(g.avgScore);
        return (
          <Pressable
            key={g.homeworkId}
            accessibilityRole="link"
            accessibilityLabel={`${g.courseTitle}: итоги`}
            onPress={() =>
              navigate(
                `/worksheets/${worksheetId}/${g.mode === 'live' && g.status === 'running' ? 'live' : 'results'}/${g.homeworkId}`
              )
            }
            style={(state) => [
              styles.groupRow,
              i > 0 && { borderTopWidth: 1, borderTopColor: colors.border },
              (state as { hovered?: boolean }).hovered && { backgroundColor: colors.surfaceMuted },
            ]}
          >
            <Text variant="label" numberOfLines={1} style={{ flex: 1 }}>
              {g.courseTitle}
            </Text>
            <View style={styles.badge}>
              <Badge label={badge.label} tone={badge.tone} />
            </View>
            <Text variant="bodySmall" color="secondary" style={styles.groupCell}>
              {submittedText(g)}
            </Text>
            <Text
              variant="label"
              style={[
                styles.score,
                { color: tone === 'neutral' ? colors.textSecondary : colors[`${tone}Text`] },
              ]}
            >
              {g.avgScore === null ? '—' : `${g.avgScore}`}
            </Text>
            <Text variant="caption" color="secondary">
              средний балл
            </Text>
          </Pressable>
        );
      })}
    </Card>
  );
}

function Pct({ cell }: { cell: CompareGap['perGroup'][string] | undefined }) {
  const colors = useThemeColors();
  if (!cell) {
    return (
      <Text variant="caption" color="secondary">
        {cellText(cell)}
      </Text>
    );
  }
  const tone = errorTone(cell.errorPct);
  return (
    <View style={[styles.pct, { backgroundColor: alpha(colors[tone], 10) }]}>
      <Text variant="caption" style={{ color: colors[`${tone}Text`], fontWeight: '600' }}>
        {cellText(cell)}
      </Text>
    </View>
  );
}

function GapList({
  title,
  empty,
  gaps,
  groups,
  showWho,
}: {
  title: string;
  empty: string;
  gaps: CompareGap[];
  groups: CompareGroup[];
  showWho?: boolean;
}) {
  return (
    <Card style={{ flex: 1, gap: spacing.m, minWidth: 0 }}>
      <Text variant="h3">{title}</Text>
      {gaps.length === 0 ? (
        <Text variant="body" color="secondary">
          {empty}
        </Text>
      ) : (
        gaps.map((g) => (
          <View key={g.gapId} style={{ gap: spacing.xxs }}>
            <Text variant="caption" color="secondary">
              {`Вариант ${g.variant} · ${unitLabel({ kind: g.unit ?? 'write', number: g.number, tf: g.tf })} · верно: ${g.answer}`}
              {showWho ? ` · трудно: ${groupTitle(groups, g.hardIn)}` : ''}
            </Text>
            <Sentence text={g.sentence} />
            <View style={styles.cells}>
              {groups.map((gr) =>
                g.perGroup[gr.homeworkId] !== undefined ? (
                  <View key={gr.homeworkId} style={styles.cellLabel}>
                    <Text variant="caption" color="secondary" numberOfLines={1}>
                      {gr.courseTitle}
                    </Text>
                    <Pct cell={g.perGroup[gr.homeworkId]} />
                  </View>
                ) : null
              )}
            </View>
          </View>
        ))
      )}
    </Card>
  );
}

function AllGaps({ gaps, groups }: { gaps: CompareGap[]; groups: CompareGroup[] }) {
  const colors = useThemeColors();
  if (!gaps.length) return null;
  return (
    <View style={{ gap: spacing.s }}>
      <SectionLabel>Доля ошибок по вопросам</SectionLabel>
      <Card padding="none">
        <View style={[styles.tableRow, { borderBottomWidth: 1, borderBottomColor: colors.border }]}>
          <Text variant="caption" color="secondary" style={styles.sentenceCol}>
            Вопрос
          </Text>
          {groups.map((g) => (
            <Text
              key={g.homeworkId}
              variant="caption"
              color="secondary"
              numberOfLines={2}
              style={styles.groupCol}
            >
              {g.courseTitle}
            </Text>
          ))}
        </View>
        {gaps.map((g, i) => (
          <View
            key={g.gapId}
            style={[styles.tableRow, i > 0 && { borderTopWidth: 1, borderTopColor: colors.border }]}
          >
            <View style={styles.sentenceCol}>
              <Text variant="caption" color="secondary">
                {`${g.variant}${g.number}`}
              </Text>
              <Sentence text={g.sentence} />
            </View>
            {groups.map((gr) => (
              <View key={gr.homeworkId} style={styles.groupCol}>
                <Pct cell={g.perGroup[gr.homeworkId]} />
              </View>
            ))}
          </View>
        ))}
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  pair: { flexDirection: 'row', gap: spacing.l, alignItems: 'flex-start' },
  groupRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.m,
    paddingHorizontal: spacing.m,
    minHeight: 56,
  },
  groupCell: { width: 120 },
  badge: { width: 120, alignItems: 'flex-start' },
  score: { width: 40, textAlign: 'right' },
  cells: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.s, marginTop: spacing.xxs },
  cellLabel: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, maxWidth: 260 },
  pct: {
    borderRadius: borderRadius.full,
    paddingHorizontal: spacing.xs,
    paddingVertical: 2,
    alignSelf: 'flex-start',
  },
  tableRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.s,
    paddingHorizontal: spacing.m,
    paddingVertical: spacing.s,
  },
  sentenceCol: { flex: 1, minWidth: 0, gap: 2 },
  groupCol: { width: 120, alignItems: 'flex-start' },
});
