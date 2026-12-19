/**
 * Подготовка к уроку (plan/new/web_redesign.md, WebUI 11) — как экран телефона «Перед уроком»:
 * разминка из самых трудных слов группы (живой тест одной кнопкой), готовность группы по текущему
 * заданию или последнему набору с «Напомнить N», все трудные слова с долей ошибок.
 * Адрес /courses/:courseId/prep, вход — кнопка в шапке курса.
 */
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Bell, Play, Zap } from 'lucide-react-native';
import { useThemeColors } from '@/store';
import { borderRadius, spacing, teachAccents } from '@/constants';
import { Text } from '@/components/common/Text';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { toast } from '@/components/ui/Toast';
import {
  errorPercent,
  hardCardCaption,
  isHighError,
  remindLabel,
  warmupCaption,
  warmupCards,
  type HardCard,
  type PrepReadiness,
} from '@/services/lessonPrep';
import { pluralize } from '@/utils';
import { describeTestError } from '@/utils/testApiErrors';
import { navigate } from '../router';
import { useLoad } from '../useLoad';
import { describeApiError, WebApiError } from '../api';
import { loadPrepPage } from '../data/lessonPrep';
import { QuickData } from '../data/live';
import { HomeworkData } from '../data/homework';
import { SetData } from '../data/setPage';
import { useCourses } from '../data/CoursesContext';
import { rememberQuick } from '../exam/quickCache';
import { ErrorPage, LoadingPage } from '../ui/states';
import { IconSquare, PageHeader, SectionLabel } from '../ui/kit';
import { remindResultText } from '../courses/setLogic';

/** Секунд на вопрос разминки: слова знакомые, темп быстрый */
const WARMUP_SECONDS = 20;

export function LessonPrepPage({ courseId }: { courseId: string }) {
  const { courses } = useCourses();
  const course = courses?.find((c) => c.id === courseId);
  const load = useLoad(() => loadPrepPage(courseId), [courseId]);
  const [starting, setStarting] = useState(false);

  if (load.error && !load.data) return <ErrorPage error={load.error} onRetry={load.reload} />;
  if (!load.data) return <LoadingPage />;
  const { hardCards, readiness, lessonLabel } = load.data;
  const warmup = warmupCards(hardCards);

  const startWarmup = async () => {
    setStarting(true);
    try {
      const res = await QuickData.create({
        courseId,
        cardIds: warmup.map((c) => c.cardId),
        purpose: 'warmup',
        questionCount: warmup.length,
        timePerQuestion: WARMUP_SECONDS,
        exitControl: false,
      });
      rememberQuick(res.sessionId, { code: res.code, questionCount: res.questionCount });
      navigate(`/tests/${res.sessionId}`);
    } catch (e) {
      toast.error(
        e instanceof WebApiError && e.serverError
          ? describeTestError(e.serverError, describeApiError(e))
          : `Не удалось запустить. ${describeApiError(e)}`
      );
      setStarting(false);
    }
  };

  return (
    <View>
      <PageHeader
        title="Подготовка к уроку"
        subtitle={[course?.title, lessonLabel].filter(Boolean).join(' · ') || null}
        back={{ label: course?.title ?? 'Курс', path: `/courses/${courseId}` }}
      />

      <View style={styles.columns}>
        <View style={styles.main}>
          {warmup.length > 0 ? (
            <Card>
              <View style={styles.warmHead}>
                <IconSquare icon={Zap} color={teachAccents.nav.tests} size={40} />
                <View style={{ flex: 1 }}>
                  <Text variant="h3">Разминка уже собрана</Text>
                  <Text variant="bodySmall" color="secondary">
                    {warmupCaption(warmup.length)}
                  </Text>
                </View>
                <Button
                  title="Запустить живой тест"
                  icon={Play}
                  loading={starting}
                  onPress={startWarmup}
                />
              </View>
              <Text variant="bodySmall" color="secondary" style={styles.warmWords}>
                {warmup.map((c) => c.front).join(' · ')}
              </Text>
              <Text variant="caption" color="tertiary">
                Разминка не идёт в оценки — в истории тестов она с пометкой.
              </Text>
            </Card>
          ) : null}

          <View style={styles.section}>
            <SectionLabel>Трудные слова группы за 2 недели</SectionLabel>
            <HardList cards={hardCards} />
          </View>
        </View>

        <View style={styles.side}>
          <Readiness courseId={courseId} readiness={readiness} />
        </View>
      </View>
    </View>
  );
}

