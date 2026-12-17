/**
 * Fotografia do quadro da liquidate.fun (só servidor).
 *
 * A primeira mensagem do stream ("snap") já traz o quadro inteiro; a segunda
 * ("intel") traz o fluxo por bolsa e a pressão. Ligamos, guardamos as duas e
 * desligamos. Uma ligação aberta por visitante custaria memória na Vercel o
 * tempo todo; isto custa poucos segundos por cada 30, para todos juntos.
 */

export type LqSnapshot = {
  /** Quando a fotografia foi tirada (relógio do servidor). */
  at: number;
  msgs: Record<string, unknown>[];
};

/** O "intel" completo traz históricos e profundidade que a Warzone não consome. */
const INTEL_KEYS = ["t", "c", "coin", "vflow", "pressure"] as const;

function slimIntel(m: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const k of INTEL_KEYS) if (m[k] !== undefined) out[k] = m[k];
  return out;
}

/** Só o que a Warzone usa: o resto do "snap" é peso a viajar para nada. */
const SNAP_KEYS = [
  "t", "c", "coin", "price", "heat", "walls", "gens", "whales", "liqs",
  "cas", "events", "flow", "troops", "rest", "opt",
] as const;

/** Depois do "snap", quanto esperar pelo "intel" antes de seguir sem ele. */
const INTEL_WAIT_MS = 800;
const TIMEOUT_MS = 9_000;

export function slimSnap(m: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const k of SNAP_KEYS) if (m[k] !== undefined) out[k] = m[k];
  return out;
}

type Socket = Pick<WebSocket, "close"> & {
  onmessage: ((e: MessageEvent) => void) | null;
  onerror: ((e: Event) => void) | null;
  onclose: ((e: CloseEvent) => void) | null;
};

export function takeLqSnapshot(
  coin: string,
  open: (url: string) => Socket = (url) => new WebSocket(url),
  timing = { intelMs: INTEL_WAIT_MS, timeoutMs: TIMEOUT_MS },
): Promise<LqSnapshot> {
  return new Promise((resolve, reject) => {
    const ws = open(`wss://liquidate.fun/ws?c=${coin.toLowerCase()}&intel=1&b=1`);
    let snap: Record<string, unknown> | null = null;
    let intel: Record<string, unknown> | null = null;
    let intelTimer: ReturnType<typeof setTimeout> | undefined;
    let ended = false;

    const end = (err?: string) => {
      if (ended) return;
      ended = true;
      clearTimeout(intelTimer);
      clearTimeout(limit);
      ws.onmessage = ws.onerror = ws.onclose = null;
      try {
        ws.close();
      } catch {
        /* já fechado */
      }
      if (snap) resolve({ at: Date.now(), msgs: intel ? [snap, intel] : [snap] });
      else reject(new Error(err ?? "liquidate.fun: sem quadro"));
    };
    const limit = setTimeout(() => end("liquidate.fun: sem resposta"), timing.timeoutMs);

    ws.onmessage = (e) => {
      let parsed: unknown;
      try {
        parsed = JSON.parse(String(e.data));
      } catch {
        return;
      }
      for (const m of (Array.isArray(parsed) ? parsed : [parsed]) as Record<string, unknown>[]) {
        if (m?.t === "snap" && !snap) {
          snap = slimSnap(m);
          intelTimer = setTimeout(() => end(), timing.intelMs);
        } else if (m?.t === "intel" && !intel) {
          intel = slimIntel(m);
        }
      }
      if (snap && intel) end();
    };
    ws.onerror = () => end("liquidate.fun: erro de ligação");
    ws.onclose = () => end("liquidate.fun: fechou antes do quadro");
  });
}
