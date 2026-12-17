import { LQ_MODE, LQ_SNAPSHOT_MS } from "@/lib/frente/lqMode";

/** Transporte do quadro da liquidate.fun no navegador. Modos: ver lqMode.ts. */

export type LqStreamHandlers = {
  onOpen: () => void;
  /** Uma mensagem já separada, com a hora (do relógio local) a que é verdadeira. */
  onMessage: (msg: unknown, at: number) => void;
  /** Falha que o próprio transporte recupera sozinho. */
  onInterrupted: () => void;
};

export type LqStream = {
  close: () => void;
  /** true: é normal passar muitos segundos sem mensagens. */
  bursty: boolean;
};

/** Mensagens de um frame bruto; vazio se vier malformado. */
export function splitFrame(raw: unknown): unknown[] {
  try {
    const parsed: unknown = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (Array.isArray(parsed)) return parsed;
    return parsed == null ? [] : [parsed];
  } catch {
    return [];
  }
}

/**
 * Idade da fotografia medida só com relógios do servidor (cabeçalhos Date e
 * Age da CDN): o relógio do visitante pode estar errado. Na dúvida, dá a mais.
 */
export function snapshotAgeMs(at: number, headers: Headers): number {
  const served = Date.parse(headers.get("date") ?? "");
  if (!Number.isFinite(served)) return 0;
  return Math.max(0, served - at) + (Number(headers.get("age")) || 0) * 1000;
}

export const retryDelay = (failures: number) =>
  Math.min(60_000, (LQ_SNAPSHOT_MS / 2) * 2 ** Math.min(2, failures - 1));

export function openLqStream(coin: string, h: LqStreamHandlers, mode = LQ_MODE): LqStream {
  return mode === "live" ? openLive(coin, h) : openSnapshots(coin, h);
}

function openSnapshots(coin: string, h: LqStreamHandlers): LqStream {
  const ctl = new AbortController();
  let lastAt = 0;
  let failures = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const tick = async () => {
    let wait = LQ_SNAPSHOT_MS;
    try {
      const res = await fetch(`/api/frente/lqsnap?coin=${coin.toLowerCase()}`, {
        signal: AbortSignal.any([ctl.signal, AbortSignal.timeout(12_000)]),
      });
      if (!res.ok) throw new Error(String(res.status));
      const snap = (await res.json()) as { at: number; msgs: unknown[] };
      if (ctl.signal.aborted) return;
      if (!Number.isFinite(snap.at) || snap.at <= 0 || !Array.isArray(snap.msgs) || !snap.msgs.length) {
        throw new Error("invalid snapshot");
      }
      failures = 0;
      if (snap.at > lastAt) {
        if (!lastAt) h.onOpen();
        lastAt = snap.at;
        const at = Date.now() - snapshotAgeMs(snap.at, res.headers);
        for (const m of snap.msgs) h.onMessage(m, at);
      }
    } catch {
      if (ctl.signal.aborted) return;
      h.onInterrupted();
      failures += 1;
      wait = retryDelay(failures);
    }
    timer = setTimeout(() => void tick(), wait);
  };
  void tick();

  return {
    bursty: true,
    close: () => {
      ctl.abort();
      clearTimeout(timer);
    },
  };
}

function openLive(coin: string, h: LqStreamHandlers): LqStream {
  let done = false;
  const es = new EventSource(`/api/frente/lqstream?coin=${coin.toLowerCase()}`);
  es.onopen = () => {
    if (!done) h.onOpen();
  };
  es.onmessage = (ev) => {
    if (done) return;
    for (const env of splitFrame(ev.data) as { t?: string; state?: string; data?: unknown }[]) {
      if (env?.t === "proxy") {
        if (env.state === "closed" || env.state === "error") h.onInterrupted();
      } else {
        for (const m of splitFrame(env?.data)) h.onMessage(m, Date.now());
      }
    }
  };
  // O EventSource volta a ligar sozinho.
  es.onerror = () => {
    if (!done) h.onInterrupted();
  };
  return {
    bursty: false,
    close: () => {
      done = true;
      es.close();
    },
  };
}
