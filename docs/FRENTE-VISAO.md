# A Frente — visão aprovada pelo dono (2026-12-02)

## Mandato directo do utilizador
- A primeira página É o produto. Se for completa e bem aproveitada, outras
  páginas (Fluxos, Mesa…) podem ser anuladas por deixarem de fazer sentido.
- Direcção visual: **visceral tipo liquidate.fun** — terminal de guerra vivo,
  explosões, partículas, eventos contínuos, densidade máxima, sensação de jogo.
  NÃO editorial contido. O utilizador rejeitou a concepção editorial/terminal
  educado como «horrível, confusa, amadora, estática e chata».
- Propósito duplo: orientação em 10 segundos + experiência imersiva que
  recompensa ficar a ver.
- **Prioridade nº1: orderflow, liquidações, volume** — «o mais importante como
  sempre». Depois: dominância, Fear & Greed e as restantes métricas de contexto.

## O que construir
1. Campo de batalha como centro absoluto do ecrã: trilho de preço como linha
   da frente em tempo real sobre o campo de calor de liquidações (dados reais
   cross-exchange via liquidate.fun — ver NOTAS TÉCNICAS).
2. Eventos com violência física: liquidações grandes explodem (onda de choque,
   partículas), pequenas faíscam, cascatas abanam o ecrã. Muros de ordens como
   muralhas luminosas. Ecrã nunca parado — brasas à deriva, campo a respirar.
3. Orderflow/volume como instrumento de primeira linha (CVD vivo, barras taker,
   fluxo em tempo real), não uma tira secundária.
4. Dominância, F&G, funding, cap. total como objectos físicos (mostradores,
   radares, agulhas) integrados à volta da cena — não muros de texto mono.
5. Uma frase humana que diz o que importa agora (ex.: «os longs estão a ser
   varridos — 3,2B$ em risco por baixo»).
6. Zero scroll ou quase. Zero cartões educados. Um organismo vivo.

## Não-negociáveis que se mantêm
- Dados reais com timestamps; nunca inventar números; falhas declaradas.
- PT-PT europeu. Temas Papel/Noite (avaliar se Papel faz sentido nesta peça).
- Gates: lint && typecheck && test:unit && build && test:e2e antes de commit.

## NOTAS TÉCNICAS (descobertas desta sessão)
- A rede desta máquina filtra WebSockets da Binance futures (REST ok).
  Hyperliquid WS funciona. **Todos os pipes liquidate.fun funcionam.**
- liquidate.fun — API aberta agregada cross-exchange:
  - `/api/history?c=btc` — heatmap 288col×192linhas, base64 1byte/célula
    row-major, step $50, 5min/col (24h). vmax escala. Longs/shorts posicional.
  - `/api/timeline?c=btc` — liquidações por bucket {t,l,s,p}.
  - `/api/trail?w=ticks&c=btc` — trilho de preço 1s.
  - `/api/report/latest?c=btc` — totais L/S, maior liq c/ venue, array horário.
  - `wss://liquidate.fun/ws` — stream vivo: snap/flow/walls/flash/spark/ember/
    smoke/ring (30 msgs/12s nesta rede). **Substituto dos pipes mortos Binance.**
  - Moedas: BTC/ETH/SOL/HYPE. AVAX NÃO suportada (devolve btc — guardar).
  - Decode já implementado em `src/lib/frente/lqfun.ts` + `/api/frente/lqheat`.
  - O render deles usa boxBlur passes + LUT 256 cores — o nosso canvas precisa
    do mesmo blur (render actual sai em blocos).
- O heatmap deles cobre 24h; as nossas velas 48h — alinhar janela temporal.
- Trabalho por commitar: 37+ ficheiros. Estado anterior em summaries devin cli.
