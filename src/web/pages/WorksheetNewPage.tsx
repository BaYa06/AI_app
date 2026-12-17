/**
 * «Новый тест» (plan/new/test_builder.md, Tests 9; макет T2): название, курс, язык и с чего начать —
 * фото (Tests 21, PhotoImport), вставить текст, с нуля. Вставленный текст сразу разбирается теми же правилами,
 * что у сервера (parseMarkup): справа видно, что получится, и строки с ошибками разметки.
 */
import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Camera, ClipboardPaste, FilePlus2 } from 'lucide-react-native';
import { useThemeColors } from '@/store';
import { alpha, borderRadius, spacing } from '@/constants';
import { Text } from '@/components/common/Text';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Controls';
import { TextField } from '@/components/ui/TextField';
import { toast } from '@/components/ui/Toast';
import type { IconComponent } from '@/components/ui/types';
import { WebApiError, describeApiError } from '../api';
import { navigate, useQuery } from '../router';
import { useCourses } from '../data/CoursesContext';
import { WorksheetData } from '../data/worksheet';
import { useSingleFlight } from '../ui/useSingleFlight';
import { ErrorPage, LoadingPage } from '../ui/states';
import { PageHeader, SectionLabel } from '../ui/kit';
import { parseMarkup, stats, type Lang } from '../worksheet/model';
import { MARKUP_EXAMPLE, MarkupHelp } from '../worksheet/MarkupHelp';
import { SentenceText } from '../worksheet/SentenceText';
import { TagsEditor } from '../worksheet/TagsEditor';
import { summaryText } from '../worksheet/listLogic';
import { PhotoImport } from '../worksheet/PhotoImport';
import {
  buildExercises,
  defaultSource,
  openCount,
  type AnswerSource,
  type Decision,
  type ExtractResult,
} from '../worksheet/photoLogic';

type Start = 'photo' | 'paste' | 'scratch';
const MAX_TITLE = 80;
const LANG_KEY = 'teach.worksheet.lang';

function savedLang(): Lang {
  try {
    return window.localStorage.getItem(LANG_KEY) === 'de' ? 'de' : 'en';
  } catch {
    return 'en';
  }
}

export function newWorksheetError(reason: string | undefined): string | null {
  if (reason === 'title') return `Название — от 1 до ${MAX_TITLE} символов.`;
  if (reason === 'lang') return 'Выбери язык теста.';
  if (reason === 'markup' || reason === 'size') {
    return 'Текст слишком длинный. Раздели его на два теста.';
  }
  return null;
}

