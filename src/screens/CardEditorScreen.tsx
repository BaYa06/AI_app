/**
 * Card Editor Screen — создание и редактирование карточки (plan/new/card_editor.md, Editor 8;
 * макет: https://claude.ai/artifact/5nswZeAPVM121AdVSgYBvs).
 *
 * Шапка: «Отмена» · заголовок и набор · ⊕ «Сохранить и добавить ещё» (только создание) ·
 * «Сохранить». «✨ Создать с ИИ» (только создание, Editor 9) — готовый экран «Создать
 * карточки» (ImportFiles). Поля: слово и перевод — у каждой стороны своё фото (меню 🖼), пример.
 * Ушли с несохранёнными изменениями («Отмена», «назад», свайп) — спрашиваем.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActionSheetIOS,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  findNodeHandle,
  type TextInput,
} from 'react-native';
import { ChevronRight, CopyPlus, Sparkles } from 'lucide-react-native';
import { useCardsStore, useSetsStore, useThemeColors } from '@/store';
import { Container, Text } from '@/components/common';
import { Button, ScreenHeader, confirmDialog, toast } from '@/components/ui';
import { CardSideField } from '@/components/cards/CardSideField';
import {
  CardEditorKeyboardBar,
  cardEditorKeyboardBarId,
} from '@/components/cards/CardEditorKeyboardBar';
import type { PhotoMenuAction } from '@/components/cards/photoMenu';
import { alpha, borderRadius, iconSize, spacing, config } from '@/constants';
import type { RootStackScreenProps } from '@/types/navigation';
import type { Card, UpdateCardInput } from '@/types';
import { cardFront, cardBack } from '@/utils/cardText';
import { afterManualCard } from '@/services/photoHint';
import { useCardPhotoPicker } from '@/hooks/useCardPhotoPicker';
import { triggerHaptic } from '@/utils/haptic';

const { maxCardFrontLength, maxCardBackLength, maxCardExampleLength } = config.limits;

// Счётчик символов — когда до лимита осталось ≤ 20%
const counterHint = (text: string, max: number) =>
  text.length >= max * 0.8 ? `${text.length}/${max}` : undefined;

const LANGUAGE_LABELS: Record<string, string> = {
  de: 'немецком',
  en: 'английском',
  ru: 'русском',
};

type Props = RootStackScreenProps<'CardEditor'>;

interface Form {
  front: string;
  back: string;
  example: string;
  frontPhoto: string | null;
  backPhoto: string | null;
}

const EMPTY: Form = { front: '', back: '', example: '', frontPhoto: null, backPhoto: null };

function formOf(card: Card): Form {
  return {
    front: cardFront(card),
    back: cardBack(card),
    example: card.example || '',
    frontPhoto: card.frontImage || null,
    backPhoto: card.backImage || null,
  };
}

/** Изменения фото для updateCard: новое фото, «убрать» или ничего */
function photoPatch(
  now: string | null,
  was: string | null,
  side: 'front' | 'back'
): UpdateCardInput {
  if (now === was) return {};
  if (side === 'front') return now ? { frontImage: now } : { removeImage: true };
  return now ? { backImage: now } : { removeBackImage: true };
}

