/**
 * Вымышленные тесты для предпросмотра кабинета без сервера (только dev, `?preview=teacher`;
 * plan/new/test_builder.md, этап 3). Хранятся в памяти вкладки: редактор сохраняет, выдача создаёт
 * задание, урок идёт по-настоящему (ученики «пишут» сами). Итоги считают настоящие правила
 * api/_worksheet/*, так что предпросмотр показывает ту же проверку, что и сервер.
 */
import * as ResultsJs from '../../../api/_worksheet/results.js';
import * as SET from '../../../api/_worksheet/settings.js';
import {
  copyVariant,
  emptyContent,
  findVariant,
  listGaps,
  listUnits,
  parseMarkup,
  stats,
  validate,
  type Content,
  type Gap,
  type Lang,
  partsOf,
} from '../worksheet/model';
import type {
  AcceptPlan,
  AcceptValue,
  AssignInput,
  Attempt,
  CompareGap,
  CompareGroup,
  Worksheet,
  WorksheetCompare,
  WorksheetIssue,
  WorksheetResults,
  WorksheetRow,
} from './worksheet';
import { WebApiError } from '../api';
import type { ExtractGap, ExtractResult } from '../worksheet/photoLogic';

type Scored = {
  points: number;
  maxPoints: number;
  score: number;
  gaps: Record<
    string,
    { verdict: 'correct' | 'half' | 'wrong' | 'none'; accepted: boolean; points: number }
  >;
};
/** Правила итогов сервера (api/_worksheet/results.js) с типами */
const R = ResultsJs as unknown as {
  scoreAttempt: (
    snapshot: Content,
    attempt: { variant_id: string | null; answers: unknown }
  ) => Scored;
  attemptStatus: (a: {
    started_at?: string | null;
    submitted_at: string | null;
  }) => 'not_started' | 'writing' | 'submitted';
  filledCount: (answers: unknown) => number;
  sentenceText: (item: unknown, gapId: string) => string;
  gapStats: (snapshot: Content, attempts: unknown[]) => WorksheetResults['gaps'];
  compareGroups: (issues: unknown[]) => { groups: CompareGroup[]; gaps: CompareGap[] };
  planAccept: (snapshot: Content, gapId: string, answer: unknown, attempts: unknown[]) => unknown;
  attemptReview: (
    snapshot: Content,
    attempt: { variant_id: string | null; answers: unknown }
  ) => { points: number; maxPoints: number; gaps: Attempt['gaps'] };
};

const wait = <T>(value: T): Promise<T> =>
  new Promise((r) => setTimeout(() => r(JSON.parse(JSON.stringify(value))), 200));

const PERFEKT = `# Regelmäßige Verben mit haben
> Вставь haben в нужной форме и Partizip II глагола в скобках.
1. Du [hast] zwei Jahre Englisch [gelernt]. (lernen)
2. Wir [haben] gestern Fußball [gespielt]. (spielen)
3. Er [hat] das Zimmer [aufgeräumt]. (aufräumen)
4. Ihr [habt] viel [gelacht]. (lachen)
5. Ich [habe] dich lange nicht [gesehen/getroffen]. (sehen)
6. Sie (Sg.) [hat] die Fenster [geputzt]. (putzen)

# Unregelmäßige Verben
> Выбери верную форму Partizip II.
1. Ich habe das Buch {gelesen|gelest|gelesst|lesen}.
2. Hast du schon {gegessen|geesst|gegesst}?
3. Wir haben einen Brief {geschrieben|geschreibt|schreibten|geschrieb}.
4. Er hat lange {geschlafen|geschlaft|schlafte}.`;

const PAST = `# Past Simple
> Put the verb in brackets into the Past Simple.
1. Yesterday I [went] to the cinema. (go)
2. She [didn't call/did not call] me last night. (not call)
3. We {bought|buyed|boughted} a new car.`;

/** Банк слов и «Собери предложение» (Tests 32) — для шаблона без выдач */
const NEW_MODES = `# Modalverben im Präsens
> Вставь модальный глагол из банка.
+ musst / kannst / will
1. Ich [kann] heute nicht kommen.
2. Du [darfst] hier nicht rauchen.
3. Wir [müssen] morgen früh aufstehen.

# Собери предложение
> Составь предложение из слов.
1. Я могу хорошо плавать. = Ich kann gut schwimmen. + kannst
2. Он умеет очень хорошо говорить по-немецки. = Er kann sehr gut Deutsch sprechen. | Er kann Deutsch sehr gut sprechen. + könnt / kannst`;

