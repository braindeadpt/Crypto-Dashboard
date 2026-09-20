"use client";

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import type { ReadingSet } from "@/lib/reading";
import { useExpertise } from "@/components/expertise/ExpertiseProvider";
import {
  conduct,
  MOTION_REST,
  type MotionState,
} from "@/lib/motion/conductor";

const MotionCtx = createContext<MotionState>(MOTION_REST);

/**
 * O Maestro em React: um provider por página, derivado das leituras reais.
 *
 * - prefers-reduced-motion vence sempre (MOTION_REST).
 * - Página oculta → repouso (pausa honesta, não "ao vivo" falso).
 * - Confiança fraca nas leituras → repouso (ver conduct()).
 *
 * Componentes subscrevem com useMotion() e NUNCA inventam durações próprias.
 */
export function MotionProvider({
  readings,
  realizedVolPct = null,
  children,
}: {
  readings: ReadingSet | null;
  realizedVolPct?: number | null;
  children: ReactNode;
}) {
  const [reduced, setReduced] = useState(false);
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onMq = () => setReduced(mq.matches);
    onMq();
    mq.addEventListener("change", onMq);
    return () => mq.removeEventListener("change", onMq);
  }, []);

  useEffect(() => {
    const onVis = () => setHidden(document.hidden);
    onVis();
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  // O Dial governa também o movimento (V4 §5): Essencial é generoso — é o
  // wow; Operador equilibrado; Analista mínimo — quem lê números ao segundo
  // quer o ecrã estável. Repouso (reduced/hidden/confiança) vence sempre.
  const { level } = useExpertise();

  const state = useMemo(() => {
    const s = conduct(readings, {
      reduced: reduced || hidden,
      realizedVolPct,
    });
    if (s.subdued) return s;
    const agitScale = level === "citizen" ? 1 : level === "analyst" ? 0.35 : 0.8;
    const cadScale = level === "analyst" ? 1.3 : level === "citizen" ? 1 : 1.1;
    return {
      ...s,
      agitation: s.agitation * agitScale,
      cadence: s.cadence * cadScale,
    };
  }, [readings, realizedVolPct, reduced, hidden, level]);

  // V5 §2.1 — a cadência do Maestro conduz também a respiração tipográfica:
  // --cadence (s, base 6 × multiplicador) e --breathe-amp (±wght) propagam-se
  // por herança para .breathe / .glyph-live. display:contents não quebra grids.
  const motionVars = {
    display: "contents",
    "--cadence": `${(6 * state.cadence).toFixed(2)}s`,
    "--breathe-amp": Math.round(40 * state.agitation),
  } as CSSProperties;

  return (
    <MotionCtx.Provider value={state}>
      <div style={motionVars}>{children}</div>
    </MotionCtx.Provider>
  );
}

/** Estado de movimento global. Fora de um provider devolve repouso. */
export function useMotion(): MotionState {
  return useContext(MotionCtx);
}
