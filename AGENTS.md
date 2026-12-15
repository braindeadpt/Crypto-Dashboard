<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

# CLAREZA agent contract

## What CLAREZA is (non-negotiable)

| Layer | Constraint |
|---|---|
| App | Next.js App Router + TypeScript, `src/app/[locale]`, PT-PT first, EN second |
| Product | Daily market-orientation desk — briefing + synthesis, **not** a price tracker or trading terminal |
| i18n | `next-intl`; all user-facing strings live in `messages/pt.json` / `messages/en.json` |
| Data | Free APIs only: CoinGecko, mempool.space, Etherscan V2, Farside (ETF), Alternative.me, Binance, DefiLlama, Hyperliquid. Warzone (`/`) also reads the liquidate.fun board stream (aggregated liquidations, heat estimate, flow, walls) — owner-approved Dec 2026; if it goes stale (>90 s on snapshots, >30 s on the live stream) the page falls back automatically to Binance (`forceOrder`, `aggTrade`, `markPrice` on `fstream…/market/…`) + Hyperliquid + own heat model, and says so on screen |
| Density | Dial Essencial/Operador/Analista via `useExpertise` + `ExpertiseGate` |
| Quality | `lint && typecheck && test:unit && build && test:e2e` — all green before commit |
| Deploy | Everything on Vercel (Hobby). The Warzone reads the liquidate.fun board as a **shared 30 s snapshot** (`/api/frente/lqsnap`, CDN-cached), while price, trades and Binance liquidations go straight from the browser to the exchange. Never hold a connection open on Vercel: it bills memory the whole time and running out of quota pauses the whole account, including the owner's other sites. `NEXT_PUBLIC_LQ_MODE=live` (per-visitor stream) is for local use or a paid plan only |

An agent that ignores this invents prices, adds trade signals, writes
Brazilian Portuguese, or stacks redundant cards. Don't.

## Rule nº1 — never invent data

- Never fabricate prices, percentages, dates, flows or rankings. If a source
  fails, surface the failure (`—`, "indisponível", short-sample note) — never
  a made-up number.
- Every datum carries a visible timestamp/series date; stalled series get an
  explicit stale warning.
- Correlation language always: "consistente com", never "causado por".
- No trade signals, no financial advice, no hype. Fiscal content points to a
  TOC (contabilista certificado).

## Pages — each has one job

Target IA is in `docs/PLANO-CLAREZA.md` §3 — the thematic routes below are
the live canonical slugs. IA-v2 renames carry 308s (`mundo`→casos,
`contexto`→aprender, `instrumento`→mesa, `carteira`→ferramentas) plus the
historical aliases.

- `/` **Warzone** — live animated command center (`BTC`, `ETH`, `HYPE`,
  `SOL`, `XMR`): real-time liquidation heatmap, horizontal leverage profile,
  luminous orderbook walls, armed clusters, orderflow gunfire tracers,
  liquidation explosions + cascade shake, Kill Feed, Live News & Tweets
  Wire (`/api/wire`), CVD/taker pressure panel, and animated physical
  Market Vitals gauges (Fear & Greed, Dominance, Market Cap/Vol, Funding/OI/ETF).
  `/frente` permanently 308-redirects to `/`.
- `/mercado` — the full market: vitals strip, MarketMap treemap with
  switchable colour layer (price 1h/24h/7d, perp funding, volume vs median,
  sector rotation), gainers/losers, top-40 table with 7d sparklines.
- `/fluxos` — where money comes from: stablecoins, ETF flows (streaks,
  sample cumulative, record days, weekly delta), leverage, F&G.
- `/defi` — global TVL, top protocols, stablecoins/peg watch, top yields.
- `/cadeias` — blockchains ranked by TVL with share bars + weighted Δ1d.
- `/casos` — Caso & Efeito case files + sector rotation.
- `/aprender` — literacy, not law: Autocustódia (7-step path: seed →
  entropy → wallet types/market → storage → multisig → everyday traps →
  inheritance), Tecnologias (UTXO vs accounts, PoW/PoS, L2s, bridges,
  token types), Ciclo BTC, Atlas. Tab lives in the hash (`#tecnologias`).
- `/ferramentas` — Carteira: read-only on-chain report (EVM + BTC) and the
  `#impostos` tab (Portuguese tax & law, TOC pointer). Never asks for
  private keys; the optional Etherscan key (BYOK) stays in the browser.
  Contract labels are verified on Etherscan, never written from memory.
- `/mesa` — the analyst's full board (dense by design).
- `/atlas/[slug]`, `/caso/[id]`, `/brief`, `/estilo` — article, case detail,
  ritual bookmark, living design reference.
- 16 legacy aliases + 4 IA-v2 renames 308 → canonicals (`next.config.ts`).

## Voice — PT-PT europeu

Second person (tu/imperativo), traditional orthography of this project:
activo, transacção, direcção, ecrã. Never: usuário, tela, senha, você,
portfólio (it's portefólio). Crypto loanwords only where natural (swap,
funding, staking, on-chain, halving). Generated copy must read as real
sentences — template fragments are a defect. EN is a first-class locale,
not an afterthought: add the key to both json files.

## Design system

**Direction: editorial-brutal.** Swiss-poster energy applied to market data —
enormous type, saturated colour in large blocks, violent scale contrast,
charts that bleed the full width. Not a quiet publication and not a neon
crypto terminal: the loud voice is earned because the substance underneath
(real liquidations, horizon chart, agreement strip) exists nowhere else.
A bold skin over generic data is a template; a bold skin over original data
is this product.

