/**
 * liquidate.fun — API paga ("Agent Access"), só no servidor.
 *
 * Diferente do stream gratuito que alimenta o quadro ao vivo (lqfun.ts): aqui
 * é pedido/resposta (`mcp.liquidate.fun/v1/<ferramenta>`), com a chave
 * pessoal do dono em `LIQUIDATE_FUN_API_KEY`. A chave nunca sai do servidor
 * nem aparece em logs; o navegador só fala com as nossas rotas /api/lq/*.
 *
 * Orçamento: o plano de 30 dias dá 2000 pedidos/dia e 120/min. Cada resposta
 * passa pelo cachedFetch (memória + cache partilhada do Next), por isso o
 * número de visitantes não multiplica pedidos — conta o número de conjuntos
 * de dados × a frequência de cada um. O que resta do dia vem nos cabeçalhos
 * de cada resposta (x-ratelimit-remaining-day); abaixo da reserva deixamos
 * de pedir e a página diz "indisponível" em vez de inventar.
 *
 * Termos: o operador aceita o uso desde que não se venda um serviço igual
 * ao dele (conversa com o dono, Dez 2026). Não construir um clone do quadro.
 */

import { cachedFetch } from "@/lib/cache";

const BASE = "https://mcp.liquidate.fun/v1";
/** Pedidos do dia que nunca gastamos automaticamente: ficam para testes à mão. */
const RESERVE = 150;

/** Só estas ferramentas podem ser pedidas — nada de proxy genérico que gaste o orçamento. */
export type LqTool = "recap" | "liquidations" | "cascades" | "context" | "hl_orders" | "health";

export type LqMeta = { now: string; as_of: string; alerts: unknown[]; coin?: string };

export class LqApiError extends Error {
  constructor(
    public code: "no-key" | "budget" | "rate" | "upstream",
    message: string,
  ) {
    super(message);
  }
}

type Budget = {
  limitDay: number | null;
  remainingDay: number | null;
  /** Pedidos feitos por esta instância do servidor desde que arrancou. */
  calls: number;
  lastCallAt: string | null;
  lastError: string | null;
};

const budget: Budget = { limitDay: null, remainingDay: null, calls: 0, lastCallAt: null, lastError: null };

/** Estado do orçamento (para a rota de estado) — nunca inclui a chave. */
export function lqBudget(): Budget & { configured: boolean; reserve: number } {
  return { ...budget, configured: Boolean(process.env.LIQUIDATE_FUN_API_KEY?.trim()), reserve: RESERVE };
}

async function raw<T>(tool: LqTool, qs: string): Promise<T> {
  const key = process.env.LIQUIDATE_FUN_API_KEY?.trim();
  if (!key) throw new LqApiError("no-key", "LIQUIDATE_FUN_API_KEY em falta");
  if (budget.remainingDay != null && budget.remainingDay <= RESERVE) {
    throw new LqApiError("budget", `orçamento diário na reserva (${budget.remainingDay} restantes)`);
  }
  budget.calls += 1;
  budget.lastCallAt = new Date().toISOString();
  let res: Response;
  try {
    res = await fetch(`${BASE}/${tool}${qs ? `?${qs}` : ""}`, {
      headers: { Authorization: `Bearer ${key}`, Accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(12_000),
    });
  } catch (e) {
    budget.lastError = "rede";
    throw new LqApiError("upstream", e instanceof Error ? e.name : "network");
  }
  const lim = Number(res.headers.get("x-ratelimit-limit-day"));
  const rem = Number(res.headers.get("x-ratelimit-remaining-day"));
  if (Number.isFinite(lim) && lim > 0) budget.limitDay = lim;
  if (res.headers.has("x-ratelimit-remaining-day") && Number.isFinite(rem)) budget.remainingDay = rem;
  if (res.status === 429) {
    budget.lastError = "429";
    throw new LqApiError("rate", "limite de pedidos da liquidate.fun");
  }
  if (!res.ok) {
    budget.lastError = `HTTP ${res.status}`;
    throw new LqApiError("upstream", `liquidate.fun HTTP ${res.status}`);
  }
  budget.lastError = null;
  return (await res.json()) as T;
}

/**
 * Pede uma ferramenta com cache partilhada. `ttlSec` é o intervalo entre
 * pedidos reais para estes parâmetros — escolhido pela frequência a que a
 * própria liquidate.fun regista o dado e pelo orçamento do dia.
 */
export function lqApi<T>(tool: LqTool, params: Record<string, string | number>, ttlSec: number): Promise<T> {
  const qs = new URLSearchParams(
    Object.entries(params)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => [k, String(v)]),
  ).toString();
  return cachedFetch(`lqapi:${tool}?${qs}`, ttlSec * 1000, () => raw<T>(tool, qs));
}
