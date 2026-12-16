/**
 * ComboChip — плашка комбо в шапке сессии (plan/new/session_motivation.md, решения 8–10, Motivation 3).
 * Огонёк + число верных ответов подряд. Появляется с 3, при ошибке плавно пропадает — без звука и красного.
 * На отметках 3, 5, 10, 15… подпрыгивает, вибрирует и звенит; с 5 под ней на 1,2 с выезжает «5 подряд!».
 * «Уменьшение движения» — без подпрыгивания и выезда: число и подпись просто появляются.
 */
import React, { memo, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, StyleSheet, View } from 'react-native';
import Animated, {
  FadeIn,
  FadeOut,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { Flame } from 'lucide-react-native';
import { Text } from '@/components/common';
import { useThemeColors } from '@/store';
import { useSessionMotivationStore } from '@/store/sessionMotivationStore';
import { alpha, borderRadius, iconSize, spacing } from '@/constants';
import { COMBO_VISIBLE_FROM, comboLabel, isMilestone } from '@/services/sessionMotivation';
import { triggerHaptic } from '@/utils/haptic';
import { playSessionSfx, preloadSessionSfx } from '@/utils/sound';
import { Analytics } from '@/services/analytics';

/** Сколько висит подпись «5 подряд!» */
const LABEL_MS = 1200;
/** Звон отметки — чуть позже звука верного ответа, чтобы не слиться с ним */
const DING_DELAY_MS = 120;

export const ComboChip = memo(function ComboChip({ startedAt }: { startedAt: number }) {
  const colors = useThemeColors();
  const reduced = useReducedMotion();
  // Комбо чужой (прошлой) сессии не показываем — хранилище обнулится на startStage
  const combo = useSessionMotivationStore((s) => (s.startedAt === startedAt ? s.combo : 0));
  // Новый этап начинается с уже набранным комбо — без праздника, отметка уже была
  const prevRef = useRef(combo);
  const [label, setLabel] = useState<string | null>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const scale = useSharedValue(1);
  const labelP = useSharedValue(0);

  useEffect(() => {
    preloadSessionSfx(['ding']);
    const pending = timers.current;
    return () => pending.forEach(clearTimeout);
  }, []);

  useEffect(() => {
    const before = prevRef.current;
    prevRef.current = combo;
    if (combo <= before || !isMilestone(combo)) return;

    triggerHaptic('impactMedium');
    timers.current.push(setTimeout(() => playSessionSfx('ding', 0.6), DING_DELAY_MS));
    AccessibilityInfo.announceForAccessibility(`${combo} подряд`);
    if (combo >= 5) Analytics.sessionComboMilestone({ combo });
    if (!reduced) {
      scale.value = withSequence(
        withTiming(1.25, { duration: 120 }),
        withTiming(1, { duration: 180 })
      );
    }

    const text = comboLabel(combo);
    if (!text) return;
    setLabel(text);
    labelP.value = reduced ? 1 : withTiming(1, { duration: 200 });
    timers.current.push(
      setTimeout(() => {
        labelP.value = reduced ? 0 : withTiming(0, { duration: 200 });
      }, LABEL_MS),
      setTimeout(() => setLabel((cur) => (cur === text ? null : cur)), LABEL_MS + 220)
    );
    // Только смена комбо; reduced и shared values стабильны
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [combo]);

  const chipStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const labelStyle = useAnimatedStyle(() => ({
    opacity: labelP.value,
    transform: [{ translateY: (1 - labelP.value) * -6 }],
  }));

  if (combo < COMBO_VISIBLE_FROM) return null;

  return (
    <Animated.View
      entering={reduced ? undefined : FadeIn.duration(200)}
      exiting={reduced ? undefined : FadeOut.duration(200)}
    >
      <Animated.View
        style={[styles.chip, { backgroundColor: alpha(colors.warning, 20) }, chipStyle]}
        accessible
        accessibilityLabel={`Серия ответов: ${combo}`}
      >
        <Flame size={iconSize.xs} color={colors.warningText} fill={colors.warning} />
        <Text variant="label" style={[styles.number, { color: colors.warningText }]}>
          {combo}
        </Text>
      </Animated.View>
      {label ? (
        <View style={styles.labelWrap} pointerEvents="none">
          <Animated.View
            style={[
              styles.label,
              { backgroundColor: colors.surface, borderColor: alpha(colors.warning, 40) },
              labelStyle,
            ]}
          >
            <Text variant="label" style={{ color: colors.warningText }}>
              {label}
            </Text>
          </Animated.View>
        </View>
      ) : null}
    </Animated.View>
  );
});

const styles = StyleSheet.create({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xxs,
    paddingHorizontal: spacing.xs,
    paddingVertical: spacing.xxs,
    borderRadius: borderRadius.full,
  },
  number: {
    fontVariant: ['tabular-nums'],
  },
  // Под плашкой, поверх содержимого: шапка не меняет высоту
  labelWrap: {
    position: 'absolute',
    top: '100%',
    right: 0,
    marginTop: spacing.xxs,
    zIndex: 10,
  },
  label: {
    borderWidth: 1,
    paddingHorizontal: spacing.s,
    paddingVertical: spacing.xxs,
    borderRadius: borderRadius.full,
  },
});
