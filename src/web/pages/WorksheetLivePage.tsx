/**
 * «Урок идёт» (plan/new/test_builder.md, Tests 13): тест на уроке — большой таймер до общего конца,
 * кто пишет и сколько заполнил, кто сдал, кто вне приложения; «+5 минут» и «Закончить для всех».
 * Данные — worksheet-results раз в 5 с (сервер сам сдаёт попытки, у которых вышло время).
 */
import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AlarmClockPlus, BarChart3 } from 'lucide-react-native';
import { useThemeColors } from '@/store';
import { alpha, spacing } from '@/constants';
import { Text } from '@/components/common/Text';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Badge, ProgressBar } from '@/components/ui/Controls';
import { toast } from '@/components/ui/Toast';
import { describeApiError } from '../api';
import { navigate } from '../router';
import { WorksheetData } from '../data/worksheet';
import { useLoad } from '../useLoad';
import { useNow } from '../ui/useNow';
import { useSingleFlight } from '../ui/useSingleFlight';
import { ConfirmDialog } from '../ui/dialogs';
import { Avatar, PageHeader, SectionLabel, StatTile } from '../ui/kit';
import { Banner, ErrorPage, LoadingPage } from '../ui/states';
import { LiveAudioPanel } from '../worksheet/LiveAudioPanel';
import { LiveCodeCard } from '../worksheet/LiveCodeCard';
import { behaviorNote } from '../worksheet/resultsLogic';
import {
  awayNow,
  formatLeft,
  progressPct,
  secondsLeft,
  sortForMonitor,
  studentBadge,
  studentProgressText,
} from '../worksheet/liveLogic';

const POLL_MS = 5000;
const WARN_SEC = 60;
const EXTEND_MIN = 5;

