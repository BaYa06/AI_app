/**
 * Упражнение в редакторе теста (plan/new/test_builder.md, Tests 10; макет T3): название, задание,
 * вид новых пропусков, предложения. Предложение показывается как у ученика, но с ответами; клик по
 * пропуску открывает его настройки справа, клик по тексту — правку строкой разметки.
 * В правке: выдели слово и нажми [ (пишет) или { (выбор); ⌘/Ctrl+B — пропуск вида упражнения,
 * ⌘/Ctrl+Shift+B — другого вида; Enter — готово, Shift+Enter — ещё строка, Esc — отмена.
 */
import React, { useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  Headphones,
  ImagePlus,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react-native';
import { useThemeColors } from '@/store';
import { alpha, borderRadius, spacing } from '@/constants';
import { Text } from '@/components/common/Text';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Chip, Switch } from '@/components/ui/Controls';
import { TextField } from '@/components/ui/TextField';
import { InlineInput, SentenceArea } from './inputs';
import { SentenceText } from './SentenceText';
import { BankEditor, OrderEditor, OrderRow } from './OrderBlocks';
import { TfEditor, TfRow } from './TfBlocks';
import { PairEditor, PairRow } from './MatchBlocks';
import { AudioBlock } from './AudioBlock';
import { TextBlock } from './TextBlock';
import { ExerciseImagesBar, ItemImageBar } from './ImageBlocks';
import {
  bankMixNote,
  imagesAllowed,
  imagesOn,
  audioBlockedNote,
  textBlockedNote,
  pairDupNote,
  EXERCISE_TYPES,
  exerciseType,
  itemToLine,
  placeKey,
  shortMessage,
  typeBlocked,
  wrapSelection,
  type ExercisePatch,
  type ExerciseType,
} from './editorLogic';
import {
  isOrderItem,
  LIMITS,
  type Exercise,
  type AnyItem,
  type GapKind,
  type ImageLayout,
  type Item,
  type ItemImage,
  type Lang,
  type MarkupError,
  type OrderItem,
} from './model';

export type Editing = { exId: string; itemId: string | 'new' } | null;

export function isMac(): boolean {
  return typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
}

