/**
 * Тест с пропусками перед началом (plan/new/test_builder.md, Tests 15): что за тест, сколько
 * пропусков и времени, правила (время, выходы, ä ö ü ß, что видно после сдачи), «Начать тест».
 * Открывается с экрана задания (тот же адрес homework/:id, что у пуша).
 */
import React from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CheckCircle2, Clock, NotebookPen } from 'lucide-react-native';
import { useThemeColors } from '@/store';
import { Text } from '@/components/common';
import { Badge, Button, ScreenHeader } from '@/components/ui';
import { alpha, borderRadius, spacing } from '@/constants';
import type { StudentHomework, StudentWorksheetInfo } from '@/services/homework';
import { worksheetIntroTexts } from './worksheetText';

interface Props {
  homework: StudentHomework & { worksheet: StudentWorksheetInfo };
  onBack: () => void;
  onStart: () => void;
  /** Сданный тест — «Посмотреть результат» (Tests 19) */
  onResult: () => void;
  starting?: boolean;
}

export function WorksheetIntro({ homework, onBack, onStart, onResult, starting }: Props) {
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const t = worksheetIntroTexts(homework);
  const submitted = homework.submitted;

  return (
    <View style={[st.screen, { backgroundColor: colors.background }]}>
      <ScreenHeader
        onBack={onBack}
        center={
          <View>
            <Text variant="h3" numberOfLines={1}>
              {t.title}
            </Text>
            <Text variant="caption" color="secondary" numberOfLines={1}>
              {t.subtitle}
            </Text>
          </View>
        }
      />
      <ScrollView contentContainerStyle={st.content}>
        <View style={[st.due, { backgroundColor: alpha(colors.homework, 10) }]}>
          <Clock size={22} color={colors.homeworkText} />
          <View style={st.flex}>
            <Text variant="bodyLarge" style={[st.bold, { color: colors.homeworkText }]}>
              {t.when}
            </Text>
            {t.left ? (
              <Text variant="caption" color="secondary">
                {t.left}
              </Text>
            ) : null}
          </View>
          {homework.worksheet.mode === 'live' && !t.closed ? (
            <Badge label="Идёт на уроке" tone="error" />
          ) : null}
        </View>

        <View style={[st.box, { borderColor: colors.border }]}>
          <View style={st.row}>
            <NotebookPen size={20} color={colors.primary} />
            <Text variant="bodyLarge" style={st.bold}>
              {t.volume}
            </Text>
          </View>
          {t.rules.map((r) => (
            <View key={r} style={st.row}>
              <View style={[st.dot, { backgroundColor: colors.textSecondary }]} />
              <Text variant="bodySmall" style={st.flex}>
                {r}
              </Text>
            </View>
          ))}
        </View>

        {submitted ? (
          <View style={[st.box, st.row, { borderColor: colors.border }]}>
            <CheckCircle2 size={22} color={colors.success} />
            <Text variant="body" style={st.flex}>
              {`Тест сдан${homework.worksheet.reveal !== 'none' ? ` · ${submitted.score} %` : ''}`}
            </Text>
          </View>
        ) : null}
      </ScrollView>

      {submitted || !t.closed ? (
        <View
          style={[
            st.footer,
            {
              backgroundColor: colors.surface,
              borderTopColor: colors.border,
              paddingBottom: Math.max(insets.bottom, spacing.m),
            },
          ]}
        >
          {submitted ? (
            <Button title="Посмотреть результат" onPress={onResult} fullWidth />
          ) : (
            <Button title={t.button} onPress={onStart} loading={starting} fullWidth />
          )}
        </View>
      ) : null}
    </View>
  );
}

const st = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: spacing.m, gap: spacing.l, paddingBottom: spacing.xl },
  flex: { flex: 1 },
  bold: { fontWeight: '600' },
  due: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.s,
    padding: spacing.m,
    borderRadius: borderRadius.l,
  },
  box: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: borderRadius.l,
    padding: spacing.m,
    gap: spacing.s,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.s },
  dot: { width: 6, height: 6, borderRadius: borderRadius.full, marginHorizontal: 7 },
  footer: {
    paddingHorizontal: spacing.m,
    paddingTop: spacing.s,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: spacing.xs,
  },
});