export function WorksheetLivePage({
  worksheetId,
  homeworkId,
}: {
  worksheetId: string;
  homeworkId: string;
}) {
  const colors = useThemeColors();
  const res = useLoad(() => WorksheetData.results(homeworkId), [homeworkId], {
    refreshMs: POLL_MS,
  });
  const now = useNow();
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [busy, setBusy] = useState<'extend' | 'close' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dueOverride, setDueOverride] = useState<string | null>(null);
  const once = useSingleFlight();

  const data = res.data;
  const students = useMemo(() => sortForMonitor(data?.students ?? []), [data]);
  const resultsPath = `/worksheets/${worksheetId}/results/${homeworkId}`;

  // Не урок — это экран итогов
  useEffect(() => {
    if (data && data.issue.mode !== 'live') navigate(resultsPath, { replace: true });
  }, [data, resultsPath]);
  // Новый ответ сервера знает настоящий конец
  useEffect(() => setDueOverride(null), [data]);

  if (res.error && !data) return <ErrorPage error={res.error} onRetry={res.reload} />;
  if (!data) return <LoadingPage />;

  const { issue, totals } = data;
  const dueAt = dueOverride ?? issue.dueAt;
  const left = secondsLeft(dueAt, now);
  const over = issue.status !== 'running';
  const warn = !over && left <= WARN_SEC;
  const away = awayNow(data.students);
  const manyVariants = new Set(data.students.map((x) => x.variant).filter(Boolean)).size > 1;
  const hardest = data.gaps.filter((g) => g.total > 0 && g.errorPct > 0).slice(0, 4);

  const extend = () =>
    once(async () => {
      setBusy('extend');
      try {
        const out = await WorksheetData.extend(homeworkId, EXTEND_MIN);
        setDueOverride(out.dueAt);
        toast.success(`+${EXTEND_MIN} минут всем, кто ещё пишет`);
        res.reload();
      } catch (e) {
        toast.error(describeApiError(e));
      } finally {
        setBusy(null);
      }
    });

  const close = () =>
    once(async () => {
      setBusy('close');
      setError(null);
      try {
        const out = await WorksheetData.close(homeworkId);
        setConfirmEnd(false);
        toast.success(
          out.submittedNow > 0
            ? `Тест закончен. Сдали то, что успели: ${out.submittedNow}`
            : 'Тест закончен'
        );
        navigate(resultsPath, { replace: true });
      } catch (e) {
        setError(describeApiError(e));
      } finally {
        setBusy(null);
      }
    });

  return (
    <View>
      <PageHeader
        title={over ? 'Урок закончился' : 'Урок идёт'}
        subtitle={issue.title}
        back={{ label: 'Тест', path: `/worksheets/${worksheetId}` }}
        actions={
          over ? (
            <Button size="s" icon={BarChart3} title="Итоги" onPress={() => navigate(resultsPath)} />
          ) : (
            <>
              <Button
                size="s"
                variant="secondary"
                icon={AlarmClockPlus}
                title={`+${EXTEND_MIN} минут`}
                loading={busy === 'extend'}
                onPress={() => {
                  extend().catch(() => undefined);
                }}
              />
              <Button
                size="s"
                variant="danger"
                title="Закончить для всех"
                onPress={() => setConfirmEnd(true)}
              />
            </>
          )
        }
      />
      {res.error ? <Banner text="Нет связи, пробуем снова… Данные могут отставать." /> : null}

      <View style={styles.top}>
        <Card
          style={[
            styles.clock,
            warn && { borderColor: colors.error, backgroundColor: alpha(colors.error, 10) },
          ]}
        >
          <Text variant="caption" color="secondary">
            {over ? 'Время' : 'Осталось'}
          </Text>
          <Text
            variant="display"
            accessibilityLiveRegion={warn ? 'polite' : 'none'}
            style={{ color: warn ? colors.errorText : colors.textPrimary }}
          >
            {over ? 'Конец' : formatLeft(left)}
          </Text>
          {!over && left === 0 ? (
            <Text variant="caption" color="secondary">
              Собираем работы…
            </Text>
          ) : null}
        </Card>
        {!over && data.issue.liveCode ? (
          <LiveCodeCard code={data.issue.liveCode} title={data.issue.title} />
        ) : null}
        <StatTile value={totals.submitted} label="Сдали" tone="success" />
        <StatTile value={totals.writing} label="Пишут" />
        <StatTile value={totals.notStarted} label="Не открыли" />
        <StatTile value={away} label="Вне приложения" tone={away > 0 ? 'warning' : 'neutral'} />
      </View>

      {!over && data.liveAudio?.length ? (
        <LiveAudioPanel items={data.liveAudio} baseUrl={data.mediaBaseUrl ?? null} />
      ) : null}

      <View style={styles.layout}>
        <View style={styles.main}>
          <SectionLabel>Ученики</SectionLabel>
          <Card padding="none">
            {students.length === 0 ? (
              <Text variant="body" color="secondary" style={{ padding: spacing.m }}>
                В курсе пока нет учеников.
              </Text>
            ) : (
              students.map((s, i) => {
                const badge = studentBadge(s);
                return (
                  <View
                    key={s.userId}
                    style={[
                      styles.row,
                      i > 0 && { borderTopWidth: 1, borderTopColor: colors.border },
                    ]}
                  >
                    <Avatar name={s.name} avatarKey={s.avatarKey} size={36} />
                    <View style={{ flex: 1, gap: spacing.xxs, minWidth: 0 }}>
                      <Text variant="body" numberOfLines={1}>
                        {s.name}
                        {s.variant && manyVariants ? (
                          <Text variant="body" color="secondary">{` · ${s.variant}`}</Text>
                        ) : null}
                      </Text>
                      <View style={styles.progress}>
                        <View style={{ flex: 1 }}>
                          <ProgressBar
                            progress={progressPct(s)}
                            color={s.status === 'submitted' ? colors.success : undefined}
                          />
                        </View>
                        <Text variant="caption" color="secondary" style={{ width: 150 }}>
                          {studentProgressText(s)}
                        </Text>
                      </View>
                    </View>
                    <View style={{ width: 150, alignItems: 'flex-start', gap: 2 }}>
                      <Badge label={badge.label} tone={badge.tone} />
                      {behaviorNote(s.awayCount, s.captures) ? (
                        <Text variant="caption" color="secondary">
                          {behaviorNote(s.awayCount, s.captures)}
                        </Text>
                      ) : null}
                    </View>
                  </View>
                );
              })
            )}
          </Card>
        </View>

        <View style={styles.side}>
          <Card style={{ gap: spacing.s }}>
            <Text variant="h3">Где ошибаются</Text>
            {hardest.length === 0 ? (
              <Text variant="body" color="secondary">
                Появится, когда первые ученики сдадут тест.
              </Text>
            ) : (
              hardest.map((g) => (
                <View key={g.gapId} style={{ gap: 2 }}>
                  <Text variant="bodySmall" numberOfLines={2}>
                    {g.sentence}
                  </Text>
                  <Text variant="caption" style={{ color: colors.warningText }}>
                    {`${g.kind === 'order' ? 'сборка · ' : ''}ошибок ${g.errorPct} %${g.topWrong ? ` · часто «${g.topWrong.text}»` : ''}`}
                  </Text>
                </View>
              ))
            )}
          </Card>
          <Text variant="caption" color="secondary">
            Обновляется каждые 5 секунд. Когда время выйдет, Flashly сам соберёт работы.
          </Text>
        </View>
      </View>

      <ConfirmDialog
        visible={confirmEnd}
        title="Закончить тест для всех?"
        message={`Кто ещё пишет (${totals.writing}), сдаст то, что успел заполнить. Вернуть тест будет нельзя.`}
        confirmText="Закончить"
        destructive
        busy={busy === 'close'}
        error={error}
        onConfirm={() => {
          close().catch(() => undefined);
        }}
        onClose={() => setConfirmEnd(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', gap: spacing.s, marginBottom: spacing.l },
  clock: { minWidth: 220, gap: spacing.xxs },
  layout: { flexDirection: 'row', gap: spacing.l, alignItems: 'flex-start' },
  main: { flex: 1, gap: spacing.s, minWidth: 0 },
  side: { width: 320, gap: spacing.s },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.s,
    paddingHorizontal: spacing.m,
    paddingVertical: spacing.s,
  },
  progress: { flexDirection: 'row', alignItems: 'center', gap: spacing.s },
});
