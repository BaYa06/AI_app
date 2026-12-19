/**
 * Картинка вопроса в тесте (plan/new/test_builder.md, Tests 69, макеты I1–I3): над вопросом
 * на всю ширину в своих пропорциях (широкая — низкой полосой, высокая — не выше 3:4 с полями) или
 * плиткой (1:1, целиком с полями). Картинку никогда не обрезаем — на ней может быть ответ. Нажатие — крупно на весь экран: увеличение пальцами
 * (iOS), свайп вниз или «Закрыть» — назад, «Пожаловаться» — обращение в поддержку (App Review 1.2).
 * Файл уже скачан до таймера (worksheet-prepare); нет файла — серый блок «Картинка не загрузилась».
 */
import React, { useState } from 'react';
import { Image, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Flag, X } from 'lucide-react-native';
import { useThemeColors } from '@/store';
import { Text } from '@/components/common';
import { Button, toast } from '@/components/ui';
import { borderRadius, spacing } from '@/constants';
import { imageA11yLabel } from '@/services/worksheet';
import { localImageUri } from '@/services/worksheetAudio';
import { reportTestImage } from '@/services/photos';

export function QuestionImage({
  image,
  number,
  src,
  tile,
  homeworkId,
}: {
  image: { key: string; alt?: string };
  number: number | null;
  /** Скачанный файл (или адрес в вебе) */
  src: string | undefined;
  tile?: boolean;
  homeworkId: string;
}) {
  const colors = useThemeColors();
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  const uri = localImageUri(src);
  const label = imageA11yLabel(image, number);
  // Пропорции файла узнаём при загрузке; до неё — 4:3
  const [ratio, setRatio] = useState(DEFAULT_RATIO);
  const shape = tile ? st.tile : [st.above, { aspectRatio: Math.max(ratio, MIN_RATIO) }];

  if (!uri || failed) {
    return (
      <View
        style={[shape, st.missing, { backgroundColor: colors.surfaceMuted }]}
        accessible
        accessibilityLabel={`${label}. Картинка не загрузилась`}
      >
        <Text variant="caption" color="secondary" align="center">
          Картинка не загрузилась
        </Text>
      </View>
    );
  }

  return (
    <>
      <Pressable
        accessibilityRole="imagebutton"
        accessibilityLabel={label}
        accessibilityHint="Открыть крупно"
        onPress={() => setOpen(true)}
      >
        <Image
          source={{ uri }}
          resizeMode="contain"
          onLoad={(e) => {
            // В вебе source может не прийти — тогда остаётся 4:3, но без обрезки
            const size = e.nativeEvent?.source;
            if (size && size.width > 0 && size.height > 0) setRatio(size.width / size.height);
          }}
          onError={() => setFailed(true)}
          style={[shape, { backgroundColor: colors.surfaceMuted }]}
        />
      </Pressable>
      {open ? (
        <ImageViewer
          uri={uri}
          label={label}
          onClose={() => setOpen(false)}
          onReport={async () => {
            const r = await reportTestImage(homeworkId, image.key);
            if (r === true) {
              toast.success('Жалоба отправлена. Спасибо!');
            } else if (r === 'limit') {
              toast.error('Слишком много обращений сегодня. Попробуй завтра.');
            } else {
              toast.error('Не получилось отправить. Проверь интернет.');
            }
          }}
        />
      ) : null}
    </>
  );
}

/** Пропорции до загрузки файла */
const DEFAULT_RATIO = 4 / 3;
/** Высокая картинка — не выше рамки 3:4, по бокам поля */
const MIN_RATIO = 3 / 4;

type ReportImage = { (): Promise<void> };

function ImageViewer({
  uri,
  label,
  onClose,
  onReport,
}: {
  uri: string;
  label: string;
  onClose: () => void;
  onReport: ReportImage;
}) {
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const [sending, setSending] = useState(false);
  const [zoomed, setZoomed] = useState(false);
  return (
    <Modal visible animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={[st.viewer, { backgroundColor: colors.background }]}>
        <ScrollView
          style={st.flex}
          contentContainerStyle={st.zoomBox}
          maximumZoomScale={4}
          minimumZoomScale={1}
          centerContent
          showsHorizontalScrollIndicator={false}
          showsVerticalScrollIndicator={false}
          onScroll={(e) => setZoomed((e.nativeEvent.zoomScale ?? 1) > 1.01)}
          scrollEventThrottle={64}
          // Свайп вниз (без увеличения) — закрыть
          onScrollEndDrag={(e) => {
            if (!zoomed && e.nativeEvent.contentOffset.y < -80) onClose();
          }}
        >
          <Image source={{ uri }} resizeMode="contain" style={st.full} accessibilityLabel={label} />
        </ScrollView>
        <View style={[st.top, { paddingTop: insets.top + spacing.s }]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Закрыть картинку"
            onPress={onClose}
            hitSlop={12}
            style={[st.close, { backgroundColor: colors.surfaceVariant }]}
          >
            <X size={24} color={colors.textPrimary} />
          </Pressable>
        </View>
        <View style={[st.bottom, { paddingBottom: insets.bottom + spacing.m }]}>
          <Button
            variant="quiet"
            tone="secondary"
            size="s"
            icon={Flag}
            title="Пожаловаться"
            loading={sending}
            onPress={async () => {
              setSending(true);
              await onReport();
              setSending(false);
            }}
          />
        </View>
      </View>
    </Modal>
  );
}

const st = StyleSheet.create({
  flex: { flex: 1 },
  above: { width: '100%', borderRadius: borderRadius.m },
  tile: { width: '100%', aspectRatio: 1, borderRadius: borderRadius.m },
  missing: { alignItems: 'center', justifyContent: 'center', padding: spacing.s },
  viewer: { flex: 1 },
  zoomBox: { flexGrow: 1, alignItems: 'center', justifyContent: 'center' },
  full: { width: '100%', height: '100%' },
  top: { position: 'absolute', top: 0, right: 0, paddingHorizontal: spacing.m },
  close: {
    width: 40,
    height: 40,
    borderRadius: borderRadius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0, alignItems: 'center' },
});
