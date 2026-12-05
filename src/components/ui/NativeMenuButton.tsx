/**
 * NativeMenuButton — кнопка с системным меню.
 * - iOS: UIMenu (ios/FlashcardsApp/NativeMenuButton.swift, plan/new/card_editor.md, Editor 13),
 *   на iOS 26 — со стеклом и пружиной.
 * - Android: PopupMenu у кнопки (android/.../NativeMenuAnchorManager.kt,
 *   plan/new/android_native.md, Kotlin 4). Кнопку (иконку и отклик) рисует JS.
 *
 * Есть только в сборке с модулем (`isNativeMenuSupported`); иначе экраны показывают
 * своё меню (Sheet) — компонент там ничего не рисует.
 */
import React, { memo, useRef } from 'react';
import {
  Pressable,
  Platform,
  StyleSheet,
  UIManager,
  findNodeHandle,
  processColor,
  requireNativeComponent,
  type StyleProp,
  type ViewProps,
  type ViewStyle,
} from 'react-native';
import { Image as ImageIcon, MoreHorizontal } from 'lucide-react-native';
import { alpha, heights } from '@/constants';
import { useSettingsStore, useThemeColors } from '@/store';
import type { IconComponent } from './types';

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

interface AnchorProps extends ViewProps {
  items: Pick<NativeMenuItem, 'id' | 'title' | 'destructive' | 'disabled'>[];
  dark: boolean;
  destructiveColor: ReturnType<typeof processColor>;
  onMenuSelect: (event: { nativeEvent: { id: string } }) => void;
}

const AndroidAnchor =
  Platform.OS === 'android' && UIManager.hasViewManagerConfig('NativeMenuAnchor')
    ? requireNativeComponent<AnchorProps>('NativeMenuAnchor')
    : null;

export const isNativeMenuSupported = !!Native || !!AndroidAnchor;

/** SF Symbol кнопки → иконка lucide на Android */
const ANDROID_ICONS: Record<string, IconComponent> = {
  ellipsis: MoreHorizontal,
  photo: ImageIcon,
};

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

export const NativeMenuButton = memo(function NativeMenuButton(props: NativeMenuButtonProps) {
  if (AndroidAnchor) return <AndroidMenuButton {...props} />;
  if (!Native) return null;
  const {
    items,
    title = '',
    symbol = 'ellipsis',
    symbolSize = 20,
    symbolWeight = 'semibold',
    tint,
    accessibilityLabel,
    onSelect,
    style,
  } = props;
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

function AndroidMenuButton({
  items,
  symbol = 'ellipsis',
  symbolSize = 20,
  tint,
  accessibilityLabel,
  onSelect,
  style,
}: NativeMenuButtonProps) {
  const colors = useThemeColors();
  const dark = useSettingsStore((s) => s.resolvedTheme) === 'dark';
  const anchor = useRef(null);
  if (!AndroidAnchor) return null;
  const Icon = ANDROID_ICONS[symbol] ?? MoreHorizontal;
  return (
    <AndroidAnchor
      ref={anchor}
      collapsable={false}
      items={items.map(({ id, title, destructive, disabled }) => ({
        id,
        title,
        destructive,
        disabled,
      }))}
      dark={dark}
      destructiveColor={processColor(colors.errorText)}
      onMenuSelect={(event) => onSelect(event.nativeEvent.id)}
      style={[{ width: heights.touch, height: heights.touch }, style]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        android_ripple={{ color: alpha(colors.textPrimary, 10), borderless: true }}
        onPress={() => {
          const tag = findNodeHandle(anchor.current);
          if (tag != null) UIManager.dispatchViewManagerCommand(tag, 'show', []);
        }}
        style={styles.androidButton}
      >
        <Icon size={symbolSize} color={tint} />
      </Pressable>
    </AndroidAnchor>
  );
}

const styles = StyleSheet.create({
  androidButton: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
