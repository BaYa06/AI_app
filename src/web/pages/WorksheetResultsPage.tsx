/**
 * «Итоги» теста (plan/new/test_builder.md, Tests 14): средний балл, кто сдал, таблица учеников,
 * «Где ошибаются чаще всего» с «Засчитать … всем», карточка ученика с ответами, выгрузка в Excel.
 * Пока тест идёт — обновляется раз в 15 с.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { Dimensions, Image, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { FileSpreadsheet, Radio } from 'lucide-react-native';
import { useThemeColors } from '@/store';
import { borderRadius, spacing } from '@/constants';
import { Text } from '@/components/common/Text';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Badge, Chip } from '@/components/ui/Controls';
import { Dialog } from '@/components/ui/Sheet';
import { toast } from '@/components/ui/Toast';
import { pluralize } from '@/utils';
import { describeApiError } from '../api';
import { navigate } from '../router';
import {
  WorksheetData,
  type AcceptPlan,
  type ResultGap,
  type ResultStudent,
} from '../data/worksheet';
import { useLoad } from '../useLoad';
import { useSingleFlight } from '../ui/useSingleFlight';
import { ConfirmDialog } from '../ui/dialogs';
import { Avatar, PageHeader, SectionLabel, StatTile } from '../ui/kit';
import { Banner, ErrorPage, LoadingPage } from '../ui/states';
import { sortForResults, type ResultSort } from '../worksheet/liveLogic';
import {
  acceptButtonText,
  listensText,
  acceptErrorText,
  acceptMessage,
  acceptTitle,
  answersText,
  canAccept,
  errorCaption,
  hardGaps,
  minutesText,
  pointsText,
  resultBadge,
  resultsSubtitle,
  scoreText,
  scoreTone,
  splitSentence,
  verdictLabel,
} from '../worksheet/resultsLogic';

const POLL_MS = 15_000;
const SORTS: { key: ResultSort; label: string }[] = [
  { key: 'score', label: 'По баллу' },
  { key: 'name', label: 'По имени' },
  { key: 'status', label: 'По статусу' },
];

export function WorksheetResultsPage({
  worksheetId,
  homeworkId,
}: {
  worksheetId: string;
  homeworkId: string;
}) {
  const colors = useThemeColors();
  const [poll, setPoll] = useState(true);
  const res = useLoad(() => WorksheetData.results(homeworkId), [homeworkId], {
    refreshMs: poll ? POLL_MS : undefined,
  });
  const [sort, setSort] = useState<ResultSort>('score');
  const [open, setOpen] = useState<ResultStudent | null>(null);
  const [accepting, setAccepting] = useState<{ gap: ResultGap; plan: AcceptPlan } | null>(null);
  const [checking, setChecking] = useState<string | null>(null);
  const [busy, setBusy] = useState<'accept' | 'cancel' | 'excel' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const once = useSingleFlight();

  const data = res.data;
  const students = useMemo(() => sortForResults(data?.students ?? [], sort), [data, sort]);
  const running = data?.issue.status === 'running';
  // Закончившийся тест больше не меняется сам — опрос не нужен
  useEffect(() => {
    if (data) setPoll(running);
  }, [data, running]);

  if (res.error && !data) return <ErrorPage error={res.error} onRetry={res.reload} />;
  if (!data) return <LoadingPage />;

  const { issue, totals } = data;
  const manyVariants = new Set(data.gaps.map((g) => g.variant)).size > 1;
  const hard = hardGaps(data.gaps).slice(0, 10);
  const livePath = `/worksheets/${worksheetId}/live/${homeworkId}`;

  // «Засчитать всем»: сначала расчёт без записи — кому изменится балл
  const askAccept = (gap: ResultGap) =>
    once(async () => {
      setChecking(gap.gapId);
      try {
        const plan = await WorksheetData.accept(homeworkId, gap.gapId, gap.topWrong!.value, false);
        setError(null);
        setAccepting({ gap, plan });
      } catch (e) {
        toast.error(acceptErrorText(e) ?? describeApiError(e));
        res.reload();
      } finally {
        setChecking(null);
      }
    });

  const applyAccept = () =>
    once(async () => {
      if (!accepting) return;
      const { gap } = accepting;
      setBusy('accept');
      setError(null);
      try {
        const plan = await WorksheetData.accept(homeworkId, gap.gapId, gap.topWrong!.value, true);
        setAccepting(null);
        toast.success(
          plan.affected > 0
            ? `Засчитано. Баллы пересчитаны у ${plan.affected} ${pluralize(plan.affected, 'ученика', 'учеников', 'учеников')}`
            : 'Засчитано'
        );
        res.reload();
      } catch (e) {
        setError(acceptErrorText(e) ?? describeApiError(e));
        res.reload();
      } finally {
        setBusy(null);
      }
    });

  const exportXlsx = () =>
    once(async () => {
      setBusy('excel');
      try {
        const done = await WorksheetData.exportXlsx(homeworkId);
        if (!done) toast.info('В превью файла нет — на сервере скачается Excel');
      } catch (e) {
        toast.error(describeApiError(e));
      } finally {
        setBusy(null);
      }
    });

  const cancel = () =>
    once(async () => {
      setBusy('cancel');
      setError(null);
      try {
        await WorksheetData.cancel(homeworkId);
        setConfirmCancel(false);
        toast.success('Выдача отменена');
        navigate(`/worksheets/${worksheetId}`, { replace: true });
      } catch (e) {
        setError(describeApiError(e));
      } finally {
        setBusy(null);
      }
    });

  return (
    <View>
      <PageHeader
        title={`Итоги: ${issue.title}`}
        subtitle={resultsSubtitle(issue)}
        back={{ label: 'Тест', path: `/worksheets/${worksheetId}` }}
        actions={
          <>
            {running && issue.mode === 'live' ? (
              <Button size="s" icon={Radio} title="Урок идёт" onPress={() => navigate(livePath)} />
            ) : null}
            <Button
              size="s"
              variant="secondary"
              icon={FileSpreadsheet}
              title="Excel"
              loading={busy === 'excel'}
              onPress={() => {
                exportXlsx().catch(() => undefined);
              }}
            />
            {issue.status !== 'canceled' ? (
              <Button
                size="s"
                variant="quiet"
                tone="secondary"
                title="Отменить выдачу"
                onPress={() => setConfirmCancel(true)}
              />
            ) : null}
          </>
        }
      />
      {res.error ? <Banner text="Нет связи. Показаны последние данные." /> : null}
      {issue.status === 'canceled' ? (
        <Banner text="Выдача отменена: ученики больше не видят этот тест." />
      ) : null}

      <View style={styles.tiles}>
        <StatTile
          value={totals.avgScore === null ? '—' : `${totals.avgScore} %`}
          label="Средний балл"
          tone={totals.avgScore !== null && totals.avgScore >= 80 ? 'success' : 'neutral'}
        />
        <StatTile value={`${totals.submitted} из ${totals.assigned}`} label="Сдали" />
        <StatTile value={totals.writing} label="Пишут" />
        <StatTile
          value={totals.notStarted}
          label="Не начали"
          tone={totals.notStarted > 0 && !running ? 'warning' : 'neutral'}
        />
      </View>

      <View style={styles.layout}>
        <View style={styles.main}>
          <View style={styles.tableHead}>
            <SectionLabel>Ученики</SectionLabel>
            <View style={{ flexDirection: 'row', gap: spacing.xs }}>
              {SORTS.map((x) => (
                <Chip
                  key={x.key}
                  label={x.label}
                  selected={sort === x.key}
                  onPress={() => setSort(x.key)}
                />
              ))}
            </View>
          </View>
          <Card padding="none">
            {students.length === 0 ? (
              <Text variant="body" color="secondary" style={{ padding: spacing.m }}>
                В курсе пока нет учеников.
              </Text>
            ) : (
              <>
                <View style={[styles.row, styles.headRow, { borderBottomColor: colors.border }]}>
                  <Text variant="caption" color="secondary" style={{ flex: 1 }}>
                    Ученик
                  </Text>
                  <Text variant="caption" color="secondary" style={styles.cStatus}>
                    Статус
                  </Text>
                  <Text variant="caption" color="secondary" style={styles.cScore}>
                    Балл
                  </Text>
                  <Text variant="caption" color="secondary" style={styles.cPoints}>
                    Верно
                  </Text>
                  <Text variant="caption" color="secondary" style={styles.cTime}>
                    Время
                  </Text>
                </View>
                {students.map((s, i) => (
                  <StudentRow
                    key={s.userId}
                    s={s}
                    first={i === 0}
                    showVariant={manyVariants}
                    onPress={s.status === 'not_started' ? undefined : () => setOpen(s)}
                  />
                ))}
              </>
            )}
          </Card>
        </View>

        <View style={styles.side}>
          <Card style={{ gap: spacing.m }}>
            <Text variant="h3">Где ошибаются чаще всего</Text>
            {hard.length === 0 ? (
              <Text variant="body" color="secondary">
                {totals.submitted === 0
                  ? 'Появится, когда ученики сдадут тест.'
                  : 'Ошибок нет — все ответили верно.'}
              </Text>
            ) : (
              hard.map((g) => (
                <View key={`${g.variant}-${g.gapId}`} style={{ gap: spacing.xxs }}>
                  <Text variant="caption" color="secondary">
                    {errorCaption(g, manyVariants ? `Вариант ${g.variant} · ` : '')}
                  </Text>
                  {g.image && data.mediaBaseUrl ? (
                    <View style={styles.hardRow}>
                      <Image
                        source={{ uri: `${data.mediaBaseUrl}/${g.image}` }}
                        resizeMode="cover"
                        accessibilityLabel={`Картинка к вопросу ${g.number}`}
                        style={[styles.thumb, { backgroundColor: colors.surfaceVariant }]}
                      />
                      <View style={styles.flex}>
                        <Sentence text={g.sentence} />
                      </View>
                    </View>
                  ) : (
                    <Sentence text={g.sentence} />
                  )}
                  <Text variant="caption" color="secondary">
                    {`Верно: ${answersText(g)}`}
                    {g.topWrong ? ` · часто «${g.topWrong.text}» (${g.topWrong.count})` : ''}
                  </Text>
                  {canAccept(g) ? (
                    <View style={{ alignItems: 'flex-start' }}>
                      <Button
                        size="s"
                        variant="quiet"
                        title={acceptButtonText(g)}
                        loading={checking === g.gapId}
                        onPress={() => {
                          askAccept(g).catch(() => undefined);
                        }}
                      />
                    </View>
                  ) : null}
                </View>
              ))
            )}
          </Card>
          {running ? (
            <Text variant="caption" color="secondary">
              Тест ещё идёт — итоги обновляются сами.
            </Text>
          ) : null}
        </View>
      </View>

      {open ? (
        <StudentDialog
          homeworkId={homeworkId}
          student={open}
          showVariant={manyVariants}
          onClose={() => setOpen(null)}
        />
      ) : null}

      <ConfirmDialog
        visible={!!accepting}
        title={accepting ? acceptTitle(accepting.gap) : ''}
        message={accepting ? acceptMessage(accepting.plan, accepting.gap) : ''}
        confirmText="Засчитать"
        busy={busy === 'accept'}
        error={error}
        onConfirm={() => {
          applyAccept().catch(() => undefined);
        }}
        onClose={() => setAccepting(null)}
      />
      <ConfirmDialog
        visible={confirmCancel}
        title="Отменить выдачу?"
        message="Ученики перестанут видеть тест. Уже сданные работы останутся в итогах."
        confirmText="Отменить выдачу"
        destructive
        busy={busy === 'cancel'}
        error={error}
        onConfirm={() => {
          cancel().catch(() => undefined);
        }}
        onClose={() => setConfirmCancel(false)}
      />
    </View>
  );
}

function StudentRow({
  s,
  first,
  showVariant,
  onPress,
}: {
  s: ResultStudent;
  first: boolean;
  showVariant: boolean;
  onPress?: () => void;
}) {
  const colors = useThemeColors();
  const badge = resultBadge(s);
  const tone = scoreTone(s.score);
  const scoreColor =
    tone === 'success'
      ? colors.successText
      : tone === 'warning'
        ? colors.warningText
        : tone === 'error'
          ? colors.errorText
          : colors.textSecondary;
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined}
      disabled={!onPress}
      onPress={onPress}
      style={(state) => [
        styles.row,
        !first && { borderTopWidth: 1, borderTopColor: colors.border },
        !!onPress &&
          (state as { hovered?: boolean }).hovered && { backgroundColor: colors.surfaceMuted },
      ]}
    >
      <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.s }}>
        <Avatar name={s.name} avatarKey={s.avatarKey} size={32} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text variant="body" numberOfLines={1}>
            {s.name}
            {s.variant && showVariant ? (
              <Text variant="body" color="secondary">{` · ${s.variant}`}</Text>
            ) : null}
          </Text>
          {s.awayCount > 0 ? (
            <Text variant="caption" color="secondary">
              {`выходил ${s.awayCount} ${pluralize(s.awayCount, 'раз', 'раза', 'раз')}`}
            </Text>
          ) : null}
        </View>
      </View>
      <View style={styles.cStatus}>
        <Badge label={badge.label} tone={badge.tone} />
      </View>
      <Text variant="body" style={[styles.cScore, { color: scoreColor, fontWeight: '600' }]}>
        {scoreText(s)}
      </Text>
      <Text variant="bodySmall" color="secondary" style={styles.cPoints}>
        {pointsText(s)}
      </Text>
      <Text variant="bodySmall" color="secondary" style={styles.cTime}>
        {minutesText(s)}
      </Text>
    </Pressable>
  );
}

function StudentDialog({
  homeworkId,
  student,
  showVariant,
  onClose,
}: {
  homeworkId: string;
  student: ResultStudent;
  showVariant: boolean;
  onClose: () => void;
}) {
  const colors = useThemeColors();
  const res = useLoad(
    () => WorksheetData.attempt(homeworkId, student.userId),
    [homeworkId, student.userId]
  );
  const a = res.data;
  return (
    <Dialog
      visible
      onClose={onClose}
      title={student.name}
      style={{ width: 640, maxWidth: '100%' }}
      footer={
        <View style={{ flexDirection: 'row', justifyContent: 'flex-end' }}>
          <Button variant="quiet" tone="secondary" title="Закрыть" onPress={onClose} />
        </View>
      }
    >
      <ScrollView
        style={{ maxHeight: Math.round(Dimensions.get('window').height * 0.65) }}
        contentContainerStyle={{
          paddingHorizontal: spacing.m,
          paddingBottom: spacing.m,
          gap: spacing.s,
        }}
      >
        {res.error && !a ? (
          <Text variant="body" color="secondary">
            {describeApiError(res.error)}
          </Text>
        ) : res.loading && !a ? (
          <Text variant="body" color="secondary">
            Загружаем ответы…
          </Text>
        ) : !a ? (
          <Text variant="body" color="secondary">
            Ученик ещё не открывал тест.
          </Text>
        ) : (
          <>
            <Text variant="bodySmall" color="secondary">
              {[
                a.score !== null ? `${a.score} %` : 'ещё пишет',
                `верно ${String(a.points).replace('.', ',')} из ${a.maxPoints}`,
                showVariant ? `вариант ${a.variant}` : null,
                minutesText(student) || null,
                a.awayCount > 0
                  ? `выходил ${a.awayCount} ${pluralize(a.awayCount, 'раз', 'раза', 'раз')}`
                  : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </Text>
            {listensText(a.listens) ? (
              <Text variant="bodySmall" color="secondary">
                {listensText(a.listens)}
              </Text>
            ) : null}
            {a.gaps.map((g, i) => {
              const v = verdictLabel(g);
              return (
                <View
                  key={g.gapId}
                  style={[
                    styles.answer,
                    i > 0 && { borderTopWidth: 1, borderTopColor: colors.border },
                  ]}
                >
                  <Text variant="caption" color="secondary" style={{ width: 24 }}>
                    {g.number}
                  </Text>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Sentence text={g.sentence} />
                    <Text variant="caption" color="secondary">
                      {`${g.kind === 'order' ? 'Собрал' : 'Ответ'}: ${g.given ?? '—'}`}
                      {g.verdict !== 'correct' ? ` · верно: ${g.answer}` : ''}
                    </Text>
                  </View>
                  <Badge label={v.label} tone={v.tone} />
                </View>
              );
            })}
          </>
        )}
      </ScrollView>
    </Dialog>
  );
}

/** Предложение с подсвеченным ответом в пропуске */
export function Sentence({ text }: { text: string }) {
  const colors = useThemeColors();
  const { before, gap, after } = splitSentence(text);
  return (
    <Text variant="bodySmall">
      {before}
      {gap !== null ? (
        <Text variant="bodySmall" style={{ color: colors.primary, fontWeight: '600' }}>
          {gap}
        </Text>
      ) : null}
      {after}
    </Text>
  );
}

const styles = StyleSheet.create({
  hardRow: { flexDirection: 'row', gap: spacing.s, alignItems: 'flex-start' },
  thumb: { width: 56, height: 56, borderRadius: borderRadius.s },
  flex: { flex: 1, minWidth: 0 },
  tiles: { flexDirection: 'row', gap: spacing.s, marginBottom: spacing.l },
  layout: { flexDirection: 'row', gap: spacing.l, alignItems: 'flex-start' },
  main: { flex: 1, gap: spacing.s, minWidth: 0 },
  side: { width: 340, gap: spacing.s },
  tableHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.s,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.s,
    paddingHorizontal: spacing.m,
    paddingVertical: spacing.s,
  },
  headRow: { paddingVertical: spacing.xs, borderBottomWidth: 1 },
  cStatus: { width: 110 },
  cScore: { width: 60, textAlign: 'right' },
  cPoints: { width: 70, textAlign: 'right' },
  cTime: { width: 60, textAlign: 'right' },
  answer: { flexDirection: 'row', gap: spacing.s, alignItems: 'flex-start', paddingTop: spacing.s },
});
