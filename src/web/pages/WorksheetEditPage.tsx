/**
 * Редактор теста (plan/new/test_builder.md, Tests 10; макеты T3, T3b). Слева варианты и упражнения,
 * в центре предложения, справа настройки выбранного пропуска или сводка теста с ошибками.
 * Сохраняет сам через 1 с после правки (useDraft); ⌘/Ctrl+S — сохранить сразу.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { BarChart3, ClipboardPaste, Copy, Eye, Plus, Send, Trash2 } from 'lucide-react-native';
import { useThemeColors } from '@/store';
import { alpha, borderRadius, spacing } from '@/constants';
import { Text } from '@/components/common/Text';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Controls';
import { Dialog } from '@/components/ui/Sheet';
import { toast } from '@/components/ui/Toast';
import { pluralize } from '@/utils';
import { navigate, useQuery } from '../router';
import { useCourses } from '../data/CoursesContext';
import { WorksheetData, type Worksheet, type WorksheetIssue } from '../data/worksheet';
import { useLoad } from '../useLoad';
import { ConfirmDialog } from '../ui/dialogs';
import { Banner, ErrorPage, LoadingPage } from '../ui/states';
import { SectionLabel } from '../ui/kit';
import { shortDate } from '../exam/listLogic';
import { useDraft, MAX_TITLE, type SaveState } from '../worksheet/useDraft';
import { TagsEditor } from '../worksheet/TagsEditor';
import { InlineInput, InlineInputStyles, SentenceArea } from '../worksheet/inputs';
import { ExerciseBlock, type Editing } from '../worksheet/ExerciseBlock';
import { GapPanel } from '../worksheet/GapPanel';
import { MarkupHelp } from '../worksheet/MarkupHelp';
import {
  addExercise,
  addVariant,
  errorIndex,
  imageCountText,
  imagesLeft,
  insertItems,
  linesToItems,
  locateGap,
  moveExercise,
  moveItem,
  newImageItems,
  newPairItem,
  newTfItem,
  pairsFromText,
  removeExercise,
  removeGap,
  removeItem,
  removeVariant,
  replaceItem,
  setBankDistractors,
  setDialog,
  setExerciseType,
  setImageLayout,
  setItemImage,
  setTfNotGiven,
  updateExercise,
  updateGap,
  updateItemHint,
  updatePairItem,
  updateTfItem,
} from '../worksheet/editorLogic';
import {
  LIMITS,
  isOrderItem,
  listGaps,
  makeIdFactory,
  nextVariantId,
  parseMarkup,
  recommendedMinutes,
  questionsText,
  stats,
  unitsOf,
  type Content,
  type MarkupError,
  type ValidationError,
} from '../worksheet/model';
import { LANG_LABEL, rowStatus } from '../worksheet/listLogic';

export function WorksheetEditPage({ worksheetId }: { worksheetId: string }) {
  const [round, setRound] = useState(0);
  const ws = useLoad(() => WorksheetData.get(worksheetId), [worksheetId, round]);
  if (ws.error && !ws.data) return <ErrorPage error={ws.error} onRetry={ws.reload} />;
  if (!ws.data || ws.loading) return <LoadingPage />;
  return (
    <Editor
      key={`${ws.data.id}:${round}`}
      worksheet={ws.data}
      onReload={() => setRound((n) => n + 1)}
    />
  );
}

const SAVE_TEXT: Record<SaveState, string> = {
  saved: 'Сохранено',
  dirty: 'Есть правки…',
  saving: 'Сохраняем…',
  error: 'Не сохранилось — повторим через 5 секунд',
  conflict: 'Не сохранено',
};

function Editor({ worksheet, onReload }: { worksheet: Worksheet; onReload: () => void }) {
  const colors = useThemeColors();
  const { courses } = useCourses();
  const draft = useDraft(worksheet);
  const { content, setContent } = draft;
  // ?variant=B — открыть сразу нужный вариант (после «Сделать вариант B» на странице выдачи)
  const askedVariant = useQuery().get('variant');
  const [variantId, setVariantId] = useState(
    content.variants.find((v) => v.id === askedVariant)?.id ?? content.variants[0]?.id ?? 'A'
  );
  const [selectedGap, setSelectedGap] = useState<string | null>(null);
  const [editing, setEditing] = useState<Editing>(null);
  const [pasting, setPasting] = useState(false);
  const [confirm, setConfirm] = useState<
    { kind: 'exercise'; id: string; title: string } | { kind: 'variant'; id: string } | null
  >(null);

  const course = courses?.find((c) => c.id === worksheet.courseId);
  const variant = content.variants.find((v) => v.id === variantId) ?? content.variants[0];
  const idx = useMemo(() => errorIndex(draft.errors), [draft.errors]);
  const numbers = useMemo(() => {
    const m = new Map<string, number>();
    for (const g of listGaps(variant)) m.set(g.gap.gap, g.number);
    return m;
  }, [variant]);
  const found = selectedGap ? locateGap(content, selectedGap) : null;

  useEffect(() => {
    document.title = `${draft.title || 'Тест'} · Flashly для учителей`;
  }, [draft.title]);

  // ⌘/Ctrl+S — сохранить сразу (а не «Сохранить страницу» браузера)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        draft.flush().catch(() => undefined);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [draft]);

  // id для нового предложения-сборки: свободный в документе (Tests 32)
  const newItemId = useMemo(() => makeIdFactory(content).next('i'), [content]);

  const commitItem = (
    exId: string,
    itemId: string | 'new',
    text: string,
    translation?: string
  ): MarkupError[] => {
    const ex = variant.exercises.find((e) => e.id === exId);
    const current = itemId === 'new' ? undefined : ex?.items.find((it) => it.id === itemId);
    const old = current && !isOrderItem(current) ? current : undefined;
    const out = linesToItems(text, content, old, {
      dialog: ex?.layout === 'dialog',
      translation,
    });
    if (out.errors.length) return out.errors;
    if (!out.items.length) {
      return [{ line: 1, code: 'no_gap', message: 'в предложении нет пропуска' }];
    }
    setContent((c) =>
      itemId === 'new'
        ? insertItems(c, variant.id, exId, out.items)
        : replaceItem(c, variant.id, exId, itemId, out.items)
    );
    // После нового предложения — сразу следующее; после правки — закрыть
    setEditing(itemId === 'new' ? { exId, itemId: 'new' } : null);
    return [];
  };

  const addEx = () => {
    let created = '';
    setContent((c) => {
      const out = addExercise(c, variant.id);
      created = out.exerciseId;
      return out.content;
    });
    if (created) setEditing({ exId: created, itemId: 'new' });
  };

  const copyVariant = () => {
    const out = addVariant(content, variant.id);
    if (!out) return;
    setContent(() => out.content);
    setVariantId(out.variantId);
    setSelectedGap(null);
    toast.success(`Вариант ${out.variantId} — копия ${variant.id}. Поменяй в нём предложения.`);
  };

  const s = stats(variant);
  const allStats = content.variants.map((v) => ({ id: v.id, ...stats(v) }));
  const assign = async () => {
    await draft.flush();
    navigate(`/worksheets/${worksheet.id}/assign`);
  };

  return (
    <View>
      <InlineInputStyles />
      <View style={styles.header}>
        <Pressable
          accessibilityRole="link"
          onPress={() => navigate(course ? `/courses/${course.id}?tab=worksheets` : '/worksheets')}
          style={{ alignSelf: 'flex-start' }}
        >
          <Text variant="bodySmall" color="secondary">
            {`‹ ${course?.title ?? 'Тесты'}`}
          </Text>
        </Pressable>
        <View style={styles.headerRow}>
          <View style={{ flex: 1, gap: spacing.xxs }}>
            <InlineInput
              value={draft.title}
              onChange={(t) => draft.setTitle(t.slice(0, MAX_TITLE))}
              label="Название теста"
              placeholder="Название теста"
              variant="title"
              invalid={!draft.title.trim()}
            />
            <Text variant="caption" color="secondary" accessibilityLiveRegion="polite">
              {[
                LANG_LABEL[content.lang],
                questionsText(s.gaps, s.order),
                SAVE_TEXT[draft.state],
              ].join(' · ')}
            </Text>
            <TagsEditor tags={draft.tags} onChange={draft.setTags} />
          </View>
          <Button
            variant="secondary"
            size="s"
            icon={Eye}
            title="Как у ученика"
            onPress={() => {
              draft.flush().catch(() => undefined);
              navigate(`/worksheets/${worksheet.id}/preview?variant=${variant.id}`);
            }}
            disabled={s.gaps + s.order === 0}
          />
          <Button
            size="s"
            icon={Send}
            title="Выдать"
            onPress={() => {
              assign().catch(() => undefined);
            }}
            disabled={draft.errors.length > 0 || draft.state === 'conflict'}
          />
        </View>
        {draft.state === 'conflict' ? (
          <View style={styles.conflict}>
            <Banner
              tone="error"
              text="Тест изменили в другой вкладке или на другом компьютере. Последние правки здесь не сохранились."
            />
            <Button size="s" variant="secondary" title="Загрузить заново" onPress={onReload} />
          </View>
        ) : null}
      </View>

      <View style={styles.layout}>
        {/* ── Слева: варианты и упражнения ── */}
        <View style={styles.left}>
          <SectionLabel>Варианты</SectionLabel>
          <View style={styles.chips}>
            {content.variants.map((v) => (
              <Chip
                key={v.id}
                label={v.id}
                selected={v.id === variant.id}
                onPress={() => {
                  setVariantId(v.id);
                  setSelectedGap(null);
                  setEditing(null);
                }}
              />
            ))}
          </View>
          {nextVariantId(content) ? (
            <Button
              variant="quiet"
              size="s"
              icon={Copy}
              title={`Вариант ${nextVariantId(content)} из ${variant.id}`}
              onPress={copyVariant}
            />
          ) : null}
          {content.variants.length > 1 ? (
            <Button
              variant="quiet"
              tone="secondary"
              size="s"
              icon={Trash2}
              title={`Удалить вариант ${variant.id}`}
              onPress={() => setConfirm({ kind: 'variant', id: variant.id })}
            />
          ) : null}

          <View style={{ height: spacing.m }} />
          <SectionLabel>Упражнения</SectionLabel>
          {variant.exercises.map((ex, i) => {
            const n = ex.items.reduce((acc, it) => acc + unitsOf(it), 0);
            const bad = draft.errors.some(
              (e) => e.where.variant === variant.id && e.where.exercise === i + 1
            );
            return (
              <Pressable
                key={ex.id}
                accessibilityRole="link"
                onPress={() =>
                  document
                    .getElementById(`ex-${ex.id}`)
                    ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                }
                style={(state) => [
                  styles.navRow,
                  (state as { hovered?: boolean }).hovered && {
                    backgroundColor: colors.surfaceMuted,
                  },
                ]}
              >
                <Text
                  variant="bodySmall"
                  numberOfLines={1}
                  style={{ flex: 1, color: bad ? colors.errorText : colors.textPrimary }}
                >
                  {`${i + 1}. ${ex.title || 'Без названия'}`}
                </Text>
                <Text variant="caption" color="secondary">
                  {String(n)}
                </Text>
              </Pressable>
            );
          })}
          {variant.exercises.length < LIMITS.exercises ? (
            <Button variant="quiet" size="s" icon={Plus} title="Упражнение" onPress={addEx} />
          ) : null}
          <Button
            variant="quiet"
            size="s"
            icon={ClipboardPaste}
            title="Вставить текст"
            onPress={() => setPasting(true)}
          />
        </View>

        {/* ── В центре: упражнения ── */}
        <View style={styles.center}>
          {variant.exercises.length === 0 ? (
            <Card style={{ gap: spacing.s, alignItems: 'flex-start' }}>
              <Text variant="h3">Пока пусто</Text>
              <Text variant="body" color="secondary">
                Добавь упражнение и пиши предложения, а пропуск сделай выделением слова. Или вставь
                готовый текст с разметкой.
              </Text>
              <View style={{ flexDirection: 'row', gap: spacing.s }}>
                <Button size="s" icon={Plus} title="Упражнение" onPress={addEx} />
                <Button
                  size="s"
                  variant="secondary"
                  icon={ClipboardPaste}
                  title="Вставить текст"
                  onPress={() => setPasting(true)}
                />
              </View>
            </Card>
          ) : null}
          {variant.exercises.map((ex, i) => (
            <ExerciseBlock
              key={ex.id}
              exercise={ex}
              index={i}
              count={variant.exercises.length}
              variantId={variant.id}
              selectedGap={selectedGap}
              editing={editing}
              errorGaps={idx.gaps}
              errorPlaces={idx.places}
              onSelectGap={(g) => {
                setSelectedGap(g);
                setEditing(null);
              }}
              onEdit={setEditing}
              lang={content.lang}
              worksheetId={worksheet.id}
              mediaBaseUrl={worksheet.mediaBaseUrl ?? null}
              imageCountText={imageCountText(content)}
              imagesLeft={imagesLeft(content)}
              onSetImageLayout={(layout) =>
                setContent((c) => setImageLayout(c, variant.id, ex.id, layout))
              }
              onSetItemImage={(itemId, image) =>
                setContent((c) => setItemImage(c, variant.id, ex.id, itemId, image))
              }
              onAddImageItems={(keys) =>
                setContent((c) =>
                  insertItems(c, variant.id, ex.id, newImageItems(c, ex, keys, c.lang))
                )
              }
              newOrderId={newItemId}
              onCommit={(itemId, text, tr) => commitItem(ex.id, itemId, text, tr)}
              onSetDialog={(on) => setContent((c) => setDialog(c, variant.id, ex.id, on))}
              onSavePair={(itemId, left, right) => {
                setContent((c) =>
                  itemId === 'new'
                    ? insertItems(c, variant.id, ex.id, [newPairItem(c, left, right)])
                    : updatePairItem(c, variant.id, ex.id, itemId, left, right)
                );
                // После новой пары — сразу следующая
                setEditing(itemId === 'new' ? { exId: ex.id, itemId: 'new' } : null);
              }}
              onPastePairs={(text) => {
                const res = pairsFromText(text, content);
                if ('error' in res) return res.error;
                setContent((c) => insertItems(c, variant.id, ex.id, res.items));
                setEditing(null);
                return null;
              }}
              onSaveOrder={(itemId, item) => {
                setContent((c) =>
                  itemId === 'new'
                    ? insertItems(c, variant.id, ex.id, [item])
                    : replaceItem(c, variant.id, ex.id, itemId, [item])
                );
                setEditing(null);
              }}
              onSaveTf={(itemId, text, correct) => {
                setContent((c) =>
                  itemId === 'new'
                    ? insertItems(c, variant.id, ex.id, [
                        newTfItem(c, text, correct, c.lang, ex.notGiven),
                      ])
                    : updateTfItem(c, variant.id, ex.id, itemId, { text, correct })
                );
                setEditing(null);
              }}
              onPickTf={(itemId, correct) =>
                setContent((c) => updateTfItem(c, variant.id, ex.id, itemId, { correct }))
              }
              onSetNotGiven={(on) => {
                const res = setTfNotGiven(content, variant.id, ex.id, on);
                if ('error' in res) return res.error;
                setContent(() => res.content);
                return null;
              }}
              onChange={(patch) => setContent((c) => updateExercise(c, variant.id, ex.id, patch))}
              onSetType={(t) => setContent((c) => setExerciseType(c, variant.id, ex.id, t))}
              onSetBank={(words) =>
                setContent((c) => setBankDistractors(c, variant.id, ex.id, words))
              }
              onMove={(d) => setContent((c) => moveExercise(c, variant.id, ex.id, d))}
              onRemove={() =>
                ex.items.length === 0
                  ? setContent((c) => removeExercise(c, variant.id, ex.id))
                  : setConfirm({ kind: 'exercise', id: ex.id, title: ex.title })
              }
              onMoveItem={(itemId, d) =>
                setContent((c) => moveItem(c, variant.id, ex.id, itemId, d))
              }
              onRemoveItem={(itemId) => {
                if (found && found.item.id === itemId) setSelectedGap(null);
                setContent((c) => removeItem(c, variant.id, ex.id, itemId));
              }}
            />
          ))}
        </View>

        {/* ── Справа: пропуск или сводка ── */}
        <View style={styles.right}>
          {found && found.variant.id === variant.id ? (
            <GapPanel
              gap={found.gap}
              item={found.item}
              number={numbers.get(found.gap.gap) ?? 0}
              lang={content.lang}
              problems={draft.errors
                .filter((e) => e.where.gap === found.gap.gap)
                .map((e) => e.message)}
              onChange={(g) => setContent((c) => updateGap(c, found.gap.gap, () => g))}
              onHint={(h) => setContent((c) => updateItemHint(c, found.gap.gap, h))}
              onRemove={() => {
                const id = found.gap.gap;
                setSelectedGap(null);
                setContent((c) => removeGap(c, id));
              }}
              onClose={() => setSelectedGap(null)}
            />
          ) : (
            <Summary
              content={content}
              variantId={variant.id}
              allStats={allStats}
              errors={draft.errors}
              issues={worksheet.issues ?? []}
              worksheetId={worksheet.id}
              onJump={(e) => {
                if (e.where.variant) setVariantId(e.where.variant);
                if (e.where.gap) setSelectedGap(e.where.gap);
                else if (e.where.exercise) {
                  const v = content.variants.find((x) => x.id === e.where.variant);
                  const ex = v?.exercises[e.where.exercise - 1];
                  const it = e.where.item ? ex?.items[e.where.item - 1] : null;
                  if (ex && it) setEditing({ exId: ex.id, itemId: it.id });
                  if (ex) {
                    document.getElementById(`ex-${ex.id}`)?.scrollIntoView({ block: 'start' });
                  }
                }
              }}
            />
          )}
        </View>
      </View>

      <PasteDialog
        visible={pasting}
        content={content}
        onClose={() => setPasting(false)}
        onPaste={(exercises) => {
          setContent((c) => ({
            ...c,
            variants: c.variants.map((v) =>
              v.id === variant.id ? { ...v, exercises: [...v.exercises, ...exercises] } : v
            ),
          }));
          setPasting(false);
        }}
      />
      <ConfirmDialog
        visible={!!confirm}
        title={
          confirm?.kind === 'variant'
            ? `Удалить вариант ${confirm.id}?`
            : `Удалить упражнение «${confirm?.kind === 'exercise' ? confirm.title : ''}»?`
        }
        message="Вместе со всеми предложениями. Уже выданные тесты это не изменит."
        confirmText="Удалить"
        destructive
        onConfirm={() => {
          if (!confirm) return;
          if (confirm.kind === 'variant') {
            setContent((c) => removeVariant(c, confirm.id));
            setVariantId(content.variants.find((v) => v.id !== confirm.id)?.id ?? 'A');
          } else {
            setContent((c) => removeExercise(c, variant.id, confirm.id));
          }
          setSelectedGap(null);
          setConfirm(null);
        }}
        onClose={() => setConfirm(null)}
      />
    </View>
  );
}

