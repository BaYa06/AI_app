/**
 * Результат теста с пропусками (plan/new/test_builder.md, Tests 19; макет 3, 4).
 *
 * По настройке учителя: балл и разбор / только балл / «Итоги после срока». Разбор — предложения
 * как в тесте: верный ответ зелёным; неверный — ответ ученика зачёркнут, рядом верный;
 * опечатка — полбалла, жёлтым; пусто — прочерк и верный ответ. «Только ошибки» — фильтр.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { BackHandler, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CalendarClock, Gem, ShieldAlert, X } from 'lucide-react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useThemeColors } from '@/store';
import { useHomeworkStore } from '@/store/homeworkStore';
import { Text } from '@/components/common';
import { Button, Chip, ErrorState, ScreenHeader, SkeletonCard, toast } from '@/components/ui';
import { alpha, borderRadius, spacing } from '@/constants';
import { NeonService } from '@/services/NeonService';
import { writeCache } from '@/services/localCache';
import { formatDue } from '@/services/homework';
import {
  isReviewGap,
  isReviewOrder,
  orderReviewLabel,
  orderVerdictText,
  mistakesOnly,
  pointsText,
  reviewCounts,
  type ReviewGap,
  type ReviewItem,
  type ReviewOrderItem,
  type WorksheetResult,
} from '@/services/worksheet';
import type { RootStackParamList } from '@/types/navigation';
import { ReviewAudioScript } from './worksheet/ReviewAudioScript';
import { QuestionImage } from './worksheet/QuestionImage';
import { CaptureCover } from './worksheet/CaptureCover';
import { useScreenGuard } from '@/hooks/useScreenGuard';

type Props = NativeStackScreenProps<RootStackParamList, 'WorksheetResult'>;

export function WorksheetResultScreen({ navigation, route }: Props) {
  const { homeworkId, justSubmitted, afterTest } = route.params;
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const [result, setResult] = useState<WorksheetResult | null>(null);
  const [failed, setFailed] = useState(false);
  const [onlyMistakes, setOnlyMistakes] = useState(false);
  const [retaking, setRetaking] = useState(false);
  // Tests 86–88: разбор с ответами тоже не снять скриншотом и записью; скриншот — учителю
  const { captured } = useScreenGuard(true, () => {
    NeonService.reportWorksheetCapture(homeworkId).catch(() => undefined);
  });

  const load = useCallback(async () => {
    setFailed(false);
    const res = await NeonService.loadWorksheetResult(homeworkId);
    if (res.ok) setResult(res.result);
    else setFailed(true);
  }, [homeworkId]);

  useEffect(() => {
    load().catch(() => setFailed(true));
  }, [load]);

  const done = useCallback(() => {
    useHomeworkStore
      .getState()
      .load()
      .catch(() => undefined);
    // Сразу после сдачи — на главную: карточка задания с «Посмотреть результат» уже не нужна
    if (afterTest) navigation.navigate('Main', { screen: 'Home' });
    else navigation.goBack();
  }, [afterTest, navigation]);

  // После сдачи свайп назад вернул бы к карточке задания, а кнопка «Назад» Android — тоже
  useEffect(() => {
    if (!afterTest) return;
    navigation.setOptions({ gestureEnabled: false });
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      done();
      return true;
    });
    return () => sub.remove();
  }, [afterTest, navigation, done]);

  const retake = async () => {
    setRetaking(true);
    try {
      const res = await NeonService.retakeWorksheet(homeworkId);
      if (!res.ok) {
        toast.error(
          res.reason === 'closed'
            ? 'Тест уже закончился — пройти ещё раз нельзя'
            : 'Не получилось — проверь интернет'
        );
        return;
      }
      // Ответы прошлой попытки в телефоне новой не нужны
      writeCache(`worksheet_answers:${homeworkId}`, {});
      navigation.replace('Worksheet', { homeworkId });
    } finally {
      setRetaking(false);
    }
  };

  const exercises = useMemo(() => {
    const all = result?.review?.exercises ?? [];
    return onlyMistakes ? mistakesOnly(all) : all;
  }, [result, onlyMistakes]);
  const counts = useMemo(() => reviewCounts(result?.review?.exercises ?? []), [result]);
  const mistakes = counts.wrong + counts.half + counts.none;

  const header = (
    <ScreenHeader
      onBack={done}
      center={
        <Text variant="h3" numberOfLines={1}>
          {result?.title ?? 'Результат'}
        </Text>
      }
    />
  );

  if (failed && !result) {
    return (
      <View style={[st.screen, { backgroundColor: colors.background }]}>
        {header}
        <ErrorState
          title="Не получилось загрузить результат"
          description="Проверь интернет и попробуй ещё раз."
          onRetry={() => {
            load().catch(() => setFailed(true));
          }}
        />
      </View>
    );
  }
  if (!result) {
    return (
      <View style={[st.screen, { backgroundColor: colors.background }]}>
        {header}
        <View style={st.pad}>
          <SkeletonCard />
          <SkeletonCard />
        </View>
      </View>
    );
  }

  const scoreColor =
    result.score === null
      ? colors.textPrimary
      : result.score >= 80
        ? colors.successText
        : result.score >= 50
          ? colors.warningText
          : colors.errorText;

  return (
    <View style={[st.screen, { backgroundColor: colors.background }]}>
      {header}
      <ScrollView contentContainerStyle={st.content}>
        <View style={[st.summary, { borderColor: colors.border, backgroundColor: colors.surface }]}>
          <Text variant="overline" color="secondary">
            {result.exitEnded ? 'Тест завершён' : justSubmitted ? 'Тест сдан' : 'Результат'}
          </Text>
          {result.exitEnded ? (
            <View style={[st.exitNote, { backgroundColor: alpha(colors.warning, 10) }]}>
              <ShieldAlert size={16} color={colors.warningText} />
              <Text variant="bodySmall" style={{ flex: 1 }}>
                Ты вышел из приложения во время теста. Засчитаны ответы, которые успели сохраниться,
                — результат ушёл учителю.
              </Text>
            </View>
          ) : null}
          {result.hidden ? (
            <View style={st.hidden}>
              <CalendarClock size={28} color={colors.primary} />
              <Text variant="bodyLarge" align="center">
                {result.showAt
                  ? `Итоги покажут после срока: ${formatDue(result.showAt)}`
                  : 'Итоги покажут после срока'}
              </Text>
            </View>
          ) : (
            <>
              <Text variant="display" style={{ color: scoreColor }}>
                {`${result.score ?? 0} %`}
              </Text>
              {result.points !== null && result.maxPoints !== null ? (
                <Text color="secondary">{`верно ${pointsText(result.points, result.maxPoints)}`}</Text>
              ) : null}
              {result.bestScore !== null &&
              result.score !== null &&
              result.bestScore > result.score ? (
                <Text variant="caption" color="secondary">
                  {`В оценку идёт лучший результат: ${result.bestScore} %`}
                </Text>
              ) : null}
            </>
          )}
          {justSubmitted && result.diamonds > 0 ? (
            <View style={[st.diamonds, { backgroundColor: alpha(colors.primary, 10) }]}>
              <Gem size={16} color={colors.primary} />
              <Text variant="label" style={{ color: colors.primary }}>
                {`+${result.diamonds} за сдачу в срок`}
              </Text>
            </View>
          ) : null}
          {result.late ? (
            <Text variant="caption" color="secondary">
              Сдан после срока — без алмазов.
            </Text>
          ) : null}
        </View>

        {result.review ? (
          <View style={st.section}>
            <View style={st.reviewHead}>
              <Text variant="h3">Разбор</Text>
              {mistakes > 0 ? (
                <Chip
                  label={`Только ошибки · ${mistakes}`}
                  selected={onlyMistakes}
                  onPress={() => setOnlyMistakes((v) => !v)}
                />
              ) : null}
            </View>
            <Text variant="bodySmall" color="secondary">
              Разбор показывается один раз — после выхода с этого экрана останется только балл.
            </Text>
            {mistakes === 0 ? <Text color="secondary">Ни одной ошибки — всё верно.</Text> : null}
            {exercises.map((ex, e) => (
              <View key={ex.id} style={st.exercise}>
                {ex.title ? <Text variant="label">{ex.title}</Text> : null}
                {ex.audioScript ? <ReviewAudioScript text={ex.audioScript} /> : null}
                {ex.text ? (
                  <ReviewAudioScript text={ex.text.body} reading={{ title: ex.text.title }} />
                ) : null}
                {ex.items.map((item) =>
                  !isReviewOrder(item) && item.image && ex.layout !== 'match' ? (
                    <View key={item.id} style={st.imageRow}>
                      <View style={st.reviewThumb}>
                        <QuestionImage
                          image={item.image}
                          number={null}
                          src={
                            result.mediaBaseUrl
                              ? `${result.mediaBaseUrl}/${item.image.key}`
                              : undefined
                          }
                          tile
                          homeworkId={homeworkId}
                        />
                      </View>
                      <View style={st.flex}>
                        {ex.mode === 'tf' && !item.context ? (
                          <ReviewTf item={item} />
                        ) : (
                          <ReviewSentence item={item} />
                        )}
                      </View>
                    </View>
                  ) : isReviewOrder(item) ? (
                    <ReviewOrder key={item.id} item={item} />
                  ) : ex.layout === 'match' ? (
                    <ReviewPair key={item.id} item={item} />
                  ) : ex.mode === 'tf' && !item.context ? (
                    <ReviewTf key={item.id} item={item} />
                  ) : (
                    <ReviewSentence key={item.id} item={item} />
                  )
                )}
                {e < exercises.length - 1 ? (
                  <View style={[st.divider, { backgroundColor: colors.border }]} />
                ) : null}
              </View>
            ))}
          </View>
        ) : result.reviewSeen ? (
          <Text color="secondary">
            Разбор показывали сразу после сдачи — второй раз он не открывается. Ошибки разберёте на
            уроке.
          </Text>
        ) : !result.hidden ? (
          <Text color="secondary">Учитель показывает только балл — разбор будет на уроке.</Text>
        ) : null}
      </ScrollView>

      <View
        style={[
          st.footer,
          {
            backgroundColor: colors.surface,
            borderTopColor: colors.border,
            paddingBottom: Math.max(insets.bottom, spacing.m),
          },
        ]}
      >
        {result.retake ? (
          <Button
            title="Пройти ещё раз"
            variant="secondary"
            loading={retaking}
            onPress={() => {
              retake().catch(() => undefined);
            }}
            fullWidth
          />
        ) : null}
        <Button title="Готово" onPress={done} fullWidth />
      </View>
      {captured ? <CaptureCover duringTest={false} /> : null}
    </View>
  );
}

/**
 * Предложение разбора: слова и пропуски в одну строку с переносом. Диалог (Tests 50): имя жирным,
 * перевод курсивом под репликой, строка без пропуска — бледнее (она не вопрос).
 */
