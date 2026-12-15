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

const MAX_HOURS = { defi: 48, etf: 48, history: 48, liquidity: 48, market: 48, yields: 48, sectors: 72 };

let stalled = 0;
for (const [name, max] of Object.entries(MAX_HOURS)) {
  let at = NaN;
  try {
    at = Date.parse(JSON.parse(readFileSync(path.join("data", "snapshots", `${name}.json`), "utf8")).updatedAt);
  } catch {
    /* em falta ou ilegível conta como parado */
  }
  const hours = (Date.now() - at) / 3_600_000;
  if (hours <= max) continue;
  stalled++;
  console.log(`- ${name}: ${Number.isFinite(hours) ? `sem actualizar há ${Math.round(hours)} h` : "em falta ou ilegível"} (limite ${max} h)`);
}
if (stalled) process.exit(1);
console.log("Todos os snapshots estão em dia.");
