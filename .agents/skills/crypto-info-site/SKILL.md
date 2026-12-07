---
name: crypto-info-site
description: Product rules for CLAREZA Crypto — a bilingual (PT-PT/EN) live crypto market command center for the Portuguese market with original Carbono Neutro + Platina visual identity. Use whenever editing copy, layout, data display or adding features to this repo.
---

# CLAREZA Crypto — regras de produto e design

## O que é

Dashboard e observatório de mercado crypto em tempo real, bilingue (PT-PT primário, EN secundário), direccionado ao mercado português — concebido tanto para traders activos como para utilizadores comuns que querem perceber o mercado inteiro num único ecrã.

## Regra nº1 — nunca inventar dados

- Nunca inventar preços, percentagens, datas, fluxos, liquidações, notícias ou rankings. Se uma fonte falha, mostra-se a falha ("—", "indisponível", estado offline explícito) — nunca um número fabricado.
- Todo o dado leva timestamp ou hora de actualização visível (fuso Europe/Lisbon).
- Linguagem de correlação, sempre: «consistente com», nunca «causado por». Sem sinais de trading, sem aconselhamento financeiro; fiscalidade aponta sempre para um TOC (contabilista certificado).

## Regra nº2 — originalidade visual e craft de UI/UX

- **Nunca copiar literalmente a UI ou cores de outros sites** (como `liquidate.fun`). Usar referências apenas como inspiração funcional de densidade de dados — a arquitectura, componentes, tipografia, animações e estética têm de ser **100% originais CLAREZA**.
- **Identidade visual Carbono Neutro + Platina**:
  - Fundo carbono neutro (`#080a0d`), superfícies elevadas (`#0d1015` / `#141922`), bordas finas (`#1e242e`), texto principal `#eef2f7`, secundário `#8b95a5`.
  - Controlos sóbrios (sem excesso de blocos néon). **A cor existe apenas nos dados**: esmeralda (`#10d98e`) para compras/longs/bids, carmesim (`#f43f5e`) para vendas/shorts/asks, calor térmico âmbar-cobre apenas onde há alavancagem/alertas.
- **Hierarquia real**: números hero grandes em display (`Sora`), texto legível (`IBM Plex Sans`), dados tabulares em mono (`Martian Mono` / `IBM Plex Mono`, `tabular-nums`), espaços respiráveis, zero colisões de texto, `60fps` com respeito a `prefers-reduced-motion` e **Modo Calmo**.

## Arquitectura de páginas (5 pilares principais)

- **Warzone** (`/`) — frontpage viva para `BTC`, `ETH`, `HYPE`, `SOL`, `XMR`: mapa de liquidez/liquidações, fluxo taker & pressão multi-exchange, inteligência de mercado (Medo & Ganância, Dominância, OI Global, Funding, Profundidade do Livro, ETFs), Kill Feed + Alertas e coluna de **Notícias & Tweets em Directo** (`/api/wire`). `/frente` faz redirect 308 para `/`.
- **Mercado** (`/mercado`) — treemap com camadas (preço, funding, volume, sector), movers e top-40.
- **DeFi** (`/defi`) — TVL global, protocolos, stablecoins/peg watch, yields e cadeias (`/cadeias`).
- **Aprender** (`/aprender`) — literacia crypto, ciclo, Atlas, segurança e enquadramento legal/fiscal português (sempre com aviso TOC).
- **Carteira** (`/ferramentas`) — análise read-only de carteiras EVM + BTC (nunca pede chaves nem seed phrases; base para futura zona Pro).

## Voz e idioma

- PT-PT europeu, segunda pessoa informal (tu/imperativo). Ortografia tradicional do projecto: activo, transacção, direcção, excepção, actualização, ecrã, portefólio. Nunca: usuário, tela, senha, você, portfólio.
- EN é locale de primeira classe: qualquer chave adicionada em `messages/pt.json` entra também em `messages/en.json`.

## Gates obrigatórios antes de commit

`npm run lint && npm run typecheck && npm run test:unit && npm run build && npm run test:e2e`
