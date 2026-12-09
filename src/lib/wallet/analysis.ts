/**
 * Análise on-chain da Carteira — funções puras (sem fetch), testáveis.
 *
 * Tudo aqui transforma linhas reais das APIs (Etherscan, mempool.space) em
 * leituras. Nada é estimado sem o dizer: quando a amostra não cobre a
 * história toda, o tipo de retorno carrega essa informação.
 */

import type {
  WalletAccountKind,
  WalletActionKind,
  WalletCounterparty,
  WalletMonth,
} from "@/lib/data/etherscan";

/* ------------------------------------------------------------------ */
/* Etiquetas conhecidas — lista curta e verificada, só Ethereum        */
/*                                                                      */
/* Verificadas a 9 Dez 2026: contratos pelo nome com que foram           */
/* verificados na Etherscan (getsourcecode, implementação nos proxies),  */
/* Seaport pela versão devolvida por information(), Lido por symbol(),   */
/* carteiras de corretoras pela etiqueta pública da Etherscan.           */
/* Ao acrescentar uma, verifica-a da mesma forma — nunca de memória.     */
/* ------------------------------------------------------------------ */

type KnownLabel = { name: string; cat: "swap" | "nft" | "names" | "defi" | "bridge" | "cex" | "token" | "approve" };

const KNOWN_ETH: Record<string, KnownLabel> = {
  "0x7a250d5630b4cf539739df2c5dacb4c659f2488d": { name: "Uniswap V2 Router", cat: "swap" },
  "0xe592427a0aece92de3edee1f18e0157c05861564": { name: "Uniswap V3 Router", cat: "swap" },
  "0x68b3465833fb72a70ecdf485e0e4c7bd8665fc45": { name: "Uniswap V3 Router 2", cat: "swap" },
  "0x3fc91a3afd70395cd496c647d5a6cc9d4b2b7fad": { name: "Uniswap Universal Router v1.2", cat: "swap" },
  "0xef1c6e67703c7bd7107eed8303fbe6ec2554bf6b": { name: "Uniswap Universal Router v1", cat: "swap" },
  "0x1111111254eeb25477b68fb85ed929f73a960582": { name: "1inch Router v5", cat: "swap" },
  "0x111111125421ca6dc452d289314280a0f8842a65": { name: "1inch Router v6", cat: "swap" },
  "0xdef1c0ded9bec7f1a1670819833240f027b25eff": { name: "0x Exchange Proxy", cat: "swap" },
  "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2": { name: "WETH", cat: "token" },
  "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48": { name: "USDC", cat: "token" },
  "0xdac17f958d2ee523a2206206994597c13d831ec7": { name: "USDT", cat: "token" },
  "0x6b175474e89094c44da98b954eedeac495271d0f": { name: "DAI", cat: "token" },
  "0x00000000006c3852cbef3e08e8df289169ede581": { name: "OpenSea Seaport 1.1", cat: "nft" },
  "0x00000000000000adc04c56bf30ac9d3c0aaf14dc": { name: "OpenSea Seaport 1.5", cat: "nft" },
  "0x0000000000000068f116a894984e2db1123eb395": { name: "OpenSea Seaport 1.6", cat: "nft" },
  "0x1e0049783f008a0085193e00003d00cd54003c71": { name: "OpenSea Conduit", cat: "nft" },
  "0x57f1887a8bf19b14fc0df6fd9b2acc9af147ea85": { name: "ENS Base Registrar", cat: "names" },
  "0x253553366da8546fc250f225fe3d25d0c782303b": { name: "ENS Registrar Controller", cat: "names" },
  "0x231b0ee14048e9dccd1d247744d114a4eb5e8e63": { name: "ENS Public Resolver", cat: "names" },
  "0x4976fb03c32e5b8cfe2b6ccb31c09ba78ebaba41": { name: "ENS Public Resolver 2", cat: "names" },
  "0x87870bca3f3fd6335c3f4ce8392d69350b4fa4e2": { name: "Aave V3 Pool", cat: "defi" },
  "0x7d2768de32b0b80b7a3454c06bdac94a69ddc7a9": { name: "Aave V2 Pool", cat: "defi" },
  "0xae7ab96520de3a18e5e111b5eaab095312d7fe84": { name: "Lido stETH", cat: "defi" },
  "0x99c9fc46f92e8a1c0dec1b1747d010903e884be1": { name: "Optimism Gateway", cat: "bridge" },
  "0x49048044d57e1c92a77f79988d21fa8faf74e97e": { name: "Base Portal", cat: "bridge" },
  "0x3ee18b2214aff97000d974cf647e7c347e8fa585": { name: "Wormhole Token Bridge", cat: "bridge" },
  "0x28c6c06298d514db089934071355e5743bf21d60": { name: "Binance 14", cat: "cex" },
  "0x21a31ee1afc51d94c2efccaa2092ad1028285549": { name: "Binance 15", cat: "cex" },
  "0xdfd5293d8e347dfe59e90efd55b2956a1343963d": { name: "Binance 16", cat: "cex" },
  "0x71660c4005ba85c37ccec55d0c4493e66fe775d3": { name: "Coinbase 1", cat: "cex" },
  "0x503828976d22510aad0201ac7ec88293211d23da": { name: "Coinbase 12", cat: "cex" },
  "0xa9d1e08c7793af67e9d92fe308d5697fb81d3e43": { name: "Coinbase 10", cat: "cex" },
  "0x2910543af39aba0cd09dbb2d50200b3e800a63d2": { name: "Kraken 1", cat: "cex" },
};

