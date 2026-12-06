/**
 * NewYearSnow — редкие снежинки, медленно падающие внутри родителя (src/utils/newYear.ts).
 * Слой поверх фона, касания не ловит. Родителю нужен overflow: 'hidden'.
 * При «Уменьшить движение» снежинки стоят на месте — украшение остаётся, движения нет.
 */
import React, { memo, useEffect, useState } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import ReAnimated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

type Flake = {
  x: number;
  size: number;
  duration: number;
  delay: number;
  drift: number;
  y0: number;
};

/** Одинаковая раскладка при каждом показе — без мельтешения при перерисовке */
function makeFlakes(count: number): Flake[] {
  let seed = 11;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  return Array.from({ length: count }, () => ({
    x: rnd(),
    size: 3 + rnd() * 4,
    duration: 6000 + rnd() * 6000,
    delay: rnd() * 6000,
    drift: rnd() * 24 - 12,
    y0: rnd(),
  }));
}

const SnowFlake = memo(function SnowFlake({
  flake,
  width,
  height,
  color,
  still,
}: {
  flake: Flake;
  width: number;
  height: number;
  color: string;
  still: boolean;
}) {
  const progress = useSharedValue(still ? flake.y0 : 0);

  useEffect(() => {
    if (still) return;
    progress.value = withDelay(
      flake.delay,
      withRepeat(withTiming(1, { duration: flake.duration, easing: Easing.linear }), -1, false)
    );
    return () => cancelAnimation(progress);
  }, [still, flake, progress]);

  const style = useAnimatedStyle(() => ({
    transform: [
      { translateY: -flake.size + progress.value * (height + flake.size * 2) },
      { translateX: progress.value * flake.drift },
    ],
  }));

  return (
    <ReAnimated.View
      style={[
        styles.flake,
        {
          left: flake.x * width,
          width: flake.size,
          height: flake.size,
          borderRadius: flake.size / 2,
          backgroundColor: color,
        },
        style,
      ]}
    />
  );
});

export const NewYearSnow = memo(function NewYearSnow({
  color,
  count = 14,
}: {
  color: string;
  count?: number;
}) {
  const still = useReducedMotion();
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [flakes] = useState(() => makeFlakes(count));

  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (width !== size.width || height !== size.height) setSize({ width, height });
  };

  return (
    <View
      pointerEvents="none"
      style={StyleSheet.absoluteFill}
      onLayout={onLayout}
      accessible={false}
      importantForAccessibility="no-hide-descendants"
    >
      {size.height > 0 &&
        flakes.map((f, i) => (
          <SnowFlake
            key={i}
            flake={f}
            width={size.width}
            height={size.height}
            color={color}
            still={still}
          />
        ))}
    </View>
  );
});

const styles = StyleSheet.create({
  flake: {
    position: 'absolute',
    top: 0,
  },
});
