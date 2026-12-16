/**
 * «Из фото» на странице «Новый тест» (plan/new/test_builder.md, Tests 21; макет T4).
 * До распознавания: страницы листа (до 3) и «Распознать». После: фото рядом с распознанным,
 * «Откуда ответы» и список «Проверь» с «Взять …» / «Как на листе» / «Исправить».
 * Распознанное и решения живут на странице: из них она собирает упражнения для worksheet-create.
 */
import React, { useRef, useState } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import { Check, FileText, ImagePlus, RotateCcw, X } from 'lucide-react-native';
import { useThemeColors } from '@/store';
import { alpha, borderRadius, spacing } from '@/constants';
import { Text } from '@/components/common/Text';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Controls';
import { TextField } from '@/components/ui/TextField';
import { hasAiConsent, setAiConsent } from '@/services/aiConsent';
import { AiConsentDialog } from '../exam/AiConsentDialog';
import { WebApiError } from '../api';
import { WorksheetData } from '../data/worksheet';
import { partsOf, type Exercise, type Lang } from './model';
import {
  PHOTO_LIMITS,
  currentAnswer,
  extractErrorText,
  reasonText,
  reviewList,
  type AnswerSource,
  type Decision,
  type ExtractGap,
  type ExtractResult,
} from './photoLogic';
import { ACCEPT, readPage, totalChars, type PhotoPage } from './photoFiles';

type Props = {
  lang: Lang;
  result: ExtractResult | null;
  onResult: (r: ExtractResult | null) => void;
  source: AnswerSource;
  onSource: (s: AnswerSource) => void;
  decisions: Record<string, Decision>;
  onDecide: (gapId: string, d: Decision | null) => void;
  /** Упражнения с учётом источника и решений — для «Сейчас: …» */
  exercises: Exercise[];
};

export function PhotoImport(props: Props) {
  const [pages, setPages] = useState<PhotoPage[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [askConsent, setAskConsent] = useState(false);

  const recognize = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await WorksheetData.extract({
        lang: props.lang,
        files: pages.map((p) => ({ mimeType: p.mimeType, base64: p.base64 })),
      });
      if (r.gaps.length === 0) {
        setError(
          'На фото не нашлось упражнений с пропусками. Сфотографируй лист ровно, при хорошем свете.'
        );
      } else {
        props.onResult(r);
      }
    } catch (e) {
      const status = e instanceof WebApiError ? e.status : 0;
      setError(extractErrorText(e instanceof WebApiError ? e.serverError : undefined, status));
    } finally {
      setBusy(false);
    }
  };

  const start = () => {
    if (!hasAiConsent()) {
      setAskConsent(true);
      return;
    }
    recognize().catch(() => undefined);
  };

  const consent = (
    <AiConsentDialog
      visible={askConsent}
      title="Отправить фото в ИИ?"
      text="Лист распознаёт ИИ: Flashly отправит фото в Google Gemini. Google может использовать эти данные для улучшения своих моделей."
      note="Не фотографируй имена и оценки учеников — закрой их или обрежь фото."
      declineLabel="Отмена"
      onAllow={() => {
        setAiConsent(true);
        setAskConsent(false);
        recognize().catch(() => undefined);
      }}
      onDecline={() => setAskConsent(false)}
    />
  );

  if (!props.result) {
    return (
      <>
        <PagePicker pages={pages} onPages={setPages} disabled={busy} />
        {error ? (
          <Text variant="bodySmall" color="error" accessibilityRole="alert">
            {error}
          </Text>
        ) : null}
        <View style={styles.row}>
          <Button
            title={busy ? 'Читаю лист…' : 'Распознать'}
            onPress={start}
            loading={busy}
            disabled={pages.length === 0 || busy}
          />
          {busy ? (
            <Text variant="bodySmall" color="secondary">
              Обычно 10–60 секунд. Не закрывай страницу.
            </Text>
          ) : null}
        </View>
        {consent}
      </>
    );
  }

  return (
    <Review
      {...props}
      result={props.result}
      pages={pages}
      onAgain={() => {
        props.onResult(null);
        setError(null);
      }}
    />
  );
}

