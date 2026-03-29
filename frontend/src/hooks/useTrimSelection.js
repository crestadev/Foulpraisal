/**
 * useTrimSelection — manages trim start/end selection state + validation.
 */
import { useState, useCallback, useMemo } from "react";

export default function useTrimSelection({ config }) {
  const minDuration = config?.trim_min_seconds ?? 3;
  const maxDuration = config?.trim_max_seconds ?? 20;
  const defaultDuration = config?.trim_default_seconds ?? 10;

  const [trimStart, setTrimStart] = useState(null);
  const [trimEnd, setTrimEnd] = useState(null);
  const [contextDuration, setContextDuration] = useState(0);

  const duration = useMemo(() => {
    if (trimStart == null || trimEnd == null) return 0;
    return trimEnd - trimStart;
  }, [trimStart, trimEnd]);

  const isValid = useMemo(() => {
    if (trimStart == null || trimEnd == null) return false;
    if (trimStart >= trimEnd) return false;
    if (duration < minDuration || duration > maxDuration) return false;
    if (trimStart < 0) return false;
    return true;
  }, [trimStart, trimEnd, duration, minDuration, maxDuration]);

  const validationError = useMemo(() => {
    if (trimStart == null || trimEnd == null) return "Select trim range.";
    if (trimStart >= trimEnd) return "Start must be before end.";
    if (duration < minDuration) return `Min duration: ${minDuration}s (current: ${duration.toFixed(1)}s).`;
    if (duration > maxDuration) return `Max duration: ${maxDuration}s (current: ${duration.toFixed(1)}s).`;
    if (trimStart < 0) return "Start cannot be negative.";
    return null;
  }, [trimStart, trimEnd, duration, minDuration, maxDuration]);

  const setDefaults = useCallback((ctxDuration, defaultStart, defaultEnd) => {
    if (ctxDuration > 0) setContextDuration(ctxDuration);
    if (defaultStart != null && defaultEnd != null) {
      setTrimStart(defaultStart);
      setTrimEnd(defaultEnd);
    } else {
      // Fallback: last `defaultDuration` seconds of context
      const totalCtx = ctxDuration || 0;
      const end = totalCtx;
      const start = Math.max(0, end - defaultDuration);
      setTrimStart(start);
      setTrimEnd(end);
    }
  }, [defaultDuration]);

  const reset = useCallback(() => {
    setTrimStart(null);
    setTrimEnd(null);
    setContextDuration(0);
  }, []);

  return {
    trimStart,
    trimEnd,
    setTrimStart,
    setTrimEnd,
    duration,
    isValid,
    validationError,
    setDefaults,
    reset,
    minDuration,
    maxDuration,
    contextDuration,
    setContextDuration,
  };
}
