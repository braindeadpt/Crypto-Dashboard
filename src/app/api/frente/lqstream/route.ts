import { NextRequest } from "next/server";
import { isFrenteCoin } from "@/lib/frente/coins";
import { LQFUN_COINS } from "@/lib/frente/lqfun";
import { LQ_MODE } from "@/lib/frente/lqMode";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Proxy SSE → WebSocket da liquidate.fun.
 * O servidor deles rejeita ligações browser cross-origin (403 no handshake),
 * embora aceite clientes server-side. A /frente precisa mesmo do stream vivo;
 * esta rota mantém o upstream fora do browser e devolve os mesmos frames por
 * Server-Sent Events same-origin. Não altera nem completa dados.
 *
 * Desligada por defeito: a Warzone usa fotografias partilhadas (/lqsnap).
 * Na Vercel uma ligação aberta gasta memória o tempo todo e, no plano
 * gratuito, ~6 h/dia esgotam a quota e a conta inteira é pausada.
 * NEXT_PUBLIC_LQ_MODE=live liga-a — só em local ou num plano pago.
 */
export async function GET(req: NextRequest) {
  if (LQ_MODE !== "live") {
    return Response.json({ error: "live mode is off" }, { status: 503 });
  }
  const rawCoin = req.nextUrl.searchParams.get("coin")?.toUpperCase() ?? "";
  if (!isFrenteCoin(rawCoin) || !LQFUN_COINS.includes(rawCoin)) {
    return Response.json({ error: "unsupported coin" }, { status: 400 });
  }

  const encoder = new TextEncoder();
  let upstream: WebSocket | null = null;
  let reconnect: ReturnType<typeof setTimeout> | null = null;
  let ping: ReturnType<typeof setInterval> | null = null;
  let closed = false;
  let backoff = 800;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (payload: unknown) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
        } catch {
          closed = true;
        }
      };
      const comment = (text: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(`: ${text}\n\n`));
        } catch {
          closed = true;
        }
      };

      const closeUpstream = () => {
        if (!upstream) return;
        const ws = upstream;
        upstream = null;
        ws.onopen = null;
        ws.onmessage = null;
        ws.onerror = null;
        ws.onclose = null;
        try {
          ws.close();
        } catch {
          /* ignore */
        }
      };

      const connect = () => {
        if (closed) return;
        closeUpstream();
        const ws = new WebSocket(`wss://liquidate.fun/ws?c=${rawCoin.toLowerCase()}&intel=1&b=1`);
        upstream = ws;

        ws.onopen = () => {
          backoff = 800;
          send({ t: "proxy", state: "open", at: Date.now() });
          try {
            ws.send(JSON.stringify({ t: "hello", ref: "clareza", path: "frente" }));
          } catch {
            /* telemetria opcional deles */
          }
        };
        ws.onmessage = (event) => {
          try {
            send({ t: "frame", data: JSON.parse(String(event.data)) });
          } catch {
            /* frame malformada — ignorar */
          }
        };
        ws.onerror = () => {
          send({ t: "proxy", state: "error", at: Date.now() });
        };
        ws.onclose = () => {
          if (closed) return;
          upstream = null;
          send({ t: "proxy", state: "closed", at: Date.now() });
          const wait = backoff;
          backoff = Math.min(10_000, backoff * 2);
          reconnect = setTimeout(connect, wait);
        };
      };

      connect();
      ping = setInterval(() => comment("ping"), 20_000);

      req.signal.addEventListener("abort", () => {
        closed = true;
        if (reconnect) clearTimeout(reconnect);
        if (ping) clearInterval(ping);
        closeUpstream();
        try {
          controller.close();
        } catch {
          /* já fechado */
        }
      });
    },
    cancel() {
      closed = true;
      if (reconnect) clearTimeout(reconnect);
      if (ping) clearInterval(ping);
      if (upstream) {
        try {
          upstream.close();
        } catch {
          /* ignore */
        }
      }
    },
  });

  return new Response(stream, {
    headers: {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-store, no-transform",
      connection: "keep-alive",
      "x-accel-buffering": "no",
    },
  });
}
