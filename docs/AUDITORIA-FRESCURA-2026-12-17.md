# Auditoria de fontes e históricos — 17/12/2026

Verificação por volta das 00:40 UTC (Lisboa): ficheiros locais, referência
Git `origin/master` disponível no clone (`6a38986`), GETs no servidor local
e amostras upstream a partir desta máquina. Não foi verificado o deploy
Vercel nem o histórico de execuções dos Actions; não se correu a ingestão.

## Achados

1. **Alta — bloqueio da Binance no caminho de ingestão.** `health.json`
   no `origin/master` regista HTTP 451 e 30 falhas consecutivas tanto para
   `binance_rest` como para `binance_spot`; último sucesso 28/11. A data de
   `history.json` avançou para 16/12 sem actualizar `ls_btc`, `oi_btc`,
   `funding_btc` ou `price_btc_1h`. O contador é por fonte, não por endpoint.
   Da máquina local, os endpoints de rácio, OI e velas horárias responderam
   com 200. Rácio e OI trouxeram 30 observações, de 18/11 a 17/12: 11 em
   sobreposição e 19 novas. Uma recuperação local resolve o atraso recente,
   não as lacunas anteriores nem a renovação automática. OI já tem uma
   recuperação em memória, só em Fluxos.
2. **Alta — monitorização não detecta séries congeladas de forma fiável.**
   `check-stale-snapshots.mjs` compara `updatedAt` por ficheiro; o único
   alerta local foi `sectors`. `snapshots:validate` passou, mas valida a
   estrutura, não a idade dos pontos. `health.ts` guarda o último resultado
   de cada fonte na corrida, permitindo que sucesso num endpoint esconda
   falha noutro (ou vice-versa). `/api/health` mede a última ingestão, não
   disponibilidade em directo: localmente listou CoinGecko e Alternative.me
   como stale enquanto os respectivos endpoints da aplicação tinham dados
   de 17/12. O alerta semanal lê só `consecutiveFailures >= 4`, não datas
   dos pontos nem `staleSources`.
3. **Média — cadência e prazos incompatíveis.** A ingestão está agendada
   de 3 em 3 horas, mas os limites de stale são 45 min para liquidez, 60 min
   para DeFi e 15 min para yields. Até com o cron ideal, passam a maior
   parte do tempo assinalados como antigos. Os commits de snapshots
   observados entre 12/12 e 16/12 têm intervalos de até cerca de 28 h;
   isso não prova por si só que o agendamento falhou. `vercel.json` não
   agenda o POST de refresh; esse caminho grava em disco local, não é
   substituto de armazenamento persistente no deploy.
4. **Média — sectores e ETF requerem tratamento distinto.** O snapshot
   sectorial está parado desde 08/12 também em `origin/master`, com 429
   registado para `/coins/categories`. O endpoint respondeu 200 nesta
   máquina; isso não comprova estabilidade da ingestão. No caminho de
   emergência da Farside, `scripts/refresh-snapshots.ts` obtém e grava os
   ETF depois de `refreshHeavySnapshots()` já ter lido o snapshot anterior
   para a liquidez e o histórico. Na cópia local, o histórico terminou em
   11/12 e o snapshot bruto em 14/12; em `origin/master`, 14/12 vs 15/12.
   A presença de só 12–13 sessões no snapshot recente não é uma janela
   diária de 30 dias nem prova de sessões em falta; distinguir calendário
   de negociação, atraso de publicação e observações realmente ausentes.
5. **Média — continuidade e proveniência.** No snapshot local, `oi_btc`
   tem 90 pontos com 55 dias sem observação entre os extremos; `ls_btc`
   tem 69 com 33 faltas. Breadth, dominância e taxas BTC têm 54 dias sem
   observação cada; são séries por recolha e não devem ser interpoladas.
   A recolha de breadth ainda considera variação nula como 0 e conta-a
   como não negativa. O histórico BTC pode misturar CoinGecko e velas
   Binance BTCUSDT, mas a etiqueta documenta só a última fonte.

## Estado por família

