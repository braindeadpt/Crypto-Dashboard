import { useEffect, useRef } from "react";

function pageHidden() {
  return (
    typeof document !== "undefined" &&
    (document.hidden || document.visibilityState === "hidden")
  );
}

/**
 * Sonda não sobreposta e consciente da visibilidade: não pede em separador
 * escondido; ao voltar repete de imediato uma sonda abortada ou já vencida.
 */
export function useVisiblePoll(
  load: (signal: AbortSignal) => Promise<void>,
  intervalMs: number,
  enabled = true,
  immediate = false,
  resourceKey?: string,
) {
  const loadRef = useRef(load);
  useEffect(() => {
    loadRef.current = load;
  }, [load]);

  useEffect(() => {
    if (!enabled) return;
    let disposed = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let ctl: AbortController | null = null;
    let retryOnShow = false;
    let pendingImmediate = immediate;
    let lastStart = Date.now();

    const clearTimer = () => {
      if (timer != null) clearTimeout(timer);
      timer = null;
    };

    const start = () => {
      if (disposed || ctl || pageHidden()) return;
      clearTimer();
      retryOnShow = false;
      pendingImmediate = false;
      ctl = new AbortController();
      lastStart = Date.now();
      const signal = ctl.signal;
      void Promise.resolve()
        .then(() => {
          if (!signal.aborted) return loadRef.current(signal);
        })
        .catch(() => undefined)
        .finally(() => {
          ctl = null;
          if (disposed) return;
          if (!pageHidden()) {
            if (retryOnShow) start();
            else schedule();
          }
        });
    };

    const schedule = () => {
      clearTimer();
      if (disposed || pageHidden()) return;
      const wait = Math.max(0, intervalMs - (Date.now() - lastStart));
      timer = setTimeout(start, wait);
    };

    const hide = () => {
      clearTimer();
      if (ctl) {
        retryOnShow = true;
        ctl.abort();
      }
    };

    const show = () => {
      if (disposed || ctl) return;
      const overdue = Date.now() - lastStart >= intervalMs;
      if (retryOnShow || pendingImmediate || overdue) start();
      else schedule();
    };

    const onVisibility = () => {
      if (pageHidden()) hide();
      else show();
    };

    if (immediate) start();
    else schedule();
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      disposed = true;
      clearTimer();
      ctl?.abort();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [intervalMs, enabled, immediate, resourceKey]);
}
