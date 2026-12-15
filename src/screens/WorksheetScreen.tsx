/**
 * Тест с пропусками у ученика (plan/new/test_builder.md, Tests 17; макет 1, 2, 2b).
 *
 * Сверху — название, таймер (красный ≤ 3 мин, как в экзамене) и «Заполнено N из M». Дальше
 * упражнения: предложения с полями прямо в тексте; «выбрать ▾» открывает шторку A–D. Пока
 * поле в фокусе, над клавиатурой — ä ö ü ß (только немецкий) и «Далее» к следующему пустому.
 *
 * Ответы сохраняются в телефоне сразу (без сети не теряются), на сервер — раз в 5 с и при уходе
 * из приложения. Время считает сервер: здесь только показ.
 *
 * Сдача (Tests 18): «Сдать тест» → окно «Осталось N пустых» → worksheet-submit. Время вышло —
 * телефон сдаёт сам; телефон молчит — сервер сдаёт сохранённое при следующем запросе. Контроль
 * выхода — useWorksheetPresence. «Пройти ещё раз» — если учитель разрешил и тест ещё идёт.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AppState,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useKeepAwake } from '@sayem314/react-native-keep-awake';
import { CheckCircle2, X } from 'lucide-react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useThemeColors } from '@/store';
import { useHomeworkStore } from '@/store/homeworkStore';
import { useDiamondStore } from '@/store/diamondStore';
import { Text } from '@/components/common';
import {
  Button,
  ErrorState,
  ProgressBar,
  ScreenHeader,
  Sheet,
  SkeletonCard,
  confirmDialog,
  toast,
} from '@/components/ui';
import { alpha, borderRadius, spacing } from '@/constants';
import { NeonService } from '@/services/NeonService';
import { readCache, writeCache } from '@/services/localCache';
import {
  compactAnswers,
  filledCount,
  insertAt,
  listViewGaps,
  mergeAnswers,
  nextEmptyGap,
  secondsLeft,
  submitConfirm,
  type ViewGap,
  type WorksheetAnswers,
  type WorksheetSession,
  type WorksheetSubmitResult,
} from '@/services/worksheet';
import type { RootStackParamList } from '@/types/navigation';
import { log } from '@/utils/logger';
import { ExamTimer } from './exam/ExamTimer';
import { WorksheetSentence } from './worksheet/WorksheetSentence';
import { useWorksheetPresence } from './worksheet/useWorksheetPresence';

type Props = NativeStackScreenProps<RootStackParamList, 'Worksheet'>;
type Phase = 'loading' | 'error' | 'closed' | 'test' | 'submitted';
type ChoiceGap = Extract<ViewGap, { kind: 'choice' }>;

const SAVE_EVERY_MS = 5000;
const UMLAUTS = ['ä', 'ö', 'ü', 'ß'];
const LETTERS = ['A', 'B', 'C', 'D'];
const cacheKey = (homeworkId: string) => `worksheet_answers:${homeworkId}`;
/** Сдал сервер (время вышло / учитель закончил урок) или тест открыт уже сданным */
const timeUpText = (mode: 'homework' | 'live') =>
  mode === 'live' ? 'Тест закончился — ответы сданы' : 'Тест сдан';

