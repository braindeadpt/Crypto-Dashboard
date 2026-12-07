import { cachedFetch } from "@/lib/cache";

export type WireKind = "news" | "social";

export type WireItem = {
  id: string;
  kind: WireKind;
  title: string;
  source: string;
  handle?: string;
  url: string;
  publishedAt: string;
  tags: string[];
  breaking: boolean;
};

export type WireFeed = {
  items: WireItem[];
  meta: {
    sourcesOk: number;
    sourcesTotal: number;
    updatedAt: string;
  };
};

type RssSource = {
  name: string;
  url: string;
};

const RSS_SOURCES: readonly RssSource[] = [
  { name: "CoinDesk", url: "https://www.coindesk.com/arc/outboundfeeds/rss/" },
  { name: "Cointelegraph", url: "https://cointelegraph.com/rss" },
  { name: "Decrypt", url: "https://decrypt.co/feed" },
  { name: "The Block", url: "https://www.theblock.co/rss.xml" },
  { name: "Bitcoin Mag", url: "https://bitcoinmagazine.com/.rss/full/" },
];

const BSKY_ACCOUNTS: readonly { handle: string; label: string }[] = [
  { handle: "coindesk.com", label: "CoinDesk" },
  { handle: "decrypt.co", label: "Decrypt" },
  { handle: "theblock.co", label: "The Block" },
  { handle: "cointelegraph.com", label: "Cointelegraph" },
];

const TAG_PATTERNS: readonly { tag: string; re: RegExp }[] = [
  { tag: "BTC", re: /\b(bitcoin|btc)\b/i },
  { tag: "ETH", re: /\b(ethereum|ether|eth)\b/i },
  { tag: "HYPE", re: /\b(hyperliquid|hype)\b/i },
  { tag: "SOL", re: /\b(solana|sol)\b/i },
  { tag: "XMR", re: /\b(monero|xmr)\b/i },
  { tag: "ETF", re: /\b(etf|blackrock|ibit|fbtc|grayscale)\b/i },
  { tag: "DEFI", re: /\b(defi|aave|uniswap|stablecoin|usdt|usdc|tvl|dex)\b/i },
  { tag: "MACRO", re: /\b(fed|fomc|cpi|powell|ecb|bce|sec|mica|tariff|treasury|rates)\b/i },
];

const BREAKING_RE =
  /\b(breaking|just in|alert|liquidat|hack|exploit|surge|crash|plunge|sec approves|fed cuts|fed hikes|emergency)\b/i;

export function decodeXmlEntities(raw: string): string {
  return raw
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => {
      const n = Number(code);
      return Number.isFinite(n) ? String.fromCodePoint(n) : "";
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const n = parseInt(hex, 16);
      return Number.isFinite(n) ? String.fromCodePoint(n) : "";
    })
    .replace(/\s+/g, " ")
    .trim();
}

export function extractTags(text: string): string[] {
  const tags: string[] = [];
  for (const { tag, re } of TAG_PATTERNS) {
    if (re.test(text)) tags.push(tag);
  }
  return tags.slice(0, 4);
}

export function isBreaking(title: string, publishedMs: number, nowMs: number): boolean {
  const ageMin = (nowMs - publishedMs) / 60_000;
  if (ageMin >= 0 && ageMin <= 15) return true;
  if (ageMin <= 90 && BREAKING_RE.test(title)) return true;
  return false;
}

function extractTag(block: string, tag: string): string | null {
  const m = block.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, "i"));
  return m ? m[1] : null;
}

function extractAtomLink(block: string): string | null {
  const m = block.match(/<link[^>]+href=["']([^"']+)["'][^>]*\/?>/i);
  return m ? m[1] : null;
}

