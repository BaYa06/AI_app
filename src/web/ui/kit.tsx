/**
 * Мелкие блоки кабинета поверх общих компонентов: аватар-инициалы, шапка страницы, вкладки-сегменты,
 * плитка с числом, подпись раздела, цветной квадрат и точка курса. Вид — DESIGN.md, «Apple Skin»
 * (plan/new/web_redesign.md, WebUI 2): только токены темы, цвет — только со смыслом.
 */
import React, { useEffect } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Check, ChevronLeft, Minus, Plus, Users } from 'lucide-react-native';
import type { IconComponent } from '@/components/ui/types';
import { useThemeColors } from '@/store';
import { borderRadius, spacing } from '@/constants';
import { Text } from '@/components/common/Text';
import { Card, sentenceCase } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { UserAvatar } from '@/components/ui/UserAvatar';
import { initials, type ActivityTone } from '../teacherLogic';
import { navigate } from '../router';

/** Цвет подписи по смыслу: текстовые токены, не заливки (DESIGN.md — правило «Fill and Ink») */
export function toneColor(tone: ActivityTone, colors: ReturnType<typeof useThemeColors>): string {
  if (tone === 'success') return colors.successText;
  if (tone === 'warning') return colors.warningText;
  if (tone === 'error') return colors.errorText;
  return colors.textTertiary;
}

