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
 * Банк слов (Tests 34, экран 5): пропуски «пишет» в упражнении-банке заполняются плитками снизу
 * (BankPanel), клавиатура не нужна. Нажатие на пропуск делает его активным (заполненный —
 * возвращает слово), нажатие на занятую плитку возвращает её. Ответ — текст, как у «пишет».
 *
 * «Собери предложение» (Tests 35, экраны 7–8): в списке — поле «Нажми, чтобы собрать /
 * Собираешь… / собранное предложение», нажатие открывает лист OrderSheet. Ответ — { w, done },
 * сохраняется с каждым словом; «Заполнено» считает только собранные (после «Готово»).
 *
 * Страницы (Tests 38): одно задание — одна страница, кружки заданий под «Заполнено», внизу
 * «Назад / Дальше», на последней — «Сдать тест». Страница запоминается в телефоне. «Далее» над
 * клавиатурой ходит только по пропускам текущего задания. Поле в фокусе прокручивается выше
 * клавиатуры (Tests 40), в шторке выбора — предложение целиком (Tests 39).
 *
 * Сдача (Tests 18): «Сдать тест» → окно «Осталось N пустых» → worksheet-submit. Время вышло —
 * телефон сдаёт сам; телефон молчит — сервер сдаёт сохранённое при следующем запросе. Контроль
 * выхода — useWorksheetPresence. Сдан — экран результата WorksheetResult (Tests 19).
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  AppState,
  BackHandler,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useKeepAwake } from '@sayem314/react-native-keep-awake';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useThemeColors } from '@/store';
import { useHomeworkStore } from '@/store/homeworkStore';
import { useDiamondStore } from '@/store/diamondStore';
import { Text } from '@/components/common';
import {
  Button,
  Card,
  ErrorState,
  ProgressBar,
  ScreenHeader,
  Sheet,
  SkeletonCard,
  confirmDialog,
  toast,
} from '@/components/ui';
import { alpha, borderRadius, iconSize, spacing } from '@/constants';
import { NeonService } from '@/services/NeonService';
import { readCache, writeCache } from '@/services/localCache';
import {
  bankTiles,
  clampPage,
  compactAnswers,
  exerciseProgress,
  filledCount,
  insertAt,
  isPhraseBank,
  isViewOrder,
  lineNumbers,
  tfGapOf,
  listViewGaps,
  listViewOrders,
  mergeAnswers,
  mergePlays,
  readingQuestionsLabel,
  type ReadingTab,
  testFileKeys,
  nextEmptyGap,
  orderAnswer,
  orderFieldLabel,
  orderFieldText,
  orderStatus,
  orderWords,
  placeTile,
  secondsLeft,
  unitCount,
  type AnswerValue,
  type BankTile,
  submitConfirm,
  type ViewGap,
  type WorksheetAnswers,
  type WorksheetSession,
} from '@/services/worksheet';
import type { RootStackParamList } from '@/types/navigation';
import { log } from '@/utils/logger';
import { ExamTimer } from './exam/ExamTimer';
import { WorksheetSentence } from './worksheet/WorksheetSentence';
import { BankPanel } from './worksheet/BankPanel';
import { OrderSheet } from './worksheet/OrderSheet';
import { ExerciseSteps } from './worksheet/ExerciseSteps';
import { ChoiceSentence } from './worksheet/ChoiceSentence';
import { TfStatement } from './worksheet/TfStatement';
import { WorksheetAudioCard } from './worksheet/WorksheetAudioCard';
import { QuestionImage } from './worksheet/QuestionImage';
import { ReadingSwitch, ReadingText } from './worksheet/ReadingText';
import { downloadAudioFiles } from '@/services/worksheetAudio';
import { useWorksheetPresence } from './worksheet/useWorksheetPresence';
import { CaptureCover } from './worksheet/CaptureCover';
import { useScreenGuard } from '@/hooks/useScreenGuard';

type Props = NativeStackScreenProps<RootStackParamList, 'Worksheet'>;
/** preparing / audioError — качаем аудио до таймера (Tests 62) */
type Phase = 'loading' | 'preparing' | 'audioError' | 'error' | 'closed' | 'test' | 'submitted';
type ChoiceGap = Extract<ViewGap, { kind: 'choice' }>;