function PagePicker({
  pages,
  onPages,
  disabled,
}: {
  pages: PhotoPage[];
  onPages: (p: PhotoPage[]) => void;
  disabled: boolean;
}) {
  const colors = useThemeColors();
  const input = useRef<HTMLInputElement | null>(null);
  const [error, setError] = useState<string | null>(null);

  const add = async (files: FileList | null) => {
    if (!files?.length) return;
    setError(null);
    const room = PHOTO_LIMITS.pages - pages.length;
    const picked = Array.from(files).slice(0, room);
    try {
      const read = await Promise.all(picked.map(readPage));
      const next = [...pages, ...read];
      if (totalChars(next) > PHOTO_LIMITS.totalChars) {
        setError('Страницы слишком большие. Отправь меньше страниц или PDF поменьше.');
        return;
      }
      onPages(next);
      if (files.length > room) setError(`Не больше ${PHOTO_LIMITS.pages} страниц за раз.`);
    } catch {
      setError('Не получилось открыть файл. Подходят фото (JPG, PNG, HEIC) и PDF.');
    }
  };

  return (
    <View style={{ gap: spacing.s }}>
      <Text variant="body" color="secondary">
        {`Сфотографируй лист целиком, ровно и при хорошем свете — до ${PHOTO_LIMITS.pages} страниц. Если на листе уже есть ответы (образец или работа ученика), Flashly их тоже прочитает.`}
      </Text>
      <View style={styles.thumbs}>
        {pages.map((p, i) => (
          <View
            key={p.id}
            style={[
              styles.thumb,
              { borderColor: colors.border, backgroundColor: colors.surfaceMuted },
            ]}
          >
            {p.previewUrl ? (
              <Image
                source={{ uri: p.previewUrl }}
                style={styles.thumbImage}
                resizeMode="cover"
                accessibilityLabel={`Страница ${i + 1}`}
              />
            ) : (
              <View style={styles.thumbFile}>
                <FileText size={24} color={colors.textSecondary} />
                <Text variant="caption" color="secondary" numberOfLines={2} align="center">
                  {p.name}
                </Text>
              </View>
            )}
            <View style={styles.thumbBar}>
              <Text variant="caption" color="secondary">{`Стр. ${i + 1}`}</Text>
              <Button
                variant="icon"
                icon={X}
                accessibilityLabel={`Убрать страницу ${i + 1}`}
                disabled={disabled}
                onPress={() => onPages(pages.filter((q) => q.id !== p.id))}
              />
            </View>
          </View>
        ))}
        {pages.length < PHOTO_LIMITS.pages ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={pages.length ? 'Добавить ещё страницу' : 'Выбрать фото листа'}
            disabled={disabled}
            onPress={() => input.current?.click()}
            style={(state) => [
              styles.thumb,
              styles.addTile,
              {
                borderColor: colors.border,
                backgroundColor: (state as { hovered?: boolean }).hovered
                  ? colors.surfaceMuted
                  : 'transparent',
                opacity: disabled ? 0.6 : 1,
              },
            ]}
          >
            <ImagePlus size={24} color={colors.primary} />
            <Text variant="label" style={{ color: colors.primary }}>
              {pages.length ? 'Ещё страница' : 'Выбрать фото'}
            </Text>
          </Pressable>
        ) : null}
      </View>
      {React.createElement('input', {
        ref: input,
        type: 'file',
        accept: ACCEPT,
        multiple: true,
        style: { display: 'none' },
        onChange: (e: { target: HTMLInputElement }) => {
          const files = e.target.files;
          add(files)
            .catch(() => undefined)
            .finally(() => {
              e.target.value = '';
            });
        },
      })}
      {error ? (
        <Text variant="bodySmall" style={{ color: colors.warningText }} accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const SOURCES: { id: AnswerSource; label: string; text: string }[] = [
  { id: 'sheet', label: 'С листа', text: 'Верные — как написано на листе.' },
  { id: 'ai', label: 'ИИ подставит', text: 'Верные ответы подберёт ИИ.' },
  { id: 'self', label: 'Впишу сам', text: 'Ответы пустые — впишешь в редакторе.' },
];

function Review({
  result,
  pages,
  source,
  onSource,
  decisions,
  onDecide,
  exercises,
  onAgain,
}: Props & { result: ExtractResult; pages: PhotoPage[]; onAgain: () => void }) {
  const colors = useThemeColors();
  const list = reviewList(result, source);
  const open = list.filter((g) => !decisions[g.gap]).length;
  const noSheet = result.sheetAnswers === 0;

  return (
    <View style={styles.review}>
      {pages.some((p) => p.previewUrl) ? (
        <View style={styles.photos}>
          {pages.map((p, i) =>
            p.previewUrl ? (
              <Image
                key={p.id}
                source={{ uri: p.previewUrl }}
                style={[styles.photo, { borderColor: colors.border }]}
                resizeMode="contain"
                accessibilityLabel={`Фото, страница ${i + 1}`}
              />
            ) : null
          )}
        </View>
      ) : null}

      <View style={styles.reviewMain}>
        <View style={{ gap: spacing.s }}>
          <Text variant="label">Откуда ответы</Text>
          <View style={styles.row}>
            {SOURCES.map((s) => (
              <Chip
                key={s.id}
                label={s.label}
                selected={source === s.id}
                disabled={s.id === 'sheet' && noSheet}
                onPress={() => onSource(s.id)}
              />
            ))}
          </View>
          <Text variant="bodySmall" color="secondary">
            {`${SOURCES.find((s) => s.id === source)?.text ?? ''}${
              noSheet ? ' На листе ответов нет, поэтому «С листа» недоступно.' : ''
            }`}
          </Text>
        </View>

        {source === 'self' ? null : list.length === 0 ? (
          <View style={[styles.allGood, { backgroundColor: alpha(colors.success, 10) }]}>
            <Check size={20} color={colors.success} />
            <Text variant="body">
              Спорных мест нет. Открой тест в редакторе и проверь его глазами.
            </Text>
          </View>
        ) : (
          <View style={{ gap: spacing.s }}>
            <Text variant="h3">
              {open > 0 ? `Проверь ${open} ${places(open)}` : 'Все спорные места проверены'}
            </Text>
            {list.map((g) => (
              <ReviewRow
                key={g.gap}
                g={g}
                decision={decisions[g.gap]}
                now={currentAnswer(exercises, g.gap)}
                options={choiceOptions(result.exercises, g.gap)}
                onDecide={(d) => onDecide(g.gap, d)}
              />
            ))}
          </View>
        )}

        {result.errors.length > 0 ? (
          <Text variant="bodySmall" style={{ color: colors.warningText }}>
            {`Не вошли строки без пропусков или с ошибкой разметки: ${result.errors.length}.`}
          </Text>
        ) : null}

        <View>
          <Button
            variant="quiet"
            tone="secondary"
            size="s"
            icon={RotateCcw}
            title="Распознать заново"
            onPress={onAgain}
          />
        </View>
      </View>
    </View>
  );
}

function places(n: number): string {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return 'место';
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return 'места';
  return 'мест';
}

function choiceOptions(exercises: Exercise[], gapId: string): string[] | null {
  for (const ex of exercises) {
    for (const item of ex.items) {
      for (const p of partsOf(item)) {
        if (typeof p !== 'string' && p.gap === gapId) return p.kind === 'choice' ? p.options : null;
      }
    }
  }
  return null;
}

function ReviewRow({
  g,
  decision,
  now,
  options,
  onDecide,
}: {
  g: ExtractGap;
  decision: Decision | undefined;
  now: string;
  options: string[] | null;
  onDecide: (d: Decision | null) => void;
}) {
  const colors = useThemeColors();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState('');
  const done = !!decision;
  const took = (value: string) => !!decision && 'answer' in decision && decision.answer === value;

  return (
    <Card
      style={[
        styles.reviewRow,
        done
          ? { borderColor: alpha(colors.success, 40) }
          : { borderColor: alpha(colors.warning, 40) },
      ]}
    >
      <View style={styles.rowBetween}>
        <Text variant="label">{`Пропуск ${g.number}`}</Text>
        {done ? (
          <View style={styles.row}>
            <Check size={16} color={colors.success} />
            <Text variant="caption" style={{ color: colors.success }}>
              Проверено
            </Text>
          </View>
        ) : null}
      </View>
      {g.sentence ? <Text variant="body">{g.sentence}</Text> : null}
      <Text variant="bodySmall" style={{ color: colors.warningText }}>
        {reasonText(g)}
      </Text>
      <Text variant="bodySmall" color="secondary">
        {now ? `Верный сейчас: «${now}»` : 'Верного ответа пока нет'}
      </Text>

      {options ? (
        <View style={styles.row}>
          {options.map((o, i) => (
            <Chip
              key={`${o}-${i}`}
              label={o}
              selected={!!decision && 'correct' in decision && decision.correct === i}
              onPress={() => onDecide({ correct: i })}
            />
          ))}
        </View>
      ) : editing ? (
        <View style={styles.row}>
          <View style={{ flex: 1, minWidth: 160 }}>
            <TextField
              value={text}
              onChangeText={setText}
              placeholder="Верный ответ; несколько — через /"
              accessibilityLabel={`Верный ответ, пропуск ${g.number}`}
              autoFocus
            />
          </View>
          <Button
            size="s"
            title="Готово"
            disabled={!text.trim()}
            onPress={() => {
              onDecide({ answer: text.trim() });
              setEditing(false);
            }}
          />
          <Button
            size="s"
            variant="quiet"
            tone="secondary"
            title="Отмена"
            onPress={() => setEditing(false)}
          />
        </View>
      ) : (
        <View style={styles.row}>
          {g.ai ? (
            <Chip
              label={`Взять «${g.ai}»`}
              selected={took(g.ai)}
              onPress={() => onDecide({ answer: g.ai })}
            />
          ) : null}
          {g.sheet && g.state !== 'illegible' && g.sheet !== g.ai ? (
            <Chip
              label={`Как на листе «${g.sheet}»`}
              selected={took(g.sheet)}
              onPress={() => onDecide({ answer: g.sheet })}
            />
          ) : null}
          <Chip
            label="Исправить"
            selected={!!decision && 'answer' in decision && !took(g.ai) && !took(g.sheet)}
            onPress={() => {
              setText(decision && 'answer' in decision ? decision.answer : now);
              setEditing(true);
            }}
          />
        </View>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.xs },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  thumbs: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.s },
  thumb: {
    width: 168,
    height: 220,
    borderWidth: 1,
    borderRadius: borderRadius.m,
    overflow: 'hidden',
  },
  thumbImage: { flex: 1 },
  thumbFile: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    padding: spacing.s,
  },
  thumbBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingLeft: spacing.s,
  },
  addTile: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    borderStyle: 'dashed',
  },
  review: { flexDirection: 'row', gap: spacing.l, alignItems: 'flex-start' },
  photos: {
    width: 320,
    gap: spacing.s,
    position: 'sticky' as unknown as 'relative',
    top: spacing.l,
  },
  photo: { width: 320, height: 440, borderWidth: 1, borderRadius: borderRadius.m },
  reviewMain: { flex: 1, minWidth: 0, gap: spacing.l },
  reviewRow: { gap: spacing.xs, borderWidth: 1 },
  allGood: {
    flexDirection: 'row',
    gap: spacing.s,
    alignItems: 'center',
    padding: spacing.m,
    borderRadius: borderRadius.m,
  },
});