export function ExerciseBlock({
  exercise,
  index,
  count,
  variantId,
  lang,
  worksheetId,
  mediaBaseUrl,
  imageCountText,
  imagesLeft,
  onSetImageLayout,
  onSetItemImage,
  onAddImageItems,
  newOrderId,
  selectedGap,
  editing,
  errorGaps,
  errorPlaces,
  onSelectGap,
  onEdit,
  onCommit,
  onSetDialog,
  onSavePair,
  onPastePairs,
  onSaveOrder,
  onSaveTf,
  onPickTf,
  onSetNotGiven,
  onChange,
  onSetType,
  onSetBank,
  onMove,
  onRemove,
  onMoveItem,
  onRemoveItem,
}: {
  exercise: Exercise;
  index: number;
  count: number;
  variantId: string;
  lang: Lang;
  /** Тест и адрес файлов R2 — для блока «Аудио» (Tests 61) */
  worksheetId: string;
  mediaBaseUrl: string | null;
  /** Картинки в вопросах (Tests 68): «Картинок: N из 30», сколько ещё можно */
  imageCountText: string;
  imagesLeft: number;
  /** undefined — выключить картинки упражнения */
  onSetImageLayout: (layout: ImageLayout | undefined) => void;
  onSetItemImage: (itemId: string, image: ItemImage | undefined) => void;
  onAddImageItems: (keys: string[]) => void;
  /** id для нового предложения-сборки (из фабрики документа) */
  newOrderId: string;
  selectedGap: string | null;
  editing: Editing;
  errorGaps: Set<string>;
  errorPlaces: Map<string, string[]>;
  onSelectGap: (gapId: string) => void;
  onEdit: (e: Editing) => void;
  /** Разобрать текст предложения; ошибки разметки — оставить правку открытой. translation — перевод
   *  реплики диалога (Tests 48) */
  onCommit: (itemId: string | 'new', text: string, translation?: string) => MarkupError[];
  /** Вид «Диалог» вкл / выкл */
  onSetDialog: (on: boolean) => void;
  /** Сопоставление (Tests 54): сохранить пару (новая — в конец) */
  onSavePair: (itemId: string | 'new', left: string, right: string) => void;
  /** Вставка нескольких пар; ошибка — если пар не нашлось */
  onPastePairs: (text: string) => string | null;
  /** Сохранить предложение-сборку из формы (новое — в конец) */
  onSaveOrder: (itemId: string | 'new', item: OrderItem) => void;
  /** «Верно / неверно» (Tests 43): сохранить текст утверждения (новое — в конец) */
  onSaveTf: (itemId: string | 'new', text: string, correct: number) => void;
  /** Сменить верный ответ утверждения */
  onPickTf: (itemId: string, correct: number) => void;
  /** Вариант «нет в тексте»; ошибка — почему нельзя выключить */
  onSetNotGiven: (on: boolean) => string | null;
  onChange: (patch: ExercisePatch) => void;
  onSetType: (type: ExerciseType) => void;
  onSetBank: (words: string[]) => void;
  onMove: (delta: number) => void;
  onRemove: () => void;
  onMoveItem: (itemId: string, delta: number) => void;
  onRemoveItem: (itemId: string) => void;
}) {
  const colors = useThemeColors();
  const exErrors = errorPlaces.get(placeKey(variantId, index + 1)) ?? [];
  const kind = exercise.defaultKind ?? 'write';
  const type = exerciseType(exercise);
  const order = type === 'order';
  const tf = type === 'tf';
  const dialog = exercise.layout === 'dialog';
  const match = type === 'match';
  const mixNote = bankMixNote(exercise);
  const dupNote = pairDupNote(exercise);
  const [tfNote, setTfNote] = useState<string | null>(null);
  const adding = editing?.exId === exercise.id && editing.itemId === 'new';
  const [typeNote, setTypeNote] = useState<string | null>(null);
  // Блок «Аудио» открыт: есть аудио или учитель нажал «Аудио»
  const [audioOpen, setAudioOpen] = useState(false);
  // Блок «Текст для чтения» открыт: есть текст или учитель нажал «Текст» (Tests 74)
  const [textOpen, setTextOpen] = useState(false);
  const noAudio = audioBlockedNote(exercise);
  const noText = textBlockedNote(exercise);
  // Картинка под вопросом (Tests 68): у обычных вопросов, когда картинки у упражнения включены
  const showImages = imagesOn(exercise) && imagesAllowed(exercise);
  const withImage = (item: AnyItem, i: number, row: React.ReactNode) => {
    if (!showImages || isOrderItem(item) || item.context) return row;
    return (
      <View key={item.id}>
        {row}
        <ItemImageBar
          image={item.image}
          number={i + 1}
          baseUrl={mediaBaseUrl}
          canAdd={imagesLeft > 0}
          onChange={(img) => onSetItemImage(item.id, img)}
        />
      </View>
    );
  };
  const pickType = (t: ExerciseType) => {
    const why = typeBlocked(exercise, t);
    setTypeNote(why);
    if (!why) onSetType(t);
  };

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
          Тип:
        </Text>
        {EXERCISE_TYPES.map((t) => (
          <Chip
            key={t.type}
            label={t.label}
            selected={type === t.type}
            onPress={() => pickType(t.type)}
          />
        ))}
      </View>
      {typeNote ? (
        <Text variant="bodySmall" style={{ color: colors.warningText }} accessibilityRole="alert">
          {typeNote}
        </Text>
      ) : null}
      {imagesOn(exercise) && imagesAllowed(exercise) ? (
        <ExerciseImagesBar
          layout={exercise.imageLayout}
          countText={imageCountText}
          left={imagesLeft}
          onLayout={onSetImageLayout}
          onOff={() => onSetImageLayout(undefined)}
          onAddMany={onAddImageItems}
        />
      ) : null}
      {exercise.audio || audioOpen ? (
        <AudioBlock
          audio={exercise.audio}
          worksheetId={worksheetId}
          mediaBaseUrl={mediaBaseUrl}
          lang={lang}
          onChange={(audio) => {
            onChange({ audio });
            if (!audio) setAudioOpen(false);
          }}
        />
      ) : exercise.text || textOpen ? null : (
        <View style={styles.kindRow}>
          <Button
            variant="quiet"
            size="s"
            icon={Headphones}
            title="Аудио"
            accessibilityLabel={`Добавить аудио к упражнению ${index + 1}`}
            disabled={!!noAudio}
            onPress={() => setAudioOpen(true)}
          />
          <Button
            variant="quiet"
            size="s"
            icon={BookOpen}
            title="Текст"
            accessibilityLabel={`Добавить текст для чтения к упражнению ${index + 1}`}
            disabled={!!noText}
            onPress={() => setTextOpen(true)}
          />
        </View>
      )}
      {exercise.text || textOpen ? (
        <TextBlock
          text={exercise.text}
          onChange={(text) => onChange({ text })}
          onClose={() => setTextOpen(false)}
        />
      ) : null}
      {imagesAllowed(exercise) && !imagesOn(exercise) ? (
        <View style={styles.kindRow}>
          <Button
            variant="quiet"
            size="s"
            icon={ImagePlus}
            title="Картинки"
            accessibilityLabel={`Картинки в вопросах упражнения ${index + 1}`}
            onPress={() => onSetImageLayout('above')}
          />
        </View>
      ) : null}
      {type === 'bank' || match ? (
        <BankEditor exercise={exercise} lang={lang} onChange={onSetBank} />
      ) : null}
      {dupNote ? (
        <Text variant="caption" color="secondary">
          {dupNote}
        </Text>
      ) : null}
      {mixNote ? (
        <Text variant="bodySmall" style={{ color: colors.warningText }}>
          {mixNote}
        </Text>
      ) : null}
      {!order && !tf && !match ? (
        <View style={styles.switches}>
          <SwitchRow
            label="Диалог"
            caption="Реплики с именами: «Kellner: …». Строки без пропуска — для понимания, без балла"
            value={dialog}
            onChange={onSetDialog}
          />
          {dialog ? (
            <SwitchRow
              label="Показывать перевод ученику"
              caption="Перевод мелко под репликой. Выключено — только реплики на языке теста"
              value={!!exercise.showTranslation}
              onChange={(v) => onChange({ showTranslation: v || undefined })}
            />
          ) : null}
        </View>
      ) : null}
      {order ? (
        <View style={styles.switches}>
          <SwitchRow
            label="Всё или ничего"
            caption="Без доли балла за слова на своих местах"
            value={!!exercise.strict}
            onChange={(v) => onChange({ strict: v || undefined })}
          />
          <SwitchRow
            label="Скрыть перевод"
            caption="Ученик собирает без подсказки на родном языке"
            value={!!exercise.hideTranslation}
            onChange={(v) => onChange({ hideTranslation: v || undefined })}
          />
        </View>
      ) : null}
      {tf ? (
        <View style={styles.switches}>
          <SwitchRow
            label="Вариант «нет в тексте»"
            caption={`Третья кнопка — «${lang === 'de' ? 'Steht nicht im Text' : 'Not given'}»`}
            value={!!exercise.notGiven}
            onChange={(v) => setTfNote(onSetNotGiven(v))}
          />
          {tfNote ? (
            <Text
              variant="bodySmall"
              style={{ color: colors.warningText }}
              accessibilityRole="alert"
            >
              {tfNote}
            </Text>
          ) : null}
        </View>
      ) : null}
      {(adding ? [] : exErrors).map((m) => (
        <Text key={m} variant="bodySmall" style={{ color: colors.errorText }}>
          {shortMessage(m)}
        </Text>
      ))}

      <View>
        {exercise.items.map((item, i) =>
          withImage(
            item,
            i,
            (() => {
              const isEditing = editing?.exId === exercise.id && editing.itemId === item.id;
              const problems = errorPlaces.get(placeKey(variantId, index + 1, i + 1)) ?? [];
              if (match && !isOrderItem(item)) {
                return isEditing ? (
                  <PairEditor
                    key={item.id}
                    item={item}
                    number={i + 1}
                    onSave={(l, r) => onSavePair(item.id, l, r)}
                    onPasteMany={onPastePairs}
                    onCancel={() => onEdit(null)}
                  />
                ) : (
                  <PairRow
                    key={item.id}
                    item={item}
                    number={i + 1}
                    first={i === 0}
                    last={i === exercise.items.length - 1}
                    problems={problems}
                    onEdit={() => onEdit({ exId: exercise.id, itemId: item.id })}
                    onMove={(d) => onMoveItem(item.id, d)}
                    onRemove={() => onRemoveItem(item.id)}
                  />
                );
              }
              // Строка без пропуска в «Верно / неверно» (Tests 48) — обычной строкой ниже
              if (tf && !isOrderItem(item) && !item.context) {
                return isEditing ? (
                  <TfEditor
                    key={item.id}
                    item={item}
                    number={i + 1}
                    lang={lang}
                    notGiven={!!exercise.notGiven}
                    onSave={(text, correct) => onSaveTf(item.id, text, correct)}
                    onCancel={() => onEdit(null)}
                  />
                ) : (
                  <TfRow
                    key={item.id}
                    item={item}
                    number={i + 1}
                    first={i === 0}
                    last={i === exercise.items.length - 1}
                    lang={lang}
                    notGiven={!!exercise.notGiven}
                    problems={problems}
                    onEdit={() => onEdit({ exId: exercise.id, itemId: item.id })}
                    onPick={(c) => onPickTf(item.id, c)}
                    onMove={(d) => onMoveItem(item.id, d)}
                    onRemove={() => onRemoveItem(item.id)}
                  />
                );
              }
              if (isOrderItem(item)) {
                return isEditing ? (
                  <OrderEditor
                    key={item.id}
                    item={item}
                    id={item.id}
                    number={i + 1}
                    exercise={exercise}
                    lang={lang}
                    onSave={(next) => onSaveOrder(item.id, next)}
                    onCancel={() => onEdit(null)}
                  />
                ) : (
                  <OrderRow
                    key={item.id}
                    item={item}
                    number={i + 1}
                    first={i === 0}
                    last={i === exercise.items.length - 1}
                    hideTranslation={!!exercise.hideTranslation}
                    problems={problems}
                    onEdit={() => onEdit({ exId: exercise.id, itemId: item.id })}
                    onMove={(d) => onMoveItem(item.id, d)}
                    onRemove={() => onRemoveItem(item.id)}
                  />
                );
              }
              return isEditing ? (
                <SentenceEditor
                  key={item.id}
                  number={i + 1}
                  initial={itemToLine(item)}
                  kind={kind}
                  dialog={dialog}
                  initialTranslation={item.translation ?? ''}
                  onCommit={(text, tr) => onCommit(item.id, text, tr)}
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
            })()
          )
        )}
      </View>

      {adding && match ? (
        <PairEditor
          item={null}
          number={exercise.items.length + 1}
          onSave={(l, r) => onSavePair('new', l, r)}
          onPasteMany={onPastePairs}
          onCancel={() => onEdit(null)}
        />
      ) : adding && tf ? (
        <TfEditor
          item={null}
          number={exercise.items.length + 1}
          lang={lang}
          notGiven={!!exercise.notGiven}
          onSave={(text, correct) => onSaveTf('new', text, correct)}
          onCancel={() => onEdit(null)}
        />
      ) : adding && order ? (
        <OrderEditor
          item={null}
          id={newOrderId}
          number={exercise.items.length + 1}
          exercise={exercise}
          lang={lang}
          onSave={(next) => onSaveOrder('new', next)}
          onCancel={() => onEdit(null)}
        />
      ) : adding ? (
        <SentenceEditor
          number={exercise.items.length + 1}
          initial=""
          kind={kind}
          dialog={dialog}
          onCommit={(text, tr) => onCommit('new', text, tr)}
          onCancel={() => onEdit(null)}
        />
      ) : (
        <View style={{ flexDirection: 'row' }}>
          <Button
            variant="quiet"
            size="s"
            icon={Plus}
            title={tf ? 'Утверждение' : match ? 'Пара' : 'Предложение'}
            onPress={() => onEdit({ exId: exercise.id, itemId: 'new' })}
          />
        </View>
      )}
    </Card>
  );
}