function Summary({
  content,
  variantId,
  allStats,
  errors,
  issues,
  worksheetId,
  onJump,
}: {
  content: Content;
  variantId: string;
  allStats: ({ id: string } & ReturnType<typeof stats>)[];
  errors: ValidationError[];
  issues: WorksheetIssue[];
  worksheetId: string;
  onJump: (e: ValidationError) => void;
}) {
  const colors = useThemeColors();
  const variant = content.variants.find((v) => v.id === variantId)!;
  const s = stats(variant);
  const uneven = new Set(allStats.map((x) => x.maxPoints)).size > 1;
  return (
    <View style={{ gap: spacing.m }}>
      <Card style={{ gap: spacing.s }}>
        <Text variant="h3">{`Вариант ${variantId}`}</Text>
        <Text variant="body" color="secondary">
          {`${s.exercises} ${pluralize(s.exercises, 'упражнение', 'упражнения', 'упражнений')} · ${
            s.items
          } ${pluralize(s.items, 'предложение', 'предложения', 'предложений')}`}
        </Text>
        {s.gaps > 0 || !s.order ? (
          <Text variant="body" color="secondary">
            {`${s.gaps} ${pluralize(s.gaps, 'пропуск', 'пропуска', 'пропусков')}: пишет — ${
              s.write - s.bank
            }${s.bank ? `, из банка — ${s.bank}` : ''}, выбор — ${s.choice}`}
          </Text>
        ) : null}
        {s.order > 0 ? (
          <Text variant="body" color="secondary">
            {`Собрать предложение — ${s.order} (по баллу за каждое)`}
          </Text>
        ) : null}
        {s.maxPoints > 0 ? (
          <Text variant="body" color="secondary">
            {`Советуем дать ${recommendedMinutes(variant)} мин`}
          </Text>
        ) : null}
        {uneven ? (
          <Text variant="bodySmall" style={{ color: colors.warningText }}>
            {`В вариантах разное число вопросов: ${allStats
              .map((x) => `${x.id} — ${x.maxPoints}`)
              .join(', ')}. Баллы считаются в процентах, но лучше уравнять.`}
          </Text>
        ) : null}
        <Text variant="caption" color="secondary">
          Нажми на пропуск, чтобы настроить ответы и проверку; на предложение для сборки — чтобы
          изменить его.
        </Text>
      </Card>

      <Card style={{ gap: spacing.xs }}>
        <Text variant="h3">
          {errors.length ? `Исправь перед выдачей · ${errors.length}` : 'Ошибок нет'}
        </Text>
        {errors.length === 0 ? (
          <Text variant="body" color="secondary">
            Тест можно выдавать.
          </Text>
        ) : (
          errors.slice(0, 12).map((e, i) => (
            <Pressable
              key={`${e.code}:${i}`}
              accessibilityRole="button"
              onPress={() => onJump(e)}
              style={(state) => [
                styles.errRow,
                (state as { hovered?: boolean }).hovered && {
                  backgroundColor: alpha(colors.error, 10),
                },
              ]}
            >
              <Text variant="bodySmall" style={{ color: colors.errorText }}>
                {e.message}
              </Text>
            </Pressable>
          ))
        )}
        {errors.length > 12 ? (
          <Text variant="caption" color="secondary">
            {`и ещё ${errors.length - 12}`}
          </Text>
        ) : null}
      </Card>

      {issues.length > 0 ? (
        <Card style={{ gap: spacing.xs }}>
          <Text variant="h3">Выдачи</Text>
          <Text variant="caption" color="secondary">
            Правки здесь не меняют уже выданный тест.
          </Text>
          {issues.slice(0, 6).map((it) => {
            const live = rowStatus(it) === 'live';
            const group = it.courseTitle ? `${it.courseTitle} · ` : '';
            return (
              <Pressable
                key={it.homeworkId}
                accessibilityRole="link"
                onPress={() =>
                  navigate(
                    `/worksheets/${worksheetId}/${live ? 'live' : 'results'}/${it.homeworkId}`
                  )
                }
                style={(state) => [
                  styles.errRow,
                  (state as { hovered?: boolean }).hovered && {
                    backgroundColor: colors.surfaceMuted,
                  },
                ]}
              >
                <Text variant="bodySmall">
                  {`${group}${it.mode === 'live' ? 'на уроке' : 'задание'} · ${shortDate(it.issuedAt)} · ${
                    it.status === 'canceled'
                      ? 'отменено'
                      : `сдали ${it.submitted} из ${it.assigned}`
                  }`}
                </Text>
              </Pressable>
            );
          })}
          {new Set(issues.filter((i) => i.status !== 'canceled').map((i) => i.courseId)).size >
          1 ? (
            <View style={{ alignItems: 'flex-start' }}>
              <Button
                size="s"
                variant="quiet"
                icon={BarChart3}
                title="Сравнить группы"
                onPress={() => navigate(`/worksheets/${worksheetId}/compare`)}
              />
            </View>
          ) : null}
        </Card>
      ) : null}
    </View>
  );
}