export function WorksheetNewPage() {
  const colors = useThemeColors();
  const { courses, coursesError, reloadCourses } = useCourses();
  const query = useQuery();
  const [courseId, setCourseId] = useState<string | null>(query.get('courseId'));
  const [title, setTitle] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [lang, setLang] = useState<Lang>(savedLang);
  const [start, setStart] = useState<Start>('paste');
  const [markup, setMarkup] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [photo, setPhoto] = useState<ExtractResult | null>(null);
  const [source, setSource] = useState<AnswerSource>('ai');
  const [decisions, setDecisions] = useState<Record<string, Decision>>({});
  const once = useSingleFlight();

  const parsedMarkup = useMemo(() => parseMarkup(markup, { lang }), [markup, lang]);
  const photoExercises = useMemo(
    () => (photo ? buildExercises(photo, source, decisions) : []),
    [photo, source, decisions]
  );
  const parsed = start === 'photo' ? { exercises: photoExercises, errors: [] } : parsedMarkup;
  const parsedStats = useMemo(
    () => stats({ id: 'A', exercises: parsed.exercises }),
    [parsed.exercises]
  );
  const reviewLeft = photo ? openCount(photo, source, decisions) : 0;

  const onPhoto = (r: ExtractResult | null) => {
    setPhoto(r);
    setDecisions({});
    if (r) setSource(defaultSource(r));
  };

  if (!courses) {
    return coursesError ? (
      <ErrorPage error={coursesError} onRetry={reloadCourses} />
    ) : (
      <LoadingPage />
    );
  }
  // Курс необязателен (Tests 25): тест живёт в «Моих тестах», курс — только «где создан»
  const course = courses.find((c) => c.id === courseId) ?? null;
  const back = course
    ? { label: course.title, path: `/courses/${course.id}?tab=worksheets` }
    : { label: 'Мои тесты', path: '/worksheets' };

  const autoTitle =
    start === 'photo' ? photo?.title?.trim() || '' : parsed.exercises[0]?.title?.trim() || '';
  const finalTitle = (title.trim() || (start !== 'scratch' ? autoTitle : '')).slice(0, MAX_TITLE);
  const problem = !finalTitle
    ? 'Напиши название теста'
    : start === 'photo' && !photo
      ? 'Добавь фото листа и нажми «Распознать»'
      : start === 'paste' && parsedStats.gaps + parsedStats.order === 0
        ? 'Вставь текст с пропусками в скобках или предложения «перевод = слова»'
        : null;

  const create = () =>
    once(async () => {
      if (problem) return;
      setSaving(true);
      setError(null);
      try {
        window.localStorage.setItem(LANG_KEY, lang);
      } catch {
        // приватный режим браузера — язык просто не запомнится
      }
      try {
        const out = await WorksheetData.create({
          courseId: course?.id ?? null,
          title: finalTitle,
          tags,
          lang,
          ...(start === 'photo'
            ? { exercises: photoExercises, source: 'photo' as const }
            : {
                markup: start === 'paste' ? markup : null,
                source: start === 'paste' ? ('paste' as const) : ('manual' as const),
              }),
        });
        const skipped =
          out.markupErrors.length + (start === 'photo' ? (photo?.errors.length ?? 0) : 0);
        toast.success(
          skipped ? `Тест создан. Пропущено строк с ошибками: ${skipped}` : 'Тест создан'
        );
        navigate(`/worksheets/${out.worksheet.id}`, { replace: true });
      } catch (e) {
        const reason = e instanceof WebApiError ? e.serverError : undefined;
        setError(newWorksheetError(reason) ?? describeApiError(e));
        setSaving(false);
      }
    });

  return (
    <View>
      <PageHeader title="Новый тест" subtitle={course?.title ?? null} back={back} />
      <View style={styles.layout}>
        <View style={styles.main}>
          <View style={{ gap: spacing.s }}>
            <SectionLabel>Название</SectionLabel>
            <TextField
              value={title}
              onChangeText={setTitle}
              placeholder={autoTitle || 'Например, Perfekt mit haben'}
              maxLength={MAX_TITLE}
              accessibilityLabel="Название теста"
            />
          </View>

          <View style={{ gap: spacing.s }}>
            <SectionLabel>Метки</SectionLabel>
            <TagsEditor tags={tags} onChange={setTags} />
            <Text variant="caption" color="secondary">
              Необязательно. Например, уровень и тема: по ним тест легко найти в «Моих тестах».
            </Text>
          </View>

          {courses.length > 0 ? (
            <View style={{ gap: spacing.s }}>
              <SectionLabel>Курс</SectionLabel>
              <View style={styles.chips}>
                <Chip
                  label="Без курса"
                  selected={course === null}
                  onPress={() => setCourseId(null)}
                />
                {courses.map((c) => (
                  <Chip
                    key={c.id}
                    label={c.title}
                    selected={course?.id === c.id}
                    onPress={() => setCourseId(c.id)}
                  />
                ))}
              </View>
              <Text variant="caption" color="secondary">
                Тест можно выдать любой группе — курс здесь только для порядка.
              </Text>
            </View>
          ) : null}

          <View style={{ gap: spacing.s }}>
            <SectionLabel>Язык теста</SectionLabel>
            <View style={styles.chips}>
              <Chip label="Английский" selected={lang === 'en'} onPress={() => setLang('en')} />
              <Chip label="Немецкий" selected={lang === 'de'} onPress={() => setLang('de')} />
            </View>
            {lang === 'en' && start === 'paste' && /[äöüß]/i.test(markup) ? (
              <Text variant="bodySmall" style={{ color: colors.warningText }}>
                В тексте есть ä, ö, ü или ß — может, это немецкий?
              </Text>
            ) : null}
            <Text variant="caption" color="secondary">
              {lang === 'de'
                ? 'У немецкого ä, ö, ü можно писать как ae, oe, ue, а ß — как ss. Язык потом не меняется.'
                : 'Язык задаёт правила проверки и потом не меняется.'}
            </Text>
          </View>

          <View style={{ gap: spacing.s }}>
            <SectionLabel>С чего начать</SectionLabel>
            <View style={styles.starts}>
              <StartCard
                icon={Camera}
                title="Из фото"
                text="Сфотографируй лист — ИИ соберёт тест, ты проверишь спорные места."
                selected={start === 'photo'}
                onPress={() => setStart('photo')}
              />
              <StartCard
                icon={ClipboardPaste}
                title="Вставить текст"
                text="Скопируй упражнения из документа и отметь пропуски скобками."
                selected={start === 'paste'}
                onPress={() => setStart('paste')}
              />
              <StartCard
                icon={FilePlus2}
                title="С нуля"
                text="Пустой тест: пиши предложения и выделяй пропуски в редакторе."
                selected={start === 'scratch'}
                onPress={() => setStart('scratch')}
              />
            </View>
          </View>

          {start === 'paste' ? (
            <View style={{ gap: spacing.s }}>
              <SectionLabel>Текст теста</SectionLabel>
              <TextField
                value={markup}
                onChangeText={setMarkup}
                multiline
                placeholder={MARKUP_EXAMPLE}
                accessibilityLabel="Текст теста с пропусками"
                inputStyle={[
                  styles.textarea,
                  { fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace' },
                ]}
              />
              <MarkupHelp />
            </View>
          ) : null}

          {start === 'photo' ? (
            <View style={{ gap: spacing.s }}>
              <SectionLabel>Фото листа</SectionLabel>
              {photo ? null : (
                <Text variant="caption" color="secondary">
                  Язык выбери до распознавания: от него зависят ответы ИИ.
                </Text>
              )}
              <PhotoImport
                lang={lang}
                result={photo}
                onResult={onPhoto}
                source={source}
                onSource={setSource}
                decisions={decisions}
                onDecide={(gapId, d) =>
                  setDecisions((prev) => {
                    const next = { ...prev };
                    if (d) next[gapId] = d;
                    else delete next[gapId];
                    return next;
                  })
                }
                exercises={photoExercises}
              />
            </View>
          ) : null}
        </View>

        <View style={styles.side}>
          <Card style={{ gap: spacing.s }}>
            <Text variant="h3">Что получится</Text>
            {start !== 'scratch' && (start === 'paste' || photo) ? (
              parsedStats.gaps + parsedStats.order > 0 ? (
                <>
                  <Text variant="body" color="secondary">
                    {summaryText({
                      lang,
                      variants: 1,
                      ...parsedStats,
                    })}
                  </Text>
                  <View style={styles.preview}>
                    {parsed.exercises.map((ex) => (
                      <View key={ex.id} style={{ gap: spacing.xs }}>
                        <Text variant="label">{ex.title}</Text>
                        {ex.items.slice(0, 4).map((it, n) => (
                          <SentenceText key={it.id} item={it} number={n + 1} />
                        ))}
                        {ex.items.length > 4 ? (
                          <Text variant="caption" color="secondary">
                            {`и ещё ${ex.items.length - 4}…`}
                          </Text>
                        ) : null}
                      </View>
                    ))}
                  </View>
                </>
              ) : (
                <Text variant="body" color="secondary">
                  Вставь текст — здесь появятся упражнения и пропуски.
                </Text>
              )
            ) : start === 'scratch' ? (
              <Text variant="body" color="secondary">
                Пустой тест. В редакторе добавишь упражнения и предложения, а пропуск сделаешь
                выделением слова.
              </Text>
            ) : (
              <Text variant="body" color="secondary">
                Добавь фото листа — здесь появятся упражнения и пропуски.
              </Text>
            )}
            {start === 'photo' && reviewLeft > 0 ? (
              <Text variant="bodySmall" style={{ color: colors.warningText }}>
                {`Не проверено спорных мест: ${reviewLeft}. Их можно поправить и в редакторе.`}
              </Text>
            ) : null}

            {start === 'paste' && parsed.errors.length > 0 ? (
              <View
                style={[styles.errors, { backgroundColor: alpha(colors.warning, 10) }]}
                accessibilityRole="alert"
              >
                <Text variant="label" style={{ color: colors.warningText }}>
                  {`Эти строки не попадут в тест (${parsed.errors.length}):`}
                </Text>
                {parsed.errors.slice(0, 8).map((e) => (
                  <Text key={e.line} variant="bodySmall" style={{ color: colors.warningText }}>
                    {e.message}
                  </Text>
                ))}
              </View>
            ) : null}

            {error ? (
              <Text variant="bodySmall" color="error" accessibilityRole="alert">
                {error}
              </Text>
            ) : null}
            <Button
              title={start === 'photo' ? 'Открыть в редакторе' : 'Создать тест'}
              fullWidth
              onPress={() => {
                create().catch(() => undefined);
              }}
              loading={saving}
              disabled={!!problem}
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

function StartCard({
  icon: Icon,
  title,
  text,
  selected,
  disabled,
  onPress,
}: {
  icon: IconComponent;
  title: string;
  text: string;
  selected: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  const colors = useThemeColors();
  return (
    <Pressable
      role="radio"
      accessibilityState={{ selected, disabled }}
      accessibilityLabel={`${title}. ${text}`}
      onPress={onPress}
      style={(state) => [
        styles.start,
        {
          borderColor: selected ? colors.primary : colors.border,
          backgroundColor: selected
            ? alpha(colors.primary, 10)
            : (state as { hovered?: boolean }).hovered
              ? colors.surfaceMuted
              : colors.surface,
          opacity: disabled ? 0.6 : 1,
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

const styles = StyleSheet.create({
  layout: { flexDirection: 'row', gap: spacing.l, alignItems: 'flex-start' },
  main: { flex: 1, gap: spacing.l, minWidth: 0 },
  side: { width: 380, position: 'sticky' as unknown as 'relative', top: spacing.l },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  starts: { flexDirection: 'row', gap: spacing.s },
  start: {
    flex: 1,
    gap: spacing.xs,
    padding: spacing.m,
    borderWidth: 1,
    borderRadius: borderRadius.l,
  },
  textarea: { minHeight: 280, fontSize: 14, lineHeight: 22 },
  preview: { gap: spacing.m, maxHeight: 420, overflow: 'scroll' as 'hidden' },
  errors: { gap: spacing.xxs, padding: spacing.s, borderRadius: borderRadius.m },
});