| Família | Evidência nesta ronda |
| --- | --- |
| Warzone / fluxo por bolsa | Snapshot BTC com 18 mercados; histórico agressor devolveu 499 barras Binance; não confirma integridade de cada WebSocket ou cobertura dos cinco activos. |
| Notícias | API local: 7 de 10 fontes, 60 itens; não equivale a falha total. |
| Mercado | CoinGecko local com dados de 17/12; sectors em reserva de 08/12. Fundo tokenizado local de 08/12 é reserva, não validação da fonte ao vivo. TradFi, contratos e funding por activo não foram ensaiados de novo. |
| Fluxos / ETF | Farside por snapshot: sessão mais recente em 14/12 local e 15/12 no `origin/master` disponível. |
| Fluxos / stablecoins | Snapshot local até 15/12, `origin/master` até 16/12; DefiLlama directo com observação de 16/12. Oferta em circulação, não entradas em cripto. |
| Funding, OI, rácio e preço horário BTC | Históricos Binance congelados em 28/11; leituras locais actuais de sentimento e derivados não substituem a série. |
| Medo e Ganância | Alternative.me via API da aplicação com leitura de 17/12; histórico em disco até 15/12 local. |
| DeFi, Cadeias, yields | Snapshots locais de 15/12; histórico TVL no `origin/master` até 16/12. Não valida frescura de todos os protocolos, preços de paridade ou APY upstream. |
| Reservas e transferências, Carteira | Não houve pedido adicional à API paga nem auditoria por carteira; não inferir estado das fontes on-chain sem teste dedicado. |

## Ordem de correcção recomendada

1. Recuperar e validar por métrica `ls_btc`, `oi_btc`, funding e velas
   horárias, num processo fora do render. O arquivo público Binance
   devolveu os ZIP de métricas BTCUSDT e velas de 15/12. O CSV de métricas
   tem 288 linhas com `count_long_short_ratio` e `sum_open_interest_value`.
   É um candidato a fonte histórica; antes de juntar, confirmar no
   período sobreposto se população, unidade, UTC e amostragem são
   equivalentes aos endpoints diários, além da disponibilidade no runner.
   Não confundir bootstrap temporário com correcção da ingestão recorrente.
2. Medir por série: data da última observação válida, última tentativa,
   origem, cobertura na janela e limite ajustado à cadência (incluindo
   sessões ETF). Separar sem tentativa, atrasado, parcial e indisponível.
   Testar que uma escrita recente com séries antigas produz alerta.
3. Mover a recuperação Farside para antes dos consumidores; separar
   quotas/health da rotação sectorial do mercado geral e aplicar
   retentativa com intervalo e preservação explícita do último bom valor.
4. Voltar a medir local, runner e deploy antes de avançar no refinamento
   gráfico. Critério: preencher apenas pontos recuperáveis e comparáveis,
   manter lacunas verdadeiras e indicar a cobertura na própria leitura.

## Primeira recuperação local

- `python scripts/recover-binance-history.py` simula a recuperação; adicionar
  `--write` grava o snapshot. O workflow de ingestão usa este modo antes de
  validar e publicar os ficheiros. Examina os últimos 30 dias UTC encerrados,
  só descarrega dias em falta e não substitui observações existentes.
- Comparação arquivo/API de 13–15/12 às 00:00 UTC: OI idêntico nos três
  dias; rácio com diferença relativa inferior a 0,02%. O resultado de
  arquivo fica identificado em cada ponto (`origin: binance_archive`).
- Recuperados 17 dias, 29/11–15/12, em cada série. O ZIP de 16/12 ainda não
  estava disponível no ensaio; não se preencheu esse dia artificialmente.
- Alertas de observações individuais para rácio/OI (72 h, por causa do
  atraso de publicação do arquivo), funding (48 h) e preço horário (30 h).
  Funding e preço horário ainda não têm recuperação por arquivo. O êxito
  da recuperação automática no runner e no deploy fica por confirmar.

## Segunda recuperação local

- Velas BTCUSDT spot: 417 horas recuperadas entre 28/11 15:00 e
  15/12 23:00 UTC. O arquivo de 16/12 não estava publicado. O alerta
  horário tolera 72 h para acomodar a publicação diária do arquivo.
- Funding: 18 dias recuperados até 16/12; 2 do ZIP mensal de Novembro e
  16 do REST oficial, com `--funding-rest` nesta máquina. Mantém-se a
  última liquidação de funding de cada dia UTC, não uma média. O arquivo
  de Dezembro ainda não está publicado: se o runner continuar a receber
  451 do REST, só terá a recuperação mensal; o alerta de 48 h mantém-se.
- ETF: no workflow, a tentativa Farside via curl passou para dentro da
  fase ETF, antes de liquidez e histórico; a alternativa continua fora
  do render. Sectores: recolha local concluída com 24 categorias e 19
  datas históricas, sem reconstruir os dias perdidos. O ingest respeita
  `Retry-After` até 60 s e regista a saúde de categorias separadamente.