function PasteDialog({
  visible,
  content,
  onClose,
  onPaste,
}: {
  visible: boolean;
  content: Content;
  onClose: () => void;
  onPaste: (exercises: Content['variants'][number]['exercises']) => void;
}) {
  const colors = useThemeColors();
  const [text, setText] = useState('');
  const parsed = useMemo(
    () => parseMarkup(text, { ids: makeIdFactory(content), lang: content.lang }),
    [text, content]
  );
  const gaps = parsed.exercises.reduce(
    (n, ex) => n + ex.items.reduce((m, it) => m + unitsOf(it), 0),
    0
  );
  const hasOrder = parsed.exercises.some((ex) => ex.items.some(isOrderItem));
  return (
    <Dialog
      visible={visible}
      onClose={onClose}
      title="Вставить текст"
      footer={
        <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: spacing.s }}>
          <Button variant="quiet" tone="secondary" title="Отмена" onPress={onClose} />
          <Button
            title={
              gaps
                ? `Добавить ${gaps} ${
                    hasOrder
                      ? pluralize(gaps, 'вопрос', 'вопроса', 'вопросов')
                      : pluralize(gaps, 'пропуск', 'пропуска', 'пропусков')
                  }`
                : 'Добавить'
            }
            disabled={gaps === 0}
            onPress={() => {
              onPaste(parsed.exercises);
              setText('');
            }}
          />
        </View>
      }
    >
      <View style={{ paddingHorizontal: spacing.m, gap: spacing.s, width: 640, maxWidth: '100%' }}>
        <Text variant="body" color="secondary">
          Упражнения добавятся в конец текущего варианта.
        </Text>
        <SentenceArea
          value={text}
          onChange={setText}
          label="Текст с пропусками"
          placeholder={'# Упражнение\n1. Du [hast] zwei Jahre Englisch [gelernt]. (lernen)'}
        />
        {parsed.errors.length ? (
          <View style={{ gap: 2 }}>
            {parsed.errors.slice(0, 6).map((e) => (
              <Text key={e.line} variant="bodySmall" style={{ color: colors.warningText }}>
                {`${e.message} — строка не попадёт в тест`}
              </Text>
            ))}
          </View>
        ) : null}
        <MarkupHelp />
      </View>
    </Dialog>
  );
}

const styles = StyleSheet.create({
  header: { gap: spacing.xs, marginBottom: spacing.l },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.s },
  conflict: { flexDirection: 'row', alignItems: 'center', gap: spacing.s },
  layout: { flexDirection: 'row', gap: spacing.l, alignItems: 'flex-start' },
  left: {
    width: 200,
    gap: spacing.xs,
    alignItems: 'flex-start',
    position: 'sticky' as unknown as 'relative',
    top: spacing.l,
  },
  center: { flex: 1, minWidth: 0, gap: spacing.m },
  right: { width: 340, position: 'sticky' as unknown as 'relative', top: spacing.l },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  navRow: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.xs,
    minHeight: 36,
    borderRadius: borderRadius.s,
  },
  errRow: {
    paddingVertical: spacing.xxs,
    paddingHorizontal: spacing.xs,
    borderRadius: borderRadius.s,
  },
});