- **Scale is the main instrument.** Hero numbers 120px+. A datum that matters
  is huge; a label is tiny. Four near-identical sizes is the defect to avoid.
- **Colour arrives in blocks**, not in hairlines. The palette is already
  saturated (`#9b6cff`, `#00f0a8`, `#ff4d7d`) — the fault was using strong
  colour in tiny doses.
- **Charts are heroes**, full-bleed, never boxed inside a polite card.
- Two themes, one click apart, persisted via `clareza-theme`: **"Papel"**
  (`#f4f1e9`) and **"Noite"** (`#05070e`). Both must be bold; light versus
  dark was never the problem — muted versus saturated was.
- Sora display, IBM Plex Sans body, IBM Plex Mono data (`tabular-nums`),
  Newsreader serif reserved for genuinely editorial moments, not chrome.
- Direction always carries ▲▼, never colour alone. Regime chips
  (--calm/--unsettled/--storm/--weird).

**Motion: always alive.** The market modulates the *intensity* of movement;
it never switches it on or off. Even at rest the screen breathes
(`AGITATION_FLOOR`) — most visits happen on calm days and that is exactly
when it must feel alive. Conducted by the Maestro (`src/lib/motion/`),
channels derived from real readings, gated by `prefers-reduced-motion`, page
visibility and reading confidence. A crash must still be legible:
`AGITATION_CEILING` is not negotiable.

Tokens only — `src/app/globals.css`; living reference at `/estilo`;
canonical doc `src/app/design-system.md`.

## Skills

Canonical home is `.agents/skills/` (Agent Skills standard) — same files
serve Claude, Cursor, Devin, Grok, Copilot, etc. `.claude/skills`,
`.cursor/skills`, `.devin/skills`, `.grok/skills`, `.github/skills` are
local junctions, gitignored and recreated automatically by the
`postinstall` hook (`scripts/setup-agent-links.mjs`) on `npm install`.

- `crypto-info-site` — house skill: product rules, page jobs, voice, tokens.
- `coingecko`, `defi-data`, `defi-market-overview`, `token-research`,
  `protocol-deep-dive`, `chain-ecosystem`, `yield-strategies`,
  `market-analysis`, `institutional-crypto`, `risk-assessment`,
  `flows-and-events`, `defillama-setup` — data-API skills (endpoints,
  rate limits, correct calls).
- `etherscan`, `etherscan-flow`, `etherscan-contract-review`,
  `etherscan-transaction-debugger` — official Etherscan "Build with AI"
  skills (API V2, MCP, CLI, forensics) for the `/carteira` surface.
- `frontend-design`, `frontend-ui-engineering`, `web-design-guidelines` —
  generic UI taste; they never override the house rules or the Noite tokens.

MCP servers in `.devin/mcp_config.json`: `coingecko` (npx stdio),
`defillama` (HTTP, OAuth), `etherscan` (HTTP, bearer `ETHERSCAN_API_KEY` —
the only official endpoint is `mcp.etherscan.io/mcp`; never use
lookalikes), `bitquery` (HTTP, OAuth 2.1 — 40+ chains on-chain data,
reserved for the future Pro tier).

## Commands

```bash
npm install && npx playwright install chromium
npm run dev            # http://localhost:3000/pt
npm run lint && npm run typecheck
npm run test:unit      # vitest
npm run build
npm run test:e2e       # playwright smoke (starts next start)
npm run ci             # all gates
npm run snapshots:refresh   # heavy DefiLlama blobs → data/snapshots/
```

Env (`.env.example`): `COINGECKO_DEMO_API_KEY`/`COINGECKO_API_KEY`,
`ETHERSCAN_API_KEY` (carteira), `OPENAI_API_KEY` (optional LLM brief),
`CRON_SECRET` (POST /api/cron/refresh-heavy), `LIQUIDATE_FUN_API_KEY`
(paid liquidate.fun API, server-only, budgeted in `src/lib/data/lqapi.ts`;
operator OK as long as we don't resell a clone of their board), `NEXT_PUBLIC_SITE_URL`
(sitemap/robots/feed).

CI: `.github/workflows/ci.yml` — lint → typecheck → build → smoke E2E on
push/PR to `master`. Wallet E2E hits real Bitcoin + EVM APIs.

## Canonical docs

- `README.md` — product thesis, routes, run instructions
- `docs/PLANO-INFORMACAO.md` — structural plan (what exists, where, for whom)
- `docs/PLANO-SEGURANCA.md` — security plan
- `docs/PLANO-P1-PRO.md` — Pro tier spec (auth, Bitquery, deep wallet)
- `docs/VISION-tax-module.md` — future portfolio/fiscality module
- `src/app/design-system.md` — design tokens and rules
- `PLANO-*.md`/`*-PROMPTS.md` at `docs/` — July planning archives (historical)

## Boundaries

- Read-only product: never store keys, never request seed phrases,
  never execute transactions.
- Generated audit/perf output (`data/audit/`, `data/perf/`,
  `audit-shots/`, `test-results/`) is gitignored — never commit it.
- `git config` is off-limits; no force-push; no `-i` flags.

## Windows + Git Bash gotchas

- NEVER redirect output to `NUL` in Git Bash (`cmd > NUL`) — bash creates a
  literal file named `NUL` in the cwd. Windows then resolves that path to the
  DOS device, and Tailwind/Turbopack crash scanning it
  (`os error 1`). Use `> /dev/null` or a real log file.
- If a `NUL`/`CON`/`PRN`/`AUX` file ever appears, delete it with the `\?\`
  prefix (Python: build the path with chr(92) to survive bash escaping),
  then `rm -rf .next` — Turbopack's persistent cache memorizes the path.