const SAVE_EVERY_MS = 5000;
const UMLAUTS = ['ä', 'ö', 'ü', 'ß'];
const LETTERS = ['A', 'B', 'C', 'D', 'E']; // до 5 вариантов (решение 24)
const cacheKey = (homeworkId: string) => `worksheet_answers:${homeworkId}`;
/** Правила «выход завершает тест» прочитаны (Tests 28) — второй раз не спрашиваем */
const rulesKey = (homeworkId: string) => `worksheet_rules:${homeworkId}`;
/** Открытое задание (Tests 38) — вернулся в тест, открылось то же */
const pageKey = (homeworkId: string) => `worksheet_page:${homeworkId}`;
/** Прослушивания аудио этой попытки (Tests 62): { startedAt, plays, pending } — pending не дошли */
const playsKey = (homeworkId: string) => `worksheet_plays:${homeworkId}`;
type LocalPlays = {
  startedAt: string;
  plays: Record<string, number>;
  pending: Record<string, number>;
};
/** Запас над и под полем в фокусе, когда прокручиваем его выше клавиатуры */
const FIELD_MARGIN = spacing.xl;

export function WorksheetScreen({ navigation, route }: Props) {
  const { homeworkId } = route.params;
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  useKeepAwake();

  const [phase, setPhase] = useState<Phase>('loading');
  // Tests 86–88: на Android скриншот и запись дают чёрный кадр, на iPhone запись закрывает тест;
  // о скриншоте (iPhone — после снимка, Android 14+ — попытка) узнаёт учитель
  const { captured } = useScreenGuard(phase === 'test', () => {
    NeonService.reportWorksheetCapture(homeworkId).catch(() => undefined);
  });
  const [session, setSession] = useState<WorksheetSession | null>(null);
  const [answers, setAnswers] = useState<WorksheetAnswers>({});
  const [focused, setFocused] = useState<string | null>(null);
  const [choosing, setChoosing] = useState<ChoiceGap | null>(null);
  /** Пропуск банка, куда встанет следующая плитка; панель банка открыта, пока он есть */
  const [activeBank, setActiveBank] = useState<string | null>(null);
  /** Предложение-сборка, открытое в листе (Tests 35) */
  const [ordering, setOrdering] = useState<string | null>(null);
  /** Открытое задание — одно на странице (Tests 38) */
  const [page, setPage] = useState(0);
  const [now, setNow] = useState(Date.now());
  const [submitting, setSubmitting] = useState(false);
  /** Сдал сам этой кнопкой — на экране результата покажем «+алмазы» */
  const [byMe, setByMe] = useState(false);
  /** «Выход завершает тест» (Tests 28): пока правило не прочитано, вопросов не показываем */
  const [rulesOk, setRulesOk] = useState(() => !!readCache<boolean>(rulesKey(homeworkId)));
  /** Аудио (Tests 62): ключ → скачанный файл; прослушивания по заданиям; ход загрузки */
  const [audioSrc, setAudioSrc] = useState<Record<string, string>>({});
  const [plays, setPlays] = useState<Record<string, number>>({});
  // Веб ученика (Tests 76): на широком экране текст слева, вопросы справа, без вкладок
  const { width: winW, height: winH } = useWindowDimensions();
  const wide = Platform.OS === 'web' && winW >= 900;
  // Текст для чтения (Tests 75): вкладка у каждого задания с текстом, сначала — «Текст»
  const [readTab, setReadTab] = useState<Record<string, ReadingTab>>({});
  const tabScroll = useRef(new Map<string, number>());
  const [audioProgress, setAudioProgress] = useState<{ done: number; total: number } | null>(null);
  const playsRef = useRef<LocalPlays | null>(null);
  const flushingRef = useRef(false);

  const offsetRef = useRef(0); // серверное время − локальное
  const answersRef = useRef<WorksheetAnswers>({});
  const dirtyRef = useRef(false);
  const savingRef = useRef(false);
  const submittingRef = useRef(false);
  const inputs = useRef(new Map<string, TextInput>());
  const selections = useRef(new Map<string, { start: number; end: number }>());
  const scrollRef = useRef<ScrollView>(null);
  /** Где на экране упражнения и предложения — прокрутить к активному пропуску банка */
  const exY = useRef(new Map<string, number>());
  const itemY = useRef(new Map<string, { y: number; h: number }>());
  /** Прокрутка и высота видимой части — чтобы не дёргать список, если поле и так видно */
  const scrollY = useRef(0);
  const viewportH = useRef(0);
  const focusedRef = useRef<string | null>(null);

  // ─── Начать / вернуться ───
  const load = useCallback(async () => {
    // Аудио — до таймера (общее правило 4): пока не скачано, тест не начинаем
    const prep = await NeonService.prepareWorksheet(homeworkId);
    if (!prep.ok && prep.reason === 'network') {
      setPhase('error');
      return;
    }
    const fileCount = prep.ok ? testFileKeys(prep.files).length : 0;
    if (prep.ok && fileCount) {
      setPhase('preparing');
      setAudioProgress({ done: 0, total: fileCount });
      try {
        const map = await downloadAudioFiles(prep.files, (done, total) =>
          setAudioProgress({ done, total })
        );
        setAudioSrc(map);
      } catch (e) {
        log.warn('Worksheet', 'test files download failed', e);
        setPhase('audioError');
        return;
      }
    }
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
    setPage(clampPage(readCache<number>(pageKey(homeworkId)), s.test.view.exercises.length));
    // Прослушивания: телефон и сервер — большее; чужая (прошлая) попытка не считается
    const lp = readCache<LocalPlays>(playsKey(homeworkId));
    const same = lp && lp.startedAt === s.attempt.startedAt;
    playsRef.current = {
      startedAt: s.attempt.startedAt,
      plays: mergePlays(s.attempt.plays, same ? lp.plays : null),
      pending: same ? lp.pending || {} : {},
    };
    setPlays(playsRef.current.plays);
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

  // ─── Аудио: прослушивание с начала — +1 на сервере (Tests 62) ───
  const storePlays = useCallback(() => {
    if (playsRef.current) writeCache(playsKey(homeworkId), playsRef.current);
  }, [homeworkId]);

  /** Досылаем прослушивания, которые не дошли без сети: сервер берёт каждое по одному */
  const flushPlays = useCallback(async () => {
    const lp = playsRef.current;
    if (!lp || flushingRef.current || !Object.keys(lp.pending).length) return;
    flushingRef.current = true;
    try {
      for (const exId of Object.keys(lp.pending)) {
        while ((lp.pending[exId] ?? 0) > 0) {
          const r = await NeonService.playWorksheetAudio(homeworkId, exId);
          if (!r.ok && r.reason === 'network') return;
          lp.pending[exId] -= 1;
          if (lp.pending[exId] <= 0) delete lp.pending[exId];
          storePlays();
        }
      }
    } finally {
      flushingRef.current = false;
    }
  }, [homeworkId, storePlays]);

  const startAudio = useCallback(
    async (exId: string, limit: number | null): Promise<boolean> => {
      const lp = playsRef.current;
      if (!lp) return false;
      const was = lp.plays[exId] ?? 0;
      const r = await NeonService.playWorksheetAudio(homeworkId, exId);
      let next: number;
      let allowed = true;
      if (r.ok) next = Math.max(was + 1, r.played);
      else if (r.reason === 'no_plays') {
        next = limit ?? was;
        allowed = false;
      } else if (r.reason === 'network') {
        // Нет сети — слушаем, прослушивание дошлём позже
        next = was + 1;
        lp.pending[exId] = (lp.pending[exId] ?? 0) + 1;
      } else {
        return false;
      }
      lp.plays = { ...lp.plays, [exId]: next };
      setPlays(lp.plays);
      storePlays();
      return allowed;
    },
    [homeworkId, storePlays]
  );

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
      flushPlays().catch(() => undefined);
    }, SAVE_EVERY_MS);
    const sub = AppState.addEventListener('change', (st) => {
      if (st !== 'active') save().catch(() => undefined);
    });
    return () => {
      clearInterval(timer);
      sub.remove();
      save().catch(() => undefined);
    };
  }, [phase, save, flushPlays]);

  const setAnswer = useCallback(
    (gapId: string, value: AnswerValue | null) => {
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
      writeCache(pageKey(homeworkId), 0); // пересдача начнётся с первого задания
      writeCache(playsKey(homeworkId), null); // у пересдачи свои прослушивания
      setByMe(!res.already);
      setPhase('submitted');
      afterSubmit();
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  const askSubmit = async () => {
    inputs.current.get(focused ?? '')?.blur();
    const { title, message } = submitConfirm(total - filled, orders.length > 0);
    const ok = await confirmDialog({
      title,
      message,
      confirmText: 'Сдать',
      cancelText: 'Вернуться',
    });
    if (ok) await submit();
  };

  // Сдан (кнопкой, по времени, сервером) — экран результата вместо теста (Tests 19)
  useEffect(() => {
    if (phase !== 'submitted') return;
    navigation.replace('WorksheetResult', { homeworkId, justSubmitted: byMe, afterTest: true });
  }, [phase, byMe, homeworkId, navigation]);

  // Контроль выхода: учитель видит «вне приложения» и сколько раз выходил. С замком (Tests 28)
  // сервер сдаёт тест, если ученик не был в приложении дольше 3 с, — тогда к результату
  const locked = !!session?.test.exitLock;
  const showRules = phase === 'test' && locked && !rulesOk;
  useWorksheetPresence(
    homeworkId,
    phase === 'test' && !!session?.test.exitControl && !showRules,
    () => setPhase('submitted')
  );
  const acceptRules = () => {
    writeCache(rulesKey(homeworkId), true);
    setRulesOk(true);
  };

  // ─── Пропуски ───
  const view = session?.test.view ?? null;
  const gaps = useMemo(() => (view ? listViewGaps(view) : []), [view]);
  const orders = useMemo(() => (view ? listViewOrders(view) : []), [view]);
  const numbers = useMemo(
    () =>
      Object.fromEntries([
        ...gaps.map((g) => [g.gap.gap, g.number] as const),
        ...orders.map((o) => [o.item.id, o.number] as const),
      ]),
    [gaps, orders]
  );
  const total = view ? unitCount(view) : 0;
  const filled = view ? filledCount(view, answers) : 0;
  const orderItem = ordering ? (orders.find((o) => o.item.id === ordering)?.item ?? null) : null;

  // ─── Страницы: одно задание на странице (Tests 38) ───
  const pages = view ? view.exercises.length : 0;
  const paged = pages > 1;
  const pageIdx = Math.min(page, Math.max(0, pages - 1));
  const lastPage = pageIdx >= pages - 1;
  const perExercise = useMemo(() => (view ? exerciseProgress(view, answers) : []), [view, answers]);

  const goToPage = (p: number) => {
    if (!view || p < 0 || p >= pages || p === pageIdx) return;
    const cur = focusedRef.current;
    if (cur) inputs.current.get(cur)?.blur();
    focusedRef.current = null;
    setFocused(null);
    setActiveBank(null);
    setChoosing(null);
    setOrdering(null);
    setPage(p);
    writeCache(pageKey(homeworkId), p);
    scrollY.current = 0;
    scrollRef.current?.scrollTo({ y: 0, animated: false });
    AccessibilityInfo.announceForAccessibility(`Задание ${p + 1} из ${pages}`);
  };

  const openOrder = (itemId: string) => {
    inputs.current.get(focused ?? '')?.blur();
    setFocused(null);
    setActiveBank(null);
    setOrdering(itemId);
  };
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
  const onBlur = useCallback((gapId: string) => {
    if (focusedRef.current === gapId) focusedRef.current = null;
    setFocused((f) => (f === gapId ? null : f));
  }, []);
  const onFocusInput = useCallback((gapId: string) => {
    focusedRef.current = gapId;
    setFocused(gapId);
    setActiveBank(null); // клавиатура и банк вместе не нужны
    // Клавиатура уже открыта («Далее» к следующему полю) — keyboardDidShow не придёт
    setTimeout(() => {
      if (focusedRef.current === gapId) ensureRef.current(gapId);
    }, 300);
  }, []);

  // Клавиатура открылась — список ужался, поле в фокусе прокручиваем на виду
  useEffect(() => {
    const sub = Keyboard.addListener('keyboardDidShow', () => {
      setTimeout(() => {
        if (focusedRef.current) ensureRef.current(focusedRef.current);
      }, 50);
    });
    return () => sub.remove();
  }, []);

  /** «выбрать ▾»: сначала закрыть клавиатуру, иначе она висит над шторкой (Tests 40) */
  const onChoose = useCallback((gap: ChoiceGap) => {
    const cur = focusedRef.current;
    if (cur) inputs.current.get(cur)?.blur();
    focusedRef.current = null;
    setFocused(null);
    setActiveBank(null);
    setChoosing(gap);
  }, []);

  /** «Верно / неверно» (Tests 44): ответ сразу кнопкой; повторное нажатие снимает */
  const onPickTf = useCallback(
    (gapId: string, value: number | null) => {
      const cur = focusedRef.current;
      if (cur) inputs.current.get(cur)?.blur();
      setAnswer(gapId, value);
    },
    [setAnswer]
  );

  const pageRef = useRef<number | undefined>(undefined);
  pageRef.current = paged ? pageIdx : undefined;
  /** «Далее»: следующий пустой пропуск этого задания; «выбор» — сразу шторка */
  const goNext = useCallback(
    (from: string | null) => {
      if (!view) return;
      const next = nextEmptyGap(view, answersRef.current, from, pageRef.current);
      if (!next) {
        inputs.current.get(from ?? '')?.blur();
        setFocused(null);
        return;
      }
      if (next.tf) {
        // Утверждение: кнопки уже в списке — закрыть клавиатуру и показать его
        inputs.current.get(from ?? '')?.blur();
        setFocused(null);
        scrollToGap(next.gap.gap);
      } else if (next.bank) {
        inputs.current.get(from ?? '')?.blur();
        setFocused(null);
        openBank(next.gap.gap);
      } else if (next.gap.kind === 'write') {
        inputs.current.get(next.gap.gap)?.focus();
      } else {
        inputs.current.get(from ?? '')?.blur();
        setFocused(null);
        setChoosing(next.gap);
      }
    },
    // openBank и scrollToGap — обычные функции экрана: меняются только вместе с view
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [view]
  );

  // ─── Банк слов (Tests 34) ───
  const gapRef = (gapId: string | null) => (gapId ? gaps.find((g) => g.gap.gap === gapId) : null);
  const bankRef = gapRef(activeBank);
  const bankEx = bankRef && view ? view.exercises[bankRef.exercise] : null;

  const tabOf = (exId: string): ReadingTab => readTab[exId] ?? 'text';
  /** Переключить «Текст / Вопросы»: место прокрутки у каждой вкладки своё */
  const switchTab = (exId: string, tab: ReadingTab) => {
    tabScroll.current.set(`${exId}:${tabOf(exId)}`, scrollY.current);
    setReadTab((t) => ({ ...t, [exId]: tab }));
    const y = tabScroll.current.get(`${exId}:${tab}`) ?? exY.current.get(exId) ?? 0;
    requestAnimationFrame(() => scrollRef.current?.scrollTo({ y, animated: false }));
  };

  /** Пропуск банка над панелью: панель не выше 40 % экрана, поэтому хватает отступа сверху */
  const scrollToGap = (gapId: string) => {
    const ref = gapRef(gapId);
    if (!ref || !view) return;
    const ex = view.exercises[ref.exercise];
    const y = (exY.current.get(ex.id) ?? 0) + (itemY.current.get(ex.items[ref.item].id)?.y ?? 0);
    scrollRef.current?.scrollTo({ y: Math.max(0, y - spacing.xl), animated: true });
  };

  /**
   * Поле в фокусе — выше клавиатуры и полосы «ä ö ü ß / Далее» (Tests 40). Список уже ужат
   * (iOS — KeyboardAvoidingView, Android — adjustResize), прокручиваем, только если поле не видно.
   */
  const ensureVisible = (gapId: string) => {
    const ref = gapRef(gapId);
    if (!ref || !view) return;
    const ex = view.exercises[ref.exercise];
    const it = itemY.current.get(ex.items[ref.item].id);
    if (!it) return;
    const top = (exY.current.get(ex.id) ?? 0) + it.y;
    const bottom = top + it.h;
    const from = scrollY.current;
    const to = from + viewportH.current;
    if (top - FIELD_MARGIN < from) {
      scrollRef.current?.scrollTo({ y: Math.max(0, top - FIELD_MARGIN), animated: true });
    } else if (bottom + FIELD_MARGIN > to) {
      // Длинное предложение выше экрана — показываем его начало
      const y = Math.min(top - FIELD_MARGIN, bottom + FIELD_MARGIN - viewportH.current);
      scrollRef.current?.scrollTo({ y: Math.max(0, y), animated: true });
    }
  };
  const ensureRef = useRef(ensureVisible);
  ensureRef.current = ensureVisible;

  function openBank(gapId: string) {
    setActiveBank(gapId);
    requestAnimationFrame(() => scrollToGap(gapId));
  }

  const onBankPress = (gapId: string) => {
    inputs.current.get(focused ?? '')?.blur();
    setFocused(null);
    const cur = answersRef.current[gapId];
    if (typeof cur === 'string' && cur) {
      setAnswer(gapId, null);
      AccessibilityInfo.announceForAccessibility(`${cur} возвращено в банк`);
    }
    openBank(gapId);
  };

  const onTile = (tile: BankTile) => {
    if (!bankEx) return;
    if (tile.usedBy) {
      // Занятая плитка — вернуть слово, пропуск снова ждёт слово
      setAnswer(tile.usedBy, null);
      AccessibilityInfo.announceForAccessibility(`${tile.text} возвращено в банк`);
      openBank(tile.usedBy);
      return;
    }
    const out = placeTile(bankEx, answersRef.current, activeBank, tile.text);
    if (!out) return;
    setAnswer(out.gapId, tile.text);
    AccessibilityInfo.announceForAccessibility(
      `${tile.text} поставлено в пропуск ${numbers[out.gapId]}`
    );
    if (out.next) openBank(out.next);
    else setActiveBank(null); // всё заполнено — панель закрываем
  };

  /** Предложение пропуска, который выбирают в шторке (Tests 39) */
  const choiceRef = choosing ? gapRef(choosing.gap) : null;
  const choiceItem =
    choiceRef && view ? view.exercises[choiceRef.exercise].items[choiceRef.item] : null;
  /** Над клавиатурой: есть ещё пустые в задании — «Далее», нет — «Готово» */
  const moreOnPage =
    !!focused && !!view && !!nextEmptyGap(view, answers, focused, paged ? pageIdx : undefined);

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
    if (phase === 'test' && locked && !showRules) {
      // С замком уйти из теста = сдать его (как «Завершить тест» в экзамене)
      inputs.current.get(focused ?? '')?.blur();
      const left = total - filled;
      const empty = orders.length
        ? `Без ответа: ${left} — пустые пропуски засчитаются как неверные. `
        : `Пустых пропусков: ${left} — они засчитаются как неверные. `;
      const ok = await confirmDialog({
        title: 'Завершить тест?',
        message: `${left > 0 ? empty : ''}Результат сразу уйдёт учителю, вернуться к тесту будет нельзя.`,
        confirmText: 'Завершить',
        cancelText: 'Продолжить тест',
        destructive: true,
      });
      if (ok) await submit();
      return;
    }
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

  // «Назад» на Android — тот же вопрос, что и крестик
  useEffect(() => {
    if (phase !== 'test') return undefined;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      leave().catch(() => undefined);
      return true;
    });
    return () => sub.remove();
  });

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
  if (phase === 'preparing' || phase === 'audioError') {
    return (
      <View style={[st.screen, { backgroundColor: colors.background }]}>
        {header}
        {phase === 'preparing' ? (
          <View style={st.center} accessibilityLiveRegion="polite">
            <Text variant="h3" align="center">
              Загружаем материалы теста…
            </Text>
            <Text color="secondary" align="center">
              {audioProgress && audioProgress.total > 1
                ? `Файл ${Math.min(audioProgress.done + 1, audioProgress.total)} из ${audioProgress.total}. Время теста ещё не идёт.`
                : 'Время теста ещё не идёт.'}
            </Text>
          </View>
        ) : (
          <ErrorState
            title="Не получилось загрузить материалы теста"
            description="Проверь интернет и попробуй ещё раз. Время теста ещё не идёт."
            onRetry={() => {
              setPhase('loading');
              load().catch(() => setPhase('error'));
            }}
          />
        )}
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
  if (showRules) {
    return (
      <View style={[st.screen, { backgroundColor: colors.background }]}>
        {header}
        <View style={st.pad}>
          <Card style={[st.rules, { borderColor: colors.warning }]}>
            <View style={st.rulesTitle}>
              <ShieldAlert size={iconSize.s} color={colors.warningText} />
              <Text variant="label" accessibilityRole="header">
                Контролируемый режим
              </Text>
            </View>
            <Text variant="bodySmall" color="secondary">
              Не сворачивай Flashly и не открывай другие приложения. Если выйти из приложения во
              время теста, он сразу завершится, а результат уйдёт учителю.
            </Text>
            <Text variant="caption" color="secondary">
              Время уже идёт — оно общее для всего класса.
            </Text>
            <Button title="Понятно, начать" fullWidth onPress={acceptRules} />
          </Card>
        </View>
      </View>
    );
  }
  if (phase === 'submitted' || !view) {
    // Сдан — дальше экран результата (эффект выше)
    return (
      <View style={[st.screen, { backgroundColor: colors.background }]}>
        {header}
        <View style={st.pad}>
          <SkeletonCard />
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
          {`Заполнено ${filled} из ${total}`}
        </Text>
        <ProgressBar progress={total ? (100 * filled) / total : 0} />
        {paged ? <ExerciseSteps page={pageIdx} progress={perExercise} onPage={goToPage} /> : null}
        {locked ? (
          <View style={st.lockRow} accessibilityRole="text">
            <ShieldCheck size={iconSize.xs} color={colors.textSecondary} />
            <Text variant="caption" color="secondary">
              Контролируемый режим: не выходи из приложения
            </Text>
          </View>
        ) : null}
      </View>

      <ScrollView
        ref={scrollRef}
        contentContainerStyle={st.content}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
        scrollEventThrottle={64}
        onScroll={(ev) => {
          scrollY.current = ev.nativeEvent.contentOffset.y;
        }}
        onLayout={(ev) => {
          viewportH.current = ev.nativeEvent.layout.height;
        }}
      >
        {(paged ? [view.exercises[pageIdx]] : view.exercises).map((ex) => (
          <View
            key={ex.id}
            style={st.exercise}
            onLayout={(ev) => exY.current.set(ex.id, ev.nativeEvent.layout.y)}
          >
            {ex.title ? (
              <Text variant="h3" accessibilityRole="header">
                {ex.title}
              </Text>
            ) : null}
            {ex.instruction ? (
              <Text variant="bodySmall" color="secondary">
                {ex.instruction}
              </Text>
            ) : null}
            {ex.audio ? (
              <WorksheetAudioCard
                key={`audio-${ex.id}`}
                audio={ex.audio}
                played={plays[ex.id] ?? 0}
                src={audioSrc[ex.audio.key]}
                onStart={() => startAudio(ex.id, ex.audio?.plays ?? null)}
              />
            ) : null}
            {ex.text && !wide ? (
              <ReadingSwitch
                tab={tabOf(ex.id)}
                questionsLabel={readingQuestionsLabel(ex.items)}
                onTab={(t) => switchTab(ex.id, t)}
              />
            ) : null}
            {ex.text && !wide && tabOf(ex.id) === 'text' ? (
              <ReadingText text={ex.text} />
            ) : (
              <View style={ex.text && wide ? st.readingRow : undefined}>
                {ex.text && wide ? (
                  <ScrollView
                    style={[st.readingCol, { maxHeight: Math.max(320, winH - 220) }]}
                    accessibilityLabel="Текст для чтения"
                  >
                    <ReadingText text={ex.text} />
                  </ScrollView>
                ) : null}
                <View
                  style={[
                    ex.imageLayout === 'tiles' ? st.tiles : st.list,
                    ex.text && wide && st.flex,
                  ]}
                >
                  {ex.items.map((item, i, all) => (
                    <View
                      key={item.id}
                      style={[st.item, ex.imageLayout === 'tiles' && st.tileItem]}
                      onLayout={(ev) =>
                        itemY.current.set(item.id, {
                          y: ev.nativeEvent.layout.y,
                          h: ev.nativeEvent.layout.height,
                        })
                      }
                    >
                      <Text variant="bodyLarge" color="secondary" style={st.itemNum}>
                        {/* Строка без пропуска (Tests 49) — без номера */}
                        {lineNumbers(all)[i] === null ? '' : `${lineNumbers(all)[i]}.`}
                      </Text>
                      <View style={[st.flex, st.itemBody]}>
                        {!isViewOrder(item) && item.image ? (
                          <QuestionImage
                            image={item.image}
                            number={lineNumbers(all)[i]}
                            src={audioSrc[item.image.key]}
                            tile={ex.imageLayout === 'tiles'}
                            homeworkId={homeworkId}
                          />
                        ) : null}
                        {ex.mode === 'tf' && !isViewOrder(item) && !item.context ? (
                          <TfStatement
                            item={item}
                            number={numbers[tfGapOf(item)?.gap ?? ''] ?? i + 1}
                            answers={answers}
                            onPick={onPickTf}
                          />
                        ) : isViewOrder(item) ? (
                          <OrderField
                            number={numbers[item.id]}
                            prompt={item.prompt}
                            value={answers[item.id]}
                            slots={item.slots}
                            onPress={() => openOrder(item.id)}
                          />
                        ) : (
                          <WorksheetSentence
                            item={item}
                            numbers={numbers}
                            answers={answers}
                            focused={focused}
                            onChange={onChange}
                            onFocus={onFocusInput}
                            onBlur={onBlur}
                            onSubmit={goNext}
                            onSelection={onSelection}
                            onChoose={onChoose}
                            registerInput={registerInput}
                            bank={ex.mode === 'bank'}
                            activeBank={activeBank}
                            onBankPress={onBankPress}
                            phrase={isPhraseBank(ex)}
                            match={ex.layout === 'match'}
                          />
                        )}
                        {!isViewOrder(item) && item.translation ? (
                          <Text variant="bodySmall" color="secondary" style={st.translation}>
                            {item.translation}
                          </Text>
                        ) : null}
                      </View>
                    </View>
                  ))}
                </View>
              </View>
            )}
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
          <Button
            title={moreOnPage ? 'Далее' : 'Готово'}
            size="s"
            onPress={() => goNext(focused)}
          />
        </View>
      ) : null}

      {bankEx && activeBank ? (
        <BankPanel
          tiles={bankTiles(bankEx, answers)}
          numbers={numbers}
          activeNumber={numbers[activeBank] ?? null}
          hasExtra={!!bankEx.hasExtra}
          phrases={isPhraseBank(bankEx)}
          match={bankEx.layout === 'match'}
          bottomInset={insets.bottom}
          onTile={onTile}
          onDone={() => setActiveBank(null)}
        />
      ) : null}

      {!focused && !activeBank ? (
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
          {paged && pageIdx > 0 ? (
            <Button
              title="Назад"
              variant="secondary"
              icon={ChevronLeft}
              onPress={() => goToPage(pageIdx - 1)}
              style={st.flex}
            />
          ) : null}
          {paged && !lastPage ? (
            <Button
              title="Дальше"
              iconRight={ChevronRight}
              onPress={() => goToPage(pageIdx + 1)}
              style={st.flex}
            />
          ) : (
            <Button
              title="Сдать тест"
              loading={submitting}
              onPress={() => {
                askSubmit().catch(() => undefined);
              }}
              style={st.flex}
            />
          )}
        </View>
      ) : null}

      <OrderSheet
        item={orderItem}
        number={ordering ? (numbers[ordering] ?? 0) : 0}
        words={orderWords(ordering ? answers[ordering] : undefined)}
        done={orderStatus(ordering ? answers[ordering] : undefined) === 'done'}
        onChange={(w, done) => {
          if (ordering) setAnswer(ordering, orderAnswer(w, done));
        }}
        onClose={() => setOrdering(null)}
      />

      <Sheet
        visible={!!choosing}
        onClose={() => setChoosing(null)}
        title={choosing ? `Пропуск ${numbers[choosing.gap]}` : ''}
      >
        <View style={st.options}>
          {choosing && choiceItem && !isViewOrder(choiceItem) && choiceItem.image ? (
            <View style={st.sheetImage}>
              <QuestionImage
                image={choiceItem.image}
                number={numbers[choosing.gap] ?? null}
                src={audioSrc[choiceItem.image.key]}
                tile
                homeworkId={homeworkId}
              />
            </View>
          ) : null}
          {choosing && choiceItem && !isViewOrder(choiceItem) ? (
            <ChoiceSentence item={choiceItem} answers={answers} gapId={choosing.gap} />
          ) : null}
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
      {captured ? <CaptureCover duringTest /> : null}
    </KeyboardAvoidingView>
  );
}

/** Поле сборки в списке (экран 7): перевод и «Нажми, чтобы собрать / Собираешь… / собрано» */
function OrderField({
  number,
  prompt,
  value,
  slots,
  onPress,
}: {
  number: number;
  prompt?: string;
  value: AnswerValue | undefined;
  slots: number;
  onPress: () => void;
}) {
  const colors = useThemeColors();
  const status = orderStatus(value);
  return (
    <View style={st.orderBox}>
      {prompt ? <Text variant="bodyLarge">{prompt}</Text> : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={orderFieldLabel(number, value, slots)}
        onPress={onPress}
        style={({ pressed }) => [
          st.orderField,
          {
            borderColor:
              status === 'done'
                ? colors.primary
                : status === 'draft'
                  ? alpha(colors.primary, 40)
                  : colors.border,
            borderStyle: status === 'empty' ? 'dashed' : 'solid',
            backgroundColor: status === 'done' ? alpha(colors.primary, 10) : colors.surface,
          },
          pressed && { opacity: 0.8 },
        ]}
      >
        <Text
          variant={status === 'done' ? 'bodyLarge' : 'body'}
          color={status === 'done' ? undefined : 'secondary'}
          style={st.flex}
        >
          {orderFieldText(value, slots)}
        </Text>
        {status === 'done' ? <CheckCircle2 size={iconSize.s} color={colors.primary} /> : null}
      </Pressable>
    </View>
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
  readingRow: { flexDirection: 'row', gap: spacing.l, alignItems: 'flex-start' },
  readingCol: { flex: 1, paddingRight: spacing.s },
  item: { flexDirection: 'row', gap: spacing.xs },
  itemBody: { gap: spacing.s },
  list: { gap: spacing.m },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.s },
  tileItem: { width: '48%' },
  sheetImage: { width: 120, alignSelf: 'center' },
  itemNum: { lineHeight: 32, minWidth: 24 },
  translation: { fontStyle: 'italic', marginTop: spacing.xxs },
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
  orderBox: { gap: spacing.xs },
  orderField: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.s,
    minHeight: 48,
    paddingHorizontal: spacing.m,
    paddingVertical: spacing.s,
    borderWidth: 1.5,
    borderRadius: borderRadius.l,
  },
  options: { gap: spacing.s, paddingHorizontal: spacing.m, paddingBottom: spacing.m },
  rules: { gap: spacing.s, borderWidth: 1 },
  rulesTitle: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  lockRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  footer: {
    flexDirection: 'row',
    gap: spacing.s,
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
