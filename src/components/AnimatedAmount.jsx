import React, { useEffect, useRef, useState } from 'react';
import { useLocalize } from '../context/DynamicTranslationContext';

/**
 * Smooth ~250ms ease-out count-up for currency amounts.
 * Preserves ৳ symbol and localized digits (০-৯ in Bangla mode).
 */
export default function AnimatedAmount({ value = 0, duration = 250 }) {
  const { fc } = useLocalize();
  const target = Number.isFinite(Number(value)) ? Number(value) : 0;
  const [display, setDisplay] = useState(target);
  const prevTargetRef = useRef(0);

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced || duration <= 0) {
      setDisplay(target);
      prevTargetRef.current = target;
      return undefined;
    }

    const from = prevTargetRef.current;
    if (from === target) {
      setDisplay(target);
      return undefined;
    }

    let rafId = 0;
    const startTime = performance.now();

    const step = (now) => {
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / duration);
      // Cubic ease-out
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(from + (target - from) * eased);

      if (progress < 1) {
        rafId = requestAnimationFrame(step);
      } else {
        setDisplay(target);
        prevTargetRef.current = target;
      }
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [target, duration]);

  return <>{fc(Math.round(display))}</>;
}