type Stored = Worksheet & { courseTitle: string | null };
type Issue = {
  homeworkId: string;
  worksheetId: string;
  courseId: string;
  courseTitle: string;
  title: string;
  snapshot: Content;
  settings: Record<string, unknown> & { mode: 'homework' | 'live'; timeLimitMin: number | null };
  dueAt: string;
  issuedAt: string;
  canceledAt: string | null;
  attempts: FakeAttempt[];
};
type FakeAttempt = {
  id: string | null;
  user_id: string;
  name: string;
  variant_id: string | null;
  answers: Record<string, unknown>;
  started_at: string | null;
  submitted_at: string | null;
  away_count: number;
  captures?: number;
  away_at: string | null;
};

const NAMES = [
  'Айгерим Нурмухамбетова',
  'Тимур Сулейменов',
  'Алия Ибрагимова',
  'Данияр Жумабаев',
  'Милана Ким',
  'Руслан Петрова',
  'Самира Касымов',
  'Арман Абдрахманова-Калиева',
  'Дана Сулейменова',
  'Ержан Ким',
  'Айгерим Касымова',
  'Тимур Ибрагимов',
];

const iso = (ms: number) => new Date(ms).toISOString();
let seq = 100;
const nextId = (p: string) => `${p}${++seq}`;

function build(lang: Lang, markup: string, variants = 1): Content {
  let content: Content = { ...emptyContent(lang) };
  content.variants[0].exercises = parseMarkup(markup).exercises;
  for (let i = 1; i < variants; i++) content = copyVariant(content, 'A')!.content;
  return content;
}

/** Ответы ученика: верно с вероятностью по «силе», иначе типичная ошибка */
function fakeAnswers(content: Content, variantId: string, strength: number, upTo = 1) {
  const variant = findVariant(content, variantId)!;
  const gaps = listGaps(variant);
  const answers: Record<string, unknown> = {};
  gaps.forEach(({ gap }, i) => {
    if (i / gaps.length >= upTo) return;
    const roll = ((i * 37 + strength * 11) % 100) / 100;
    if (gap.kind === 'choice') answers[gap.gap] = roll < strength ? gap.correct : 1;
    else {
      answers[gap.gap] =
        roll < strength ? gap.answers[0] : roll < strength + 0.1 ? gap.answers[0] + 't' : 'gemacht';
    }
  });
  // «Собери предложение» (Tests 33): верно, два слова местами или всё задом наперёд
  listUnits(variant).forEach((u, i) => {
    if (!u.order) return;
    const w = u.order.words;
    const roll = ((i * 53 + strength * 17) % 100) / 100;
    const swapped = [w[1], w[0], ...w.slice(2)];
    answers[u.id] = {
      w: roll < strength ? w : roll < strength + 0.2 ? swapped : [...w].reverse(),
      done: true,
    };
  });
  return answers;
}

const now = Date.now();
const WS: Stored[] = [];
const ISSUES: Issue[] = [];

const COURSE_TITLES: Record<string, string> = {
  c1: 'A2 · вечерняя группа',
  c2: 'B1 Intermediate, понедельник и среда',
  c3: 'Новая группа',
};

function addWorksheet(
  id: string,
  courseId: string | null,
  courseTitle: string | null,
  title: string,
  content: Content,
  daysAgo: number,
  tags: string[] = []
) {
  WS.push({
    id,
    courseId,
    courseTitle,
    title,
    tags,
    content,
    version: 3,
    source: 'paste',
    createdAt: iso(now - daysAgo * 86_400_000),
    updatedAt: iso(now - daysAgo * 86_400_000 + 3_600_000),
    errors: validate(content),
  });
}

addWorksheet('ws1', 'c1', 'A2 · вечерняя группа', 'Perfekt mit haben', build('de', PERFEKT, 2), 1, [
  'A2',
  'Perfekt',
]);
addWorksheet('ws2', 'c1', 'A2 · вечерняя группа', 'Past Simple — проверка', build('en', PAST), 3, [
  'контрольная',
]);
addWorksheet(
  'ws3',
  'c2',
  'B1 Intermediate, понедельник и среда',
  'Perfekt — урок',
  build('de', PERFEKT),
  0
);
addWorksheet(
  'ws4',
  'c2',
  'B1 Intermediate, понедельник и среда',
  'Новый тест',
  emptyContent('de'),
  0
);
addWorksheet('ws5', null, null, 'Modalverben — шаблон', build('de', NEW_MODES), 6, ['A2']);