export function WorksheetScreen({ navigation, route }: Props) {
  const { homeworkId } = route.params;
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  useKeepAwake();

  const [phase, setPhase] = useState<Phase>('loading');
  const [session, setSession] = useState<WorksheetSession | null>(null);
  const [answers, setAnswers] = useState<WorksheetAnswers>({});
  const [focused, setFocused] = useState<string | null>(null);
  const [choosing, setChoosing] = useState<ChoiceGap | null>(null);
  const [now, setNow] = useState(Date.now());
  const [result, setResult] = useState<WorksheetSubmitResult | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [retaking, setRetaking] = useState(false);

  const offsetRef = useRef(0); // серверное время − локальное
  const answersRef = useRef<WorksheetAnswers>({});
  const dirtyRef = useRef(false);
  const savingRef = useRef(false);
  const submittingRef = useRef(false);
  const inputs = useRef(new Map<string, TextInput>());
  const selections = useRef(new Map<string, { start: number; end: number }>());
  const scrollRef = useRef<ScrollView>(null);

  // ─── Начать / вернуться ───
  const load = useCallback(async () => {
    const res = await NeonService.startWorksheet(homeworkId);
    if (!res.ok) {
      setPhase(res.reason === 'closed' ? 'closed' : 'error');
      return;
    }
    const s = res.session;
    offsetRef.current = Date.parse(s.serverNow) - Date.now();
    setSession(s);
    if (!s.test.view || s.attempt.submittedAt) {
      setPhase('submitted');
      return;
    }
    const local = readCache<WorksheetAnswers>(cacheKey(homeworkId));
    const merged = mergeAnswers(s.attempt.answers, local);
    answersRef.current = merged;
    setAnswers(merged);
    // Локальные ответы новее серверных — досылаем
    dirtyRef.current = JSON.stringify(compactAnswers(merged)) !== JSON.stringify(s.attempt.answers);
    setPhase('test');
  }, [homeworkId]);

  useEffect(() => {
    load().catch((e) => {
      log.warn('Worksheet', 'start failed', e);
      setPhase('error');
    });
  }, [load]);

  // ─── Сохранение: в телефоне сразу, на сервер раз в 5 с и при уходе ───
  const save = useCallback(async () => {
    if (!dirtyRef.current || savingRef.current) return;
    savingRef.current = true;
    dirtyRef.current = false;
    const sent = answersRef.current;
    try {
      const res = await NeonService.saveWorksheet(homeworkId, compactAnswers(sent));
      if (!res) {
        dirtyRef.current = true; // не дошло — в следующий раз
      } else if (res.submitted) {
        // Время вышло или учитель закончил урок — сервер сдал то, что было сохранено
        setPhase('submitted');
      }
    } finally {
      savingRef.current = false;
    }
  }, [homeworkId]);

  useEffect(() => {
    if (phase !== 'test') return undefined;
    const timer = setInterval(() => {
      save().catch(() => undefined);
    }, SAVE_EVERY_MS);
    const sub = AppState.addEventListener('change', (st) => {
      if (st !== 'active') save().catch(() => undefined);
    });
    return () => {
      clearInterval(timer);
      sub.remove();
      save().catch(() => undefined);
    };
  }, [phase, save]);

  const setAnswer = useCallback(
    (gapId: string, value: string | number | null) => {
      const next = { ...answersRef.current };
      if (value === null || value === '') delete next[gapId];
      else next[gapId] = value;
      answersRef.current = next;
      dirtyRef.current = true;
      setAnswers(next);
      writeCache(cacheKey(homeworkId), next);
    },
    [homeworkId]
  );

  // ─── Таймер ───
  useEffect(() => {
    if (phase !== 'test') return undefined;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [phase]);
  const deadline = session?.attempt.deadlineAt ?? null;
  const remaining = secondsLeft(deadline, now, offsetRef.current);
  const timeUp = phase === 'test' && remaining === 0;
  useEffect(() => {
    if (!timeUp) return;
    // Время вышло: телефон сдаёт сам. Не дошло — сервер сдаст сохранённое при следующем запросе
    submit(true).catch(() => setPhase('submitted'));
    // submit меняется с каждым ответом, а срабатывать нужно один раз — на конец времени
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timeUp]);

  // ─── Сдача (Tests 18) ───
  const afterSubmit = () => {
    useHomeworkStore
      .getState()
      .load()
      .catch(() => undefined);
    // Алмазы за сдачу в срок начислил сервер — подтягиваем баланс
    useDiamondStore
      .getState()
      .loadRewards()
      .catch(() => undefined);
  };

  async function submit(auto = false) {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    try {
      const res = await NeonService.submitWorksheet(homeworkId, compactAnswers(answersRef.current));
      if (!res) {
        if (auto) {
          setPhase('submitted'); // сервер сдаст сохранённое сам
        } else {
          toast.error('Не получилось сдать — проверь интернет. Ответы сохранены.');
        }
        return;
      }
      dirtyRef.current = false;
      writeCache(cacheKey(homeworkId), {});
      setResult(res);
      setPhase('submitted');
      afterSubmit();
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  const askSubmit = async () => {
    inputs.current.get(focused ?? '')?.blur();
    const { title, message } = submitConfirm(gaps.length - filled);
    const ok = await confirmDialog({
      title,
      message,
      confirmText: 'Сдать',
      cancelText: 'Вернуться',
    });
    if (ok) await submit();
  };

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
      writeCache(cacheKey(homeworkId), {});
      answersRef.current = {};
      dirtyRef.current = false;
      offsetRef.current = Date.parse(res.session.serverNow) - Date.now();
      setAnswers({});
      setResult(null);
      setSession(res.session);
      setPhase('test');
    } finally {
      setRetaking(false);
    }
  };

  // Контроль выхода: учитель видит «вне приложения» и сколько раз выходил
  useWorksheetPresence(homeworkId, phase === 'test' && !!session?.test.exitControl);

  // ─── Пропуски ───
  const view = session?.test.view ?? null;
  const gaps = useMemo(() => (view ? listViewGaps(view) : []), [view]);
  const numbers = useMemo(() => Object.fromEntries(gaps.map((g) => [g.gap.gap, g.number])), [gaps]);
  const filled = view ? filledCount(view, answers) : 0;
  const german = session?.test.lang === 'de';

  const registerInput = useCallback((gapId: string, ref: TextInput | null) => {
    if (ref) inputs.current.set(gapId, ref);
    else inputs.current.delete(gapId);
  }, []);
  const onSelection = useCallback((gapId: string, sel: { start: number; end: number }) => {
    selections.current.set(gapId, sel);
  }, []);
  const onChange = useCallback(
    (gapId: string, text: string) => setAnswer(gapId, text),
    [setAnswer]
  );
  const onBlur = useCallback((gapId: string) => setFocused((f) => (f === gapId ? null : f)), []);

  /** «Далее»: следующий пустой пропуск; «выбор» — сразу шторка */
  const goNext = useCallback(
    (from: string | null) => {
      if (!view) return;
      const next = nextEmptyGap(view, answersRef.current, from);
      if (!next) {
        inputs.current.get(from ?? '')?.blur();
        setFocused(null);
        return;
      }
      if (next.gap.kind === 'write') {
        inputs.current.get(next.gap.gap)?.focus();
      } else {
        inputs.current.get(from ?? '')?.blur();
        setFocused(null);
        setChoosing(next.gap);
      }
    },
    [view]
  );

  const typeChar = (ch: string) => {
    if (!focused) return;
    const cur = answersRef.current[focused];
    const { text, cursor } = insertAt(
      typeof cur === 'string' ? cur : '',
      selections.current.get(focused) ?? null,
      ch
    );
    selections.current.set(focused, { start: cursor, end: cursor });
    setAnswer(focused, text);
  };

  const leave = async () => {
    if (phase === 'test') {
      const ok = await confirmDialog({
        title: 'Выйти из теста?',
        message:
          deadline !== null
            ? 'Ответы сохранены. Время идёт и без тебя — вернись до конца, чтобы дописать.'
            : 'Ответы сохранены — можно вернуться и дописать.',
        confirmText: 'Выйти',
        cancelText: 'Остаться',
      });
      if (!ok) return;
      dirtyRef.current = true;
      await save().catch(() => undefined);
    }
    useHomeworkStore
      .getState()
      .load()
      .catch(() => undefined);
    navigation.goBack();
  };

  // ─── Экраны состояний ───
  const header = (
    <ScreenHeader
      onBack={() => {
        leave().catch(() => undefined);
      }}
      backIcon={X}
      backLabel="Выйти из теста"
      center={
        <View style={st.headCenter}>
          <Text variant="h3" numberOfLines={1}>
            {session?.test.title ?? 'Тест'}
          </Text>
        </View>
      }
      right={phase === 'test' ? <ExamTimer remainingSec={remaining} /> : undefined}
    />
  );

  if (phase === 'loading') {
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
  if (phase === 'error' || phase === 'closed') {
    return (
      <View style={[st.screen, { backgroundColor: colors.background }]}>
        {header}
        {phase === 'closed' ? (
          <View style={st.center}>
            <Text variant="h3" align="center">
              Тест уже закончился
            </Text>
            <Text color="secondary" align="center">
              Урок прошёл или учитель закрыл тест — начать его уже нельзя.
            </Text>
            <Button title="Понятно" onPress={() => navigation.goBack()} />
          </View>
        ) : (
          <ErrorState
            title="Не получилось открыть тест"
            description="Проверь интернет и попробуй ещё раз."
            onRetry={() => {
              setPhase('loading');
              load().catch(() => setPhase('error'));
            }}
          />
        )}
      </View>
    );
  }
  if (phase === 'submitted' || !view) {
    return (
      <View style={[st.screen, { backgroundColor: colors.background }]}>
        {header}
        <View style={st.center}>
          <CheckCircle2 size={48} color={colors.success} />
          <Text variant="h3" align="center">
            {result && !result.already ? 'Тест сдан' : timeUpText(session?.test.mode ?? 'homework')}
          </Text>
          {result?.score != null ? (
            <Text variant="display" align="center">
              {`${result.score} %`}
            </Text>
          ) : null}
          <Text color="secondary" align="center">
            {result?.reveal === 'none' || result?.score == null
              ? 'Ответы у учителя. Итоги покажут после срока.'
              : 'Ответы у учителя.'}
          </Text>
          {result && result.diamonds > 0 ? (
            <Text variant="label" align="center" style={{ color: colors.primary }}>
              {`+${result.diamonds} алмазов за сдачу в срок`}
            </Text>
          ) : null}
          {result?.retake ? (
            <Button
              title="Пройти ещё раз"
              variant="secondary"
              loading={retaking}
              onPress={() => {
                retake().catch(() => undefined);
              }}
            />
          ) : null}
          <Button
            title="Готово"
            onPress={() => {
              useHomeworkStore
                .getState()
                .load()
                .catch(() => undefined);
              navigation.goBack();
            }}
          />
        </View>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      style={[st.screen, { backgroundColor: colors.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      {header}
      <View style={[st.progress, { borderBottomColor: colors.border }]}>
        <Text variant="caption" color="secondary">
          {`Заполнено ${filled} из ${gaps.length}`}
        </Text>
        <ProgressBar progress={gaps.length ? (100 * filled) / gaps.length : 0} />
      </View>

      <ScrollView
        ref={scrollRef}
        contentContainerStyle={st.content}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="none"
      >
        {view.exercises.map((ex, e) => (
          <View key={ex.id} style={st.exercise}>
            {ex.title || view.exercises.length > 1 ? (
              <Text variant="h3">
                {view.exercises.length > 1 ? `${e + 1}. ${ex.title}`.trim() : ex.title}
              </Text>
            ) : null}
            {ex.instruction ? (
              <Text variant="bodySmall" color="secondary">
                {ex.instruction}
              </Text>
            ) : null}
            {ex.items.map((item, i) => (
              <View key={item.id} style={st.item}>
                <Text variant="bodyLarge" color="secondary" style={st.itemNum}>
                  {`${i + 1}.`}
                </Text>
                <View style={st.flex}>
                  <WorksheetSentence
                    item={item}
                    numbers={numbers}
                    answers={answers}
                    focused={focused}
                    onChange={onChange}
                    onFocus={setFocused}
                    onBlur={onBlur}
                    onSubmit={goNext}
                    onSelection={onSelection}
                    onChoose={setChoosing}
                    registerInput={registerInput}
                  />
                </View>
              </View>
            ))}
          </View>
        ))}
      </ScrollView>

      {focused ? (
        <View style={[st.keys, { backgroundColor: colors.surface, borderTopColor: colors.border }]}>
          {german
            ? UMLAUTS.map((ch) => (
                <Pressable
                  key={ch}
                  accessibilityRole="button"
                  accessibilityLabel={`Вставить ${ch}`}
                  onPress={() => typeChar(ch)}
                  style={({ pressed }) => [
                    st.key,
                    { backgroundColor: pressed ? alpha(colors.primary, 20) : colors.surfaceMuted },
                  ]}
                >
                  <Text variant="h3">{ch}</Text>
                </Pressable>
              ))
            : null}
          <View style={st.flex} />
          <Button title="Далее" size="s" onPress={() => goNext(focused)} />
        </View>
      ) : null}

      {!focused ? (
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
          <Button
            title="Сдать тест"
            loading={submitting}
            onPress={() => {
              askSubmit().catch(() => undefined);
            }}
            fullWidth
          />
        </View>
      ) : null}

      <Sheet
        visible={!!choosing}
        onClose={() => setChoosing(null)}
        title={choosing ? `Пропуск ${numbers[choosing.gap]}` : ''}
      >
        <View style={st.options}>
          {choosing?.options.map((o, k) => {
            const picked = answers[choosing.gap] === o.i;
            return (
              <Pressable
                key={o.i}
                accessibilityRole="button"
                accessibilityState={{ selected: picked }}
                onPress={() => {
                  setAnswer(choosing.gap, o.i);
                  setChoosing(null);
                }}
                style={({ pressed }) => [
                  st.option,
                  {
                    borderColor: picked ? colors.primary : colors.border,
                    backgroundColor: picked ? alpha(colors.primary, 10) : colors.surface,
                  },
                  pressed && { opacity: 0.85 },
                ]}
              >
                <View
                  style={[
                    st.letter,
                    { backgroundColor: picked ? colors.primary : colors.surfaceMuted },
                  ]}
                >
                  <Text
                    variant="label"
                    style={{ color: picked ? colors.onPrimary : colors.textPrimary }}
                  >
                    {LETTERS[k]}
                  </Text>
                </View>
                <Text variant="bodyLarge" style={st.flex}>
                  {o.text}
                </Text>
              </Pressable>
            );
          })}
          {choosing && answers[choosing.gap] !== undefined ? (
            <Button
              title="Убрать ответ"
              variant="quiet"
              onPress={() => {
                setAnswer(choosing.gap, null);
                setChoosing(null);
              }}
            />
          ) : null}
        </View>
      </Sheet>
    </KeyboardAvoidingView>
  );
}

const st = StyleSheet.create({
  screen: { flex: 1 },
  flex: { flex: 1 },
  pad: { padding: spacing.m, gap: spacing.m },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.l,
    gap: spacing.m,
  },
  headCenter: { alignItems: 'center' },
  progress: {
    paddingHorizontal: spacing.m,
    paddingBottom: spacing.s,
    gap: spacing.xxs,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  content: { padding: spacing.m, gap: spacing.xl },
  exercise: { gap: spacing.m },
  item: { flexDirection: 'row', gap: spacing.xs },
  itemNum: { lineHeight: 32, minWidth: 24 },
  keys: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.s,
    paddingVertical: spacing.xs,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  key: {
    width: 44,
    height: 40,
    borderRadius: borderRadius.m,
    alignItems: 'center',
    justifyContent: 'center',
  },
  options: { gap: spacing.s, paddingHorizontal: spacing.m, paddingBottom: spacing.m },
  footer: {
    paddingHorizontal: spacing.m,
    paddingTop: spacing.s,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.s,
    borderWidth: 1.5,
    borderRadius: borderRadius.l,
    padding: spacing.m,
  },
  letter: {
    width: 32,
    height: 32,
    borderRadius: borderRadius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
