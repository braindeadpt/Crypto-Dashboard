/**
 * Etherscan wallet view — shared types/constants for the Carteira lane
 * (VISION §10, Fase 1). Client-safe: no fetch, no node imports.
 * Server-side fetching lives in `etherscan-server.ts`.
 */

export const WALLET_CHAINS = [
  { chainId: 1, name: "Ethereum", native: "ETH", explorer: "https://etherscan.io", cgPlatform: "ethereum", cgNativeId: "ethereum" },
  { chainId: 8453, name: "Base", native: "ETH", explorer: "https://basescan.org", cgPlatform: "base", cgNativeId: "ethereum" },
  { chainId: 42161, name: "Arbitrum", native: "ETH", explorer: "https://arbiscan.io", cgPlatform: "arbitrum-one", cgNativeId: "ethereum" },
] as const;

export type EvmChainId = (typeof WALLET_CHAINS)[number]["chainId"];
export type WalletChainId = EvmChainId | "btc";

export function isWalletChainId(v: unknown): v is WalletChainId {
  return v === "btc" || WALLET_CHAINS.some((c) => c.chainId === v);
}

export const ADDRESS_RE = /^0x[a-fA-F0-9]{40}$/;

export interface WalletTokenBalance {
  contract: string;
  symbol: string;
  name: string;
  /** Estimated from the last token-transfer scan — not PRO data. */
  balanceEst: number;
  txCount: number;
  /** CoinGecko USD price by contract — null when unknown (never zero). */
  usdPrice: number | null;
  usdValue: number | null;
  /** true = saldo lido no contrato (tokenbalance); false = estimado das transferências. */
  balanceExact?: boolean;
  /** Nome/símbolo com link ou promessa de prémio, sem preço — padrão típico de spam. */
  suspect?: boolean;
}

export interface WalletActivityItem {
  hash: string;
  time: string;
  kind: "native" | "token";
  direction: "in" | "out" | "self";
  amount: number;
  symbol: string;
  counterparty: string;
  failed: boolean;
  /** Unconfirmed on-chain (BTC mempool). */
  pending?: boolean;
  /** Explorer URL for verification — the "receipt". */
  url: string;
}

export interface WalletView {
  address: string;
  chainId: WalletChainId;
  chainName: string;
  nativeSymbol: string;
  nativeBalance: number;
  /** USD value of the native balance — null when the price feed is down. */
  nativeUsd: number | null;
  /** Sum of priced positions (native + tokens with known USD price). */
  estValueUsd: number | null;
  tokens: WalletTokenBalance[];
  activity: WalletActivityItem[];
  tokenScan: { rows: number; capped: boolean };
  updatedAt: string;
  /** Análise aprofundada (pedido com depth=full). Ausente na consulta rápida. */
  analysis?: WalletAnalysis;
}

/* ------------------------------------------------------------------ */
/* Análise on-chain — tudo derivado de dados reais; o que falta é null */
/* ------------------------------------------------------------------ */

export type WalletAccountKind =
  | "eoa" // conta normal controlada por uma chave privada
  | "eoa7702" // conta normal com código delegado (EIP-7702)
  | "contract" // contrato (multisig, smart wallet, protocolo)
  | "btc-p2pkh"
  | "btc-p2sh"
  | "btc-p2wpkh"
  | "btc-p2wsh"
  | "btc-p2tr";

export type WalletActionKind =
  | "send" // envio simples da moeda nativa
  | "token" // transferência de token
  | "swap"
  | "approve"
  | "defi" // depósito, levantamento, empréstimo, staking, claim
  | "nft"
  | "bridge"
  | "names" // ENS / nomes
  | "smart" // execução via smart account / multisig
  | "deploy"
  | "other";

export interface WalletMonth {
  /** "2026-11" */
  month: string;
  txIn: number;
  txOut: number;
  /** Volume da moeda nativa (ETH/BTC) — tokens ficam de fora para não somar laranjas com maçãs. */
  volIn: number;
  volOut: number;
}

export interface WalletCounterparty {
  address: string;
  label: string | null;
  n: number;
  nIn: number;
  nOut: number;
  /** Moeda nativa trocada com esta contraparte na amostra. */
  native: number;
  last: string;
  url: string;
}

export interface WalletApproval {
  token: string;
  tokenSymbol: string;
  spender: string;
  spenderLabel: string | null;
  /** Valor ainda autorizado hoje (lido no contrato). null = não foi possível ler. */
  allowance: number | null;
  unlimited: boolean;
  setAt: string;
  hash: string;
  url: string;
}

export interface WalletMove {
  hash: string;
  time: string;
  direction: "in" | "out" | "self";
  amount: number;
  symbol: string;
  usd: number | null;
  counterparty: string;
  url: string;
}

export interface WalletAnalysis {
  kind: WalletAccountKind;
  /** Amostra lida: nº de transacções, intervalo e se cobre a história toda. */
  sample: {
    txs: number;
    transfers: number;
    from: string | null;
    to: string | null;
    complete: boolean;
    /** Desde quando a amostra cobre TUDO (antes disso só parte das listas chegou). null = completa. */
    coverFrom: string | null;
  };
  firstSeen: string | null;
  /** true quando a data vem da primeira transacção de sempre, não só da amostra. */
  firstSeenExact: boolean;
  lastSeen: string | null;
  /** Movimentos (transacções únicas) nos últimos 30 dias, dentro da amostra. */
  recent30: number;
  /** Total de sempre: EVM = transacções enviadas (nonce); BTC = transacções em que participou. */
  totalTx: number | null;
  /** Totais de sempre na moeda nativa (exactos no Bitcoin; null no EVM, onde só há amostra). */
  lifetime: { received: number; sent: number } | null;
  months: WalletMonth[];
  /** 7 linhas (seg→dom) × 24 horas, hora de Lisboa. */
  weekHour: number[][];
  actions: { kind: WalletActionKind; n: number; examples: string[] }[];
  counterparties: WalletCounterparty[];
  fees: { native: number; usd: number | null; txs: number; failed: number } | null;
  largest: WalletMove[];
  /** EVM: autorizações de gasto ainda activas. null = não lido (rede ou limite). */
  approvals: {
    items: WalletApproval[];
    /** Quantas foram confirmadas no contrato. */
    checked: number;
    /** Quantas autorizações não-nulas aparecem no histórico de eventos. */
    total: number;
    /** O histórico de eventos tem mais de 2000 entradas — lemos só as primeiras. */
    capped: boolean;
  } | null;
  /** BTC: UTXOs (as "moedas" que compõem o saldo) por idade. null = demasiadas para ler. */
  utxo: {
    count: number;
    dust: number;
    buckets: { key: "d30" | "d90" | "y1" | "y3" | "y5" | "older"; n: number; btc: number }[];
  } | null;
  /** BTC: o mesmo endereço recebeu mais de uma vez (privacidade). */
  reused: boolean | null;
  /** Preço usado para converter valores nativos em USD (o de agora). */
  nativeUsdPrice: number | null;
}