function addIssue(
  ws: Stored,
  mode: 'homework' | 'live',
  opts: { closed?: boolean; courseId?: string; daysAgo?: number; skill?: number }
) {
  const ids = ws.content.variants.map((v) => v.id);
  const courseId = opts.courseId ?? (ws.courseId as string);
  const skill = opts.skill ?? 0;
  const issuedAt = mode === 'live' ? now - 6 * 60_000 : now - (opts.daysAgo ?? 4) * 86_400_000;
  const dueAt = mode === 'live' ? now + 14 * 60_000 : now - 86_400_000;
  const attempts: FakeAttempt[] = NAMES.map((name, i) => {
    const variant = ids[i % ids.length];
    const started = i < 10;
    const submitted = mode === 'live' ? i < 3 : i < 9;
    return {
      id: started ? `a${i}` : null,
      user_id: `s${i}`,
      name,
      variant_id: started ? variant : null,
      answers: started
        ? fakeAnswers(
            ws.content,
            variant,
            0.45 + (i % 5) * 0.12 + skill,
            submitted ? 1 : 0.2 + i * 0.07
          )
        : {},
      started_at: started ? iso(issuedAt + 20_000 * (i + 1)) : null,
      submitted_at: submitted ? iso(issuedAt + 60_000 * (mode === 'live' ? 3 + i : 8 + i)) : null,
      away_count: i === 4 ? 2 : i === 7 ? 1 : 0,
      captures: i === 7 ? 1 : 0,
      away_at: mode === 'live' && i === 7 ? iso(now - 30_000) : null,
    };
  });
  ISSUES.push({
    homeworkId: `h-${ws.id}${opts.courseId ? `-${opts.courseId}` : ''}`,
    worksheetId: ws.id,
    courseId,
    courseTitle: COURSE_TITLES[courseId] ?? 'Курс',
    title: ws.title,
    snapshot: JSON.parse(JSON.stringify(ws.content)),
    settings: {
      mode,
      timeLimitMin: 20,
      variants: 'random',
      reveal: 'full',
      retake: false,
      exitControl: true,
      closedAt: opts.closed ? iso(dueAt) : null,
    },
    dueAt: iso(dueAt),
    issuedAt: iso(issuedAt),
    canceledAt: null,
    attempts,
  });
}
addIssue(WS[0], 'homework', { closed: true, courseId: 'c2', daysAgo: 9, skill: 0.15 });
addIssue(WS[0], 'homework', { closed: false });
addIssue(WS[2], 'live', {});
addIssue(WS[4], 'homework', { closed: false, courseId: 'c1', daysAgo: 2 });

const status = (i: Issue) =>
  SET.issueStatus({ due_at: i.dueAt, canceled_at: i.canceledAt, settings: i.settings }) as
    | 'running'
    | 'overdue'
    | 'closed'
    | 'canceled';

function issueSummary(i: Issue): WorksheetIssue {
  const done = i.attempts.filter((a) => a.submitted_at);
  const scores = done.map((a) => R.scoreAttempt(i.snapshot, a).score as number);
  return {
    homeworkId: i.homeworkId,
    courseId: i.courseId,
    courseTitle: i.courseTitle,
    mode: i.settings.mode,
    status: status(i),
    dueAt: i.dueAt,
    issuedAt: i.issuedAt,
    assigned: i.attempts.length,
    submitted: done.length,
    avgScore: scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null,
  };
}

function find(id: string): Stored {
  const w = WS.find((x) => x.id === id);
  if (!w) throw new WebApiError('not_found', 404);
  return w;
}
function findIssue(id: string): Issue {
  const i = ISSUES.find((x) => x.homeworkId === id);
  if (!i) throw new WebApiError('not_found', 404);
  return i;
}

/** Урок «идёт сам»: при каждом запросе монитора ученики немного продвигаются */
function tick(i: Issue) {
  if (i.settings.mode !== 'live' || status(i) !== 'running') {
    if (status(i) === 'closed') {
      for (const a of i.attempts) {
        if (a.started_at && !a.submitted_at) a.submitted_at = i.settings.closedAt as string;
      }
    }
    return;
  }
  i.attempts.forEach((a, n) => {
    if (a.submitted_at || !a.variant_id) return;
    const gaps = listUnits(findVariant(i.snapshot, a.variant_id)!);
    const filled = Object.keys(a.answers).length;
    if (filled >= gaps.length) {
      a.submitted_at = iso(Date.now());
      return;
    }
    a.answers = fakeAnswers(
      i.snapshot,
      a.variant_id,
      0.5 + (n % 4) * 0.12,
      (filled + 2) / gaps.length
    );
  });
}

