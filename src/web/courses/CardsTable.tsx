/**
 * Карточки набора таблицей (plan/new/web_redesign.md, WebUI 9): правка прямо в ячейке (щелчок →
 * поле, Enter или уход фокуса — сохранить, Esc — отменить), фото слова, озвучка, удаление.
 * Внизу строка «новое слово». Правки сразу на экране, при ошибке — откат и сообщение.
 */
import React, { useRef, useState } from 'react';
import { Image, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { ImagePlus, Plus, Trash2, Volume2, X } from 'lucide-react-native';
import { useThemeColors } from '@/store';
import { borderRadius, spacing } from '@/constants';
import { Text } from '@/components/common/Text';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { toast } from '@/components/ui/Toast';
import { photoUrl } from '@/services/photos';
import { resolveSpeechLang, speak } from '@/utils/speech';
import { describeApiError } from '../api';
import { ConfirmDialog } from '../ui/dialogs';
import { SetData } from '../data/setPage';
import { cardChanged, sideLabels, type SetCard, type SetInfo } from './setLogic';
import { imageFileProblem, imageUploadErrorText } from '../worksheet/editorLogic';

const ACCEPT = 'image/jpeg,image/png,image/webp,image/gif,image/heic,image/heif';
type Field = 'front' | 'back' | 'example';
const PATCH_KEY: Record<Field, 'frontText' | 'backText' | 'example'> = {
  front: 'frontText',
  back: 'backText',
  example: 'example',
};

export function CardsTable({
  set,
  cards,
  onChange,
  highlight,
}: {
  set: SetInfo;
  cards: SetCard[];
  onChange: (cards: SetCard[]) => void;
  /** Трудные слова — отметить в таблице */
  highlight: Set<string>;
}) {
  const colors = useThemeColors();
  const labels = sideLabels(set.kind);
  const [deleting, setDeleting] = useState<SetCard | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const photoFor = useRef<string | null>(null);
  const [uploading, setUploading] = useState<string | null>(null);
  // Ссылка на свежий список: правки идут асинхронно, а замыкание видит старый
  const latest = useRef(cards);
  latest.current = cards;

  const replace = (id: string, patch: Partial<SetCard>) =>
    onChange(latest.current.map((c) => (c.id === id ? { ...c, ...patch } : c)));

  const saveText = async (card: SetCard, field: Field, value: string) => {
    if (!cardChanged(card, field, value)) return;
    const next = value.trim();
    const before = card[field];
    replace(card.id, { [field]: field === 'example' ? next || null : next });
    try {
      await SetData.update(card.id, { [PATCH_KEY[field]]: next });
    } catch (e) {
      replace(card.id, { [field]: before });
      toast.error(`Не сохранилось. ${describeApiError(e)}`);
    }
  };

  const pickPhoto = (cardId: string) => {
    photoFor.current = cardId;
    fileRef.current?.click();
  };

  const onFile = async (file: File) => {
    const cardId = photoFor.current;
    if (!cardId) return;
    const problem = imageFileProblem(file);
    if (problem) {
      toast.error(problem);
      return;
    }
    setUploading(cardId);
    try {
      const key = await SetData.uploadPhoto(file);
      await SetData.update(cardId, { frontImage: key });
      replace(cardId, { image: key });
    } catch (e) {
      const reason = (e as { reason?: string }).reason;
      toast.error(
        reason ? imageUploadErrorText(reason) : `Фото не сохранилось. ${describeApiError(e)}`
      );
    } finally {
      setUploading(null);
    }
  };

  const removePhoto = async (card: SetCard) => {
    const before = card.image;
    replace(card.id, { image: null });
    try {
      await SetData.update(card.id, { removeImage: true });
    } catch (e) {
      replace(card.id, { image: before });
      toast.error(`Не получилось убрать фото. ${describeApiError(e)}`);
    }
  };

  const remove = async () => {
    if (!deleting) return;
    setBusy(true);
    try {
      await SetData.remove(deleting.id);
      onChange(latest.current.filter((c) => c.id !== deleting.id));
      setDeleting(null);
    } catch (e) {
      toast.error(`Не удалось удалить. ${describeApiError(e)}`);
    } finally {
      setBusy(false);
    }
  };

  const say = (text: string) => {
    speak(text, resolveSpeechLang(text, set.languageFrom)).catch(() => undefined);
  };

  const line = { borderTopWidth: 1, borderTopColor: colors.borderLight };

  return (
    <Card padding="none">
      <View style={[styles.row, styles.head]}>
        <Text variant="label" color="secondary" style={styles.colNum}>
          №
        </Text>
        <Text variant="label" color="secondary" style={styles.colPhoto}>
          Фото
        </Text>
        <Text variant="label" color="secondary" style={styles.colText}>
          {labels.front}
        </Text>
        <Text variant="label" color="secondary" style={styles.colText}>
          {labels.back}
        </Text>
        <Text variant="label" color="secondary" style={styles.colExample}>
          Пример
        </Text>
        <View style={styles.colActions} />
      </View>

      {cards.map((card, i) => {
        const src = photoUrl(card.image);
        return (
          <View key={card.id} style={[styles.row, line]}>
            <Text variant="bodySmall" color="secondary" style={styles.colNum}>
              {i + 1}
            </Text>
            <View style={styles.colPhoto}>
              {src ? (
                <View>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Заменить фото «${card.front}»`}
                    onPress={() => pickPhoto(card.id)}
                  >
                    <Image source={{ uri: src }} style={styles.thumb} />
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Убрать фото «${card.front}»`}
                    onPress={() => removePhoto(card)}
                    style={[styles.thumbX, { backgroundColor: colors.textPrimary }]}
                  >
                    <X size={12} color={colors.surface} strokeWidth={3} />
                  </Pressable>
                </View>
              ) : (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Добавить фото к «${card.front}»`}
                  disabled={uploading === card.id}
                  onPress={() => pickPhoto(card.id)}
                  style={(state) => [
                    styles.thumb,
                    styles.thumbEmpty,
                    (state as { hovered?: boolean }).hovered && {
                      backgroundColor: colors.surfaceVariant,
                    },
                  ]}
                >
                  {uploading === card.id ? (
                    <Text variant="caption" color="secondary">
                      …
                    </Text>
                  ) : (
                    <ImagePlus size={16} color={colors.textTertiary} />
                  )}
                </Pressable>
              )}
            </View>
            <View style={[styles.colText, styles.withSpeak]}>
              <Cell
                value={card.front}
                label={labels.front}
                highlight={highlight.has(card.id)}
                onSave={(v) => saveText(card, 'front', v)}
              />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Озвучить «${card.front}»`}
                onPress={() => say(card.front)}
                style={styles.speak}
              >
                <Volume2 size={16} color={colors.textTertiary} />
              </Pressable>
            </View>
            <View style={styles.colText}>
              <Cell
                value={card.back}
                label={labels.back}
                onSave={(v) => saveText(card, 'back', v)}
              />
            </View>
            <View style={styles.colExample}>
              <Cell
                value={card.example ?? ''}
                label="Пример"
                placeholder="Добавить пример"
                secondary
                onSave={(v) => saveText(card, 'example', v)}
              />
            </View>
            <View style={styles.colActions}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Удалить «${card.front}»`}
                onPress={() => setDeleting(card)}
                style={(state) => [
                  styles.iconBtn,
                  (state as { hovered?: boolean }).hovered && {
                    backgroundColor: colors.surfaceVariant,
                  },
                ]}
              >
                {(state) => (
                  <Trash2
                    size={16}
                    color={
                      (state as { hovered?: boolean }).hovered
                        ? colors.errorText
                        : colors.textTertiary
                    }
                  />
                )}
              </Pressable>
            </View>
          </View>
        );
      })}

      <NewRow
        set={set}
        style={line}
        onAdd={(card) => onChange([...latest.current, card])}
        labels={labels}
      />

      {React.createElement('input', {
        ref: fileRef,
        type: 'file',
        accept: ACCEPT,
        style: { display: 'none' },
        onChange: (e: { target: HTMLInputElement }) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) onFile(file);
        },
      })}

      <ConfirmDialog
        visible={!!deleting}
        title="Удалить слово?"
        message={
          deleting
            ? `«${deleting.front}» пропадёт из набора у вас и у учеников. Отменить нельзя.`
            : undefined
        }
        confirmText="Удалить"
        destructive
        busy={busy}
        onConfirm={remove}
        onClose={() => setDeleting(null)}
      />
    </Card>
  );
}

/** Ячейка: текст → по щелчку поле. Enter сохраняет, Esc отменяет, уход фокуса сохраняет */
function Cell({
  value,
  label,
  placeholder,
  secondary,
  highlight,
  onSave,
}: {
  value: string;
  label: string;
  placeholder?: string;
  secondary?: boolean;
  highlight?: boolean;
  onSave: (value: string) => void;
}) {
  const colors = useThemeColors();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  // Закрыть поле ровно один раз: Enter, Esc и уход фокуса могут прийти друг за другом
  const closed = useRef(false);
  const close = (save: boolean) => {
    if (closed.current) return;
    closed.current = true;
    setEditing(false);
    if (save) onSave(draft);
  };

  if (editing) {
    return (
      <TextInput
        autoFocus
        value={draft}
        onChangeText={setDraft}
        accessibilityLabel={label}
        onSubmitEditing={() => close(true)}
        onBlur={() => close(true)}
        onKeyPress={(e) => {
          if ((e.nativeEvent as { key?: string }).key === 'Escape') close(false);
        }}
        style={[
          styles.input,
          {
            color: colors.textPrimary,
            borderColor: colors.primary,
            backgroundColor: colors.surface,
          },
        ]}
      />
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${value || 'пусто'}. Изменить`}
      onPress={() => {
        closed.current = false;
        setDraft(value);
        setEditing(true);
      }}
      style={(state) => [
        styles.cell,
        (state as { hovered?: boolean }).hovered && { backgroundColor: colors.surfaceVariant },
      ]}
    >
      <Text
        variant="body"
        color={value ? (secondary ? 'secondary' : 'primary') : 'tertiary'}
        numberOfLines={2}
        style={highlight ? { color: colors.warningText } : undefined}
      >
        {value || placeholder || '—'}
      </Text>
    </Pressable>
  );
}

function NewRow({
  set,
  style,
  labels,
  onAdd,
}: {
  set: SetInfo;
  style: object;
  labels: { front: string; back: string };
  onAdd: (card: SetCard) => void;
}) {
  const colors = useThemeColors();
  const [front, setFront] = useState('');
  const [back, setBack] = useState('');
  const [busy, setBusy] = useState(false);
  const frontRef = useRef<TextInput | null>(null);
  const ready = front.trim() !== '' && back.trim() !== '';

  const add = async () => {
    if (!ready || busy) return;
    setBusy(true);
    try {
      const card = await SetData.create(set.id, front.trim(), back.trim());
      onAdd(card);
      setFront('');
      setBack('');
      frontRef.current?.focus();
    } catch (e) {
      toast.error(`Не добавилось. ${describeApiError(e)}`);
    } finally {
      setBusy(false);
    }
  };

  const field = [
    styles.input,
    { color: colors.textPrimary, borderColor: colors.border, backgroundColor: colors.surface },
  ];
  return (
    <View style={[styles.row, style, { backgroundColor: colors.surfaceMuted }]}>
      <View style={styles.colNum}>
        <Plus size={16} color={colors.textTertiary} />
      </View>
      <View style={styles.colPhoto} />
      <View style={styles.colText}>
        <TextInput
          ref={frontRef}
          value={front}
          onChangeText={setFront}
          placeholder={`Новое: ${labels.front.toLowerCase()}`}
          placeholderTextColor={colors.textTertiary}
          accessibilityLabel={`Новое слово: ${labels.front}`}
          onSubmitEditing={add}
          style={field}
        />
      </View>
      <View style={styles.colText}>
        <TextInput
          value={back}
          onChangeText={setBack}
          placeholder={labels.back}
          placeholderTextColor={colors.textTertiary}
          accessibilityLabel={`Новое слово: ${labels.back}`}
          onSubmitEditing={add}
          style={field}
        />
      </View>
      <View style={styles.colExample}>
        <Text variant="bodySmall" color="tertiary">
          Enter — добавить и ввести следующее
        </Text>
      </View>
      <View style={styles.colActions}>
        <Button size="s" title="Добавить" disabled={!ready} loading={busy} onPress={add} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.s,
    paddingHorizontal: spacing.m,
    paddingVertical: spacing.xs,
    minHeight: 56,
  },
  head: { minHeight: 40 },
  colNum: { width: 28 },
  colPhoto: { width: 44 },
  colText: { flex: 2, minWidth: 0 },
  colExample: { flex: 3, minWidth: 0 },
  colActions: { width: 96, alignItems: 'flex-end' },
  withSpeak: { flexDirection: 'row', alignItems: 'center' },
  speak: { padding: spacing.xxs },
  iconBtn: {
    width: 32,
    height: 32,
    borderRadius: borderRadius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cell: {
    flexShrink: 1,
    paddingHorizontal: spacing.xs,
    paddingVertical: spacing.xxs,
    borderRadius: borderRadius.s,
    minHeight: 32,
    justifyContent: 'center',
  },
  input: {
    flex: 1,
    minWidth: 0,
    height: 32,
    paddingHorizontal: spacing.xs,
    borderWidth: 1,
    borderRadius: borderRadius.s,
    fontSize: 16,
  },
  thumb: { width: 40, height: 40, borderRadius: borderRadius.s },
  thumbEmpty: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumbX: {
    position: 'absolute',
    top: -6,
    right: -6,
    width: 18,
    height: 18,
    borderRadius: borderRadius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
