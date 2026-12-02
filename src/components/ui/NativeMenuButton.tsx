/**
 * NativeMenuButton — кнопка с системным меню UIMenu на iOS (ios/FlashcardsApp/NativeMenuButton.swift,
 * plan/new/card_editor.md, Editor 13). На iOS 26 меню системное — со стеклом и пружиной.
 *
 * Есть только на iOS в сборке с модулем (`isNativeMenuSupported`); иначе экраны показывают
 * своё меню (Sheet) — компонент там ничего не рисует.
 */
import React, { memo } from 'react';
import {
  Platform,
  UIManager,
  processColor,
  requireNativeComponent,
  type StyleProp,
  type ViewProps,
  type ViewStyle,
} from 'react-native';
import { heights } from '@/constants';

export interface NativeMenuItem {
  id: string;
  title: string;
  subtitle?: string;
  /** SF Symbol */
  symbol?: string;
  destructive?: boolean;
  disabled?: boolean;
}

interface NativeProps extends ViewProps {
  items: NativeMenuItem[];
  menuTitle: string;
  symbol: string;
  symbolSize: number;
  symbolWeight: 'regular' | 'medium' | 'semibold';
  tint?: ReturnType<typeof processColor>;
  buttonLabel: string;
  onSelect: (event: { nativeEvent: { id: string } }) => void;
}

const Native =
  Platform.OS === 'ios' && UIManager.hasViewManagerConfig('NativeMenuButton')
    ? requireNativeComponent<NativeProps>('NativeMenuButton')
    : null;

export const isNativeMenuSupported = !!Native;

export interface NativeMenuButtonProps {
  items: NativeMenuItem[];
  /** Заголовок меню (может быть пустым) */
  title?: string;
  /** SF Symbol кнопки */
  symbol?: string;
  symbolSize?: number;
  symbolWeight?: 'regular' | 'medium' | 'semibold';
  tint: string;
  accessibilityLabel: string;
  onSelect: (id: string) => void;
  style?: StyleProp<ViewStyle>;
}

export const NativeMenuButton = memo(function NativeMenuButton({
  items,
  title = '',
  symbol = 'ellipsis',
  symbolSize = 20,
  symbolWeight = 'semibold',
  tint,
  accessibilityLabel,
  onSelect,
  style,
}: NativeMenuButtonProps) {
  if (!Native) return null;
  return (
    <Native
      items={items}
      menuTitle={title}
      symbol={symbol}
      symbolSize={symbolSize}
      symbolWeight={symbolWeight}
      tint={processColor(tint)}
      buttonLabel={accessibilityLabel}
      onSelect={(event) => onSelect(event.nativeEvent.id)}
      style={[{ width: heights.touch, height: heights.touch }, style]}
    />
  );
});