function HardList({ cards }: { cards: HardCard[] | null }) {
  const colors = useThemeColors();
  if (!cards) {
    return (
      <Card>
        <Text variant="bodySmall" color="secondary">
          Не загрузилось. Обновите страницу.
        </Text>
      </Card>
    );
  }
  if (cards.length === 0) {
    return (
      <Card>
        <Text variant="bodySmall" color="secondary">
          Трудных слов пока нет: группа мало повторяла или почти не ошибалась.
        </Text>
      </Card>
    );
  }
  return (
    <Card padding="none">
      {cards.map((c, i) => (
        <View
          key={c.cardId}
          style={[
            styles.hardRow,
            i > 0 && { borderTopWidth: 1, borderTopColor: colors.borderLight },
          ]}
        >
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text variant="body" numberOfLines={1}>
              {c.front} <Text color="secondary">— {c.back}</Text>
            </Text>
            <Text variant="bodySmall" color="secondary" numberOfLines={1}>
              {hardCardCaption(c)}
            </Text>
          </View>
          <Text
            variant="label"
            style={{ color: isHighError(c) ? colors.errorText : colors.warningText }}
          >
            {errorPercent(c)}% ошибок
          </Text>
        </View>
      ))}
    </Card>
  );
}

function Readiness({ courseId, readiness }: { courseId: string; readiness: PrepReadiness | null }) {
  const colors = useThemeColors();
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  if (!readiness) {
    return (
      <Card>
        <Text variant="h3">Готовность группы</Text>
        <Text variant="bodySmall" color="secondary" style={{ marginTop: spacing.xs }}>
          Появится, когда в курсе будет задание или открытый набор.
        </Text>
      </Card>
    );
  }
  const r = readiness;
  const ids = r.notOpenedStudents.map((s) => s.id);

  const remind = async () => {
    setBusy(true);
    try {
      if (r.homeworkId) {
        const res = await HomeworkData.remind(r.homeworkId, ids);
        toast.success(remindResultText(res.reminded, res.skipped));
      } else {
        const res = await SetData.remind(courseId, ids);
        toast.success(remindResultText(res.sent, res.skipped));
      }
      setDone(true);
    } catch (e) {
      toast.error(`Не отправилось. ${describeApiError(e)}`);
    } finally {
      setBusy(false);
    }
  };

  const pct = (n: number): `${number}%` => (r.total > 0 ? `${(n / r.total) * 100}%` : '0%');
  return (
    <Card style={{ gap: spacing.s }}>
      <View>
        <Text variant="h3">Готовность группы</Text>
        <Text variant="bodySmall" color="secondary">
          {r.source === 'homework' ? 'Задание' : 'Набор'} «{r.title}» · {r.words}{' '}
          {pluralize(r.words, 'слово', 'слова', 'слов')}
        </Text>
      </View>
      <Text variant="h1">
        {r.ready}
        <Text variant="h3" color="secondary">
          {' '}
          / {r.total}
        </Text>
      </Text>
      <Text variant="bodySmall" color="secondary">
        {r.readyCaption}
      </Text>
      <View style={[styles.stack, { backgroundColor: colors.surfaceMuted }]}>
        <View style={{ width: pct(r.ready), backgroundColor: colors.success }} />
        <View style={{ width: pct(r.started), backgroundColor: colors.primary }} />
      </View>
      <View style={styles.legend}>
        <Text variant="caption" color="secondary">
          готовы {r.ready}
        </Text>
        <Text variant="caption" color="secondary">
          в процессе {r.started}
        </Text>
        <Text variant="caption" color="secondary">
          {r.notOpenedCaption.toLowerCase()} {r.notOpened}
        </Text>
      </View>
      {r.notOpenedStudents.length > 0 ? (
        <View style={[styles.notOpened, { borderTopColor: colors.borderLight }]}>
          <Text variant="label">{r.notOpenedCaption}</Text>
          <Text variant="bodySmall" color="secondary">
            {r.notOpenedStudents.map((s) => s.name).join(', ')}
          </Text>
          <Button
            variant="secondary"
            size="s"
            icon={Bell}
            title={done ? 'Напомнили' : remindLabel(r.notOpenedStudents.length)}
            disabled={done}
            loading={busy}
            onPress={remind}
          />
        </View>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  columns: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.l, alignItems: 'flex-start' },
  main: { flexGrow: 2, flexBasis: 480, gap: spacing.l },
  side: { flexGrow: 1, flexBasis: 300, maxWidth: 420 },
  section: { gap: spacing.s },
  warmHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.s },
  warmWords: { marginTop: spacing.s, marginBottom: spacing.xxs },
  hardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.s,
    paddingHorizontal: spacing.m,
    paddingVertical: spacing.s,
  },
  stack: { flexDirection: 'row', height: 8, borderRadius: borderRadius.s, overflow: 'hidden' },
  legend: { flexDirection: 'row', justifyContent: 'space-between' },
  notOpened: {
    borderTopWidth: 1,
    paddingTop: spacing.s,
    gap: spacing.xs,
    alignItems: 'flex-start',
  },
});
