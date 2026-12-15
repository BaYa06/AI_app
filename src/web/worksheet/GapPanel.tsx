/**
 * Настройки пропуска (plan/new/test_builder.md, Tests 10; макеты T3, T3b): вид, верные ответы,
 * правила проверки, варианты A–D с верным, перемешивание, подсказка, «Как увидит ученик».
 * У выбора — «Подобрать неверные (ИИ)» (Tests 22).
 */
import React, { useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Check, Plus, Sparkles, Trash2, X } from 'lucide-react-native';
import { useThemeColors } from '@/store';
import { alpha, borderRadius, spacing } from '@/constants';
import { Text } from '@/components/common/Text';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Chip, Switch } from '@/components/ui/Controls';
import { TextField } from '@/components/ui/TextField';
import { SectionLabel } from '../ui/kit';
import { hasAiConsent, setAiConsent } from '@/services/aiConsent';
import { AiConsentDialog } from '../exam/AiConsentDialog';
import { WebApiError } from '../api';
import { WorksheetData } from '../data/worksheet';
import {
  distractorErrorText,
  mergeDistractors,
  sentenceForAi,
  setGapKind,
  shortMessage,
} from './editorLogic';
import {
  LIMITS,
  defaultRules,
  gapRules,
  isGap,
  type ChoiceGap,
  type Gap,
  type GapRules,
  type Item,
  type Lang,
  type WriteGap,
} from './model';

export const LETTERS = ['A', 'B', 'C', 'D', 'E'];

export function GapPanel({
  gap,
  item,
  number,
  lang,
  problems,
  onChange,
  onHint,
  onRemove,
  onClose,
}: {
  gap: Gap;
  item: Item;
  number: number;
  lang: Lang;
  problems: string[];
  onChange: (gap: Gap) => void;
  onHint: (hint: string) => void;
  onRemove: () => void;
  onClose: () => void;
}) {
  const colors = useThemeColors();
  return (
    <Card style={{ gap: spacing.m }}>
      <View style={styles.head}>
        <Text variant="h3" style={{ flex: 1 }}>{`Пропуск ${number}`}</Text>
        <Button
          variant="icon"
          icon={X}
          background="none"
          accessibilityLabel="Закрыть настройки пропуска"
          onPress={onClose}
        />
      </View>

      <View style={styles.chips}>
        <Chip
          label="Пишет сам"
          selected={gap.kind === 'write'}
          onPress={() => onChange(setGapKind(gap, 'write'))}
        />
        <Chip
          label="Выбор A–D"
          selected={gap.kind === 'choice'}
          onPress={() => onChange(setGapKind(gap, 'choice'))}
        />
      </View>

      {problems.map((m) => (
        <Text key={m} variant="bodySmall" style={{ color: colors.errorText }}>
          {shortMessage(m)}
        </Text>
      ))}

      {gap.kind === 'write' ? (
        <WriteSettings gap={gap} lang={lang} onChange={onChange} />
      ) : (
        <ChoiceSettings gap={gap} item={item} lang={lang} onChange={onChange} />
      )}

      <View style={{ gap: spacing.xs }}>
        <SectionLabel>Подсказка</SectionLabel>
        <TextField
          value={item.hint ?? ''}
          onChangeText={onHint}
          placeholder="Например, lernen"
          maxLength={LIMITS.hint}
          accessibilityLabel="Подсказка ученику"
          hint="Ученик видит её в скобках после предложения"
        />
      </View>

      <StudentLook item={item} gapId={gap.gap} />

      <View style={{ flexDirection: 'row' }}>
        <Button variant="danger" size="s" icon={Trash2} title="Убрать пропуск" onPress={onRemove} />
      </View>
    </Card>
  );
}