function ReviewSentence({ item }: { item: ReviewItem }) {
  const line = (
    <View style={[st.line, item.context && st.contextLine]}>
      {item.speaker ? (
        <Text variant="bodyLarge" style={[st.word, st.speaker]}>
          {`${item.speaker}: `}
        </Text>
      ) : null}
      {item.parts.map((p, k) =>
        isReviewGap(p) ? (
          <ReviewPill key={p.gap} gap={p} />
        ) : (
          (p.match(/\S+\s*|\s+/g) ?? []).map((w, j) => (
            <Text key={`${k}-${j}`} variant="bodyLarge" style={st.word}>
              {w}
            </Text>
          ))
        )
      )}
      {item.hint ? (
        <Text variant="bodyLarge" color="secondary" style={st.word}>
          {` (${item.hint})`}
        </Text>
      ) : null}
    </View>
  );
  if (!item.translation) return line;
  return (
    <View>
      {line}
      <Text variant="bodySmall" color="secondary" style={st.translation}>
        {item.translation}
      </Text>
    </View>
  );
}

/**
 * Сборка в разборе (Tests 36, макет 9): перевод и оценка, слова ученика — на своём месте зелёным,
 * не на месте красным с пунктиром; «Правильно: …» и комментарий учителя, если не верно.
 */