/** Permit2 tem o mesmo endereço em todas as redes EVM. */
const KNOWN_ALL: Record<string, KnownLabel> = {
  "0x000000000022d473030f116ddee9f6b43ac78ba3": { name: "Uniswap Permit2", cat: "approve" },
};

export function knownLabel(address: string, chainId: number | "btc"): KnownLabel | null {
  const a = address.toLowerCase();
  return KNOWN_ALL[a] ?? (chainId === 1 ? (KNOWN_ETH[a] ?? null) : null);
}

/* ------------------------------------------------------------------ */
/* Tipo de conta                                                        */
/* ------------------------------------------------------------------ */

/** EVM: `eth_getCode` → conta normal, conta com delegação 7702 ou contrato. */
export function evmAccountKind(code: string | null | undefined): WalletAccountKind {
  const c = (code ?? "0x").toLowerCase();
  if (c === "0x" || c === "" || c === "0x0") return "eoa";
  // EIP-7702: designador de delegação = 0xef0100 ‖ endereço (23 bytes)
  if (c.startsWith("0xef0100") && c.length === 48) return "eoa7702";
  return "contract";
}

/** Endereço delegado numa conta EIP-7702 (ou null). */
export function delegateOf(code: string | null | undefined): string | null {
  const c = (code ?? "").toLowerCase();
  return c.startsWith("0xef0100") && c.length === 48 ? `0x${c.slice(8)}` : null;
}

export function btcAccountKind(address: string): WalletAccountKind {
  const a = address.toLowerCase();
  if (a.startsWith("bc1p") || a.startsWith("tb1p")) return "btc-p2tr";
  if (a.startsWith("bc1q") || a.startsWith("tb1q")) {
    // P2WPKH = 42 caracteres; P2WSH (multisig/scripts) = 62
    return a.length > 50 ? "btc-p2wsh" : "btc-p2wpkh";
  }
  if (a.startsWith("3")) return "btc-p2sh";
  return "btc-p2pkh";
}

/* ------------------------------------------------------------------ */
/* O que a carteira faz — classificação por função chamada             */
/* ------------------------------------------------------------------ */

export function functionBase(functionName: string | undefined): string {
  return (functionName ?? "").split("(")[0].trim();
}

/**
 * Classifica uma transacção enviada pela carteira. Usa o nome da função
 * que o Etherscan descodifica e, quando ajuda, a etiqueta do destino.
 */
