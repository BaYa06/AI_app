/**
 * Упражнение в редакторе теста (plan/new/test_builder.md, Tests 10; макет T3): название, задание,
 * вид новых пропусков, предложения. Предложение показывается как у ученика, но с ответами; клик по
 * пропуску открывает его настройки справа, клик по тексту — правку строкой разметки.
 * В правке: выдели слово и нажми [ (пишет) или { (выбор); ⌘/Ctrl+B — пропуск вида упражнения,
 * ⌘/Ctrl+Shift+B — другого вида; Enter — готово, Shift+Enter — ещё строка, Esc — отмена.
 */
import React, { useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { ArrowDown, ArrowUp, Pencil, Plus, Trash2 } from 'lucide-react-native';
import { useThemeColors } from '@/store';
import { alpha, borderRadius, spacing } from '@/constants';
import { Text } from '@/components/common/Text';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Controls';
import { InlineInput, SentenceArea } from './inputs';
import { SentenceText } from './SentenceText';
import { itemToLine, placeKey, shortMessage, wrapSelection } from './editorLogic';
import { LIMITS, type Exercise, type GapKind, type Item, type MarkupError } from './model';

export type Editing = { exId: string; itemId: string | 'new' } | null;

export function isMac(): boolean {
  return typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
}

export function ExerciseBlock({
  exercise,
  index,
  count,
  variantId,
  selectedGap,
  editing,
  errorGaps,
  errorPlaces,
  onSelectGap,
  onEdit,
  onCommit,
  onChange,
  onMove,
  onRemove,
  onMoveItem,
  onRemoveItem,
}: {
  exercise: Exercise;
  index: number;
  count: number;
  variantId: string;
  selectedGap: string | null;
  editing: Editing;
  errorGaps: Set<string>;
  errorPlaces: Map<string, string[]>;
  onSelectGap: (gapId: string) => void;
  onEdit: (e: Editing) => void;
  /** Разобрать текст предложения; ошибки разметки — оставить правку открытой */
  onCommit: (itemId: string | 'new', text: string) => MarkupError[];
  onChange: (patch: Partial<Pick<Exercise, 'title' | 'instruction' | 'defaultKind'>>) => void;
  onMove: (delta: number) => void;
  onRemove: () => void;
  onMoveItem: (itemId: string, delta: number) => void;
  onRemoveItem: (itemId: string) => void;
}) {
  const colors = useThemeColors();
  const exErrors = errorPlaces.get(placeKey(variantId, index + 1)) ?? [];
  const kind = exercise.defaultKind ?? 'write';
  const adding = editing?.exId === exercise.id && editing.itemId === 'new';

  return (
    <Card style={{ gap: spacing.s }}>
      <View nativeID={`ex-${exercise.id}`} style={styles.head}>
        <Text variant="label" color="secondary">{`${index + 1}.`}</Text>
        <View style={{ flex: 1 }}>
          <InlineInput
            value={exercise.title}
            onChange={(title) => onChange({ title })}
            label={`Название упражнения ${index + 1}`}
            placeholder="Название упражнения"
            maxLength={LIMITS.title}
            variant="title"
            invalid={!exercise.title.trim()}
          />
        </View>
        <Button
          variant="icon"
          icon={ArrowUp}
          background="none"
          accessibilityLabel="Упражнение выше"
          onPress={() => onMove(-1)}
          disabled={index === 0}
        />
        <Button
          variant="icon"
          icon={ArrowDown}
          background="none"
          accessibilityLabel="Упражнение ниже"
          onPress={() => onMove(1)}
          disabled={index === count - 1}
        />
        <Button
          variant="icon"
          icon={Trash2}
          background="none"
          accessibilityLabel={`Удалить упражнение ${index + 1}`}
          onPress={onRemove}
        />
      </View>
      <InlineInput
        value={exercise.instruction ?? ''}
        onChange={(instruction) => onChange({ instruction })}
        label="Задание для ученика"
        placeholder="Задание для ученика, например: «Вставь haben в нужной форме»"
        maxLength={LIMITS.instruction}
        variant="small"
      />
      <View style={styles.kindRow}>
        <Text variant="caption" color="secondary">
          Новые пропуски:
        </Text>
        <Chip
          label="пишет сам"
          selected={kind === 'write'}
          onPress={() => onChange({ defaultKind: 'write' })}
        />
        <Chip
          label="выбор A–D"
          selected={kind === 'choice'}
          onPress={() => onChange({ defaultKind: 'choice' })}
        />
      </View>
      {(adding ? [] : exErrors).map((m) => (
        <Text key={m} variant="bodySmall" style={{ color: colors.errorText }}>
          {shortMessage(m)}
        </Text>
      ))}

      <View>
        {exercise.items.map((item, i) => {
          const isEditing = editing?.exId === exercise.id && editing.itemId === item.id;
          const problems = errorPlaces.get(placeKey(variantId, index + 1, i + 1)) ?? [];
          return isEditing ? (
            <SentenceEditor
              key={item.id}
              number={i + 1}
              initial={itemToLine(item)}
              kind={kind}
              onCommit={(text) => onCommit(item.id, text)}
              onCancel={() => onEdit(null)}
            />
          ) : (
            <SentenceRow
              key={item.id}
              item={item}
              number={i + 1}
              first={i === 0}
              last={i === exercise.items.length - 1}
              selectedGap={selectedGap}
              errorGaps={errorGaps}
              problems={problems}
              onSelectGap={onSelectGap}
              onEdit={() => onEdit({ exId: exercise.id, itemId: item.id })}
              onMove={(d) => onMoveItem(item.id, d)}
              onRemove={() => onRemoveItem(item.id)}
            />
          );
        })}
      </View>

      {adding ? (
        <SentenceEditor
          number={exercise.items.length + 1}
          initial=""
          kind={kind}
          onCommit={(text) => onCommit('new', text)}
          onCancel={() => onEdit(null)}
        />
      ) : (
        <View style={{ flexDirection: 'row' }}>
          <Button
            variant="quiet"
            size="s"
            icon={Plus}
            title="Предложение"
            onPress={() => onEdit({ exId: exercise.id, itemId: 'new' })}
          />
        </View>
      )}
    </Card>
  );
}

function SentenceRow({
  item,
  number,
  first,
  last,
  selectedGap,
  errorGaps,
  problems,
  onSelectGap,
  onEdit,
  onMove,
  onRemove,
}: {
  item: Item;
  number: number;
  first: boolean;
  last: boolean;
  selectedGap: string | null;
  errorGaps: Set<string>;
  problems: string[];
  onSelectGap: (gapId: string) => void;
  onEdit: () => void;
  onMove: (delta: number) => void;
  onRemove: () => void;
}) {
  const colors = useThemeColors();
  const [hover, setHover] = useState(false);
  return (
    <View
      {...({
        onMouseEnter: () => setHover(true),
        onMouseLeave: () => setHover(false),
      } as object)}
      style={[styles.row, hover && { backgroundColor: colors.surfaceMuted }]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Предложение ${number}: изменить`}
        onPress={onEdit}
        style={{ flex: 1, gap: spacing.xxs, paddingVertical: spacing.xxs }}
      >
        <SentenceText
          item={item}
          number={number}
          selectedGap={selectedGap}
          onGapPress={onSelectGap}
          errorGaps={errorGaps}
        />
        {problems.map((m) => (
          <Text key={m} variant="bodySmall" style={{ color: colors.errorText }}>
            {shortMessage(m)}
          </Text>
        ))}
      </Pressable>
      <View style={[styles.rowActions, { opacity: hover ? 1 : 0 }]}>
        <Button
          variant="icon"
          icon={Pencil}
          background="none"
          iconSize={18}
          accessibilityLabel={`Изменить предложение ${number}`}
          onPress={onEdit}
        />
        <Button
          variant="icon"
          icon={ArrowUp}
          background="none"
          iconSize={18}
          accessibilityLabel={`Предложение ${number} выше`}
          onPress={() => onMove(-1)}
          disabled={first}
        />
        <Button
          variant="icon"
          icon={ArrowDown}
          background="none"
          iconSize={18}
          accessibilityLabel={`Предложение ${number} ниже`}
          onPress={() => onMove(1)}
          disabled={last}
        />
        <Button
          variant="icon"
          icon={Trash2}
          background="none"
          iconSize={18}
          accessibilityLabel={`Удалить предложение ${number}`}
          onPress={onRemove}
        />
      </View>
    </View>
  );
}

function SentenceEditor({
  number,
  initial,
  kind,
  onCommit,
  onCancel,
}: {
  number: number;
  initial: string;
  kind: GapKind;
  onCommit: (text: string) => MarkupError[];
  onCancel: () => void;
}) {
  const colors = useThemeColors();
  const [text, setText] = useState(initial);
  const [errors, setErrors] = useState<MarkupError[]>([]);
  const area = useRef<HTMLTextAreaElement | null>(null);
  const done = useRef(false);
  const other: GapKind = kind === 'write' ? 'choice' : 'write';
  const mod = isMac() ? '⌘' : 'Ctrl';

  const wrap = (k: GapKind) => {
    const el = area.current;
    if (!el) return false;
    const out = wrapSelection(el.value, el.selectionStart, el.selectionEnd, k);
    if (!out) return false;
    setText(out.text);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(out.cursor, out.cursor);
    });
    return true;
  };

  const cancel = () => {
    done.current = true;
    onCancel();
  };

  const commit = () => {
    if (done.current) return;
    if (!text.trim() || text === initial) {
      cancel();
      return;
    }
    const errs = onCommit(text);
    setErrors(errs);
    if (errs.length) area.current?.focus();
    else done.current = true;
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    const el = e.currentTarget;
    const hasSel = el.selectionStart !== el.selectionEnd;
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      commit();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      cancel();
    } else if ((e.key === '[' || e.key === '{') && hasSel) {
      if (wrap(e.key === '[' ? 'write' : 'choice')) e.preventDefault();
    } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'b') {
      e.preventDefault();
      wrap(e.shiftKey ? other : kind);
    }
  };

  return (
    <div
      onBlur={(e) => {
        // Ушли из правки совсем (не на кнопки под полем) — сохраняем, что набрано
        const next = e.relatedTarget as Node | null;
        if (!next || !e.currentTarget.contains(next)) commit();
      }}
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: spacing.xs,
        padding: spacing.xs,
        margin: `${spacing.xxs}px -${spacing.xs}px`,
        borderRadius: borderRadius.m,
        background: alpha(colors.primary, 10),
      }}
    >
      <Text variant="caption" color="secondary">
        {initial
          ? `Предложение ${number}`
          : 'Новое предложение — можно вставить сразу несколько строк'}
      </Text>
      <SentenceArea
        ref={area}
        value={text}
        onChange={setText}
        onKeyDown={onKeyDown}
        label={`Предложение ${number} в разметке`}
        placeholder="Du [hast] zwei Jahre Englisch [gelernt]. (lernen)"
        autoFocus
      />
      {errors.map((er) => (
        <Text key={er.line} variant="bodySmall" style={{ color: colors.errorText }}>
          {er.message.replace(/^Строка \d+: /, '')}
        </Text>
      ))}
      <View style={styles.toolbar}>
        <Button
          variant="secondary"
          size="s"
          title="[ ] Пропуск: пишет"
          onPress={() => wrap('write')}
        />
        <Button
          variant="secondary"
          size="s"
          title="{ } Пропуск: выбор"
          onPress={() => wrap('choice')}
        />
        <View style={styles.toolbarEnd}>
          <Button variant="quiet" tone="secondary" size="s" title="Отмена" onPress={cancel} />
          <Button size="s" title="Готово" onPress={commit} />
        </View>
      </View>
      <Text variant="caption" color="secondary">
        {`Выдели слово и нажми [ — ученик пишет сам, { — выбирает. ${mod}+B — пропуск «${
          kind === 'write' ? 'пишет' : 'выбор'
        }», ${mod}+Shift+B — «${other === 'write' ? 'пишет' : 'выбор'}». Подсказка — в скобках в конце.`}
      </Text>
    </div>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  kindRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, flexWrap: 'wrap' },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.xs,
    paddingHorizontal: spacing.xs,
    marginHorizontal: -spacing.xs,
    borderRadius: borderRadius.s,
  },
  rowActions: { flexDirection: 'row', alignItems: 'center' },
  toolbar: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, flexWrap: 'wrap' },
  toolbarEnd: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginLeft: 'auto',
  },
});