function ReviewOrder({ item }: { item: ReviewOrderItem }) {
  const colors = useThemeColors();
  const tone =
    item.verdict === 'correct'
      ? { fg: colors.successText, bg: alpha(colors.success, 10) }
      : item.verdict === 'partial'
        ? { fg: colors.warningText, bg: alpha(colors.warning, 10) }
        : // Неверно и без ответа — одинаково красным: пустое не должно выглядеть как верное
          { fg: colors.errorText, bg: alpha(colors.error, 10) };
  return (
    <View style={st.order} accessible accessibilityLabel={orderReviewLabel(item)}>
      <View style={st.orderHead}>
        <Text variant="bodySmall" color="secondary" style={st.flex}>
          {item.prompt || (item.number ? `Предложение ${item.number}` : 'Предложение')}
        </Text>
        <View style={[st.badge, { backgroundColor: tone.bg }]}>
          <Text variant="caption" style={[st.pillText, { color: tone.fg }]}>
            {orderVerdictText(item)}
          </Text>
        </View>
      </View>
      {item.given.length ? (
        <View style={st.words}>
          {item.given.map((g, k) => (
            <View
              key={`${k}-${g.text}`}
              style={[
                st.chip,
                g.ok
                  ? { backgroundColor: alpha(colors.success, 10), borderColor: 'transparent' }
                  : {
                      backgroundColor: alpha(colors.error, 10),
                      borderColor: alpha(colors.error, 40),
                      borderStyle: 'dashed',
                    },
              ]}
            >
              <Text
                variant="bodyLarge"
                style={[st.pillText, { color: g.ok ? colors.successText : colors.errorText }]}
              >
                {g.text}
              </Text>
            </View>
          ))}
        </View>
      ) : (
        <View style={st.noAnswer}>
          <X size={18} color={colors.errorText} strokeWidth={2.5} />
          <Text variant="body" style={[st.pillText, { color: colors.errorText }]}>
            Не собрано
          </Text>
        </View>
      )}
      {item.verdict !== 'correct' ? (
        <Text variant="bodySmall" style={[st.pillText, { color: colors.successText }]}>
          {`Правильно: ${item.answer.join(' ')}`}
        </Text>
      ) : null}
      {item.comment && item.verdict !== 'correct' ? (
        <View style={[st.note, { backgroundColor: colors.surfaceMuted }]}>
          <Text variant="bodySmall">
            <Text variant="bodySmall" style={st.pillText}>
              {'Учитель: '}
            </Text>
            {item.comment}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

/** «Верно / неверно» в разборе (Tests 44): утверждение, «Твой ответ» и, если не верно, «Верно» */
function ReviewTf({ item }: { item: ReviewItem }) {
  const colors = useThemeColors();
  const gap = item.parts.find(isReviewGap);
  if (!gap) return null;
  const text = item.parts
    .filter((p): p is string => typeof p === 'string')
    .join('')
    .trim();
  const ok = gap.verdict === 'correct';
  const fg = ok ? colors.successText : colors.errorText;
  return (
    <View
      style={st.tf}
      accessible
      accessibilityLabel={`Утверждение ${gap.number}: ${text}. Твой ответ: ${gap.given ?? 'нет'}. ${
        ok ? 'Верно' : `Неверно. Правильно: ${gap.answer}`
      }`}
    >
      <Text variant="bodyLarge">{text}</Text>
      <View style={st.tfRow}>
        <View
          style={[
            st.badge,
            { backgroundColor: ok ? alpha(colors.success, 10) : alpha(colors.error, 10) },
          ]}
        >
          {gap.given ? (
            <Text variant="bodySmall" style={[st.pillText, { color: fg }]}>
              {`Твой ответ: ${gap.given}`}
            </Text>
          ) : (
            <View style={st.noAnswer}>
              <X size={14} color={colors.errorText} strokeWidth={2.5} />
              <Text variant="bodySmall" style={[st.pillText, { color: colors.errorText }]}>
                Нет ответа
              </Text>
            </View>
          )}
        </View>
        {ok ? null : (
          <View style={[st.badge, { backgroundColor: alpha(colors.success, 10) }]}>
            <Text variant="bodySmall" style={[st.pillText, { color: colors.successText }]}>
              {`Верно: ${gap.answer}`}
            </Text>
          </View>
        )}
      </View>
    </View>
  );
}

/** Пара сопоставления в разборе (Tests 56): слово слева, ответ справа — зелёным или красным */
function ReviewPair({ item }: { item: ReviewItem }) {
  const gap = item.parts.find(isReviewGap);
  const left = item.parts
    .filter((p): p is string => typeof p === 'string')
    .join('')
    .trim();
  return (
    <View style={st.pair}>
      <Text variant="bodyLarge" style={st.flex}>
        {left}
      </Text>
      {gap ? <ReviewPill gap={gap} /> : null}
    </View>
  );
}

function ReviewPill({ gap }: { gap: ReviewGap }) {
  const colors = useThemeColors();
  const tone =
    gap.verdict === 'correct'
      ? { fg: colors.successText, bg: alpha(colors.success, 10), label: 'верно' }
      : gap.verdict === 'half'
        ? { fg: colors.warningText, bg: alpha(colors.warning, 10), label: 'опечатка, полбалла' }
        : gap.verdict === 'wrong'
          ? { fg: colors.errorText, bg: alpha(colors.error, 10), label: 'неверно' }
          : // Без ответа — красным с крестиком, иначе пустой пропуск выглядит как верный
            { fg: colors.errorText, bg: alpha(colors.error, 10), label: 'без ответа' };
  const showAnswer = gap.verdict !== 'correct';
  return (
    <View
      accessibilityLabel={`Пропуск ${gap.number}: ${tone.label}. Твой ответ: ${gap.given ?? 'нет'}${
        showAnswer ? `. Верно: ${gap.answer}` : ''
      }`}
      style={[st.pill, { backgroundColor: tone.bg }]}
    >
      {gap.given ? (
        <Text
          variant="bodyLarge"
          style={[st.pillText, { color: tone.fg }, gap.verdict === 'wrong' ? st.struck : null]}
        >
          {gap.given}
        </Text>
      ) : (
        <X size={18} color={colors.errorText} strokeWidth={2.5} />
      )}
      {showAnswer ? (
        <Text variant="bodyLarge" style={[st.pillText, { color: colors.successText }]}>
          {gap.answer}
        </Text>
      ) : null}
    </View>
  );
}

const st = StyleSheet.create({
  imageRow: { flexDirection: 'row', gap: spacing.s, alignItems: 'flex-start' },
  reviewThumb: { width: 88 },
  noAnswer: { flexDirection: 'row', alignItems: 'center', gap: spacing.xxs },
  speaker: { fontWeight: '700' },
  pair: { flexDirection: 'row', alignItems: 'center', gap: spacing.s },
  contextLine: { opacity: 0.75 },
  translation: { fontStyle: 'italic' },
  tf: { gap: spacing.xs },
  tfRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  exitNote: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    padding: spacing.s,
    borderRadius: borderRadius.m,
    alignSelf: 'stretch',
  },
  screen: { flex: 1 },
  pad: { padding: spacing.m, gap: spacing.m },
  content: { padding: spacing.m, gap: spacing.l, paddingBottom: spacing.xl },
  summary: {
    alignItems: 'center',
    gap: spacing.xs,
    padding: spacing.l,
    borderRadius: borderRadius.xl,
    borderWidth: StyleSheet.hairlineWidth,
  },
  hidden: { alignItems: 'center', gap: spacing.s, paddingVertical: spacing.s },
  diamonds: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xxs,
    paddingHorizontal: spacing.s,
    paddingVertical: spacing.xxs,
    borderRadius: borderRadius.full,
    marginTop: spacing.xs,
  },
  section: { gap: spacing.m },
  reviewHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.s,
  },
  exercise: { gap: spacing.m },
  divider: { height: StyleSheet.hairlineWidth },
  flex: { flex: 1 },
  order: { gap: spacing.xs },
  orderHead: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.s },
  badge: {
    paddingHorizontal: spacing.xs,
    paddingVertical: 2,
    borderRadius: borderRadius.full,
  },
  words: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xxs + 2 },
  chip: {
    minHeight: 32,
    justifyContent: 'center',
    paddingHorizontal: spacing.xs + 2,
    borderRadius: borderRadius.s,
    borderWidth: 1.5,
  },
  note: { padding: spacing.xs + 2, borderRadius: borderRadius.m },
  line: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', rowGap: spacing.xs },
  word: { lineHeight: 32 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.xs,
    paddingVertical: 2,
    borderRadius: borderRadius.s,
    marginHorizontal: 2,
  },
  pillText: { fontWeight: '600' },
  struck: { textDecorationLine: 'line-through' },
  footer: {
    paddingHorizontal: spacing.m,
    paddingTop: spacing.s,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: spacing.xs,
  },
});
