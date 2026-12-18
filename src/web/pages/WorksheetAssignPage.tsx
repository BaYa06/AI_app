/**
 * «Выдать тест» (plan/new/test_builder.md, Tests 12; макет T5, решения 16–17). Сначала способ:
 * «Задание со сроком» или «На уроке, сейчас». Время — кнопки 5…60 минут или своё число 1–180,
 * на уроке обязательно. Дальше кому, варианты, срок (у задания), что видит ученик после сдачи,
 * пересдача, контроль выхода. С ошибками в тесте выдать нельзя.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { CalendarClock, Check, Copy, Presentation } from 'lucide-react-native';
import { useThemeColors } from '@/store';
import { alpha, borderRadius, spacing, typography } from '@/constants';
import { Text } from '@/components/common/Text';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Chip, Switch } from '@/components/ui/Controls';
import { toast } from '@/components/ui/Toast';
import type { IconComponent } from '@/components/ui/types';
import { defaultDue, duePresets } from '@/components/teacher/newHomework';
import { WebApiError, describeApiError } from '../api';
import { navigate, useQuery } from '../router';
import { useCourses } from '../data/CoursesContext';
import { TeacherData } from '../data/teacher';
import { WorksheetData, type Worksheet } from '../data/worksheet';
import { useLoad } from '../useLoad';
import { useSingleFlight } from '../ui/useSingleFlight';
import { Avatar, PageHeader, SectionLabel } from '../ui/kit';
import { Banner, ErrorPage, LoadingPage } from '../ui/states';
import { DueInput } from '../courses/DueInput';
import { TIME_PRESETS, needsNewApp, recommendedMinutes, validate } from '../worksheet/model';
import { addVariant } from '../worksheet/editorLogic';
import {
  REVEAL_OPTIONS,
  assignButtonText,
  assignErrorText,
  assignProblem,
  assignSummary,
  SCREEN_GUARD_NOTE,
  earlierGroups,
  initialGroups,
  parseMinutes,
  toAssignInput,
  type AssignForm,
} from '../worksheet/assignLogic';

export function WorksheetAssignPage({ worksheetId }: { worksheetId: string }) {
  const ws = useLoad(() => WorksheetData.get(worksheetId), [worksheetId]);
  if (ws.error && !ws.data) return <ErrorPage error={ws.error} onRetry={ws.reload} />;
  if (!ws.data) return <LoadingPage />;
  return <AssignForm worksheet={ws.data} />;
}

function AssignForm({ worksheet }: { worksheet: Worksheet }) {
  const colors = useThemeColors();
  const { courses } = useCourses();
  const query = useQuery();
  const queryCourseId = query.get('courseId');
  // Кому: группы (Tests 26). Одна — можно выбрать учеников; несколько — у каждой свой срок
  const [groups, setGroups] = useState<string[]>(() =>
    initialGroups(
      queryCourseId,
      worksheet.courseId,
      (courses ?? []).map((c) => c.id)
    )
  );
  const [groupsTouched, setGroupsTouched] = useState(false);
  useEffect(() => {
    if (courses && !groupsTouched && groups.length === 0) {
      setGroups(
        initialGroups(
          queryCourseId,
          worksheet.courseId,
          courses.map((c) => c.id)
        )
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [courses]);
  const single = groups.length === 1 ? groups[0] : null;
  const first = groups[0] ?? null;
  const courseTitle = (id: string) => courses?.find((c) => c.id === id)?.title ?? 'Группа';
  const members = useLoad(
    () => (single ? TeacherData.members(single) : Promise.resolve(null)),
    [single]
  );
  const schedule = useLoad(
    () => (first ? TeacherData.schedule(first) : Promise.resolve(null)),
    [first]
  );
  const [dues, setDues] = useState<Record<string, Date>>({});
  const [copying, setCopying] = useState(false);
  const earlier = earlierGroups(worksheet.issues, groups);

  const content = worksheet.content;
  const variantIds = content.variants.map((v) => v.id);
  const advice = Math.max(...content.variants.map((v) => recommendedMinutes(v)));
  const errors = useMemo(() => validate(content), [content]);

  const [now, setNow] = useState(() => new Date());
  const [form, setForm] = useState<AssignForm>(() => ({
    mode: 'live',
    timed: false,
    minutes: TIME_PRESETS.find((m) => m >= advice) ?? Math.min(advice, 180),
    variants: 'random',
    pickAll: true,
    picked: [],
    due: defaultDue(new Date(), null),
    reveal: 'full',
    retake: false,
    exitControl: true,
    exitLock: true,
  }));
  const [custom, setCustom] = useState('');
  const [dueTouched, setDueTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const once = useSingleFlight();

  // Часы для «конец в 14:35» — раз в 20 секунд
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 20_000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    if (schedule.data && !dueTouched) {
      setForm((f) => ({ ...f, due: defaultDue(new Date(), schedule.data) }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [schedule.data]);

  if (single && members.error && !members.data) {
    return <ErrorPage error={members.error} onRetry={members.reload} />;
  }
  if (!courses || (single && !members.data)) return <LoadingPage />;

  const students = single ? (members.data ?? []) : [];
  const count = form.pickAll ? students.length : form.picked.length;
  const dueOf = (id: string) => dues[id] ?? form.due;
  const problem = assignProblem(form, {
    students: single ? students.length : null,
    errors: errors.length,
    now,
    groups: groups.length,
    dues: groups.length > 1 ? groups.map(dueOf) : undefined,
  });
  const toggleGroup = (id: string) => {
    setGroupsTouched(true);
    set({ pickAll: true, picked: [] });
    setGroups((g) => (g.includes(id) ? g.filter((x) => x !== id) : [...g, id]));
  };

  // Один вариант, а тест уже писала другая группа: копия варианта → редактор
  const makeVariantB = () =>
    once(async () => {
      const out = addVariant(content, content.variants[0].id);
      if (!out) return;
      setCopying(true);
      try {
        await WorksheetData.save({
          id: worksheet.id,
          version: worksheet.version,
          content: out.content,
        });
        toast.success(`Вариант ${out.variantId} готов — поменяй в нём слова`);
        navigate(`/worksheets/${worksheet.id}?variant=${out.variantId}`);
      } catch (e) {
        setError(describeApiError(e));
        setCopying(false);
      }
    });
  const set = (patch: Partial<AssignForm>) => setForm((f) => ({ ...f, ...patch }));
  const presets = duePresets(now, schedule.data ?? null);
  const showTime = form.mode === 'live' || form.timed;

  const submit = () =>
    once(async () => {
      if (problem) return;
      setSaving(true);
      setError(null);
      try {
        const issued = await WorksheetData.assign(toAssignInput(worksheet.id, form, groups, dues));
        const out = issued[0];
        if (issued.length > 1) {
          toast.success(
            out.mode === 'live'
              ? `Тест начался в ${issued.length} группах. Код каждой группы — на её странице «Урок идёт»`
              : `Тест выдан ${issued.length} группам`
          );
          navigate(`/worksheets/${worksheet.id}`, { replace: true });
          return;
        }
        toast.success(out.mode === 'live' ? 'Тест начался' : 'Тест выдан');
        navigate(
          `/worksheets/${worksheet.id}/${out.mode === 'live' ? 'live' : 'results'}/${out.id}`,
          { replace: true }
        );
      } catch (e) {
        const reason = e instanceof WebApiError ? e.serverError : undefined;
        setError(assignErrorText(reason) ?? describeApiError(e));
        setSaving(false);
      }
    });

  return (
    <View>
      <PageHeader
        title="Выдать тест"
        subtitle={[worksheet.title, single ? courseTitle(single) : null]
          .filter(Boolean)
          .join(' · ')}
        back={{ label: 'Редактор', path: `/worksheets/${worksheet.id}` }}
      />
      <View style={styles.layout}>
        <View style={styles.main}>
          <Banner
            text={
              needsNewApp(content)
                ? 'В тесте есть банк слов или «Собрать предложение»: его увидят только ученики с новой версией Flashly, где эти задания уже есть. Со старой версией теста в списке не будет — попроси учеников обновить приложение.'
                : 'Тест увидят ученики с последней версией Flashly — им придёт уведомление.'
            }
          />

          <View style={{ gap: spacing.s }}>
            <SectionLabel>Группы</SectionLabel>
            {courses.length ? (
              <View style={styles.chips}>
                {courses.map((c) => (
                  <Chip
                    key={c.id}
                    label={c.title}
                    selected={groups.includes(c.id)}
                    onPress={() => toggleGroup(c.id)}
                  />
                ))}
              </View>
            ) : (
              <Text variant="bodySmall" color="secondary">
                Сначала создай курс — тест выдают группе курса.
              </Text>
            )}
            <Text variant="caption" color="secondary">
              Можно выбрать несколько: каждая группа получит тест со своим сроком.
            </Text>
            {earlier.length ? (
              <View style={[styles.note, { backgroundColor: alpha(colors.warning, 10) }]}>
                <Text variant="bodySmall">
                  {`Этот тест уже писала ${earlier.slice(0, 2).join(', ')}${earlier.length > 2 ? ` и ещё ${earlier.length - 2}` : ''}. Ответы могли дойти до новой группы.`}
                </Text>
                {variantIds.length === 1 ? (
                  <Button
                    size="s"
                    variant="secondary"
                    icon={Copy}
                    title="Сделать вариант B"
                    loading={copying}
                    onPress={() => {
                      makeVariantB().catch(() => undefined);
                    }}
                  />
                ) : (
                  <Text variant="caption" color="secondary">
                    {`В тесте ${variantIds.length} варианта — выдай «поровну» или вариант, который та группа не писала.`}
                  </Text>
                )}
              </View>
            ) : null}
          </View>

          <View style={{ gap: spacing.s }}>
            <SectionLabel>Как проходят</SectionLabel>
            <View style={styles.modes}>
              <ModeCard
                icon={Presentation}
                title="На уроке, сейчас"
                text="Все начинают сразу, конец общий. Ты видишь, кто сколько заполнил, можешь добавить минуты или закончить."
                selected={form.mode === 'live'}
                onPress={() => set({ mode: 'live' })}
              />
              <ModeCard
                icon={CalendarClock}
                title="Задание со сроком"
                text="Каждый проходит, когда удобно, до срока. Время на тест — по желанию."
                selected={form.mode === 'homework'}
                onPress={() => set({ mode: 'homework' })}
              />
            </View>
          </View>

          <View style={{ gap: spacing.s }}>
            <SectionLabel>Время на тест</SectionLabel>
            {form.mode === 'homework' ? (
              <ToggleRow
                label="Ограничить время"
                note="Отсчёт идёт с момента, когда ученик открыл тест"
                value={form.timed}
                onChange={(timed) => set({ timed })}
              />
            ) : null}
            {showTime ? (
              <>
                <View style={styles.chips}>
                  {TIME_PRESETS.map((m) => (
                    <Chip
                      key={m}
                      label={`${m} мин`}
                      selected={form.minutes === m && !custom}
                      onPress={() => {
                        setCustom('');
                        set({ minutes: m });
                      }}
                    />
                  ))}
                  <View style={styles.custom}>
                    <input
                      inputMode="numeric"
                      aria-label="Своё время, минут"
                      placeholder="своё"
                      value={custom}
                      onChange={(e) => {
                        const v = e.currentTarget.value.replace(/\D/g, '').slice(0, 3);
                        setCustom(v);
                        set({ minutes: v ? parseMinutes(v) : null });
                      }}
                      style={{
                        font: 'inherit',
                        fontSize: typography.body.fontSize,
                        color: colors.textPrimary,
                        background: colors.surface,
                        border: `1px solid ${custom ? colors.primary : colors.border}`,
                        borderRadius: borderRadius.full,
                        padding: `${spacing.xs}px ${spacing.s}px`,
                        width: 72,
                        textAlign: 'center',
                        outline: 'none',
                      }}
                    />
                    <Text variant="bodySmall" color="secondary">
                      мин
                    </Text>
                  </View>
                </View>
                <Text
                  variant="caption"
                  style={{
                    color:
                      custom && form.minutes === null ? colors.errorText : colors.textSecondary,
                  }}
                >
                  {custom && form.minutes === null
                    ? 'От 1 до 180 минут'
                    : `Советуем ${advice} мин: по 30 секунд на пропуск «пишет» и 15 — на выбор.`}
                </Text>
              </>
            ) : null}
          </View>

          {form.mode === 'homework' ? (
            <View style={{ gap: spacing.s }}>
              <SectionLabel>Срок</SectionLabel>
              <View style={styles.chips}>
                {presets.map((p) => (
                  <Chip
                    key={p.key}
                    label={p.label}
                    selected={p.date.getTime() === form.due.getTime()}
                    onPress={() => {
                      setDueTouched(true);
                      set({ due: p.date });
                    }}
                  />
                ))}
              </View>
              <DueInput
                value={form.due}
                onChange={(d) => {
                  setDueTouched(true);
                  set({ due: d });
                }}
              />
              {groups.length > 1 ? (
                <Card padding="none">
                  {groups.map((id, i) => (
                    <View
                      key={id}
                      style={[
                        styles.dueRow,
                        i > 0 && { borderTopWidth: 1, borderTopColor: colors.border },
                      ]}
                    >
                      <Text variant="body" numberOfLines={1} style={{ flex: 1 }}>
                        {courseTitle(id)}
                      </Text>
                      <DueInput
                        value={dueOf(id)}
                        onChange={(d) => setDues((m) => ({ ...m, [id]: d }))}
                      />
                    </View>
                  ))}
                </Card>
              ) : null}
              {groups.length > 1 ? (
                <Text variant="caption" color="secondary">
                  Общий срок сверху — для всех групп; строкой ниже можно дать группе свой.
                </Text>
              ) : null}
            </View>
          ) : null}

          {single ? (
            <View style={{ gap: spacing.s }}>
              <SectionLabel>Кому</SectionLabel>
              <View style={styles.chips}>
                <Chip
                  label={`Все ученики · ${students.length}`}
                  selected={form.pickAll}
                  onPress={() => set({ pickAll: true })}
                />
                <Chip
                  label="Выбрать"
                  selected={!form.pickAll}
                  onPress={() => set({ pickAll: false })}
                />
              </View>
              {!form.pickAll ? (
                <Card padding="none">
                  {students.map((m, i) => {
                    const on = form.picked.includes(m.id);
                    return (
                      <Pressable
                        key={m.id}
                        role="checkbox"
                        accessibilityState={{ checked: on }}
                        accessibilityLabel={m.displayName}
                        onPress={() =>
                          set({
                            picked: on
                              ? form.picked.filter((id) => id !== m.id)
                              : [...form.picked, m.id],
                          })
                        }
                        style={[
                          styles.studentRow,
                          i > 0 && { borderTopWidth: 1, borderTopColor: colors.border },
                        ]}
                      >
                        <View
                          style={[
                            styles.box,
                            {
                              borderColor: on ? colors.primary : colors.border,
                              backgroundColor: on ? colors.primary : 'transparent',
                            },
                          ]}
                        >
                          {on ? <Check size={14} color={colors.surface} /> : null}
                        </View>
                        <Avatar name={m.displayName} avatarKey={m.avatarKey} size={28} />
                        <Text variant="body" numberOfLines={1} style={{ flex: 1 }}>
                          {m.displayName}
                        </Text>
                      </Pressable>
                    );
                  })}
                </Card>
              ) : null}
            </View>
          ) : null}

          {variantIds.length > 1 ? (
            <View style={{ gap: spacing.s }}>
              <SectionLabel>Варианты</SectionLabel>
              <View style={styles.chips}>
                <Chip
                  label={`${variantIds.join(' и ')} поровну`}
                  selected={form.variants === 'random'}
                  onPress={() => set({ variants: 'random' })}
                />
                {variantIds.map((id) => (
                  <Chip
                    key={id}
                    label={`Всем ${id}`}
                    selected={form.variants === id}
                    onPress={() => set({ variants: id })}
                  />
                ))}
              </View>
              <Text variant="caption" color="secondary">
                Поровну — соседи по парте получат разные варианты.
              </Text>
            </View>
          ) : null}

          <View style={{ gap: spacing.s }}>
            <SectionLabel>После сдачи ученик видит</SectionLabel>
            {REVEAL_OPTIONS.map((o) => (
              <Pressable
                key={o.key}
                role="radio"
                accessibilityState={{ selected: form.reveal === o.key }}
                accessibilityLabel={`${o.label}. ${o.note}`}
                onPress={() => set({ reveal: o.key })}
                style={styles.radioRow}
              >
                <View
                  style={[
                    styles.radio,
                    { borderColor: form.reveal === o.key ? colors.primary : colors.border },
                  ]}
                >
                  {form.reveal === o.key ? (
                    <View style={[styles.radioDot, { backgroundColor: colors.primary }]} />
                  ) : null}
                </View>
                <View style={{ flex: 1 }}>
                  <Text variant="body">{o.label}</Text>
                  <Text variant="caption" color="secondary">
                    {o.note}
                  </Text>
                </View>
              </Pressable>
            ))}
          </View>

          <View style={{ gap: spacing.s }}>
            <SectionLabel>Ещё</SectionLabel>
            <ToggleRow
              label="Отмечать выходы из приложения"
              note="В итогах будет видно, кто сворачивал Flashly во время теста"
              value={form.exitControl}
              onChange={(exitControl) => set({ exitControl })}
            />
            {form.mode === 'live' && form.exitControl ? (
              <ToggleRow
                label="Выход завершает тест"
                note="Как в экзамене: ушёл из Flashly дольше 3 секунд — тест сдаётся с тем, что успел. Шторка и Пункт управления не считаются"
                value={form.exitLock}
                onChange={(exitLock) => set({ exitLock })}
              />
            ) : null}
            <ToggleRow
              label="Можно пройти ещё раз"
              note="После сдачи ученик может пройти тест заново"
              value={form.retake}
              onChange={(retake) => set({ retake })}
            />
            <Text variant="bodySmall" color="secondary">
              {SCREEN_GUARD_NOTE}
            </Text>
          </View>
        </View>

        <View style={styles.side}>
          <Card style={{ gap: spacing.s }}>
            <Text variant="h3">Что получится</Text>
            {assignSummary(form, { now, variantIds }).map((line) => (
              <Text key={line} variant="body" color="secondary">
                {line}
              </Text>
            ))}
            {errors.length ? (
              <View style={[styles.note, { backgroundColor: alpha(colors.error, 10) }]}>
                <Text variant="bodySmall" style={{ color: colors.errorText }}>
                  {`В тесте ${errors.length} ${errors.length === 1 ? 'ошибка' : 'ошибки'}: ${errors[0].message}`}
                </Text>
                <Button
                  size="s"
                  variant="secondary"
                  title="Открыть редактор"
                  onPress={() => navigate(`/worksheets/${worksheet.id}`)}
                />
              </View>
            ) : null}
            {error ? (
              <Text variant="bodySmall" color="error" accessibilityRole="alert">
                {error}
              </Text>
            ) : null}
            <Button
              title={assignButtonText(form.mode, count, groups.length)}
              fullWidth
              loading={saving}
              disabled={!!problem}
              onPress={() => {
                submit().catch(() => undefined);
              }}
            />
            {problem ? (
              <Text variant="caption" color="secondary" align="center">
                {problem}
              </Text>
            ) : null}
          </Card>
        </View>
      </View>
    </View>
  );
}

function ModeCard({
  icon: Icon,
  title,
  text,
  selected,
  onPress,
}: {
  icon: IconComponent;
  title: string;
  text: string;
  selected: boolean;
  onPress: () => void;
}) {
  const colors = useThemeColors();
  return (
    <Pressable
      role="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={`${title}. ${text}`}
      onPress={onPress}
      style={(state) => [
        styles.mode,
        {
          borderColor: selected ? colors.primary : colors.border,
          backgroundColor: selected
            ? alpha(colors.primary, 10)
            : (state as { hovered?: boolean }).hovered
              ? colors.surfaceMuted
              : colors.surface,
        },
      ]}
    >
      <Icon size={24} color={selected ? colors.primary : colors.textSecondary} />
      <Text variant="label">{title}</Text>
      <Text variant="bodySmall" color="secondary">
        {text}
      </Text>
    </Pressable>
  );
}

function ToggleRow({
  label,
  note,
  value,
  onChange,
}: {
  label: string;
  note: string;
  value: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <View style={styles.toggle}>
      <View style={{ flex: 1 }}>
        <Text variant="body">{label}</Text>
        <Text variant="caption" color="secondary">
          {note}
        </Text>
      </View>
      <Switch value={value} onValueChange={onChange} accessibilityLabel={label} />
    </View>
  );
}

const styles = StyleSheet.create({
  layout: { flexDirection: 'row', gap: spacing.l, alignItems: 'flex-start' },
  main: { flex: 1, gap: spacing.l, minWidth: 0, maxWidth: 720 },
  side: { width: 340, position: 'sticky' as unknown as 'relative', top: spacing.l },
  modes: { flexDirection: 'row', gap: spacing.s },
  mode: {
    flex: 1,
    gap: spacing.xs,
    padding: spacing.m,
    borderWidth: 1,
    borderRadius: borderRadius.l,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, alignItems: 'center' },
  custom: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  toggle: { flexDirection: 'row', alignItems: 'center', gap: spacing.s, maxWidth: 560 },
  studentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.s,
    paddingHorizontal: spacing.m,
    minHeight: 52,
  },
  box: {
    width: 20,
    height: 20,
    borderRadius: borderRadius.s,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.s,
    paddingHorizontal: spacing.m,
    paddingVertical: spacing.xs,
    minHeight: 52,
  },
  radioRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.s, minHeight: 44 },
  radio: {
    width: 20,
    height: 20,
    borderRadius: borderRadius.full,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioDot: { width: 10, height: 10, borderRadius: borderRadius.full },
  note: {
    gap: spacing.xs,
    padding: spacing.s,
    borderRadius: borderRadius.m,
    alignItems: 'flex-start',
  },
});