/** Круг с инициалами; avatarKey — своя аватарка ученика поверх (plan/new/avatar.md) */
export function Avatar({
  name,
  size = 40,
  avatarKey,
}: {
  name: string;
  size?: number;
  avatarKey?: string | null;
}) {
  const colors = useThemeColors();
  return (
    <UserAvatar
      avatarKey={avatarKey}
      style={{
        width: size,
        height: size,
        borderRadius: borderRadius.full,
        // Серые инициалы, как в Контактах: цвет в кабинете — только со смыслом
        backgroundColor: colors.textSecondary,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text
        variant={size >= 56 ? 'h3' : 'label'}
        style={{ color: colors.onPrimary, fontSize: Math.round(size * 0.36) }}
      >
        {initials(name)}
      </Text>
    </UserAvatar>
  );
}

/** Подпись раздела: «Ученики», без заглавных — как подписи групп в Настройках */
export function SectionLabel({ children }: { children: string }) {
  return (
    <Text variant="label" color="secondary" accessibilityRole="header">
      {sentenceCase(children)}
    </Text>
  );
}

/** Цветной квадрат с белой иконкой — раздел меню, тип вопросов (как иконки в Настройках) */
export function IconSquare({
  icon: Icon,
  color,
  size = 24,
}: {
  icon: IconComponent;
  color: string;
  size?: number;
}) {
  const colors = useThemeColors();
  return (
    <View
      style={[
        styles.square,
        { width: size, height: size, backgroundColor: color },
        size >= 32 && styles.squareLarge,
      ]}
    >
      <Icon size={Math.round(size * 0.6)} color={colors.onPrimary} strokeWidth={2.2} />
    </View>
  );
}

/** Круг цвета курса с белой иконкой — как списки в Напоминаниях */
export function CourseIcon({ color, size = 24 }: { color: string; size?: number }) {
  const colors = useThemeColors();
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no"
      style={[styles.courseIcon, { width: size, height: size, backgroundColor: color }]}
    >
      <Users size={Math.round(size * 0.54)} color={colors.onPrimary} strokeWidth={2.4} />
    </View>
  );
}

/**
 * Строка выбора: галочка (несколько) или кружок (один) + подпись. Нажимается вся строка, работает
 * с клавиатуры; disabled — уже выбрано раньше («уже подключён»).
 */
export function CheckRow({
  checked,
  onToggle,
  title,
  subtitle,
  leading,
  radio,
  disabled,
}: {
  checked: boolean;
  onToggle: () => void;
  title: string;
  subtitle?: string | null;
  leading?: React.ReactNode;
  radio?: boolean;
  disabled?: boolean;
}) {
  const colors = useThemeColors();
  return (
    <Pressable
      accessibilityRole={radio ? 'radio' : 'checkbox'}
      accessibilityState={{ checked, disabled: !!disabled }}
      accessibilityLabel={subtitle ? `${title}, ${subtitle}` : title}
      disabled={disabled}
      onPress={onToggle}
      style={(state) => [
        styles.checkRow,
        (state as { hovered?: boolean }).hovered &&
          !disabled && {
            backgroundColor: colors.surfaceVariant,
          },
        disabled && styles.checkDisabled,
      ]}
    >
      <View
        style={[
          styles.checkBox,
          radio && styles.checkRadio,
          checked
            ? { backgroundColor: colors.primaryFill, borderColor: colors.primaryFill }
            : { borderColor: colors.border },
        ]}
      >
        {checked ? <Check size={14} color={colors.onPrimary} strokeWidth={3} /> : null}
      </View>
      {leading}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text variant="body" numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text variant="bodySmall" color="secondary" numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

/** Точка цвета курса (courseColor) — в меню, в окне запуска и в истории */
export function CourseDot({ color, size = 10 }: { color: string; size?: number }) {
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no"
      style={{ width: size, height: size, borderRadius: borderRadius.full, backgroundColor: color }}
    />
  );
}

export function PageHeader({
  title,
  subtitle,
  back,
  actions,
  leading,
}: {
  title: string;
  subtitle?: string | null;
  /** Куда ведёт «назад»: подпись и путь */
  back?: { label: string; path: string };
  actions?: React.ReactNode;
  leading?: React.ReactNode;
}) {
  const colors = useThemeColors();
  // Заголовок вкладки браузера = заголовок страницы: так находят нужную вкладку среди десятка открытых
  useEffect(() => {
    document.title = `${title} · Flashly для учителей`;
  }, [title]);
  return (
    <View style={styles.header}>
      {back ? (
        <Pressable
          accessibilityRole="link"
          onPress={() => navigate(back.path)}
          style={styles.back}
          hitSlop={spacing.xs}
        >
          <ChevronLeft size={16} color={colors.textSecondary} />
          <Text variant="bodySmall" color="secondary">
            {back.label}
          </Text>
        </Pressable>
      ) : null}
      <View style={styles.headerRow}>
        {leading}
        <View style={styles.headerText}>
          <Text variant="h1" numberOfLines={2} accessibilityRole="header" style={styles.title}>
            {title}
          </Text>
          {subtitle ? (
            <Text variant="body" color="secondary" numberOfLines={2}>
              {subtitle}
            </Text>
          ) : null}
        </View>
        {actions ? <View style={styles.actions}>{actions}</View> : null}
      </View>
    </View>
  );
}

export type TabItem<K extends string> = { key: K; label: string };

/** Вкладки страницы — сегментный переключатель, как в macOS; стрелки и Tab работают */
export function TabBar<K extends string>({
  tabs,
  active,
  onChange,
}: {
  tabs: TabItem<K>[];
  active: K;
  onChange: (key: K) => void;
}) {
  const colors = useThemeColors();
  return (
    <View role="tablist" style={[styles.tabs, { backgroundColor: colors.surfaceMuted }]}>
      {tabs.map((tab) => {
        const selected = tab.key === active;
        return (
          <Pressable
            key={tab.key}
            role="tab"
            accessibilityState={{ selected }}
            onPress={() => onChange(tab.key)}
            {...({
              // Стрелки переключают вкладки, как в обычных табах (react-native-web пропускает onKeyDown в DOM)
              onKeyDown: (e: { key: string }) => {
                const i = tabs.findIndex((t) => t.key === active);
                if (e.key === 'ArrowRight') onChange(tabs[(i + 1) % tabs.length].key);
                if (e.key === 'ArrowLeft') onChange(tabs[(i - 1 + tabs.length) % tabs.length].key);
              },
            } as object)}
            style={(state) => [
              styles.tab,
              selected && {
                backgroundColor: colors.surface,
                boxShadow: `0 1px 3px ${colors.shadow}, 0 0 0 0.5px ${colors.shadow}`,
              },
              !selected && (state as { hovered?: boolean }).hovered && styles.tabHover,
            ]}
          >
            <Text
              variant="label"
              style={{ color: selected ? colors.textPrimary : colors.textSecondary }}
            >
              {tab.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Счётчик «− 12 +» для чисел в настройках (слова, форматы, минуты) */
export function Stepper({
  value,
  onMinus,
  onPlus,
  minusDisabled,
  plusDisabled,
  label,
}: {
  value: number | string;
  onMinus: () => void;
  onPlus: () => void;
  minusDisabled?: boolean;
  plusDisabled?: boolean;
  label: string;
}) {
  return (
    <View style={styles.stepper}>
      <Button
        variant="icon"
        icon={Minus}
        accessibilityLabel={`${label}: меньше`}
        onPress={onMinus}
        disabled={minusDisabled}
      />
      <Text variant="h3" align="center" style={styles.stepValue} accessibilityLiveRegion="polite">
        {String(value)}
      </Text>
      <Button
        variant="icon"
        icon={Plus}
        accessibilityLabel={`${label}: больше`}
        onPress={onPlus}
        disabled={plusDisabled}
      />
    </View>
  );
}

/** Плитка с одним числом: «Занимались сегодня 18» */
export function StatTile({
  value,
  label,
  tone = 'neutral',
}: {
  value: string | number;
  label: string;
  tone?: 'neutral' | 'warning' | 'success';
}) {
  const colors = useThemeColors();
  const color =
    tone === 'warning'
      ? colors.warningText
      : tone === 'success'
        ? colors.successText
        : colors.textPrimary;
  return (
    <Card style={styles.tile}>
      <Text variant="h1" style={{ color }}>
        {String(value)}
      </Text>
      <Text variant="bodySmall" color="secondary">
        {label}
      </Text>
    </Card>
  );
}

const styles = StyleSheet.create({
  header: { gap: spacing.s, marginBottom: spacing.l },
  back: { flexDirection: 'row', alignItems: 'center', gap: spacing.xxs, alignSelf: 'flex-start' },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.m },
  headerText: { flex: 1, gap: spacing.xxs },
  actions: { flexDirection: 'row', alignItems: 'center', gap: spacing.s },
  title: { letterSpacing: -0.6 },
  tabs: {
    flexDirection: 'row',
    alignSelf: 'flex-start',
    flexWrap: 'wrap',
    padding: 2,
    borderRadius: borderRadius.s,
    marginBottom: spacing.l,
  },
  tab: {
    minHeight: 30,
    minWidth: 96,
    paddingHorizontal: spacing.s,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: borderRadius.s,
  },
  tabHover: { opacity: 0.8 },
  checkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.s,
    minHeight: 48,
    paddingHorizontal: spacing.m,
    paddingVertical: spacing.xs,
  },
  checkDisabled: { opacity: 0.6 },
  checkBox: {
    width: 22,
    height: 22,
    borderRadius: borderRadius.s,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkRadio: { borderRadius: borderRadius.full },
  courseIcon: { borderRadius: borderRadius.full, alignItems: 'center', justifyContent: 'center' },
  square: { borderRadius: borderRadius.s, alignItems: 'center', justifyContent: 'center' },
  squareLarge: { borderRadius: borderRadius.m },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  stepValue: { minWidth: 40 },
  tile: { flex: 1, minWidth: 160, gap: spacing.xxs },
});