export function parseRssXml(xml: string, sourceName: string, nowMs = Date.now()): WireItem[] {
  const items: WireItem[] = [];
  const blocks = xml.match(/<(?:item|entry)(?:\s[^>]*)?>[\s\S]*?<\/(?:item|entry)>/gi) ?? [];

  for (const block of blocks.slice(0, 14)) {
    const rawTitle = extractTag(block, "title");
    const rawLink = extractTag(block, "link") ?? extractAtomLink(block);
    const rawDate =
      extractTag(block, "pubDate") ??
      extractTag(block, "published") ??
      extractTag(block, "updated") ??
      extractTag(block, "dc:date");

    if (!rawTitle || !rawLink) continue;
    const title = decodeXmlEntities(rawTitle);
    const url = decodeXmlEntities(rawLink);
    if (!title || !/^https?:\/\//i.test(url)) continue;

    const parsedMs = rawDate ? Date.parse(decodeXmlEntities(rawDate)) : NaN;
    if (!Number.isFinite(parsedMs)) continue;

    items.push({
      id: `news:${sourceName}:${url}`,
      kind: "news",
      title: title.slice(0, 220),
      source: sourceName,
      url,
      publishedAt: new Date(parsedMs).toISOString(),
      tags: extractTags(title),
      breaking: isBreaking(title, parsedMs, nowMs),
    });
  }
  return items;
}

export function deduplicateWire(items: WireItem[]): WireItem[] {
  const seenUrl = new Set<string>();
  const seenTitle = new Set<string>();
  const sorted = [...items].sort(
    (a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt),
  );
  const out: WireItem[] = [];
  for (const item of sorted) {
    const normUrl = item.url.replace(/[?#].*$/, "").toLowerCase();
    const normTitle = item.title
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "")
      .slice(0, 64);
    if (seenUrl.has(normUrl) || (normTitle.length > 18 && seenTitle.has(normTitle))) {
      continue;
    }
    seenUrl.add(normUrl);
    if (normTitle.length > 18) seenTitle.add(normTitle);
    out.push(item);
  }
  return out;
}

async function fetchRssSource(src: RssSource): Promise<WireItem[]> {
  const res = await fetch(src.url, {
    headers: {
      Accept: "application/rss+xml, application/xml, text/xml, */*",
      "User-Agent": "CLAREZA-Crypto/1.0 (+https://clareza.pt)",
    },
    signal: AbortSignal.timeout(6_000),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`RSS ${src.name} ${res.status}`);
  const xml = await res.text();
  return parseRssXml(xml, src.name);
}

async function fetchCryptoPanic(): Promise<WireItem[]> {
  const token = process.env.CRYPTOPANIC_API_KEY?.trim();
  const base = token
    ? `https://cryptopanic.com/api/v1/posts/?auth_token=${encodeURIComponent(token)}&public=true&kind=news`
    : "https://cryptopanic.com/api/free/v1/posts/?public=true";
  const res = await fetch(base, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(6_000),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`CryptoPanic ${res.status}`);
  const data = (await res.json()) as {
    results?: {
      id?: number;
      title?: string;
      url?: string;
      published_at?: string;
      source?: { title?: string };
      currencies?: { code?: string }[];
    }[];
  };
  const nowMs = Date.now();
  const out: WireItem[] = [];
  for (const row of (data.results ?? []).slice(0, 16)) {
    if (!row.title || !row.url || !row.published_at) continue;
    const ms = Date.parse(row.published_at);
    if (!Number.isFinite(ms)) continue;
    const extraTags = (row.currencies ?? [])
      .map((c) => c.code?.toUpperCase())
      .filter((c): c is string => Boolean(c));
    const tags = Array.from(new Set([...extraTags, ...extractTags(row.title)])).slice(0, 4);
    out.push({
      id: `cp:${row.id ?? row.url}`,
      kind: "news",
      title: row.title.trim().slice(0, 220),
      source: row.source?.title?.trim() || "CryptoPanic",
      url: row.url,
      publishedAt: new Date(ms).toISOString(),
      tags,
      breaking: isBreaking(row.title, ms, nowMs),
    });
  }
  return out;
}

async function fetchBskyAccount(account: { handle: string; label: string }): Promise<WireItem[]> {
  const url = `https://public.api.bsky.app/xrpc/app.bsky.feed.getAuthorFeed?actor=${encodeURIComponent(account.handle)}&limit=8&filter=posts_no_replies`;
  const res = await fetch(url, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(6_000),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Bluesky ${account.handle} ${res.status}`);
  const data = (await res.json()) as {
    feed?: {
      post?: {
        uri?: string;
        record?: { text?: string; createdAt?: string };
        author?: { handle?: string; displayName?: string };
      };
    }[];
  };
  const nowMs = Date.now();
  const out: WireItem[] = [];
  for (const entry of data.feed ?? []) {
    const post = entry.post;
    const text = post?.record?.text?.replace(/\s+/g, " ").trim();
    const createdAt = post?.record?.createdAt;
    const uri = post?.uri;
    if (!text || !createdAt || !uri) continue;
    const ms = Date.parse(createdAt);
    if (!Number.isFinite(ms)) continue;
    const rkey = uri.split("/").pop();
    const handle = post?.author?.handle ?? account.handle;
    const postUrl = rkey ? `https://bsky.app/profile/${handle}/post/${rkey}` : `https://bsky.app/profile/${handle}`;
    out.push({
      id: `bsky:${uri}`,
      kind: "social",
      title: text.slice(0, 220),
      source: account.label,
      handle: `@${handle}`,
      url: postUrl,
      publishedAt: new Date(ms).toISOString(),
      tags: extractTags(text),
      breaking: isBreaking(text, ms, nowMs),
    });
  }
  return out;
}

/**
 * Optional X (Twitter) API v2 hook — activates automatically if X_BEARER_TOKEN
 * is configured in .env. Zero cost / skipped cleanly when absent.
 */
async function fetchXRecent(): Promise<WireItem[]> {
  const bearer = process.env.X_BEARER_TOKEN?.trim();
  if (!bearer) return [];
  const query = encodeURIComponent(
    "(bitcoin OR ethereum OR solana OR hyperliquid OR monero OR liquidation) lang:en -is:retweet",
  );
  const res = await fetch(
    `https://api.x.com/2/tweets/search/recent?query=${query}&max_results=15&tweet.fields=created_at,author_id&expansions=author_id&user.fields=username,name`,
    {
      headers: { Authorization: `Bearer ${bearer}` },
      signal: AbortSignal.timeout(6_000),
      cache: "no-store",
    },
  );
  if (!res.ok) throw new Error(`X API ${res.status}`);
  const data = (await res.json()) as {
    data?: { id: string; text: string; created_at?: string; author_id?: string }[];
    includes?: { users?: { id: string; username: string; name: string }[] };
  };
  const users = new Map((data.includes?.users ?? []).map((u) => [u.id, u]));
  const nowMs = Date.now();
  const out: WireItem[] = [];
  for (const tw of data.data ?? []) {
    const ms = tw.created_at ? Date.parse(tw.created_at) : NaN;
    if (!Number.isFinite(ms)) continue;
    const user = tw.author_id ? users.get(tw.author_id) : undefined;
    const text = tw.text.replace(/\s+/g, " ").trim();
    out.push({
      id: `x:${tw.id}`,
      kind: "social",
      title: text.slice(0, 220),
      source: user?.name || "X",
      handle: user?.username ? `@${user.username}` : "@x",
      url: user?.username
        ? `https://x.com/${user.username}/status/${tw.id}`
        : `https://x.com/i/web/status/${tw.id}`,
      publishedAt: new Date(ms).toISOString(),
      tags: extractTags(text),
      breaking: isBreaking(text, ms, nowMs),
    });
  }
  return out;
}

export async function fetchWireFeed(): Promise<WireFeed> {
  return cachedFetch("wire:live:v1", 45_000, async () => {
    const tasks: Promise<WireItem[]>[] = [
      ...RSS_SOURCES.map((s) => fetchRssSource(s)),
      fetchCryptoPanic(),
      ...BSKY_ACCOUNTS.map((a) => fetchBskyAccount(a)),
    ];
    if (process.env.X_BEARER_TOKEN?.trim()) {
      tasks.push(fetchXRecent());
    }

    const settled = await Promise.allSettled(tasks);
    let sourcesOk = 0;
    const all: WireItem[] = [];
    for (const r of settled) {
      if (r.status === "fulfilled" && r.value.length > 0) {
        sourcesOk++;
        all.push(...r.value);
      }
    }

    const items = deduplicateWire(all).slice(0, 60);
    return {
      items,
      meta: {
        sourcesOk,
        sourcesTotal: tasks.length,
        updatedAt: new Date().toISOString(),
      },
    };
  });
}
