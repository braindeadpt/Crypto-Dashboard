/** Server-only Agent Access. The free stream never uses this client. */
import { randomUUID } from "node:crypto";

const BASE = "https://mcp.liquidate.fun/v1";
const NS = "clareza:{lq}:v1:";
const envInt = (name: string, fallback: number) => {
  const v = Number(process.env[name]);
  return Number.isFinite(v) && v >= 0 ? Math.floor(v) : fallback;
};
const reserve = () => envInt("LQAPI_RESERVE", 50);
const cap = () => Math.min(500, envInt("LQAPI_SITE_DAILY_CAP", 500));
const day = () => new Date().toISOString().slice(0, 10);

export type LqTool = "recap" | "liquidations" | "cascades" | "context" | "hl_orders" | "health" | "reserves" | "transfers";
export type LqMeta = { now: string; as_of: string; alerts: unknown[]; coin?: string };
type State = { paused: boolean; lastGoodAt: string | null };
type Entry = { data: unknown; at: string; expires: number };
type Result = { entry: Entry; paused: boolean };

export class LqApiError extends Error {
  constructor(public code: "no-key" | "budget" | "rate" | "upstream", message: string) {
    super(message);
  }
}

async function redis(command: (number | string)[]): Promise<unknown> {
  const url = process.env.UPSTASH_REDIS_REST_URL?.trim() || process.env.KV_REST_API_URL?.trim();
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim() || process.env.KV_REST_API_TOKEN?.trim();
  if (!url?.startsWith("https://") || !token) throw new Error("Redis unavailable");
  const response = await fetch(url, {
    method: "POST", cache: "no-store", redirect: "error", signal: AbortSignal.timeout(3000),
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(command),
  });
  if (!response.ok) throw new Error("Redis unavailable");
  const body = await response.json();
  if (body.error || !("result" in body)) throw new Error("Redis command failed");
  return body.result;
}

// One atomic decision per cold lookup. A lost reply may consume one slot,
// but no request is ever sent without a confirmed reservation. No refunds.
const CLAIM = `
local value = redis.call('GET', KEYS[1]) or ''
if value ~= '' and redis.call('EXISTS', KEYS[2]) == 1 then return {'hit',value} end
if redis.call('EXISTS', KEYS[3]) == 1 then return {'busy',value} end
if tonumber(redis.call('GET', KEYS[4]) or '0') >= tonumber(ARGV[1])
   or redis.call('EXISTS', KEYS[5]) == 1 then return {'stop',value} end
redis.call('INCR', KEYS[4])
redis.call('EXPIREAT', KEYS[4], ARGV[2])
redis.call('SET', KEYS[3], ARGV[3], 'EX', 60)
return {'owner',value}`;

// Keep the last good payload after its freshness marker expires. An expired
// lock owner must never overwrite a later refresh.
const SAVE = `
if redis.call('GET', KEYS[3]) ~= ARGV[1] then return 0 end
redis.call('SET', KEYS[1], ARGV[2])
redis.call('SET', KEYS[2], '1', 'EX', ARGV[3])
redis.call('DEL', KEYS[3])
return 1`;

const memory = new Map<string, Entry>();
const pending = new Map<string, Promise<Result>>();

function decode(raw: unknown): Entry | undefined {
  if (!raw || typeof raw !== "string") return;
  const entry = JSON.parse(raw);
  if (entry?.data && Number.isFinite(entry.expires) && Number.isFinite(Date.parse(entry.at))) return entry;
}

function usable(tool: string, data: Record<string, unknown>) {
  switch (tool) {
    case "recap": return Array.isArray(data.coins);
    case "liquidations": return !!data.totals && typeof data.totals === "object";
    case "cascades": return Array.isArray(data.cascades);
    case "context": return Array.isArray(data.figures);
    case "hl_orders": return Array.isArray(data.maps) &&
      (data.ref_price == null || (typeof data.ref_price === "number" && Number.isFinite(data.ref_price) && data.ref_price > 0));
    case "reserves": return Number.isFinite((data.total as {balance?: number})?.balance);
    case "transfers": return Number.isFinite((data.total as {transfers?: number})?.transfers);
    default: return Object.keys(data).length > 0;
  }
}