export function classifyAction(
  row: { functionName?: string; input?: string; to?: string; value?: string },
  chainId: number,
): WalletActionKind {
  const input = (row.input ?? "").toLowerCase();
  const to = (row.to ?? "").toLowerCase();
  if (!to) return "deploy";
  if (input === "0x" || input === "") return "send";
  const fn = functionBase(row.functionName).toLowerCase();
  const label = knownLabel(to, chainId);

  if (/approve|setapprovalforall|permit|increaseallowance/.test(fn)) return "approve";
  if (/bridge|deposittransaction|outboundtransfer|sendtol2|sendtol1|createretryableticket|bridgeeth/.test(fn) || label?.cat === "bridge") return "bridge";
  if (/swap|exactinput|exactoutput|unoswap|sellto|fillorder|fillrfq|trade/.test(fn)) return "swap";
  if ((fn === "execute" || fn === "multicall") && label?.cat === "swap") return "swap";
  if (/settext|setcontenthash|setaddr|setname|setresolver|^register|^renew|^commit/.test(fn) || label?.cat === "names") return "names";
  if (/fulfill|matchorders|safetransferfrom|^mint|safemint|purchase|buynft/.test(fn) || label?.cat === "nft") return "nft";
  if (/^transfer$|^transferfrom$/.test(fn)) return "token";
  if (/deposit|withdraw|supply|borrow|repay|stake|unstake|claim|redeem|harvest|^lock|^submit|wrap/.test(fn) || label?.cat === "defi") return "defi";
  if (/exectransaction|execute|handleops|multicall/.test(fn)) return "smart";
  return "other";
}

/* ------------------------------------------------------------------ */
/* Tempo: meses e mapa dia × hora (hora de Lisboa)                      */
/* ------------------------------------------------------------------ */

const lisbonParts = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Lisbon",
  weekday: "short",
  hour: "2-digit",
  hourCycle: "h23",
});
const DOW: Record<string, number> = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 };

/** [diaDaSemana 0=seg … 6=dom, hora 0–23] em hora de Lisboa. */
export function lisbonDowHour(unixSec: number): [number, number] {
  const parts = lisbonParts.formatToParts(new Date(unixSec * 1000));
  const wd = parts.find((p) => p.type === "weekday")?.value ?? "Mon";
  const h = Number(parts.find((p) => p.type === "hour")?.value ?? 0);
  return [DOW[wd] ?? 0, h % 24];
}

export function buildWeekHour(times: number[]): number[][] {
  const grid = Array.from({ length: 7 }, () => new Array<number>(24).fill(0));
  for (const t of times) {
    const [d, h] = lisbonDowHour(t);
    grid[d][h] += 1;
  }
  return grid;
}

export type FlowEvent = { t: number; dir: "in" | "out" | "self"; native: number };

/** Meses contínuos (sem buracos) do mais antigo ao mais recente da amostra, no máximo `max`. */
export function buildMonths(events: FlowEvent[], max = 24): WalletMonth[] {
  if (!events.length) return [];
  const key = (t: number) => new Date(t * 1000).toISOString().slice(0, 7);
  const map = new Map<string, WalletMonth>();
  for (const e of events) {
    const k = key(e.t);
    const m = map.get(k) ?? { month: k, txIn: 0, txOut: 0, volIn: 0, volOut: 0 };
    if (e.dir === "in") {
      m.txIn += 1;
      m.volIn += e.native;
    } else if (e.dir === "out") {
      m.txOut += 1;
      m.volOut += e.native;
    }
    map.set(k, m);
  }
  const keys = [...map.keys()].sort();
  const out: WalletMonth[] = [];
  let [y, mo] = keys[0].split("-").map(Number);
  const [ly, lm] = keys[keys.length - 1].split("-").map(Number);
  while (y < ly || (y === ly && mo <= lm)) {
    const k = `${y}-${String(mo).padStart(2, "0")}`;
    out.push(map.get(k) ?? { month: k, txIn: 0, txOut: 0, volIn: 0, volOut: 0 });
    mo += 1;
    if (mo > 12) {
      mo = 1;
      y += 1;
    }
  }
  return out.slice(-max);
}

/* ------------------------------------------------------------------ */
/* Contrapartes                                                          */
/* ------------------------------------------------------------------ */

export type CounterEvent = { other: string; dir: "in" | "out" | "self"; native: number; t: number };

