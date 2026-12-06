/**
 * Нативные меню «…» и лист жалобы для набора по ссылке на iOS (plan/new/share_set.md, Share 6) —
 * ios/FlashcardsApp/ShareSetActions.swift. Как в последних версиях: UIMenu и
 * UISheetPresentationController, на iOS 26 — системное стекло.
 * Меню «…» на Android — PopupMenu того же NativeMenuButton (plan/new/android_native.md, Kotlin 4);
 * лист жалобы на Android, веб и сборки без модуля — общий Sheet в SharedSetPreviewModal.
 */
import React from 'react';
import { NativeModules, Platform, processColor } from 'react-native';
import type { ShareReportReason } from '@/services';
import {
  NativeMenuButton,
  isNativeMenuSupported,
  type NativeMenuItem,
} from '@/components/ui/NativeMenuButton';

export type { NativeMenuItem } from '@/components/ui/NativeMenuButton';

/** Кнопка «…» с системным меню — общий NativeMenuButton (card_editor.md, Editor 13) */
export const isNativeShareMenu = isNativeMenuSupported;

/** Кнопка «…» с системным меню. Только когда isNativeShareMenu. */
export function ShareMenuButton({
  items,
  title,
  tint,
  onSelect,
}: {
  items: NativeMenuItem[];
  title: string;
  tint: string;
  onSelect: (id: string) => void;
}) {
  return (
    <NativeMenuButton
      items={items}
      title={title}
      tint={tint}
      onSelect={onSelect}
      accessibilityLabel="Ещё"
    />
  );
}

interface ReportSheetModule {
  present(options: object): Promise<{ reason: ShareReportReason; comment: string } | null>;
}

const reportSheet: ReportSheetModule | undefined =
  Platform.OS === 'ios' ? NativeModules.ShareReportSheetModule : undefined;

export const isNativeReportSheet = !!reportSheet;

// Токены, которые читает лист (StudyModePalette в Swift)
const COLOR_KEYS = [
  'surface',
  'border',
  'textPrimary',
  'textSecondary',
  'primary',
  'primaryFill',
  'onPrimary',
] as const;

/** Системный лист жалобы. null — закрыли без отправки. */
export function presentNativeReportSheet(options: {
  reasons: { reason: ShareReportReason; title: string }[];
  colors: Record<(typeof COLOR_KEYS)[number], string>;
  dark: boolean;
}): Promise<{ reason: ShareReportReason; comment: string } | null> {
  if (!reportSheet) return Promise.resolve(null);
  return reportSheet.present({
    title: 'Что не так с набором?',
    subtitle: 'Набор скроется у тебя, команда проверит его',
    reasons: options.reasons.map(({ reason, title }) => ({ id: reason, title })),
    colors: Object.fromEntries(COLOR_KEYS.map((key) => [key, processColor(options.colors[key])])),
    dark: options.dark,
  });
}
