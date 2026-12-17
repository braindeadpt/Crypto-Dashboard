/**
 * Diz que snapshots deixaram de ser actualizados (sai com 1 se houver algum).
 * Usado pelo robô de ingestão para abrir uma issue.
 *
 * Fora da lista, de propósito:
 * - sentiment: a Binance recusa os servidores do GitHub (451); as páginas lêem
 *   ao vivo e só usam este ficheiro como último recurso, marcado como antigo.
 * - tokenized: escrito pelo servidor, não pelo robô.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const MAX_HOURS = { defi: 48, etf: 48, history: 48, liquidity: 48, market: 48, yields: 48, sectors: 72 };
const SERIES_HOURS = { ls_btc: 72, oi_btc: 72, funding_btc: 48, price_btc_1h: 72 };

export function stalledSeries(history, now) {
  return Object.entries(SERIES_HOURS).flatMap(([id, limit]) => {
    let latest = -Infinity;
    for (const p of history?.series?.[id]?.points ?? []) {
      if (typeof p?.t !== "string" || !Number.isFinite(p.v)) continue;
      if (!(id === "price_btc_1h" ? /^\d{4}-\d\d-\d\dT\d\d$/ : /^\d{4}-\d\d-\d\d$/).test(p.t)) continue;
      const time = Date.parse(id === "price_btc_1h" ? `${p.t}:00:00Z` : p.t);
      if (Number.isFinite(time) && time <= now && new Date(time).toISOString().startsWith(p.t)) latest = Math.max(latest, time);
    }
    const hours = (now - latest) / 3_600_000;
    if (hours <= limit) return [];
    return [`- history/${id}: ${Number.isFinite(latest) ? `última observação ${new Date(latest).toISOString()} (${Math.round(hours)} h)` : "sem observações válidas"} (limite ${limit} h)`];
  });
}

function main() {
  const now = Date.now();
  let stalled = 0;
  let history;
  for (const [name, max] of Object.entries(MAX_HOURS)) {
    let at = NaN;
    try {
      const snapshot = JSON.parse(readFileSync(path.join("data", "snapshots", `${name}.json`), "utf8"));
      at = Date.parse(snapshot.updatedAt);
      if (name === "history") history = snapshot;
    } catch {
      /* em falta ou ilegível conta como parado */
    }
    const hours = (now - at) / 3_600_000;
    if (hours <= max) continue;
    stalled++;
    console.log(`- ${name}: ${Number.isFinite(hours) ? `sem actualizar há ${Math.round(hours)} h` : "em falta ou ilegível"} (limite ${max} h)`);
  }
  const alerts = stalledSeries(history, now);
  for (const alert of alerts) console.log(alert);
  if (stalled || alerts.length) process.exitCode = 1;
  else console.log("Todos os snapshots estão em dia.");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
