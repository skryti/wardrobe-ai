import { useEffect, useRef, useState } from 'react';
import type { BodyMetrics } from '../../lib/body';
import { lerpMetrics, metricsDistance } from '../../lib/body';

/**
 * Eases the numeric body metrics toward `target` on every animation frame, so the SVG
 * silhouette and every garment layer derived from it morph smoothly in real time
 * (a critically-damped style exponential approach — no layout thrash, only SVG attributes).
 */
export function useAnimatedMetrics(target: BodyMetrics): BodyMetrics {
  const [current, setCurrent] = useState<BodyMetrics>(target);
  const ref = useRef<BodyMetrics>(target);
  const raf = useRef(0);

  useEffect(() => {
    cancelAnimationFrame(raf.current);
    const tick = () => {
      const next = lerpMetrics(ref.current, target, 0.2);
      if (metricsDistance(next, target) < 0.05) {
        ref.current = target;
        setCurrent(target);
        return;
      }
      ref.current = next;
      setCurrent(next);
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [target]);

  return current;
}
