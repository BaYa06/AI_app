/**
 * Банк слов и «Собери предложение» в редакторе теста (plan/new/test_builder.md, Tests 32):
 * лишние слова банка с «Подобрать (ИИ)», строка предложения-сборки и её форма (перевод, верный
 * порядок, другие верные порядки, лишние плитки, комментарий). Проверка формы — теми же правилами,
 * что при сохранении (orderErrors → validate).
 */
import React, { useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { ArrowDown, ArrowUp, Pencil, Sparkles, Trash2, X } from 'lucide-react-native';
import { useThemeColors } from '@/store';
import { alpha, borderRadius, spacing } from '@/constants';
import { Text } from '@/components/common/Text';
import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/TextField';
import { hasAiConsent, setAiConsent } from '@/services/aiConsent';
import { AiConsentDialog } from '../exam/AiConsentDialog';
import { WebApiError } from '../api';
import { WorksheetData } from '../data/worksheet';
import {
  bankAiInput,
  distractorErrorText,
  mergeBankWords,
  mergeOrderWords,
  orderAiInput,
  orderDraft,
  orderErrors,
  orderFromDraft,
  shortMessage,
  type OrderDraft,
} from './editorLogic';
import { LIMITS, type Exercise, type Lang, type OrderItem } from './model';

// ---------- «Подобрать (ИИ)» с согласием ----------

function useAiWords(lang: Lang) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [ask, setAsk] = useState(false);
  const pending = useRef<(() => Promise<void>) | null>(null);

  const run = (
    input: { target: 'bank' | 'order'; sentences: string[]; answers: string[]; existing: string[] },
    onPicked: (words: string[]) => void
  ) => {
    const go = async () => {
      setBusy(true);
      setNote(null);
      try {
        const picked = await WorksheetData.bankWords({ lang, ...input });
        if (picked.length) onPicked(picked);
        else setNote('ИИ не нашёл подходящих слов. Впиши их сам.');
      } catch (e) {
        setNote(
          distractorErrorText(
            e instanceof WebApiError ? e.serverError : undefined,
            e instanceof WebApiError ? e.status : 0
          )
        );
      } finally {
        setBusy(false);
      }
    };
    if (!hasAiConsent()) {
      pending.current = go;
      setAsk(true);
      return;
    }
    go().catch(() => undefined);
  };

  const dialog = (
    <AiConsentDialog
      visible={ask}
      title="Подобрать лишние слова с ИИ?"
      text="Лишние слова предлагает ИИ: Flashly отправит предложения упражнения и их ответы в Google Gemini (если он перегружен — в запасной сервис Groq). Google может использовать эти данные для улучшения своих моделей."
      note="Имена и ответы учеников не отправляются."
      declineLabel="Отмена"
      onAllow={() => {
        setAiConsent(true);
        setAsk(false);
        pending.current?.().catch(() => undefined);
      }}
      onDecline={() => setAsk(false)}
    />
  );
  return { busy, note, run, dialog };
}

// ---------- банк слов ----------