function SwitchRow({
  label,
  caption,
  value,
  onChange,
}: {
  label: string;
  caption: string;
  value: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <View style={styles.switchRow}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="body">{label}</Text>
        <Text variant="caption" color="secondary">
          {caption}
        </Text>
      </View>
      <Switch value={value} onValueChange={onChange} accessibilityLabel={label} />
    </View>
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
        {item.translation ? (
          <Text variant="bodySmall" color="secondary" style={{ fontStyle: 'italic' }}>
            {item.translation}
          </Text>
        ) : null}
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
  dialog,
  initialTranslation = '',
  onCommit,
  onCancel,
}: {
  number: number;
  initial: string;
  kind: GapKind;
  /** Диалог (Tests 48): строка «Имя: реплика» и поле перевода */
  dialog?: boolean;
  initialTranslation?: string;
  onCommit: (text: string, translation?: string) => MarkupError[];
  onCancel: () => void;
}) {
  const colors = useThemeColors();
  const [text, setText] = useState(initial);
  const [translation, setTranslation] = useState(initialTranslation);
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
    if (!text.trim() || (text === initial && translation === initialTranslation)) {
      cancel();
      return;
    }
    const errs = onCommit(text, dialog ? translation : undefined);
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
        label={`${dialog ? 'Реплика' : 'Предложение'} ${number} в разметке`}
        placeholder={
          dialog
            ? 'Gast: Ich möchte [einen Tisch] reservieren.'
            : 'Du [hast] zwei Jahre Englisch [gelernt]. (lernen)'
        }
        autoFocus
      />
      {dialog ? (
        <TextField
          label="Перевод реплики (необязательно)"
          value={translation}
          onChangeText={setTranslation}
          placeholder="Я хочу забронировать столик."
          maxLength={LIMITS.translation}
          onSubmitEditing={commit}
        />
      ) : null}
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
        }», ${mod}+Shift+B — «${other === 'write' ? 'пишет' : 'выбор'}». Подсказка — в скобках в конце.${
          dialog
            ? ' Имя говорящего — в начале: «Kellner: …». Строка без пропуска — просто текст.'
            : ''
        }`}
      </Text>
    </div>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  kindRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, flexWrap: 'wrap' },
  switches: { gap: spacing.xs },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.s, maxWidth: 520 },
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
