/**
 * Защита экрана теста и итога (plan/new/test_builder.md, Tests 86–88): пока active — Android
 * запрещает скриншот и запись, iOS сообщает о записи (captured — закрыть заглушкой) и о скриншоте.
 */
import { useEffect, useRef, useState } from 'react';
import { holdScreenSecure, isScreenCaptured, subscribeScreenGuard } from '@/services/screenGuard';

export function useScreenGuard(active: boolean, onScreenshot?: () => void): { captured: boolean } {
  const [captured, setCaptured] = useState(false);
  const shot = useRef(onScreenshot);
  shot.current = onScreenshot;

  useEffect(() => {
    if (!active) {
      setCaptured(false);
      return undefined;
    }
    let alive = true;
    const release = holdScreenSecure();
    isScreenCaptured().then((c) => {
      if (alive) setCaptured(c);
    });
    const off = subscribeScreenGuard({
      onCapture: (c) => setCaptured(c),
      onScreenshot: () => shot.current?.(),
    });
    return () => {
      alive = false;
      off();
      release();
    };
  }, [active]);

  return { captured };
}
