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

/**
 * A chave é partilhada com o bot de Hyperliquid do dono, 1000/1000 (os
 * 2000/dia e os 120/min são da chave). Cada lado conta os seus; o desenho do
 * site (intervalos de cada rota) fica em ≤ 792/dia no pior caso, com ~200 de
 * folga para testes à mão, por isso o tecto é só uma rede de segurança.
 * Duas travas, ambas configuráveis:
 * - LQAPI_RESERVE: piso de segurança da chave (site + bot). Fica baixo de
 *   propósito: se o bot gastar a metade dele cedo, o site não deve parar.
 * - LQAPI_SITE_DAILY_CAP: tecto de pedidos do próprio site por dia UTC
 *   (por instância do servidor), para o site nunca levar a fatia do bot.
 */
const envInt = (name: string, fallback: number) => {
  const v = Number(process.env[name]);
  return Number.isFinite(v) && v >= 0 ? Math.floor(v) : fallback;
};
const RESERVE = () => envInt("LQAPI_RESERVE", 50);
const SITE_CAP = () => envInt("LQAPI_SITE_DAILY_CAP", 1000);
/** Bloqueados na reserva, voltamos a espreitar ao fim deste tempo (o dia da fonte pode ter virado). */
const RECHECK_MS = 60 * 60_000;

/** Só estas ferramentas podem ser pedidas — nada de proxy genérico que gaste o orçamento. */
export type LqTool = "recap" | "liquidations" | "cascades" | "context" | "hl_orders" | "health" | "reserves" | "transfers";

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
  /** O que resta à chave hoje (site + bot), segundo o último cabeçalho recebido. */
  remainingDay: number | null;
  /** O que resta no minuto corrente (120/min partilhados com o bot). */
  remainingMinute: number | null;
  remainingAt: string | null;
  /** Pedidos do site neste dia UTC (por instância). */
  siteToday: number;
  siteDay: string;
  /** Pedidos feitos por esta instância do servidor desde que arrancou. */
  calls: number;
  lastCallAt: string | null;
  lastError: string | null;
};

const budget: Budget = {
  limitDay: null,
  remainingDay: null,
  remainingMinute: null,
  remainingAt: null,
  siteToday: 0,
  siteDay: "",
  calls: 0,
  lastCallAt: null,
  lastError: null,
};

const utcDay = () => new Date().toISOString().slice(0, 10);

/** Estado do orçamento (para a rota de estado) — nunca inclui a chave. */
export function lqBudget(): Budget & { configured: boolean; reserve: number; siteCap: number } {
  return {
    ...budget,
    configured: Boolean(process.env.LIQUIDATE_FUN_API_KEY?.trim()),
    reserve: RESERVE(),
    siteCap: SITE_CAP(),
  };
}

/** Pode o site gastar mais um pedido agora? Devolve o motivo quando não. */
function guard(): string | null {
  const today = utcDay();
  if (budget.siteDay !== today) {
    budget.siteDay = today;
    budget.siteToday = 0;
  }
  if (budget.siteToday >= SITE_CAP()) return `tecto diário do site (${SITE_CAP()}) atingido`;
  const fresh = budget.remainingAt != null && Date.now() - new Date(budget.remainingAt).getTime() < RECHECK_MS;
  if (budget.remainingDay != null && budget.remainingDay <= RESERVE() && fresh) {
    return `orçamento da chave na reserva (${budget.remainingDay} restantes, reserva ${RESERVE()})`;
  }
  return null;
}

async function raw<T>(tool: LqTool, qs: string): Promise<T> {
  const key = process.env.LIQUIDATE_FUN_API_KEY?.trim();
  if (!key) throw new LqApiError("no-key", "LIQUIDATE_FUN_API_KEY em falta");
  const blocked = guard();
  if (blocked) throw new LqApiError("budget", blocked);
  budget.calls += 1;
  budget.siteToday += 1;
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
  // a liquidate.fun manda o que resta no minuto em "x-ratelimit-remaining" (sem sufixo)
  const remMin = Number(res.headers.get("x-ratelimit-remaining"));
  if (Number.isFinite(lim) && lim > 0) budget.limitDay = lim;
  if (res.headers.has("x-ratelimit-remaining-day") && Number.isFinite(rem)) {
    budget.remainingDay = rem;
    budget.remainingAt = new Date().toISOString();
  }
  if (res.headers.has("x-ratelimit-remaining") && Number.isFinite(remMin)) {
    budget.remainingMinute = remMin;
  }
  if (res.status === 429) {
    budget.lastError = "429";
    throw new LqApiError("rate", "limite de pedidos da liquidate.fun (HTTP 429)");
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
