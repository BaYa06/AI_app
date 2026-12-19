/**
 * PushPreprompt — «Напомнить завтра повторить эти слова?» (plan/new/push_notifications.md, шаг 1.2)
 * @description Свой лист на итогах урока перед системным диалогом iOS: тот бывает один раз,
 * и спрашивать его стоит, когда человек понял, зачем напоминание. Время выбирают сразу —
 * после согласия оно сохраняется на сервере. Когда показывать — services/pushPrompt.ts.
 * trigger="homework" — тот же лист на «Задание сдано!» (1.5): свой текст, без выбора времени.
 */
import React, { useCallback, useState } from 'react';
import { View, StyleSheet } from 'react-native';
import { Bell } from 'lucide-react-native';
import { useThemeColors } from '@/store';
import { Text } from '@/components/common';
import { Button, Chip, Sheet, toast } from '@/components/ui';
import { spacing, borderRadius, alpha, iconSize } from '@/constants';
import { pluralize } from '@/utils';
import { Analytics } from '@/services/analytics';
import { requestPushPermission } from '@/services/pushNotifications';
import { getSession } from '@/services/auth/session';
import {
  REMINDER_SLOTS,
  saveReminderHour,
  suggestedSlot,
  pushPromptTexts,
  type PushPromptTrigger,
  type ReminderSlot,
} from '@/services/pushPrompt';

/** Чем закончился лист: custom — человек хочет своё время, открыть настройки уведомлений */
export type PushPrepromptResult = 'granted' | 'custom' | 'denied' | 'later';

interface Props {
  visible: boolean;
  /** Сколько слов было в уроке — их и напомним повторить */
  wordCount: number;
  /** Повод показа: итоги урока дня (по умолчанию) или сданное задание */
  trigger?: PushPromptTrigger;
  onClose: (result: PushPrepromptResult) => void;
}

export function PushPreprompt({ visible, wordCount, trigger = 'lesson', onClose }: Props) {
  const colors = useThemeColors();
  const [slot, setSlot] = useState<ReminderSlot | 'custom'>(() =>
    suggestedSlot(new Date().getHours())
  );
  const [loading, setLoading] = useState(false);

  const texts = pushPromptTexts(trigger, wordCount, (n) => pluralize(n, 'слово', 'слова', 'слов'));

  const handleLater = useCallback(() => {
    if (loading) return;
    Analytics.pushPrepromptLater();
    onClose('later');
  }, [loading, onClose]);

  const handleAccept = useCallback(async () => {
    if (loading) return;
    // Без выбора времени (задание) час не сохраняем: время пушей о задании задаёт сервер
    const hour = texts.showSlots ? REMINDER_SLOTS.find((s) => s.key === slot)?.hour : undefined;
    Analytics.pushPrepromptAccepted(texts.showSlots ? (hour ?? 'custom') : 'none');
    setLoading(true);
    try {
      const authSession = await getSession();
      const status = await requestPushPermission(authSession?.user?.id ?? null);
      if (status.permission !== 'granted') {
        Analytics.pushPermissionDenied();
        onClose('denied');
        return;
      }
      Analytics.pushPermissionGranted();
      if (!texts.showSlots) {
        toast.success('Уведомления включены');
        onClose('granted');
        return;
      }
      if (hour === undefined) {
        onClose('custom');
        return;
      }
      const saved = await saveReminderHour(hour);
      if (saved) toast.success(`Напомним завтра в ${hour}:00`);
      else toast.error('Время не сохранилось. Выбери его в настройках уведомлений');
      onClose('granted');
    } finally {
      setLoading(false);
    }
  }, [loading, slot, texts.showSlots, onClose]);

  return (
    <Sheet visible={visible} onClose={handleLater} scroll={false}>
      <View style={st.body}>
        <View style={[st.iconCircle, { backgroundColor: alpha(colors.primary, 10) }]}>
          <Bell size={iconSize.l} color={colors.primary} />
        </View>
        <Text
          variant="h3"
          align="center"
          accessibilityRole="header"
          style={{ color: colors.textPrimary }}
        >
          {texts.title}
        </Text>
        <Text variant="body" align="center" color="secondary" style={st.subtitle}>
          {/* Честно, зачем напоминание (plan/new/new_user_activation.md, Start 5.2) */}
          {texts.subtitle}
        </Text>

        {texts.showSlots && (
          <>
            <Text variant="label" color="secondary" style={st.slotsLabel}>
              Когда напомнить
            </Text>
            <View style={st.slots}>
              {REMINDER_SLOTS.map((s) => (
                <Chip
                  key={s.key}
                  label={`${s.label} · ${s.hour}:00`}
                  selected={slot === s.key}
                  onPress={() => setSlot(s.key)}
                />
              ))}
              <Chip
                label="Своё время"
                selected={slot === 'custom'}
                onPress={() => setSlot('custom')}
              />
            </View>
          </>
        )}

        <View style={st.actions}>
          <Button
            title={loading ? 'Включаем…' : texts.accept}
            icon={Bell}
            onPress={handleAccept}
            disabled={loading}
            fullWidth
          />
          <Button
            title="Не сейчас"
            variant="quiet"
            tone="secondary"
            onPress={handleLater}
            disabled={loading}
            fullWidth
          />
        </View>
      </View>
    </Sheet>
  );
}

const st = StyleSheet.create({
  body: {
    alignItems: 'center',
    paddingTop: spacing.xs,
  },
  iconCircle: {
    width: 72,
    height: 72,
    borderRadius: borderRadius.full,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.m,
  },
  subtitle: {
    marginTop: spacing.xs,
    marginBottom: spacing.l,
  },
  slotsLabel: {
    alignSelf: 'flex-start',
    marginBottom: spacing.xs,
  },
  slots: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
    marginBottom: spacing.l,
  },
  actions: {
    alignSelf: 'stretch',
    gap: spacing.xs,
  },
});
