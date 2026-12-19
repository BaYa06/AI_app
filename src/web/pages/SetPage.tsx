/**
 * Страница набора курса (plan/new/web_redesign.md, WebUI 9): «Кто учит» (прошли / учат / не начинали
 * → «Напомнить» им), трудные слова группы и все карточки таблицей с правкой в строке.
 * Адрес /courses/:courseId/sets/:setId; «назад» — в «Материалы» курса.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Bell, Eye, EyeOff } from 'lucide-react-native';
import { useThemeColors } from '@/store';
import { spacing } from '@/constants';
import { Text } from '@/components/common/Text';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { toast } from '@/components/ui/Toast';
import { pluralize } from '@/utils';
import { useLoad } from '../useLoad';
import { describeApiError } from '../api';
import { SetData } from '../data/setPage';
import { MaterialsData } from '../data/materials';
import { useCourses } from '../data/CoursesContext';
import { ErrorPage, LoadingPage } from '../ui/states';
import { Avatar, PageHeader, SectionLabel } from '../ui/kit';
import { CardsTable } from '../courses/CardsTable';
import {
  remindResultText,
  studentsLabel,
  summarizeStudents,
  type HardCard,
  type SetCard,
  type SetStudent,
} from '../courses/setLogic';

const wordsLabel = (n: number) => `${n} ${pluralize(n, 'слово', 'слова', 'слов')}`;

export function SetPage({ courseId, setId }: { courseId: string; setId: string }) {
  const { courses } = useCourses();
  const course = courses?.find((c) => c.id === courseId);
  const info = useLoad(() => SetData.info(setId), [setId]);
  const cardsLoad = useLoad(() => SetData.cards(setId), [setId]);
  const students = useLoad(() => SetData.students(courseId, setId), [courseId, setId]);
  const hard = useLoad(() => SetData.hard(courseId, setId), [courseId, setId]);

  const [cards, setCards] = useState<SetCard[] | null>(null);
  useEffect(() => {
    if (cardsLoad.data) setCards(cardsLoad.data);
  }, [cardsLoad.data]);
  const [hidden, setHidden] = useState<boolean | null>(null);
  const isHidden = hidden ?? info.data?.hidden ?? false;
  const highlight = useMemo(() => new Set((hard.data ?? []).map((h) => h.cardId)), [hard.data]);

  const error = info.error ?? cardsLoad.error;
  if (error && (!info.data || !cards)) {
    return (
      <ErrorPage
        error={error}
        onRetry={() => {
          info.reload();
          cardsLoad.reload();
        }}
      />
    );
  }
  if (!info.data || !cards) return <LoadingPage />;
  const set = info.data;

  const toggleHidden = async () => {
    const next = !isHidden;
    setHidden(next);
    try {
      await MaterialsData.setHidden(set.id, next);
      toast.success(next ? 'Набор скрыт от учеников' : 'Ученики снова видят набор');
    } catch (e) {
      setHidden(!next);
      toast.error(`Не получилось. ${describeApiError(e)}`);
    }
  };

  return (
    <View>
      <PageHeader
        title={set.title}
        subtitle={[wordsLabel(cards.length), isHidden ? 'ученики не видят' : 'ученики видят']
          .filter(Boolean)
          .join(' · ')}
        back={{ label: course?.title ?? 'Курс', path: `/courses/${courseId}` }}
        actions={
          <Button
            variant="secondary"
            icon={isHidden ? Eye : EyeOff}
            title={isHidden ? 'Показать ученикам' : 'Скрыть от учеников'}
            onPress={toggleHidden}
          />
        }
      />

      <View style={styles.top}>
        <View style={styles.topMain}>
          <WhoStudies
            courseId={courseId}
            students={students.data}
            failed={!!students.error && !students.data}
            hidden={isHidden}
          />
        </View>
        <View style={styles.topSide}>
          <HardWords cards={hard.data} failed={!!hard.error && !hard.data} />
        </View>
      </View>

      <View style={styles.section}>
        <SectionLabel>Слова</SectionLabel>
        <CardsTable set={set} cards={cards} onChange={setCards} highlight={highlight} />
        <Text variant="bodySmall" color="secondary" style={styles.hint}>
          Щёлкните по слову, чтобы исправить. Ученики увидят правку при следующем открытии набора.
        </Text>
      </View>
    </View>
  );
}

function WhoStudies({
  courseId,
  students,
  failed,
  hidden,
}: {
  courseId: string;
  students: SetStudent[] | null | undefined;
  failed: boolean;
  /** Скрытый набор ученики не видят — напоминать о нём нельзя */
  hidden: boolean;
}) {
  const colors = useThemeColors();
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const s = students ? summarizeStudents(students) : null;

  const remind = async () => {
    if (!s) return;
    setBusy(true);
    try {
      const r = await SetData.remind(
        courseId,
        s.notOpened.map((x) => x.id)
      );
      toast.success(remindResultText(r.sent, r.skipped));
      setDone(true);
    } catch (e) {
      toast.error(`Не отправилось. ${describeApiError(e)}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card style={styles.fill}>
      <Text variant="h3">Кто учит</Text>
      {failed ? (
        <Text variant="bodySmall" color="secondary">
          Не загрузилось. Обновите страницу.
        </Text>
      ) : !s ? (
        <Text variant="bodySmall" color="secondary">
          Загружаем…
        </Text>
      ) : s.total === 0 ? (
        <Text variant="bodySmall" color="secondary">
          В курсе пока нет учеников.
        </Text>
      ) : (
        <>
          <View style={styles.counts}>
            <Count value={s.completed} label="прошли" color={colors.successText} />
            <Count value={s.started} label="учат" color={colors.textPrimary} />
            <Count
              value={s.notOpened.length}
              label="не начинали"
              color={s.notOpened.length > 0 ? colors.warningText : colors.textPrimary}
            />
          </View>
          {hidden ? (
            <Text variant="bodySmall" color="secondary">
              Набор скрыт — ученики его не видят. Покажите его, чтобы напомнить.
            </Text>
          ) : s.notOpened.length > 0 ? (
            <View style={[styles.remind, { borderTopColor: colors.borderLight }]}>
              <View style={styles.faces}>
                {s.notOpened.slice(0, 6).map((st) => (
                  <Avatar key={st.id} name={st.name} avatarKey={st.avatarKey} size={28} />
                ))}
                <Text variant="bodySmall" color="secondary" numberOfLines={1} style={{ flex: 1 }}>
                  {s.notOpened
                    .slice(0, 3)
                    .map((st) => st.name.split(' ')[0])
                    .join(', ')}
                  {s.notOpened.length > 3 ? ` и ещё ${s.notOpened.length - 3}` : ''}
                </Text>
              </View>
              <Button
                size="s"
                variant="secondary"
                icon={Bell}
                title={done ? 'Напомнили' : `Напомнить ${studentsLabel(s.notOpened.length)}`}
                disabled={done}
                loading={busy}
                onPress={remind}
              />
            </View>
          ) : (
            <Text variant="bodySmall" color="secondary">
              Все ученики открыли набор.
            </Text>
          )}
        </>
      )}
    </Card>
  );
}

function Count({ value, label, color }: { value: number; label: string; color: string }) {
  return (
    <View style={styles.count}>
      <Text variant="h1" style={{ color }}>
        {String(value)}
      </Text>
      <Text variant="bodySmall" color="secondary">
        {label}
      </Text>
    </View>
  );
}

function HardWords({ cards, failed }: { cards: HardCard[] | null | undefined; failed: boolean }) {
  const colors = useThemeColors();
  return (
    <Card style={styles.fill}>
      <Text variant="h3">Трудные слова</Text>
      {failed ? (
        <Text variant="bodySmall" color="secondary">
          Не загрузилось.
        </Text>
      ) : !cards ? (
        <Text variant="bodySmall" color="secondary">
          Загружаем…
        </Text>
      ) : cards.length === 0 ? (
        <Text variant="bodySmall" color="secondary">
          Пока нечего показать: ученики ещё мало повторяли этот набор.
        </Text>
      ) : (
        <View>
          {cards.map((c, i) => (
            <View
              key={c.cardId}
              style={[
                styles.hardRow,
                i > 0 && { borderTopWidth: 1, borderTopColor: colors.borderLight },
              ]}
            >
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text variant="body" numberOfLines={1} style={{ color: colors.warningText }}>
                  {c.front}
                </Text>
                <Text variant="bodySmall" color="secondary" numberOfLines={1}>
                  {c.back}
                </Text>
              </View>
              <Text variant="bodySmall" color="secondary">
                {c.attempts} {pluralize(c.attempts, 'повтор', 'повтора', 'повторов')}
              </Text>
            </View>
          ))}
        </View>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.m, marginBottom: spacing.xl },
  topMain: { flexGrow: 3, flexBasis: 420 },
  topSide: { flexGrow: 2, flexBasis: 300 },
  fill: { flex: 1, gap: spacing.s },
  counts: { flexDirection: 'row', gap: spacing.xl },
  count: { gap: spacing.xxs },
  remind: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.s,
    borderTopWidth: 1,
    paddingTop: spacing.s,
    marginTop: spacing.xs,
  },
  faces: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.xxs, minWidth: 0 },
  hardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.s,
    paddingVertical: spacing.xs,
  },
  section: { gap: spacing.s },
  hint: { marginTop: spacing.xxs },
});
