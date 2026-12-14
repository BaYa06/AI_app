/**
 * Portal — рисует содержимое слоем поверх всего приложения (над панелью вкладок),
 * но без системного <Modal>: это обычная View в том же окне и в том же
 * GestureHandlerRootView, что и экраны.
 *
 * Зачем: <Modal> — отдельное нативное окно (iOS — контроллер, Android — Dialog).
 * Его появление во время жеста дёргает анимацию, а если оно не убралось — прозрачное
 * окно перекрывает экран и глотает нажатия. Слой портала нажатия пропускает
 * (pointerEvents="box-none"), а его содержимое само решает, что ловить.
 *
 * Содержимое передаётся в хост в useLayoutEffect — до отрисовки кадра, поэтому
 * обновления (например, ввод в TextInput) не отстают на кадр.
 *
 * Использование: <PortalProvider> в корне (AppRoot), <Portal>…</Portal> на экране.
 * Без провайдера Portal рисует содержимое на месте.
 */
import React, {
  createContext,
  useCallback,
  useContext,
  useId,
  useLayoutEffect,
  useState,
  type ReactNode,
} from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

type SetPortalNode = (id: string, node: ReactNode | null) => void;

const PortalContext = createContext<SetPortalNode | null>(null);

export function PortalProvider({
  children,
  hostStyle,
}: {
  children: ReactNode;
  /** Положение слоя; по умолчанию — на весь родитель */
  hostStyle?: StyleProp<ViewStyle>;
}) {
  const [nodes, setNodes] = useState<Array<{ id: string; node: ReactNode }>>([]);

  const setNode = useCallback<SetPortalNode>((id, node) => {
    setNodes((prev) => {
      const index = prev.findIndex((entry) => entry.id === id);
      if (node === null) {
        return index === -1 ? prev : prev.filter((entry) => entry.id !== id);
      }
      if (index === -1) return [...prev, { id, node }];
      if (prev[index].node === node) return prev;
      const next = prev.slice();
      next[index] = { id, node };
      return next;
    });
  }, []);

  return (
    <PortalContext.Provider value={setNode}>
      {children}
      {nodes.length > 0 && (
        <View style={[StyleSheet.absoluteFill, hostStyle]} pointerEvents="box-none">
          {nodes.map(({ id, node }) => (
            <React.Fragment key={id}>{node}</React.Fragment>
          ))}
        </View>
      )}
    </PortalContext.Provider>
  );
}

export function Portal({ children }: { children: ReactNode }) {
  const setNode = useContext(PortalContext);
  const id = useId();

  // Каждый рендер — свежее содержимое в хост
  useLayoutEffect(() => {
    setNode?.(id, children);
  });

  useLayoutEffect(() => {
    return () => setNode?.(id, null);
  }, [id, setNode]);

  if (!setNode) return <>{children}</>;
  return null;
}