function WriteSettings({
  gap,
  lang,
  onChange,
}: {
  gap: WriteGap;
  lang: Lang;
  onChange: (gap: Gap) => void;
}) {
  const rules = gapRules(gap, lang);
  const setRule = (key: keyof GapRules, value: boolean) => {
    const base = defaultRules(lang);
    const next: Partial<GapRules> = { ...(gap.rules ?? {}), [key]: value };
    // В документ — только отличия от правил по умолчанию
    for (const k of Object.keys(next) as (keyof GapRules)[]) {
      if (next[k] === base[k]) delete next[k];
    }
    const { rules: _drop, ...rest } = gap;
    onChange(Object.keys(next).length ? { ...rest, rules: next } : rest);
  };
  const setAnswer = (i: number, value: string) =>
    onChange({ ...gap, answers: gap.answers.map((a, n) => (n === i ? value : a)) });

  return (
    <>
      <View style={{ gap: spacing.xs }}>
        <SectionLabel>Верные ответы</SectionLabel>
        {gap.answers.map((a, i) => (
          <View key={i} style={styles.optionRow}>
            <View style={{ flex: 1 }}>
              <TextField
                value={a}
                onChangeText={(v) => setAnswer(i, v)}
                maxLength={LIMITS.answer}
                accessibilityLabel={`Верный ответ ${i + 1}`}
                autoCapitalize="none"
                autoCorrect={false}
              />
            </View>
            {gap.answers.length > 1 ? (
              <Button
                variant="icon"
                icon={X}
                background="none"
                accessibilityLabel={`Убрать ответ ${a || i + 1}`}
                onPress={() => onChange({ ...gap, answers: gap.answers.filter((_, n) => n !== i) })}
              />
            ) : null}
          </View>
        ))}
        {gap.answers.length < 6 ? (
          <View style={{ flexDirection: 'row' }}>
            <Button
              variant="quiet"
              size="s"
              icon={Plus}
              title="Ещё верный ответ"
              onPress={() => onChange({ ...gap, answers: [...gap.answers, ''] })}
            />
          </View>
        ) : null}
      </View>

      <View style={{ gap: spacing.s }}>
        <SectionLabel>Проверка</SectionLabel>
        <RuleSwitch
          label="Регистр важен"
          note="«Hat» и «hat» — разные ответы"
          value={rules.caseSensitive}
          onChange={(v) => setRule('caseSensitive', v)}
        />
        {lang === 'de' ? (
          <RuleSwitch
            label="ä = ae, ö = oe, ü = ue, ß = ss"
            note="Для клавиатуры без умлаутов"
            value={rules.umlaut}
            onChange={(v) => setRule('umlaut', v)}
          />
        ) : null}
        <RuleSwitch
          label="Опечатка в 1 букву — полбалла"
          note="Только в словах от 5 букв"
          value={rules.typoHalf}
          onChange={(v) => setRule('typoHalf', v)}
        />
      </View>

      {gap.accepted?.length ? (
        <Text variant="bodySmall" color="secondary">
          {`Засчитываются также: ${gap.accepted.join(', ')}`}
        </Text>
      ) : null}
    </>
  );
}

function RuleSwitch({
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
    <View style={styles.rule}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="body">{label}</Text>
        <Text variant="caption" color="secondary">
          {note}
        </Text>
      </View>
      <Switch value={value} onValueChange={onChange} accessibilityLabel={label} />
    </View>
  );
}

function ChoiceSettings({
  gap,
  item,
  lang,
  onChange,
}: {
  gap: ChoiceGap;
  item: Item;
  lang: Lang;
  onChange: (gap: Gap) => void;
}) {
  const colors = useThemeColors();
  const [busy, setBusy] = useState(false);
  const [aiNote, setAiNote] = useState<string | null>(null);
  const [askConsent, setAskConsent] = useState(false);
  const answer = (gap.options[gap.correct] ?? '').trim();
  // Пока ИИ думает, учитель может править поля или открыть другой пропуск — берём свежий
  const latest = useRef(gap);
  latest.current = gap;

  const suggest = async () => {
    setBusy(true);
    setAiNote(null);
    try {
      const picked = await WorksheetData.distractors({
        lang,
        sentence: sentenceForAi(item, gap.gap),
        answer,
        ...(item.hint ? { hint: item.hint } : {}),
        existing: gap.options.filter((_, i) => i !== gap.correct && _.trim()),
      });
      const now = latest.current;
      if (picked.length === 0) {
        setAiNote('ИИ не нашёл подходящих вариантов. Впиши их сам.');
      } else if (now.gap === gap.gap) {
        onChange(mergeDistractors(now, picked));
      }
    } catch (e) {
      setAiNote(
        distractorErrorText(
          e instanceof WebApiError ? e.serverError : undefined,
          e instanceof WebApiError ? e.status : 0
        )
      );
    } finally {
      setBusy(false);
    }
  };
  const onSuggest = () => {
    if (!hasAiConsent()) {
      setAskConsent(true);
      return;
    }
    suggest().catch(() => undefined);
  };
  const setOption = (i: number, value: string) =>
    onChange({ ...gap, options: gap.options.map((o, n) => (n === i ? value : o)) });
  const removeOption = (i: number) => {
    const options = gap.options.filter((_, n) => n !== i);
    const correct = i === gap.correct ? 0 : gap.correct > i ? gap.correct - 1 : gap.correct;
    onChange({ ...gap, options, correct });
  };

  return (
    <>
      <View style={{ gap: spacing.xs }}>
        <SectionLabel>Варианты</SectionLabel>
        {gap.options.map((o, i) => {
          const correct = i === gap.correct;
          return (
            <View key={i} style={styles.optionRow}>
              <Pressable
                role="radio"
                accessibilityState={{ selected: correct }}
                accessibilityLabel={`Вариант ${LETTERS[i]} — верный`}
                onPress={() => onChange({ ...gap, correct: i })}
                style={[
                  styles.radio,
                  {
                    borderColor: correct ? colors.success : colors.border,
                    backgroundColor: correct ? colors.success : 'transparent',
                  },
                ]}
              >
                {correct ? (
                  <Check size={14} color={colors.surface} />
                ) : (
                  <Text variant="caption" color="secondary">
                    {LETTERS[i]}
                  </Text>
                )}
              </Pressable>
              <View style={{ flex: 1 }}>
                <TextField
                  value={o}
                  onChangeText={(v) => setOption(i, v)}
                  placeholder={correct ? 'Верный ответ' : 'Неверный вариант'}
                  maxLength={LIMITS.answer}
                  accessibilityLabel={`Вариант ${LETTERS[i]}${correct ? ', верный' : ''}`}
                  autoCapitalize="none"
                  autoCorrect={false}
                />
              </View>
              {gap.options.length > LIMITS.minOptions ? (
                <Button
                  variant="icon"
                  icon={X}
                  background="none"
                  accessibilityLabel={`Убрать вариант ${LETTERS[i]}`}
                  onPress={() => removeOption(i)}
                />
              ) : null}
            </View>
          );
        })}
        <Text variant="caption" color="secondary">
          Нажми на букву, чтобы сделать вариант верным.
        </Text>
        <View style={styles.chips}>
          {gap.options.length < LIMITS.maxOptions ? (
            <Button
              variant="quiet"
              size="s"
              icon={Plus}
              title="Вариант"
              onPress={() => onChange({ ...gap, options: [...gap.options, ''] })}
            />
          ) : null}
          <Button
            variant="quiet"
            size="s"
            icon={Sparkles}
            title={busy ? 'Подбираю…' : 'Подобрать неверные (ИИ)'}
            loading={busy}
            disabled={!answer || busy}
            onPress={onSuggest}
          />
        </View>
        {!answer ? (
          <Text variant="caption" color="secondary">
            Чтобы ИИ подобрал неверные, сначала впиши верный вариант.
          </Text>
        ) : null}
        {aiNote ? (
          <Text variant="bodySmall" style={{ color: colors.warningText }} accessibilityRole="alert">
            {aiNote}
          </Text>
        ) : null}
      </View>
      <AiConsentDialog
        visible={askConsent}
        title="Подобрать варианты с ИИ?"
        text="Неверные варианты предлагает ИИ: Flashly отправит это предложение и верный ответ в Google Gemini (если он перегружен — в запасной сервис Groq). Google может использовать эти данные для улучшения своих моделей."
        note="Имена и ответы учеников не отправляются."
        declineLabel="Отмена"
        onAllow={() => {
          setAiConsent(true);
          setAskConsent(false);
          suggest().catch(() => undefined);
        }}
        onDecline={() => setAskConsent(false)}
      />
      <View style={styles.rule}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="body">Перемешивать варианты</Text>
          <Text variant="caption" color="secondary">
            У каждого ученика свой порядок
          </Text>
        </View>
        <Switch
          value={gap.shuffle !== false}
          onValueChange={(v) => {
            const { shuffle: _drop, ...rest } = gap;
            onChange(v ? { ...rest, shuffle: true } : { ...rest, shuffle: false });
          }}
          accessibilityLabel="Перемешивать варианты"
        />
      </View>
    </>
  );
}

