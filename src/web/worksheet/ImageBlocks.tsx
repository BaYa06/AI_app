/**
 * Картинки в вопросах в веб-редакторе (plan/new/test_builder.md, Tests 68, макеты IT1–IT2):
 * панель упражнения (вид «Над вопросом / Плитки», «Загрузить несколько», счётчик «N из 30») и
 * картинка у вопроса (миниатюра, описание для незрячих, заменить, убрать).
 * Файл сжимается в браузере (800 px, JPEG) и уходит в R2 тем же путём, что фото карточек.
 */
import React, { useRef, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { ImagePlus, Images, Trash2 } from 'lucide-react-native';
import { useThemeColors } from '@/store';
import { borderRadius, spacing } from '@/constants';
import { Text } from '@/components/common/Text';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Controls';
import { TextField } from '@/components/ui/TextField';
import { WorksheetData } from '../data/worksheet';
import { imageFileProblem, imageUploadErrorText } from './editorLogic';
import { audioUrl } from './audioLogic';
import { LIMITS, type ImageLayout, type ItemImage } from './model';

const ACCEPT = 'image/jpeg,image/png,image/webp,image/gif,image/heic,image/heif';

/** Загрузить файлы по одному → ключи; ошибка — текст для учителя */
async function uploadFiles(files: File[]): Promise<{ keys: string[]; error: string | null }> {
  const keys: string[] = [];
  for (const f of files) {
    const problem = imageFileProblem(f);
    if (problem) return { keys, error: problem };
    try {
      keys.push(await WorksheetData.uploadImage(f));
    } catch (e) {
      return { keys, error: imageUploadErrorText((e as { reason?: string }).reason) };
    }
  }
  return { keys, error: null };
}

function FileInput({
  inputRef,
  multiple,
  onFiles,
}: {
  inputRef: React.MutableRefObject<HTMLInputElement | null>;
  multiple?: boolean;
  onFiles: (files: File[]) => void;
}) {
  return React.createElement('input', {
    ref: inputRef,
    type: 'file',
    accept: ACCEPT,
    multiple: !!multiple,
    style: { display: 'none' },
    onChange: (e: { target: HTMLInputElement }) => {
      const files = Array.from(e.target.files ?? []);
      e.target.value = '';
      if (files.length) onFiles(files);
    },
  });
}

/** Панель упражнения: вид, «Загрузить несколько», счётчик, «Убрать картинки» */
export function ExerciseImagesBar({
  layout,
  countText,
  left,
  onLayout,
  onOff,
  onAddMany,
}: {
  layout: ImageLayout | undefined;
  countText: string;
  /** Сколько ещё картинок можно в тест */
  left: number;
  onLayout: (layout: ImageLayout) => void;
  onOff: () => void;
  /** Новые вопросы с этими картинками */
  onAddMany: (keys: string[]) => void;
}) {
  const colors = useThemeColors();
  const input = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const addMany = async (files: File[]) => {
    setError(null);
    const take = files.slice(0, left);
    setBusy({ done: 0, total: take.length });
    const keys: string[] = [];
    let err: string | null = null;
    for (const f of take) {
      const r = await uploadFiles([f]);
      keys.push(...r.keys);
      setBusy({ done: keys.length, total: take.length });
      if (r.error) {
        err = r.error;
        break;
      }
    }
    if (keys.length) onAddMany(keys);
    if (!err && files.length > take.length) {
      err = `Добавлено ${take.length}: в тесте не больше ${LIMITS.images} картинок.`;
    }
    setError(err);
    setBusy(null);
  };

  return (
    <View style={[styles.bar, { borderColor: colors.border }]}>
      <View style={styles.row}>
        <Text variant="caption" color="secondary">
          Картинки:
        </Text>
        <Chip
          label="Над вопросом"
          selected={(layout ?? 'above') === 'above'}
          onPress={() => onLayout('above')}
        />
        <Chip label="Плитки" selected={layout === 'tiles'} onPress={() => onLayout('tiles')} />
        <Text variant="caption" color="secondary" style={{ marginLeft: 'auto' }}>
          {countText}
        </Text>
      </View>
      <Text variant="caption" color="secondary">
        {layout === 'tiles'
          ? 'Плитки по 2 в ряд, под каждой — ответ. Картинка нужна у каждого вопроса, текст можно не писать.'
          : 'Картинка на всю ширину, под ней вопрос.'}
      </Text>
      <View style={styles.row}>
        <Button
          variant="secondary"
          size="s"
          icon={Images}
          title={busy ? `Загружаем ${busy.done} из ${busy.total}…` : 'Загрузить несколько картинок'}
          loading={!!busy}
          disabled={!!busy || left <= 0}
          onPress={() => input.current?.click()}
        />
        <Button
          variant="quiet"
          tone="secondary"
          size="s"
          title="Убрать картинки"
          disabled={!!busy}
          onPress={onOff}
        />
      </View>
      {left <= 0 ? (
        <Text variant="caption" color="secondary">
          {`В тесте уже ${LIMITS.images} картинок — это предел.`}
        </Text>
      ) : null}
      {error ? (
        <Text variant="bodySmall" style={{ color: colors.warningText }} accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
      <FileInput inputRef={input} multiple onFiles={(f) => addMany(f).catch(() => undefined)} />
    </View>
  );
}

/** Картинка у вопроса: миниатюра + описание, или кнопка «Картинка» */
export function ItemImageBar({
  image,
  number,
  baseUrl,
  canAdd,
  onChange,
}: {
  image: ItemImage | undefined;
  number: number;
  baseUrl: string | null;
  /** Лимит картинок не исчерпан (замена разрешена всегда) */
  canAdd: boolean;
  onChange: (image: ItemImage | undefined) => void;
}) {
  const colors = useThemeColors();
  const input = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pick = async (files: File[]) => {
    setError(null);
    setBusy(true);
    const r = await uploadFiles(files.slice(0, 1));
    setBusy(false);
    if (r.keys[0]) onChange({ key: r.keys[0], alt: image?.alt });
    setError(r.error);
  };

  const src = image ? audioUrl(baseUrl, image.key) : null;
  return (
    <View style={styles.item}>
      {image ? (
        <View style={styles.row}>
          {src ? (
            <Image
              source={{ uri: src }}
              style={[styles.thumb, { backgroundColor: colors.surfaceMuted }]}
              accessibilityLabel={image.alt || `Картинка к вопросу ${number}`}
            />
          ) : (
            <View style={[styles.thumb, { backgroundColor: colors.surfaceMuted }]} />
          )}
          <View style={{ flex: 1, minWidth: 200 }}>
            <TextField
              value={image.alt ?? ''}
              onChangeText={(alt) => onChange({ key: image.key, alt })}
              maxLength={LIMITS.imageAlt}
              placeholder="Описание для незрячих — без ответа"
              accessibilityLabel={`Описание картинки к вопросу ${number}`}
            />
          </View>
          <Button
            variant="quiet"
            size="s"
            title="Заменить"
            loading={busy}
            disabled={busy}
            onPress={() => input.current?.click()}
          />
          <Button
            variant="icon"
            icon={Trash2}
            background="none"
            accessibilityLabel={`Убрать картинку у вопроса ${number}`}
            disabled={busy}
            onPress={() => onChange(undefined)}
          />
        </View>
      ) : (
        <View style={{ flexDirection: 'row' }}>
          <Button
            variant="quiet"
            size="s"
            icon={ImagePlus}
            title="Картинка"
            accessibilityLabel={`Добавить картинку к вопросу ${number}`}
            loading={busy}
            disabled={busy || !canAdd}
            onPress={() => input.current?.click()}
          />
        </View>
      )}
      {error ? (
        <Text variant="bodySmall" style={{ color: colors.warningText }} accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
      <FileInput inputRef={input} onFiles={(f) => pick(f).catch(() => undefined)} />
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { borderWidth: 1, borderRadius: borderRadius.m, padding: spacing.m, gap: spacing.s },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.s },
  item: { gap: spacing.xs, paddingLeft: spacing.l, paddingBottom: spacing.s },
  thumb: { width: 64, height: 64, borderRadius: borderRadius.s },
});