export function topCounterparties(
  events: CounterEvent[],
  chainId: number | "btc",
  urlFor: (a: string) => string,
  limit = 8,
): WalletCounterparty[] {
  const map = new Map<string, WalletCounterparty>();
  for (const e of events) {
    if (!e.other || e.dir === "self") continue;
    const k = e.other.toLowerCase();
    const cur =
      map.get(k) ??
      ({
        address: e.other,
        label: knownLabel(k, chainId)?.name ?? null,
        n: 0,
        nIn: 0,
        nOut: 0,
        native: 0,
        last: new Date(e.t * 1000).toISOString(),
        url: urlFor(e.other),
      } satisfies WalletCounterparty);
    cur.n += 1;
    if (e.dir === "in") cur.nIn += 1;
    else cur.nOut += 1;
    cur.native += e.native;
    const iso = new Date(e.t * 1000).toISOString();
    if (iso > cur.last) cur.last = iso;
    map.set(k, cur);
  }
  return [...map.values()].sort((a, b) => b.n - a.n || b.native - a.native).slice(0, limit);
}

/* ------------------------------------------------------------------ */
/* Tokens: spam e montantes uint256                                     */
/* ------------------------------------------------------------------ */

/** Nome com link, domínio ou promessa de prémio — o padrão dos airdrops de phishing. */
export function isSuspectToken(name: string, symbol: string): boolean {
  const s = `${name} ${symbol}`;
  return /https?:|www\.|t\.me|\.(com|io|org|net|xyz|app|site|top|vip|club|live|fi)\b|claim|visit|reward|airdrop|voucher|bonus|gift/i.test(s);
}

const UNLIMITED_FLOOR = BigInt(2) ** BigInt(200);

/** Lê um uint256 em hex. `unlimited` = valor astronómico (o "max" que as dApps pedem). */
export function parseUint256(hex: string, decimals: number): { value: number; unlimited: boolean; zero: boolean } {
  const h = (hex ?? "").replace(/^0x/, "") || "0";
  let big: bigint;
  try {
    big = BigInt(`0x${h}`);
  } catch {
    return { value: 0, unlimited: false, zero: true };
  }
  if (big === BigInt(0)) return { value: 0, unlimited: false, zero: true };
  if (big >= UNLIMITED_FLOOR) return { value: Infinity, unlimited: true, zero: false };
  return { value: Number(big) / 10 ** decimals, unlimited: false, zero: false };
}

/** Descodifica o retorno ABI de `symbol()` (string dinâmica ou bytes32 antigo). */
export function decodeAbiString(hex: string): string | null {
  const h = (hex ?? "").replace(/^0x/, "");
  if (!h) return null;
  try {
    if (h.length === 64) {
      // bytes32 (ex.: MKR antigo)
      const bytes = h.match(/../g)!.map((b) => parseInt(b, 16)).filter((b) => b !== 0);
      const s = String.fromCharCode(...bytes).trim();
      return s || null;
    }
    const len = parseInt(h.slice(64, 128), 16);
    if (!Number.isFinite(len) || len <= 0 || len > 64) return null;
    const data = h.slice(128, 128 + len * 2);
    const bytes = data.match(/../g)!.map((b) => parseInt(b, 16));
    const s = new TextDecoder().decode(new Uint8Array(bytes)).trim();
    return s || null;
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------ */
/* Bitcoin: idade das UTXO                                              */
/* ------------------------------------------------------------------ */

export const DUST_SATS = 1000;

export type UtxoBucketKey = "d30" | "d90" | "y1" | "y3" | "y5" | "older";

export function utxoBuckets(
  utxos: { value: number; t: number | null }[],
  nowSec: number,
): { count: number; dust: number; buckets: { key: UtxoBucketKey; n: number; btc: number }[] } {
  const order: UtxoBucketKey[] = ["d30", "d90", "y1", "y3", "y5", "older"];
  const limits: Record<UtxoBucketKey, number> = {
    d30: 30 * 86400,
    d90: 90 * 86400,
    y1: 365 * 86400,
    y3: 3 * 365 * 86400,
    y5: 5 * 365 * 86400,
    older: Infinity,
  };
  const buckets = order.map((key) => ({ key, n: 0, btc: 0 }));
  let dust = 0;
  for (const u of utxos) {
    if (u.value < DUST_SATS) dust += 1;
    const age = u.t == null ? 0 : Math.max(0, nowSec - u.t);
    const i = order.findIndex((k) => age < limits[k]);
    buckets[i].n += 1;
    buckets[i].btc += u.value / 1e8;
  }
  return { count: utxos.length, dust, buckets };
}