export function CardEditorScreen({ navigation, route }: Props) {
  const { setId, cardId } = route.params;
  const colors = useThemeColors();
  const isEditing = !!cardId;

  const getCard = useCardsStore((s) => s.getCard);
  const addCard = useCardsStore((s) => s.addCard);
  const updateCard = useCardsStore((s) => s.updateCard);
  const incrementCardCount = useSetsStore((s) => s.incrementCardCount);
  const cardSet = useSetsStore((s) => s.getSet(setId));

  const [initial, setInitial] = useState<Form>(EMPTY);
  const [form, setForm] = useState<Form>(EMPTY);
  const [isSaving, setIsSaving] = useState(false);
  // Выход после сохранения не спрашиваем
  const leavingRef = useRef(false);

  const frontRef = useRef<TextInput>(null);
  const backRef = useRef<TextInput>(null);
  const exampleRef = useRef<TextInput>(null);
  // «Отмена» — точка, из которой на iOS 26 выезжает лист «Выйти без сохранения?» (Editor 15)
  const cancelAnchorRef = useRef<View>(null);
  // Поле в фокусе — для панели над клавиатурой (Editor 14)
  const [focused, setFocused] = useState<'front' | 'back' | 'example' | null>(null);

  // Read-only наборы (курсы учителя) не редактируются
  useEffect(() => {
    if (cardSet?.isReadOnly) {
      toast.info('Только чтение: этот набор создан учителем');
      leavingRef.current = true;
      navigation.goBack();
    }
  }, [cardSet?.isReadOnly, navigation]);

  useEffect(() => {
    if (!cardId) return;
    const card = getCard(cardId);
    if (!card) return;
    const loaded = formOf(card);
    setInitial(loaded);
    setForm(loaded);
  }, [cardId, getCard]);

  const set = useCallback(
    <K extends keyof Form>(key: K) =>
      (value: Form[K]) =>
        setForm((f) => ({ ...f, [key]: value })),
    []
  );
  const setFront = useMemo(() => set('front'), [set]);
  const setBack = useMemo(() => set('back'), [set]);
  const setExample = useMemo(() => set('example'), [set]);
  const setFrontPhoto = useMemo(() => set('frontPhoto'), [set]);
  const setBackPhoto = useMemo(() => set('backPhoto'), [set]);

  const frontPicker = useCardPhotoPicker({
    side: 'front',
    value: form.frontPhoto,
    onChange: setFrontPhoto,
  });
  const backPicker = useCardPhotoPicker({
    side: 'back',
    value: form.backPhoto,
    onChange: setBackPhoto,
  });

  const onFrontPhoto = useCallback(
    (action: PhotoMenuAction) =>
      action === 'remove' ? frontPicker.remove() : frontPicker.pick(action),
    [frontPicker]
  );
  const onBackPhoto = useCallback(
    (action: PhotoMenuAction) =>
      action === 'remove' ? backPicker.remove() : backPicker.pick(action),
    [backPicker]
  );

  // У каждой стороны — слово, фото или оба: карточку можно сделать из одной картинки
  const frontFilled = form.front.trim().length > 0 || !!form.frontPhoto;
  const backFilled = form.back.trim().length > 0 || !!form.backPhoto;
  const canSave = frontFilled && backFilled;
  const dirty =
    form.front !== initial.front ||
    form.back !== initial.back ||
    form.example !== initial.example ||
    form.frontPhoto !== initial.frontPhoto ||
    form.backPhoto !== initial.backPhoto;

  const sourceLabel = cardSet?.languageFrom
    ? `Слово на ${LANGUAGE_LABELS[cardSet.languageFrom] || cardSet.languageFrom}`
    : 'Слово';
  const targetLabel = cardSet?.languageTo
    ? `Перевод на ${LANGUAGE_LABELS[cardSet.languageTo] || cardSet.languageTo}`
    : 'Перевод';

  /** Стороны без слова и без фото: сказать, что добавить, и поставить курсор; false — не заполнено */
  const checkFilled = useCallback((): boolean => {
    if (!frontFilled) {
      triggerHaptic('notificationError');
      toast.error('Добавь слово или фото');
      frontRef.current?.focus();
      return false;
    }
    if (!backFilled) {
      triggerHaptic('notificationError');
      toast.error('Добавь перевод или фото');
      backRef.current?.focus();
      return false;
    }
    return true;
  }, [frontFilled, backFilled]);

  /** Новая карточка из формы; false — у стороны нет ни слова, ни фото */
  const createFromForm = useCallback((): boolean => {
    if (!checkFilled()) return false;
    addCard({
      setId,
      frontText: form.front.trim(),
      backText: form.back.trim(),
      example: form.example.trim() || undefined,
      frontImage: form.frontPhoto || undefined,
      backImage: form.backPhoto || undefined,
    });
    incrementCardCount(setId);
    afterManualCard(() => navigation.navigate('ImportFiles', { setId }));
    return true;
  }, [form, setId, addCard, incrementCardCount, navigation, checkFilled]);

  const handleSave = useCallback(() => {
    if (isSaving) return;
    setIsSaving(true);
    try {
      if (isEditing && cardId) {
        if (!checkFilled()) return;
        updateCard(cardId, {
          frontText: form.front.trim(),
          backText: form.back.trim(),
          ...(form.example !== initial.example ? { example: form.example.trim() } : {}),
          ...photoPatch(form.frontPhoto, initial.frontPhoto, 'front'),
          ...photoPatch(form.backPhoto, initial.backPhoto, 'back'),
        });
      } else if (!createFromForm()) {
        return;
      }
      triggerHaptic('notificationSuccess');
      leavingRef.current = true;
      navigation.goBack();
    } catch {
      toast.error('Не удалось сохранить карточку');
    } finally {
      setIsSaving(false);
    }
  }, [
    isSaving,
    isEditing,
    cardId,
    form,
    initial,
    updateCard,
    createFromForm,
    checkFilled,
    navigation,
  ]);

  // ⊕ — сохранить и сразу новая карточка в тот же набор
  const handleSaveAndNew = useCallback(() => {
    if (isSaving) return;
    try {
      if (!createFromForm()) return;
      triggerHaptic('notificationSuccess');
      toast.success('Карточка добавлена');
      setForm(EMPTY);
      setInitial(EMPTY);
      frontRef.current?.focus();
    } catch {
      toast.error('Не удалось сохранить карточку');
    }
  }, [isSaving, createFromForm]);

  /**
   * «Выйти без сохранения?». iOS — системный лист действий от кнопки «Отмена» (на iOS 26 —
   * стеклянный, выезжает из кнопки); Android и веб — confirmDialog.
   */
  const confirmDiscard = useCallback((): Promise<boolean> => {
    const title = 'Выйти без сохранения?';
    const message = isEditing ? 'Изменения не сохранятся' : 'Слово, перевод и фото не сохранятся';
    if (Platform.OS === 'ios') {
      triggerHaptic('impactLight');
      const anchor = cancelAnchorRef.current ? findNodeHandle(cancelAnchorRef.current) : null;
      return new Promise((resolve) =>
        ActionSheetIOS.showActionSheetWithOptions(
          {
            title,
            message,
            options: ['Не сохранять', 'Продолжить'],
            destructiveButtonIndex: 0,
            cancelButtonIndex: 1,
            ...(anchor ? { anchor } : {}),
          },
          (index) => resolve(index === 0)
        )
      );
    }
    return confirmDialog({
      title,
      message,
      confirmText: 'Не сохранять',
      cancelText: 'Продолжить',
      destructive: true,
    });
  }, [isEditing]);

  // «✨ Создать с ИИ» — готовый экран импорта вместо редактора (назад — сразу к набору)
  const openAiImport = useCallback(async () => {
    if (dirty && !(await confirmDiscard())) return;
    leavingRef.current = true;
    navigation.replace('ImportFiles', { setId });
  }, [dirty, confirmDiscard, navigation, setId]);

  // Несохранённые изменения: «Отмена», «назад» на Android, свайп — спросить
  useEffect(() => {
    return navigation.addListener('beforeRemove', (e) => {
      if (leavingRef.current || !dirty) return;
      e.preventDefault();
      confirmDiscard().then((ok) => {
        if (!ok) return;
        leavingRef.current = true;
        navigation.dispatch(e.data.action);
      });
    });
  }, [navigation, dirty, confirmDiscard]);

  return (
    <Container>
      <ScreenHeader
        style={styles.header}
        left={
          <View ref={cancelAnchorRef} collapsable={false}>
            <Button variant="quiet" size="s" glass title="Отмена" onPress={navigation.goBack} />
          </View>
        }
        center={
          <View style={styles.headerTitles} accessibilityRole="header">
            <Text
              variant="button"
              numberOfLines={1}
              style={[styles.headerTitle, { color: colors.textPrimary }]}
            >
              {isEditing ? 'Редактировать' : 'Новая карточка'}
            </Text>
            <Text variant="caption" color="secondary" numberOfLines={1}>
              {cardSet?.title || 'Набор'}
            </Text>
          </View>
        }
        right={
          <View style={styles.headerRight}>
            {!isEditing && (
              <Button
                variant="icon"
                icon={CopyPlus}
                iconSize={20}
                accessibilityLabel="Сохранить и добавить ещё"
                disabled={!canSave}
                onPress={handleSaveAndNew}
              />
            )}
            <Button
              size="s"
              glass
              title="Сохранить"
              disabled={!canSave}
              loading={isSaving}
              onPress={handleSave}
            />
          </View>
        }
      />

      <ScrollView
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'}
        contentContainerStyle={styles.content}
      >
        {!isEditing && (
          <Pressable
            accessibilityRole="button"
            accessibilityHint="Карточки из фото, файла или текста"
            onPress={openAiImport}
            style={({ pressed }) => [
              styles.aiRow,
              {
                backgroundColor: alpha(colors.primary, 10),
                borderColor: alpha(colors.primary, 20),
                opacity: pressed ? 0.85 : 1,
              },
            ]}
          >
            <View style={[styles.aiIcon, { backgroundColor: colors.primaryFill }]}>
              <Sparkles size={iconSize.xs} color={colors.onPrimary} />
            </View>
            <View style={styles.aiTexts}>
              <Text variant="button" style={{ color: colors.primary }}>
                Создать с ИИ
              </Text>
              <Text variant="caption" color="secondary">
                Из фото, файла или текста
              </Text>
            </View>
            <ChevronRight size={iconSize.s} color={colors.textSecondary} />
          </Pressable>
        )}

        <CardSideField
          ref={frontRef}
          label={sourceLabel}
          placeholder="Например: scharf"
          value={form.front}
          onChangeText={setFront}
          maxLength={maxCardFrontLength}
          hint={counterHint(form.front, maxCardFrontLength)}
          autoFocus={!isEditing}
          returnKeyType="next"
          onSubmitEditing={() => backRef.current?.focus()}
          inputAccessoryViewID={cardEditorKeyboardBarId}
          onFocus={() => setFocused('front')}
          photoSideLabel="слова"
          photo={form.frontPhoto}
          photoBusy={frontPicker.busy}
          onPhotoAction={onFrontPhoto}
        />

        <CardSideField
          ref={backRef}
          label={targetLabel}
          placeholder="Например: острый"
          value={form.back}
          onChangeText={setBack}
          maxLength={maxCardBackLength}
          hint={counterHint(form.back, maxCardBackLength)}
          returnKeyType="next"
          onSubmitEditing={() => exampleRef.current?.focus()}
          inputAccessoryViewID={cardEditorKeyboardBarId}
          onFocus={() => setFocused('back')}
          photoSideLabel="перевода"
          photo={form.backPhoto}
          photoBusy={backPicker.busy}
          onPhotoAction={onBackPhoto}
        />

        <CardSideField
          ref={exampleRef}
          label="Пример"
          labelRight="необязательно"
          placeholder="Например: Die Suppe ist scharf."
          value={form.example}
          onChangeText={setExample}
          maxLength={maxCardExampleLength}
          hint={counterHint(form.example, maxCardExampleLength)}
          minHeight={88}
          returnKeyType="done"
          onSubmitEditing={() => exampleRef.current?.blur()}
          inputAccessoryViewID={cardEditorKeyboardBarId}
          onFocus={() => setFocused('example')}
        />
      </ScrollView>

      <CardEditorKeyboardBar
        photo={
          focused === 'front'
            ? {
                sideLabel: 'слова',
                hasPhoto: !!form.frontPhoto,
                busy: frontPicker.busy,
                onSelect: onFrontPhoto,
              }
            : focused === 'back'
              ? {
                  sideLabel: 'перевода',
                  hasPhoto: !!form.backPhoto,
                  busy: backPicker.busy,
                  onSelect: onBackPhoto,
                }
              : null
        }
        onPrev={
          focused === 'back'
            ? () => frontRef.current?.focus()
            : focused === 'example'
              ? () => backRef.current?.focus()
              : null
        }
        onNext={
          focused === 'front'
            ? () => backRef.current?.focus()
            : focused === 'back'
              ? () => exampleRef.current?.focus()
              : null
        }
      />
    </Container>
  );
}

const styles = StyleSheet.create({
  // Шапка внутри Container с отступом 16 — свой боковой отступ не нужен
  header: {
    paddingHorizontal: 0,
  },
  headerTitles: {
    alignItems: 'center',
  },
  headerTitle: {
    letterSpacing: 0,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  aiRow: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.s,
    paddingHorizontal: spacing.s + 2,
    borderWidth: 1,
    borderRadius: borderRadius.l,
  },
  aiIcon: {
    width: 32,
    height: 32,
    borderRadius: borderRadius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  aiTexts: {
    flex: 1,
    gap: 1,
  },
  content: {
    gap: spacing.l - 4,
    paddingTop: spacing.s,
    paddingBottom: spacing.xxl,
  },
});