export const PreviewWorksheets = {
  list(courseId?: string): Promise<WorksheetRow[]> {
    return wait(
      WS.map((w) => {
        const live = ISSUES.filter((i) => i.worksheetId === w.id && !i.canceledAt);
        const byCourse = new Map<string, Issue>();
        for (const i of live) {
          const prev = byCourse.get(i.courseId);
          if (!prev || prev.issuedAt < i.issuedAt) byCourse.set(i.courseId, i);
        }
        const groups = [...byCourse.values()]
          .sort((a, b) => b.issuedAt.localeCompare(a.issuedAt))
          .map(issueSummary);
        const s = stats(w.content.variants[0]);
        return {
          id: w.id,
          title: w.title,
          courseId: w.courseId,
          courseTitle: w.courseTitle,
          tags: w.tags,
          summary: { lang: w.content.lang, variants: w.content.variants.length, ...s },
          source: 'paste' as const,
          createdAt: w.createdAt,
          updatedAt: w.updatedAt,
          issue: (courseId ? groups.find((g) => g.courseId === courseId) : groups[0]) ?? null,
          groups,
        };
      })
        .filter(
          (r) =>
            !courseId || r.courseId === courseId || r.groups.some((g) => g.courseId === courseId)
        )
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    );
  },

  get(id: string): Promise<Worksheet> {
    const w = find(id);
    return wait({
      ...w,
      errors: validate(w.content),
      issues: ISSUES.filter((i) => i.worksheetId === id)
        .reverse()
        .map(issueSummary),
    });
  },

  create(input: {
    courseId: string | null;
    title: string;
    tags?: string[];
    lang: Lang;
    markup?: string | null;
    exercises?: Content['variants'][number]['exercises'];
  }) {
    const content = emptyContent(input.lang);
    const parsed = input.markup ? parseMarkup(input.markup) : { exercises: [], errors: [] };
    content.variants[0].exercises = input.exercises ?? parsed.exercises;
    const id = nextId('ws');
    addWorksheet(
      id,
      input.courseId,
      input.courseId ? (COURSE_TITLES[input.courseId] ?? 'Курс') : null,
      input.title,
      content,
      0,
      input.tags ?? []
    );
    find(id).version = 1;
    return wait({ worksheet: find(id), markupErrors: parsed.errors });
  },

  /** Неверные формы: у Partizip II — типичные ошибки, иначе — заглушки */
  distractors(answer: string): Promise<string[]> {
    const options = answer.startsWith('ge')
      ? [`${answer.replace(/en$/, 't')}`, answer.replace(/^ge/, ''), `${answer}t`]
      : ['s', 'ed', 'ing'].map((end) => answer + end);
    return new Promise((r) => setTimeout(() => r(options), 800));
  },

  /** Распознанный лист: два места для проверки (на листе ошибка ученика, неразборчиво) */
  extract(lang: Lang): Promise<ExtractResult> {
    const parsed = parseMarkup(
      [
        '# Übung 1',
        '> Ergänze die Verben im Perfekt.',
        '1. Du [hast] zwei Jahre Englisch [gelernt]. (lernen)',
        '2. Wir {haben|sind} gestern Pizza gegessen.',
        '3. Er [hat] das Buch schon [gelesen]. (lesen)',
      ].join('\n')
    );
    const g = (n: number) =>
      parsed.exercises[0].items
        .flatMap((i) => partsOf(i))
        .filter((p): p is Gap => typeof p !== 'string')[n - 1].gap;
    const info = (
      n: number,
      sheet: string,
      ai: string,
      reason: ExtractGap['reason'],
      state: ExtractGap['state'] = 'clear'
    ) => ({
      gap: g(n),
      number: n,
      kind: (n === 3 ? 'choice' : 'write') as ExtractGap['kind'],
      sheet,
      ai,
      state,
      sure: true,
      reason,
      sentence:
        n === 2
          ? 'Du … zwei Jahre Englisch […]. (lernen)'
          : n === 5
            ? 'Er … das Buch schon […]. (lesen)'
            : '',
    });
    return new Promise((r) =>
      setTimeout(
        () =>
          r({
            title: lang === 'de' ? 'Perfekt mit haben' : 'Worksheet',
            exercises: parsed.exercises,
            gaps: [
              info(1, 'hast', 'hast', null),
              info(2, 'gelernd', 'gelernt', 'differs'),
              info(3, 'haben', 'haben', null),
              info(4, 'hat', 'hat', null),
              info(5, '', 'gelesen', 'illegible', 'illegible'),
            ],
            errors: [],
            sheetAnswers: 4,
          }),
        1500
      )
    );
  },

  save(input: { id: string; version: number; content: Content; title?: string; tags?: string[] }) {
    const w = find(input.id);
    if (w.version !== input.version) throw new WebApiError('unknown', 409, 'version');
    w.content = JSON.parse(JSON.stringify(input.content));
    if (input.title) w.title = input.title;
    if (input.tags) w.tags = [...input.tags];
    w.version += 1;
    w.updatedAt = iso(Date.now());
    return wait({ version: w.version, updatedAt: w.updatedAt, errors: validate(w.content) });
  },

  duplicate(id: string): Promise<Worksheet> {
    const w = find(id);
    const copy = nextId('ws');
    addWorksheet(copy, w.courseId, w.courseTitle, `${w.title} (копия)`, w.content, 0, w.tags);
    return wait(find(copy));
  },

  remove(id: string): Promise<void> {
    WS.splice(WS.indexOf(find(id)), 1);
    return wait(undefined);
  },

  copyVariant(id: string, version: number, from: string) {
    const w = find(id);
    if (w.version !== version) throw new WebApiError('unknown', 409, 'version');
    const out = copyVariant(w.content, from);
    if (!out) throw new WebApiError('unknown', 400, 'variant');
    w.content = out.content;
    w.version += 1;
    return wait({ content: w.content, version: w.version, variantId: out.variantId });
  },

  assign(input: AssignInput) {
    const w = find(input.worksheetId);
    if (validate(w.content).length) throw new WebApiError('unknown', 400, 'content');
    const groups = input.groups ?? [{ courseId: input.courseId ?? w.courseId ?? '' }];
    if (!groups[0]?.courseId) throw new WebApiError('unknown', 400, 'courseId');
    const plans = groups.map((g) => {
      const parsed = SET.parseAssign(
        { ...input, ...g },
        w.content.variants.map((v) => v.id)
      ) as { error?: string; dueAt: Date; settings: Issue['settings'] };
      if (parsed.error) throw new WebApiError('unknown', 400, parsed.error);
      return { courseId: g.courseId, parsed };
    });
    const homeworks = plans.map(({ courseId, parsed }) => {
      const homeworkId = nextId('h');
      const count = input.userIds ? input.userIds.length : 8;
      ISSUES.push({
        homeworkId,
        worksheetId: w.id,
        courseId,
        courseTitle: COURSE_TITLES[courseId] ?? 'Курс',
        title: w.title,
        snapshot: JSON.parse(JSON.stringify(w.content)),
        settings: parsed.settings,
        dueAt: parsed.dueAt.toISOString(),
        issuedAt: iso(Date.now()),
        canceledAt: null,
        attempts: NAMES.slice(0, count).map((name, i) => ({
          id: i < count - 2 ? `n${i}` : null,
          user_id: `s${i}`,
          name,
          variant_id: i < count - 2 ? w.content.variants[i % w.content.variants.length].id : null,
          answers: {},
          started_at: i < count - 2 ? iso(Date.now()) : null,
          submitted_at: null,
          away_count: 0,
          away_at: null,
        })),
      });
      return {
        id: homeworkId,
        courseId,
        mode: parsed.settings.mode,
        dueAt: parsed.dueAt.toISOString(),
      };
    });
    return wait({ homework: homeworks[0], homeworks });
  },

  results(homeworkId: string): Promise<WorksheetResults> {
    const i = findIssue(homeworkId);
    tick(i);
    const students = i.attempts.map((a) => {
      const st = R.attemptStatus(a) as 'not_started' | 'writing' | 'submitted';
      const scored = a.variant_id ? R.scoreAttempt(i.snapshot, a) : null;
      return {
        userId: a.user_id,
        name: a.name,
        status: st,
        variant: a.variant_id,
        filled: R.filledCount(a.answers) as number,
        total: a.variant_id ? listUnits(findVariant(i.snapshot, a.variant_id)).length : null,
        score: st === 'submitted' && scored ? scored.score : null,
        points: st === 'submitted' && scored ? scored.points : null,
        startedAt: a.started_at,
        deadlineAt: null,
        submittedAt: a.submitted_at,
        minutes:
          a.started_at && a.submitted_at
            ? Math.round((Date.parse(a.submitted_at) - Date.parse(a.started_at)) / 60000)
            : null,
        awayCount: a.away_count,
        captures: a.captures ?? 0,
        away: !!a.away_at,
      };
    });
    const done = students.filter((s) => s.status === 'submitted');
    return wait({
      issue: {
        homeworkId,
        worksheetId: i.worksheetId,
        title: i.title,
        lang: i.snapshot.lang,
        mode: i.settings.mode,
        status: status(i),
        dueAt: i.dueAt,
        issuedAt: i.issuedAt,
        timeLimitMin: i.settings.timeLimitMin,
        closedAt: (i.settings.closedAt as string) ?? null,
        settings: i.settings,
      },
      totals: {
        assigned: students.length,
        submitted: done.length,
        writing: students.filter((s) => s.status === 'writing').length,
        notStarted: students.filter((s) => s.status === 'not_started').length,
        avgScore: done.length
          ? Math.round(done.reduce((n, s) => n + (s.score ?? 0), 0) / done.length)
          : null,
      },
      students,
      gaps: R.gapStats(
        i.snapshot,
        i.attempts.filter((a) => a.variant_id)
      ),
    });
  },

  async compare(id: string): Promise<WorksheetCompare> {
    const w = find(id);
    const seen = new Set<string>();
    const last = ISSUES.filter((i) => i.worksheetId === id && status(i) !== 'canceled')
      .sort((a, b) => Date.parse(b.issuedAt) - Date.parse(a.issuedAt))
      .filter((i) => (seen.has(i.courseId) ? false : (seen.add(i.courseId), true)));
    const issues = [];
    for (const i of last) {
      const r = await this.results(i.homeworkId);
      issues.push({
        ...r.issue,
        courseId: i.courseId,
        courseTitle: i.courseTitle,
        totals: r.totals,
        gaps: r.gaps,
      });
    }
    return wait({ worksheet: { id, title: w.title }, ...R.compareGroups(issues) });
  },

  attempt(homeworkId: string, studentId: string): Promise<Attempt | null> {
    const i = findIssue(homeworkId);
    const a = i.attempts.find((x) => x.user_id === studentId);
    if (!a || !a.variant_id) return wait(null);
    const scored = R.scoreAttempt(i.snapshot, a);
    return wait({
      status: R.attemptStatus(a),
      variant: a.variant_id,
      startedAt: a.started_at!,
      submittedAt: a.submitted_at,
      score: a.submitted_at ? scored.score : null,
      points: scored.points,
      maxPoints: scored.maxPoints,
      awayCount: a.away_count,
      captures: a.captures ?? 0,
      // Разбор — теми же правилами, что на сервере (сборка тоже, Tests 33)
      gaps: R.attemptReview(i.snapshot, a).gaps,
    });
  },

  accept(homeworkId: string, gapId: string, answer: AcceptValue, apply: boolean) {
    const i = findIssue(homeworkId);
    const plan = R.planAccept(i.snapshot, gapId, answer, i.attempts) as {
      error?: string;
      snapshot: Content;
      changes: AcceptPlan['changes'];
    };
    if (plan.error) throw new WebApiError('unknown', 400, plan.error);
    if (apply) i.snapshot = plan.snapshot;
    return wait({ applied: apply, affected: plan.changes.length, changes: plan.changes });
  },

  close(homeworkId: string) {
    const i = findIssue(homeworkId);
    i.settings.closedAt = iso(Date.now());
    const open = i.attempts.filter((a) => a.started_at && !a.submitted_at);
    open.forEach((a) => (a.submitted_at = i.settings.closedAt as string));
    return wait({ closedAt: i.settings.closedAt as string, submittedNow: open.length });
  },

  extend(homeworkId: string, minutes: number) {
    const i = findIssue(homeworkId);
    i.dueAt = iso(Date.parse(i.dueAt) + minutes * 60_000);
    return wait({ dueAt: i.dueAt });
  },

  cancel(homeworkId: string) {
    findIssue(homeworkId).canceledAt = iso(Date.now());
    return wait(undefined);
  },

  /** В превью файла нет: exceljs в браузер не тянем */
  exportXlsx(homeworkId: string) {
    findIssue(homeworkId);
    return wait(false);
  },
};
