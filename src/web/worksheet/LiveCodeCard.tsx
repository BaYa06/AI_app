/**
 * Код входа в тест на уроке (plan/new/test_builder.md, Tests 82): карточка на «Урок идёт» и
 * показ на весь экран для проектора. Ученик вводит код на вкладке «Тест» в приложении.
 */
import React, { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { Maximize2, X } from 'lucide-react-native';
import { useThemeColors } from '@/store';
import { borderRadius, spacing } from '@/constants';
import { Text } from '@/components/common/Text';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { liveCodeDigits } from './liveCodeLogic';

export function LiveCodeCard({ code, title }: { code: string; title: string }) {
  const colors = useThemeColors();
  const [full, setFull] = useState(false);

  useEffect(() => {
    if (!full || typeof window === 'undefined') return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFull(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [full]);

  return (
    <>
      <Card style={styles.card}>
        <Text variant="caption" color="secondary">
          Код для входа
        </Text>
        <Text variant="display" accessibilityLabel={`Код для входа ${liveCodeDigits(code)}`}>
          {code}
        </Text>
        <Text variant="caption" color="secondary">
          Вкладка «Тест» в приложении
        </Text>
        <Button
          size="s"
          variant="quiet"
          icon={Maximize2}
          title="На весь экран"
          onPress={() => setFull(true)}
        />
      </Card>
      <Modal
        visible={full}
        transparent={false}
        animationType="fade"
        onRequestClose={() => setFull(false)}
      >
        <View style={[styles.full, { backgroundColor: colors.background }]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Закрыть"
            onPress={() => setFull(false)}
            style={[styles.close, { backgroundColor: colors.surfaceVariant }]}
          >
            <X size={24} color={colors.textPrimary} />
          </Pressable>
          <Text variant="h2" align="center">
            {title}
          </Text>
          <Text variant="h3" color="secondary" align="center">
            Открой Flashly → вкладка «Тест» → введи код
          </Text>
          <View style={styles.digits} accessibilityLabel={`Код ${liveCodeDigits(code)}`}>
            {code.split('').map((d, i) => (
              <View
                key={i}
                style={[
                  styles.digit,
                  { borderColor: colors.border, backgroundColor: colors.surface },
                ]}
              >
                <Text variant="display" style={styles.digitText}>
                  {d}
                </Text>
              </View>
            ))}
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  card: { minWidth: 200, gap: spacing.xxs, alignItems: 'flex-start' },
  full: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xl,
    padding: spacing.xl,
  },
  close: {
    position: 'absolute',
    top: spacing.l,
    right: spacing.l,
    width: 48,
    height: 48,
    borderRadius: borderRadius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  digits: { flexDirection: 'row', gap: spacing.l },
  digit: {
    width: 160,
    height: 200,
    borderWidth: 2,
    borderRadius: borderRadius.l,
    alignItems: 'center',
    justifyContent: 'center',
  },
  digitText: { transform: [{ scale: 2.4 }] },
});