/** Предложение так, как его увидит ученик: пусто вместо ответа, у выбора — варианты буквами */
function StudentLook({ item, gapId }: { item: Item; gapId: string }) {
  const colors = useThemeColors();
  const target = item.parts.find((p) => isGap(p) && p.gap === gapId) as Gap | undefined;
  return (
    <View style={{ gap: spacing.xs }}>
      <SectionLabel>Как увидит ученик</SectionLabel>
      <View style={[styles.look, { backgroundColor: colors.surfaceMuted }]}>
        <Text variant="body" style={{ lineHeight: 28 }}>
          {item.parts.map((p, i) =>
            isGap(p) ? (
              <Text
                key={p.gap}
                style={{
                  color: p.gap === gapId ? colors.primary : colors.textTertiary,
                  borderBottomWidth: 2,
                  borderBottomColor: p.gap === gapId ? colors.primary : colors.border,
                  backgroundColor: p.gap === gapId ? alpha(colors.primary, 10) : 'transparent',
                }}
              >
                {p.kind === 'choice' ? '  A–D  ' : '          '}
              </Text>
            ) : (
              <Text key={i}>{p}</Text>
            )
          )}
          {item.hint ? <Text color="secondary">{` (${item.hint})`}</Text> : null}
        </Text>
        {target?.kind === 'choice' ? (
          <View style={{ gap: spacing.xxs }}>
            {target.options.map((o, i) => (
              <Text key={i} variant="bodySmall" color="secondary">
                {`${LETTERS[i]}  ${o || '…'}`}
              </Text>
            ))}
            {target.shuffle !== false ? (
              <Text variant="caption" color="secondary">
                Порядок у каждого ученика свой.
              </Text>
            ) : null}
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center' },
  chips: { flexDirection: 'row', gap: spacing.xs, flexWrap: 'wrap' },
  optionRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  radio: {
    width: 28,
    height: 28,
    borderRadius: borderRadius.full,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rule: { flexDirection: 'row', alignItems: 'center', gap: spacing.s },
  look: { gap: spacing.s, padding: spacing.s, borderRadius: borderRadius.m },
});
