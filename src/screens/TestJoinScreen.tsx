/**
 * Test Join Screen
 * @description Экран ввода кода для подключения ученика к тесту
 */
import React, { useState, useRef, useCallback } from 'react';
import { View, StyleSheet, TextInput, Platform } from 'react-native';
import { ArrowRight, GraduationCap, User } from 'lucide-react-native';
import { Text } from '@/components/common';
import { Button, Screen, ScreenHeader } from '@/components/ui';
import { useThemeColors } from '@/store';
import { spacing, borderRadius, alpha, iconSize, heights, typography } from '@/constants';
import { NeonService } from '@/services/NeonService';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '@/types/navigation';

import { describeTestError } from '@/utils/testApiErrors';
import { getAccessToken, getSession } from '@/services/auth/session';
import { rawApiFetch } from '@/services/api/client';
import { EXAM_FEATURES } from '@/services/exam';
import { WORKSHEETS_ENABLED } from '@/config/features';
import { WORKSHEET_APP_LEVEL } from '@/services/neon/worksheet';
import { joinWorksheetError } from '@/services/worksheet';

type Props = NativeStackScreenProps<RootStackParamList, 'TestJoin'>;

// Экран живёт и в стеке (TestJoin), и вкладкой в таббаре (TestTab). Во вкладке нет
// кнопки «назад», а replace() из вкладки подменил бы весь Main в корневом стеке —
// поэтому там открываем следующий экран через navigate() поверх табов.
export function TestJoinScreen({ navigation, route }: Props) {
  const isTab = route.name !== 'TestJoin';
  const colors = useThemeColors();

  const [digits, setDigits] = useState(['', '', '', '']);
  const [focusedIndex, setFocusedIndex] = useState<number | null>(null);
  // Имя берём из профиля — сервер при подключении записывает участнику то же самое
  // (display_name, иначе email), и именно его видит учитель.
  const [displayName, setDisplayName] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRefs = useRef<(TextInput | null)[]>([]);

  const handleDigitChange = (text: string, index: number) => {
    // Allow only digits
    const digit = text.replace(/[^0-9]/g, '').slice(-1);
    const newDigits = [...digits];
    newDigits[index] = digit;
    setDigits(newDigits);

    // Auto-focus next input
    if (digit && index < 3) {
      inputRefs.current[index + 1]?.focus();
    }
  };

  const handleKeyPress = (e: any, index: number) => {
    if (e.nativeEvent.key === 'Backspace' && !digits[index] && index > 0) {
      inputRefs.current[index - 1]?.focus();
      const newDigits = [...digits];
      newDigits[index - 1] = '';
      setDigits(newDigits);
    }
  };

  useFocusEffect(
    useCallback(() => {
      let active = true;
      getSession().then(async (authSession) => {
        const user = authSession?.user;
        if (!user) return;
        const fromProfile = await NeonService.getDisplayName(user.id);
        if (active) setDisplayName(fromProfile?.trim() || user.email || null);
      });
      return () => {
        active = false;
      };
    }, [])
  );

  const resetForm = () => {
    setDigits(['', '', '', '']);
    setJoining(false);
  };

  const code = digits.join('');
  const isCodeComplete = code.length === 4;

  const handleJoin = useCallback(async () => {
    if (!isCodeComplete || joining) return;
    setJoining(true);
    setError(null);

    try {
      const token = await getAccessToken();
      if (!token) throw new Error('Not authenticated');

      const resp = await rawApiFetch('test?action=join', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        // exitControl: приложение умеет контроль выхода (plan/done/exam_lockdown.md) — сервер
        // применяет к нему правило «повторный вход в идущий тест = выход».
        // features: приложение умеет экзамен движка 2 (plan/new/live_exam.md) — без этого сервер
        // отвечает 426 «обновите приложение».
        // worksheets: уровень тестов — тот же код открывает тест на уроке (Tests 83); экзамена
        // это не касается: сервер ищет тест, только если экзамена с таким кодом нет.
        body: {
          code,
          exitControl: true,
          features: EXAM_FEATURES,
          ...(WORKSHEETS_ENABLED ? { worksheets: WORKSHEET_APP_LEVEL } : {}),
        },
      });
      const result = await resp.json();

      // Тест на уроке (plan/new/test_builder.md, Tests 83): сразу экран теста или итог
      if (result?.kind === 'worksheet') {
        if (!resp.ok) {
          setError(
            joinWorksheetError(resp.status, result.reason) ??
              'Не удалось открыть тест. Попробуй ещё раз.'
          );
          setJoining(false);
          return;
        }
        const params = { homeworkId: String(result.homeworkId) };
        if (result.submitted) {
          if (isTab) {
            resetForm();
            navigation.navigate('WorksheetResult', params);
          } else {
            navigation.replace('WorksheetResult', params);
          }
        } else if (isTab) {
          resetForm();
          navigation.navigate('Worksheet', params);
        } else {
          navigation.replace('Worksheet', params);
        }
        return;
      }

      if (!resp.ok) {
        throw new Error(result.error || `Error ${resp.status}`);
      }

      // Экзамен движка 2: идёт — сразу экран экзамена (он сам покажет «сдано» / «вышел»)
      if (result.engine === 2 && result.alreadyJoined && result.status === 'active') {
        const params = {
          sessionId: result.sessionId,
          participantId: result.participantId,
          exitControl: result.exitControl === true,
          setTitle: result.setTitle,
        };
        if (isTab) {
          resetForm();
          navigation.navigate('ExamTake', params);
        } else {
          navigation.replace('ExamTake', params);
        }
        return;
      }

      // Переподключение к уже идущему тесту — открыть сразу вопрос, на котором ученик
      // остановился, а не всегда с нуля (см. план, пункт 40).
      if (result.alreadyJoined && result.status === 'active') {
        // Попытка завершена досрочно (вышел из приложения, перезапустил его, нажал «Завершить») —
        // показать итог, а не вопрос: сервер всё равно не примет ответы.
        if (result.leftReason) {
          const doneParams = {
            correct: result.correct ?? 0,
            total: result.total ?? result.questionCount,
            answered: result.answered ?? result.answerCount,
            leftReason: result.leftReason,
            resume: {
              sessionId: result.sessionId,
              participantId: result.participantId,
              testMode: result.testMode,
              questionCount: result.questionCount,
              timePerQuestion: result.timePerQuestion,
              exitControl: result.exitControl === true,
            },
          };
          if (isTab) {
            resetForm();
            navigation.navigate('TestDone', doneParams);
          } else {
            navigation.replace('TestDone', doneParams);
          }
          return;
        }
        if (result.answerCount >= result.questionCount) {
          setError('Ты уже прошёл этот тест');
          setJoining(false);
          return;
        }
        const examParams = {
          sessionId: result.sessionId,
          participantId: result.participantId,
          testMode: result.testMode,
          questionCount: result.questionCount,
          timePerQuestion: result.timePerQuestion,
          initialQuestionIndex: result.answerCount,
          exitControl: result.exitControl === true,
        };
        if (isTab) {
          resetForm();
          navigation.navigate('TestExam', examParams);
        } else {
          navigation.replace('TestExam', examParams);
        }
        return;
      }

      const waitingParams = {
        sessionId: result.sessionId,
        participantId: result.participantId,
        setTitle: result.setTitle,
        teacherName: result.teacherName,
        testMode: result.testMode,
        questionCount: result.questionCount,
        timePerQuestion: result.timePerQuestion,
        exitControl: result.exitControl === true,
        ...(result.engine === 2 ? { engine: 2 } : {}),
      };
      if (isTab) {
        resetForm();
        navigation.navigate('TestWaiting', waitingParams);
      } else {
        navigation.replace('TestWaiting', waitingParams);
      }
    } catch (e: any) {
      setError(describeTestError(e, 'Не удалось подключиться к тесту. Попробуй ещё раз.'));
      setJoining(false);
    }
  }, [code, isCodeComplete, joining, navigation, isTab]);

  return (
    <Screen
      keyboard
      header={
        <ScreenHeader
          onBack={isTab ? undefined : () => navigation.goBack()}
          center={
            <View style={styles.headerCenter}>
              <View style={[styles.logoBox, { backgroundColor: colors.primaryFill }]}>
                <GraduationCap size={iconSize.xs} color={colors.onPrimary} />
              </View>
              <Text
                variant="button"
                accessibilityRole="header"
                style={[styles.headerTitle, { color: colors.textPrimary }]}
              >
                Вход в тест
              </Text>
            </View>
          }
        />
      }
      footer={
        <Text variant="caption" style={[styles.footerText, { color: colors.textSecondary }]}>
          Код теста показывает учитель на своём экране
        </Text>
      }
      contentStyle={styles.content}
    >
      {/* Illustration */}
      <View style={[styles.illustration, { backgroundColor: alpha(colors.primary, 10) }]}>
        <GraduationCap size={iconSize.xl} color={colors.primary} />
      </View>

      {/* Title */}
      <Text variant="h2" style={[styles.title, { color: colors.textPrimary }]}>
        Подключись к тесту
      </Text>
      <Text style={[styles.subtitle, { color: colors.textSecondary }]}>Введи код от учителя</Text>

      {/* PIN Input */}
      <View style={styles.pinRow}>
        {digits.map((digit, idx) => {
          const active = focusedIndex === idx || !!digit;
          return (
            <TextInput
              key={idx}
              ref={(ref) => {
                inputRefs.current[idx] = ref;
              }}
              style={[
                styles.pinInput,
                {
                  backgroundColor: colors.surface,
                  borderColor: active ? colors.primary : colors.border,
                  borderWidth: focusedIndex === idx ? 2 : 1,
                  color: colors.textPrimary,
                },
              ]}
              value={digit}
              onChangeText={(text) => handleDigitChange(text, idx)}
              onKeyPress={(e) => handleKeyPress(e, idx)}
              onFocus={() => setFocusedIndex(idx)}
              onBlur={() => setFocusedIndex((cur) => (cur === idx ? null : cur))}
              keyboardType="number-pad"
              maxLength={1}
              placeholder="•"
              placeholderTextColor={colors.textTertiary}
              textAlign="center"
              selectTextOnFocus
              accessibilityLabel={`Цифра ${idx + 1} из 4`}
            />
          );
        })}
      </View>

      {/* Name — только показ, из профиля */}
      <View style={styles.nameSection}>
        <Text variant="overline" style={[styles.nameLabel, { color: colors.textSecondary }]}>
          Твоё имя
        </Text>
        <View
          style={[
            styles.nameField,
            { backgroundColor: colors.surfaceMuted, borderColor: colors.border },
          ]}
        >
          <User size={iconSize.s} color={colors.textSecondary} />
          <Text style={[styles.nameText, { color: colors.textPrimary }]} numberOfLines={1}>
            {displayName ?? '…'}
          </Text>
        </View>
      </View>

      {/* Error */}
      {error && (
        <View
          accessibilityRole="alert"
          style={[
            styles.errorBox,
            { backgroundColor: alpha(colors.error, 10), borderColor: alpha(colors.error, 20) },
          ]}
        >
          <Text variant="label" style={[styles.errorText, { color: colors.errorText }]}>
            {error}
          </Text>
        </View>
      )}

      {/* Join Button */}
      <Button
        title="Подключиться"
        iconRight={ArrowRight}
        fullWidth
        disabled={!isCodeComplete}
        loading={joining}
        onPress={handleJoin}
      />

      {/* История экзаменов и разбор (plan/new/live_exam.md, LiveExam 21) */}
      <Button title="Мои экзамены" variant="quiet" onPress={() => navigation.navigate('MyExams')} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  headerCenter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  headerTitle: {
    letterSpacing: 0,
  },
  logoBox: {
    width: 28,
    height: 28,
    borderRadius: borderRadius.s,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    flexGrow: 1,
    alignItems: 'center',
  },
  illustration: {
    width: 96,
    height: 96,
    borderRadius: borderRadius.full,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: spacing.xl,
    marginBottom: spacing.l,
  },
  title: {
    textAlign: 'center',
    marginBottom: spacing.xs,
  },
  subtitle: {
    textAlign: 'center',
    marginBottom: spacing.l,
  },
  pinRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: spacing.s,
    marginBottom: spacing.xl,
  },
  pinInput: {
    width: 56,
    height: 64,
    borderRadius: borderRadius.m,
    ...typography.h2,
    lineHeight: undefined,
    textAlign: 'center',
    ...(Platform.OS === 'web' ? { outlineStyle: 'none' } : {}),
  } as any,
  nameSection: {
    width: '100%',
    marginBottom: spacing.l,
  },
  nameLabel: {
    marginBottom: spacing.xs,
  },
  nameField: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.s,
    height: heights.input,
    borderRadius: borderRadius.m,
    borderWidth: 1,
    paddingHorizontal: spacing.m,
  },
  nameText: {
    flex: 1,
  },
  errorBox: {
    width: '100%',
    padding: spacing.s,
    borderRadius: borderRadius.m,
    borderWidth: 1,
    marginBottom: spacing.m,
  },
  errorText: {
    textAlign: 'center',
  },
  footerText: {
    textAlign: 'center',
  },
});