/** Лишние слова банка: плашки с крестиком, поле «+ слово», «Подобрать (ИИ)» */
export function BankEditor({
  exercise,
  lang,
  onChange,
}: {
  exercise: Exercise;
  lang: Lang;
  onChange: (words: string[]) => void;
}) {
  const colors = useThemeColors();
  const [text, setText] = useState('');
  const words = exercise.bank?.distractors ?? [];
  const ai = useAiWords(lang);
  const full = words.length >= LIMITS.bankDistractors;
  const input = bankAiInput(exercise);
  const add = () => {
    const w = text.trim();
    if (!w) return;
    onChange([...words, w]);
    setText('');
  };
  return (
    <View style={[styles.box, { backgroundColor: colors.surfaceMuted }]}>
      <Text variant="caption" color="secondary">
        {`В банке — ответы всех пропусков «пишет» этого упражнения. Лишние слова (до ${LIMITS.bankDistractors}) — чтобы нельзя было угадать последнее:`}
      </Text>
      <View style={styles.wrap}>
        {words.map((w, i) => (
          <View
            key={`${w}-${i}`}
            style={[styles.tile, { borderColor: colors.border, backgroundColor: colors.surface }]}
          >
            <Text variant="bodySmall">{w}</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Убрать «${w}»`}
              onPress={() => onChange(words.filter((_, j) => j !== i))}
            >
              <X size={14} color={colors.textSecondary} />
            </Pressable>
          </View>
        ))}
        {!full ? (
          <input
            value={text}
            aria-label="Лишнее слово"
            placeholder="+ слово, Enter"
            maxLength={LIMITS.answer}
            onChange={(e) => setText(e.currentTarget.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                add();
              }
            }}
            onBlur={add}
            style={{
              font: 'inherit',
              fontSize: 14,
              width: 130,
              padding: '4px 8px',
              borderRadius: borderRadius.s,
              border: `1px dashed ${colors.border}`,
              background: 'transparent',
              color: colors.textPrimary,
              outline: 'none',
            }}
          />
        ) : null}
        <Button
          variant="quiet"
          size="s"
          icon={Sparkles}
          title={ai.busy ? 'Подбираю…' : 'Подобрать (ИИ)'}
          disabled={ai.busy || full || input.answers.length === 0}
          onPress={() =>
            ai.run({ target: 'bank', ...input, existing: words }, (picked) =>
              onChange(mergeBankWords(words, picked))
            )
          }
        />
      </View>
      {input.answers.length === 0 ? (
        <Text variant="caption" color="secondary">
          Добавь предложения с пропусками «[ ]» — их ответы попадут в банк.
        </Text>
      ) : null}
      {ai.note ? (
        <Text variant="bodySmall" style={{ color: colors.warningText }} accessibilityRole="alert">
          {ai.note}
        </Text>
      ) : null}
      {ai.dialog}
    </View>
  );
}

// ---------- «Собери предложение»: строка ----------

export function OrderRow({
  item,
  number,
  first,
  last,
  hideTranslation,
  problems,
  onEdit,
  onMove,
  onRemove,
}: {
  item: OrderItem;
  number: number;
  first: boolean;
  last: boolean;
  hideTranslation: boolean;
  problems: string[];
  onEdit: () => void;
  onMove: (delta: number) => void;
  onRemove: () => void;
}) {
  const colors = useThemeColors();
  const [hover, setHover] = useState(false);
  const extra = item.distractors ?? [];
  const orders = item.acceptOrders?.length ?? 0;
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
        <Text variant="body">
          <Text color="secondary">{`${number}. `}</Text>
          {hideTranslation ? (
            <Text color="secondary">
              {item.prompt ? `${item.prompt} (ученик не видит)` : 'без перевода'}
            </Text>
          ) : (
            item.prompt || (
              <Text style={{ color: colors.errorText }}>
                нет перевода — впиши его или включи «Скрыть перевод»
              </Text>
            )
          )}
        </Text>
        <View style={styles.wrap}>
          {item.words.map((w, i) => (
            <View
              key={i}
              style={[
                styles.tile,
                {
                  borderColor: alpha(colors.primary, 40),
                  backgroundColor: alpha(colors.primary, 10),
                },
              ]}
            >
              <Text variant="bodySmall">{w}</Text>
            </View>
          ))}
          {extra.map((w, i) => (
            <View
              key={`x${i}`}
              style={[styles.tile, { borderColor: colors.border, borderStyle: 'dashed' }]}
            >
              <Text variant="bodySmall" color="secondary">
                {w}
              </Text>
            </View>
          ))}
        </View>
        {orders || item.comment ? (
          <Text variant="caption" color="secondary">
            {[
              orders ? `ещё верных порядков: ${orders}` : '',
              item.comment ? `комментарий: ${item.comment}` : '',
            ]
              .filter(Boolean)
              .join(' · ')}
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

// ---------- «Собери предложение»: форма ----------

export function OrderEditor({
  item,
  id,
  number,
  exercise,
  lang,
  onSave,
  onCancel,
}: {
  item: OrderItem | null;
  /** id предложения (новое — из фабрики документа) */
  id: string;
  number: number;
  exercise: Exercise;
  lang: Lang;
  onSave: (item: OrderItem) => void;
  onCancel: () => void;
}) {
  const colors = useThemeColors();
  const [d, setD] = useState<OrderDraft>(() => orderDraft(item));
  const [errors, setErrors] = useState<string[]>([]);
  const ai = useAiWords(lang);
  const set = (patch: Partial<OrderDraft>) => setD((x) => ({ ...x, ...patch }));
  const hide = !!exercise.hideTranslation;

  const save = () => {
    const next = orderFromDraft(d, id, item);
    const errs = orderErrors(next, exercise, lang);
    setErrors(errs);
    if (!errs.length) onSave(next);
  };

  return (
    <View style={[styles.form, { backgroundColor: alpha(colors.primary, 10) }]}>
      <Text variant="caption" color="secondary">
        {item ? `Предложение ${number}` : 'Новое предложение для сборки'}
      </Text>
      <TextField
        label={
          hide
            ? 'Перевод (необязательно) — ученик его не увидит, перевод скрыт'
            : 'Перевод — что ученик видит'
        }
        value={d.prompt}
        onChangeText={(prompt) => set({ prompt })}
        placeholder="Вчера я позвонил своим друзьям."
        maxLength={LIMITS.prompt}
        autoFocus={!hide}
      />
      {!hide ? (
        <Text variant="caption" color="secondary">
          Без перевода? Включи у упражнения «Скрыть перевод» — тогда поле необязательное.
        </Text>
      ) : null}
      <TextField
        label="Предложение — слова через пробел, знаки препинания вместе со словом"
        value={d.sentence}
        onChangeText={(sentence) => set({ sentence })}
        placeholder="Gestern habe ich meine Freunde angerufen."
        autoFocus={hide}
      />
      <TextField
        label="Другие верные порядки — по одному в строке (необязательно)"
        value={d.orders}
        onChangeText={(orders) => set({ orders })}
        placeholder="Ich habe gestern meine Freunde angerufen."
        multiline
      />
      <View style={{ gap: spacing.xxs }}>
        <TextField
          label={`Лишние слова через «/» — до ${LIMITS.orderDistractors} (необязательно)`}
          value={d.distractors}
          onChangeText={(distractors) => set({ distractors })}
          placeholder="habt / hast"
        />
        <View style={{ flexDirection: 'row' }}>
          <Button
            variant="quiet"
            size="s"
            icon={Sparkles}
            title={ai.busy ? 'Подбираю…' : 'Подобрать лишние (ИИ)'}
            disabled={ai.busy || d.sentence.trim().split(/\s+/).length < 2}
            onPress={() =>
              ai.run(
                {
                  target: 'order',
                  ...orderAiInput(d),
                  existing: d.distractors.split('/').map((w) => w.trim()),
                },
                (picked) =>
                  setD((x) => ({ ...x, distractors: mergeOrderWords(x.distractors, picked) }))
              )
            }
          />
        </View>
        {ai.note ? (
          <Text variant="bodySmall" style={{ color: colors.warningText }} accessibilityRole="alert">
            {ai.note}
          </Text>
        ) : null}
      </View>
      <TextField
        label="Комментарий после проверки (необязательно)"
        value={d.comment}
        onChangeText={(comment) => set({ comment })}
        placeholder="Глагол всегда на втором месте."
        maxLength={LIMITS.comment}
      />
      {errors.map((m) => (
        <Text key={m} variant="bodySmall" style={{ color: colors.errorText }}>
          {m}
        </Text>
      ))}
      <View style={styles.actions}>
        <Button variant="quiet" tone="secondary" size="s" title="Отмена" onPress={onCancel} />
        <Button size="s" title="Готово" onPress={save} />
      </View>
      {ai.dialog}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: spacing.xs, padding: spacing.s, borderRadius: borderRadius.m },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.xs },
  tile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xxs,
    minHeight: 28,
    paddingHorizontal: spacing.xs,
    borderWidth: 1,
    borderRadius: borderRadius.s,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.xs,
    paddingHorizontal: spacing.xs,
    marginHorizontal: -spacing.xs,
    borderRadius: borderRadius.s,
  },
  rowActions: { flexDirection: 'row', alignItems: 'center' },
  form: {
    gap: spacing.s,
    padding: spacing.s,
    marginVertical: spacing.xxs,
    marginHorizontal: -spacing.xs,
    borderRadius: borderRadius.m,
  },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: spacing.xs },
});
