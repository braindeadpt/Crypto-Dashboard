import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  decodeXmlEntities,
  deduplicateWire,
  extractTags,
  isBreaking,
  parseRssXml,
  type WireItem,
} from "./wire";

describe("wire · RSS & Social aggregator", () => {
  it("decodes XML entities and strips HTML/CDATA", () => {
    const raw = "<![CDATA[Bitcoin &amp; <b>Ethereum</b> &#39;ETF&#39; surges &gt; $100k]]>";
    assert.equal(decodeXmlEntities(raw), "Bitcoin & Ethereum 'ETF' surges > $100k");
  });

  it("extracts coin and macro tags accurately", () => {
    const tags = extractTags("Hyperliquid HYPE and Solana SOL jump after Fed FOMC rate cut");
    assert.deepEqual(tags, ["HYPE", "SOL", "MACRO"]);
    assert.deepEqual(extractTags("Monero XMR privacy upgrade ships"), ["XMR"]);
  });

  it("parses standard RSS items and skips invalid URLs/dates", () => {
    const now = Date.parse("2026-12-05T12:00:00.000Z");
    const xml = `
      <rss><channel>
        <item>
          <title><![CDATA[Breaking: Bitcoin liquidations hit $400M]]></title>
          <link>https://example.com/btc-liq</link>
          <pubDate>Sat, 05 Dec 2026 11:52:00 GMT</pubDate>
        </item>
        <item>
          <title>Invalid link item</title>
          <link>javascript:alert(1)</link>
          <pubDate>Sat, 05 Dec 2026 11:50:00 GMT</pubDate>
        </item>
      </channel></rss>
    `;
    const items = parseRssXml(xml, "CoinDesk", now);
    assert.equal(items.length, 1);
    assert.equal(items[0].source, "CoinDesk");
    assert.equal(items[0].kind, "news");
    assert.ok(items[0].tags.includes("BTC"));
    assert.equal(items[0].breaking, true);
  });

  it("deduplicates by normalized URL and title, sorting newest-first", () => {
    const a: WireItem = {
      id: "1",
      kind: "news",
      title: "Ethereum ETF inflows hit record high in December",
      source: "CoinDesk",
      url: "https://example.com/eth-etf?utm_source=rss",
      publishedAt: "2026-12-05T11:00:00.000Z",
      tags: ["ETH", "ETF"],
      breaking: false,
    };
    const dupUrl: WireItem = {
      ...a,
      id: "2",
      url: "https://example.com/eth-etf",
      publishedAt: "2026-12-05T11:05:00.000Z",
    };
    const newer: WireItem = {
      id: "3",
      kind: "social",
      title: "Solana perp OI spikes 12% in 1h",
      source: "Decrypt",
      handle: "@decrypt.co",
      url: "https://bsky.app/profile/decrypt.co/post/abc",
      publishedAt: "2026-12-05T11:50:00.000Z",
      tags: ["SOL"],
      breaking: true,
    };
    const deduped = deduplicateWire([a, dupUrl, newer]);
    assert.equal(deduped.length, 2);
    assert.equal(deduped[0].id, "3");
    assert.equal(deduped[1].id, "2");
  });

  it("flags breaking items within 15m or with urgent keywords within 90m", () => {
    const now = Date.parse("2026-12-05T12:00:00.000Z");
    assert.equal(isBreaking("Quiet market update", now - 5 * 60_000, now), true);
    assert.equal(isBreaking("Quiet market update", now - 40 * 60_000, now), false);
    assert.equal(isBreaking("Exchange hack alert: $50M drained", now - 40 * 60_000, now), true);
  });
});