async function load(id: string, ttl: number): Promise<Result> {
  let previous = memory.get(id);
  if (previous && previous.expires > Date.now()) return { entry: previous, paused: false };
  const key = process.env.LIQUIDATE_FUN_API_KEY?.trim();
  const today = day();
  const lock = randomUUID();
  const keys = [NS + id, NS + "fresh:" + id, NS + "lock:" + id];
  try {
    if (!key) throw new LqApiError("no-key", "Missing API key");
    const midnight = Date.parse(today + "T00:00:00Z") / 1000 + 86400;
    const claim = await redis(["EVAL", CLAIM, 5, ...keys, NS + today, NS + "stop:" + today, cap(), midnight, lock]);
    if (!Array.isArray(claim) || claim.length !== 2) throw new Error("Invalid reservation");
    const [mode, raw] = claim;
    const cached = decode(raw);
    if (cached) {
      memory.set(id, cached);
      previous = cached;
      if (mode === "hit") return { entry: cached, paused: false };
    }
    if (mode === "busy" && !previous) {
      for (const delay of [350, 900, 1800]) {
        await new Promise(resolve => setTimeout(resolve, delay));
        const ready = decode(await redis(["GET", keys[0]]));
        if (ready) {
          memory.set(id, ready);
          return { entry: ready, paused: ready.expires <= Date.now() };
        }
      }
    }
    if (mode !== "owner" || today !== day()) {
      throw new LqApiError(mode === "stop" ? "budget" : "upstream", "Refresh paused");
    }
    const response = await fetch(BASE + "/" + id, {
      headers: { Authorization: `Bearer ${key}`, Accept: "application/json" },
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(12_000),
    });
    const read = (name: string) => {
      const v = response.headers.get("x-ratelimit-" + name);
      return v !== null && Number.isFinite(+v) ? +v : null;
    };
    const remainingDay = read("remaining-day");
    const lastCallAt = new Date().toISOString();
    const meta = { remainingDay, remainingMinute: read("remaining"), limitDay: read("limit-day"),
      lastCallAt, lastStatus: response.status };
    if (remainingDay !== null && remainingDay <= reserve()) {
      await redis(["SET", NS + "stop:" + today, "1", "EX", 3600]);
    }
    await redis(["SET", NS + "meta", JSON.stringify(meta)]).catch(() => undefined);
    if (!response.ok) throw new LqApiError(response.status === 429 ? "rate" : "upstream", "Source unavailable");
    const data = await response.json();
    if (!data || typeof data !== "object" || Array.isArray(data) || data.error || !usable(id.split("?")[0], data))
      throw new Error("Invalid source payload");
    const asOf = data.meta?.as_of ?? data.snapshot ?? data.at;
    const at = typeof asOf === "string" && Number.isFinite(Date.parse(asOf))
      ? new Date(asOf).toISOString() : lastCallAt;
    const entry = { data, at, expires: Date.now() + ttl * 1000 };
    const saved = await redis(["EVAL", SAVE, 3, ...keys, lock, JSON.stringify(entry), ttl]);
    if (saved !== 1) throw new Error("Refresh lease expired");
    memory.set(id, entry);
    return { entry, paused: false };
  } catch (err) {
    if (previous) return { entry: previous, paused: true };
    if (err instanceof LqApiError) throw err;
    throw new LqApiError("upstream", "Refresh unavailable");
  }
}

export async function lqApi<T>(
  tool: LqTool, params: Record<string, string | number>, ttlSec: number, onState?: (state: State) => void,
): Promise<T> {
  const qs = new URLSearchParams(Object.entries(params).sort(([a],[b]) => a.localeCompare(b))
    .map(([k,v]) => [k, String(v)])).toString();
  const id = tool + (qs ? "?" + qs : "");
  let job = pending.get(id);
  if (!job) {
    job = load(id, ttlSec).finally(() => pending.delete(id));
    pending.set(id, job);
  }
  try {
    const { entry, paused } = await job;
    onState?.({ paused, lastGoodAt: entry.at });
    return entry.data as T;
  } catch (err) {
    onState?.({ paused: true, lastGoodAt: null });
    throw err;
  }
}

export async function lqBudget() {
  const siteDay = day();
  const config = { configured: Boolean(process.env.LIQUIDATE_FUN_API_KEY?.trim()), siteDay,
    siteCap: cap(), reserve: reserve() };
  try {
    const result = await redis(["MGET", NS + siteDay, NS + "meta", NS + "stop:" + siteDay]);
    if (!Array.isArray(result) || result.length !== 3) throw new Error();
    const siteToday = Number(result[0] ?? 0);
    if (!Number.isSafeInteger(siteToday) || siteToday < 0) throw new Error();
    const meta = JSON.parse(result[1] ?? "{}");
    return { ...config, redis: true, siteToday, siteRemaining: Math.max(0, cap() - siteToday),
      paused: !config.configured || siteToday >= cap() || !!result[2],
      remainingDay: meta.remainingDay ?? null, remainingMinute: meta.remainingMinute ?? null,
      limitDay: meta.limitDay ?? null, lastCallAt: meta.lastCallAt ?? null, lastStatus: meta.lastStatus ?? null };
  } catch {
    return { ...config, redis: false, siteToday: null, siteRemaining: null, paused: true };
  }
}
