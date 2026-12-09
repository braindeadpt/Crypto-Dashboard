"use client";

import { useCallback, useSyncExternalStore } from "react";

/**
 * Separador ligado ao `#` do URL (ex.: /ferramentas#impostos). Partilhável,
 * sobrevive ao recarregar e permite redireccionar ligações antigas
 * directamente para um separador.
 *
 * useSyncExternalStore em vez de useState+useEffect: ler o hash num efeito e
 * chamar setState viola react-hooks/set-state-in-effect (o lint corre no CI).
 * No servidor devolve o separador por defeito.
 */
function subscribe(cb: () => void) {
  window.addEventListener("hashchange", cb);
  return () => window.removeEventListener("hashchange", cb);
}

export function useHashTab<T extends string>(
  tabs: readonly T[],
  fallback: T,
  aliases: Partial<Record<string, T>> = {},
): [T, (tab: T) => void] {
  const read = useCallback((): T => {
    const h = decodeURIComponent(window.location.hash.replace(/^#/, ""));
    if ((tabs as readonly string[]).includes(h)) return h as T;
    return aliases[h] ?? fallback;
  }, [tabs, fallback, aliases]);

  const tab = useSyncExternalStore(subscribe, read, () => fallback);

  const set = useCallback(
    (next: T) => {
      const url = `${window.location.pathname}${window.location.search}${next === fallback ? "" : `#${next}`}`;
      // replaceState não dispara hashchange: avisamos os subscritores à mão
      window.history.replaceState(window.history.state, "", url);
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    },
    [fallback],
  );

  return [tab, set];
}
