# Warzone · consumo da fase 1C

## 3C — composição do canvas

16/12/2026 às 12:21:32 UTC, repetição com o mesmo `3b-meter.cjs` e
configuração da 3B. Dados locais `data/perf/after3c.json` e `.jsonl`.
O perfil curto anterior encontrou 4 660 escritas de texto e 67 113 segmentos
em 233 desenhos de 5 s. A versão nova conserva a cena em memória à resolução
do canvas, recompõe-a ao mudar uma entrada ou ao avançar o relógio (250 ms
em movimento normal) e actualiza os efeitos no ciclo de animação.

| Contexto visível, 30 min | 3B | 3C |
|---|---:|---:|
| Intervalos rAF | 78 216 | 98 149 |
| Cadência média (Hz) | 43,45 | 54,53 |
| Mediana / p95 / p99 (ms) | 16,7 / 33,4 / 50,0 | 16,7 / 33,3 / 33,4 |
| Intervalos acima de 25 ms | 36,35% | 9,97% |
| Tempo de tarefas do Chromium (s) | 1 481,75 | 423,81 |
| Pico amostrado de heap JS (MB) | 36,43 | 36,59 |
| Pedidos periódicos / bytes de API | 132 / 4 875 393 | 132 / 4 926 458 |

3C: 54,47 e 54,58 Hz por metade. Sem erros de página; contexto oculto
simulado sem pedidos periódicos, 0,92 s em tarefas e uma actualização por
fonte no regresso. Zero pedidos observados ao fornecedor pago. O heap JS
não inclui toda a memória de superfícies gráficas. rAF não mede apresentação
pela GPU. A actividade do mercado variou: não é um ensaio causal isolado.
Os 60 Hz sustentados não foram atingidos neste equipamento.

## Reavaliação 3B — 30 minutos

16/12/2026, 04:38:17 UTC. Chromium 149.0.7827.55 headless, Intel Core
i5-2500, produção local, BTC em Operador, PT 1440 × 900, fora do modo TV.
Mesmo procedimento da 1C com duas janelas consecutivas e amostragem adicional
dos intervalos de requestAnimationFrame no contexto visível. Visibilidade
simulada no segundo contexto. Dados locais ignorados: `data/perf/after3b.json`
e `after3b.jsonl`. Tráfego periódico sem carregamento inicial nem sockets.

| Medida visível | 1C (15 min) | 3B (0–15 min) | 3B (15–30 min) |
|---|---:|---:|---:|
| Pedidos à aplicação | 66 | 66 | 66 |
| Bytes das APIs | 2 458 001 | 2 442 066 | 2 433 327 |
| Tempo de tarefas Chromium (s) | 768,2 | 742,5 | 739,3 |
| Pico amostrado heap JS (MB) | 35,2 | 36,4 | 35,3 |
| Cadência média rAF (Hz) | não medida | 43,73 | 43,17 |

30 minutos: 78 216 intervalos, média 43,45 Hz, mediana 16,7 ms, p95
33,4 ms, p99 50 ms. Não são fotogramas apresentados pela GPU. Sem referência
de rAF na 1C não há comparação directa de fluidez. A meta de 60 FPS sustentados
fica por atingir. O tempo de tarefas não é percentagem de CPU; uma execução
com dados variáveis não demonstra causalidade nem exclui fugas de memória.

132 pedidos (56 quadro, 40 notícias, 30 contexto, 6 mapa), 4 875 393 bytes.
Oculto: zero pedidos periódicos, zero sockets abertos no fim e 1,05 s de
tarefas. Ao regressar, um pedido por fonte. Sem erros de página observados,
sem chamadas observadas a mcp.liquidate.fun. Próximo passo: isolar custo de
desenho do mapa e agregação por fotograma antes de acrescentar mais efeitos.

## Resultados

16/12/2026 UTC, início às 01:53:34 (1B) e 02:46:10 (1C). Uma janela de
15 minutos por versão. Os números de pedidos incluem os cancelados.

| Origem local, separador visível | Pedidos 1B → 1C | Bytes 1B → 1C |
|---|---:|---:|
| `/api/frente/lqsnap` | 28 → 28 | 5 528 524 → 1 612 826 |
| `/api/frente/lqheat` | 3 → 3 | 2 458 847 → 176 402 |
| `/api/wire` | 15 → 20 | 421 326 → 555 559 |
| `/api/frente/context` | 0 → 15 | 0 → 113 214 |
| RSC da página e pré-carregamentos | 102 → 0 | ≥204 538 → 0 |
| **Total de pedidos; bytes só das APIs** | **148 → 66** | **8 408 697 → 2 458 001** |

Menos 55,4% de pedidos à aplicação e 70,8% de bytes nas APIs. Os pedidos
às APIs em si subiram de 46 para 66: o contexto substitui a actualização
de página e a fita passou a cumprir as 20 consultas esperadas em 15 minutos.
Em 1B, 75 pedidos RSC não tinham tamanho final no CDP; excluíram-se
todos os RSC do cálculo de bytes. A abertura teve 31 pedidos nas duas
versões, fora da janela. Não se mediram Core Web Vitals neste ensaio.

Oculto: 3 actualizações do mapa (2 458 847 bytes) → 0 pedidos. Sem sockets
abertos no fim da janela oculta. No regresso em 1C, quadro, fita, contexto
e mapa foram pedidos uma vez cada, com HTTP 200. Quatro sockets directos
no separador visível em ambas as versões. Sem erros de página.

Pedidos externos observados no servidor, nos dois contextos em conjunto:
580 → 320 (−44,8%). Destes, `liquidate.fun` 77 → 59, Binance Futures
131 → 126, fornecedores de notícias e redes sociais 330 → 110,
CoinGecko 30 → 16, Hyperliquid 8 → 7, Alternative.me 4 → 2.
Zero pedidos observados a `mcp.liquidate.fun` no modo Operador. São tentativas
de rede, não contagens de chamadas facturadas pelo fornecedor.

| Indicador local | 1B | 1C |
|---|---:|---:|
| Pico amostrado de heap JS visível (MB) | 39,8 | 35,2 |
| Pico amostrado de heap JS oculto (MB) | 11,7 | 10,3 |
| Pico amostrado de RSS de Node (MB) | 208,6 | 192,0 |
| Tempo em tarefas Chromium visível (s) | 766,0 | 768,2 |
| Tempo em tarefas Chromium oculto (s) | 8,24 | 0,58 |

Não há evidência de melhoria no tempo de tarefas visível. Medir o custo do
canvas antes de acrescentar efeitos em 2A/3A. Uma amostra de 31 pontos
não permite excluir fugas de memória de longa duração.

## Alojamento

Manter Vercel Hobby se a utilização for pessoal e não comercial. À cadência
observada, sem incluir aberturas, navegação ou outras páginas:

| Horas de utilização visível por mês | Pedidos | Tráfego de APIs local |
|---:|---:|---:|
| 100 | 26 400 | 0,98 GB |
| 1 000 | 264 000 | 9,83 GB |
| 3 000 | 792 000 | 29,50 GB |

Projecção linear: horas × 4 × resultado de 15 min. Os [limites Hobby](https://vercel.com/docs/plans/hobby)
incluem 1 milhão de pedidos CDN, 100 GB de transferência, 10 GB de
transferência da origem, 4 h de CPU activa e 360 GB-h de memória provisionada.
Os 9,83 GB locais **não** equivalem a 9,83 GB de origem. Medir taxas de acerto
da CDN, CPU, memória, transferência da origem e consumo dos outros projectos
no painel antes de fixar capacidade. O limite pode chegar primeiro por outra via.
Não migrar já para [Workers Free](https://developers.cloudflare.com/workers/platform/limits/):
100 000 pedidos/dia e 10 ms de CPU por pedido não garantem margem para SSR.

## Como medir

Comparação local de duas builds de produção (`next start`), primeiro 1B,
depois 1C. Chromium do Playwright 1.61.1, 1440 × 900, i5-2500, `/pt`,
BTC, Operador, modo snapshot. Dados reais; não se reproduziu o mesmo
mercado. Não houve navegação nem mudança de activo durante a janela.

1. Lançar dois contextos de navegador independentes no mesmo servidor.
   Aguardar o canvas e mais 5,2 s em cada um. Manter um visível e simular
   no outro `document.hidden`, `visibilityState` e `visibilitychange`.
   Isto testa a suspensão feita pela aplicação, não a poupança do sistema operativo.
2. Contar 900 s em simultâneo sem acelerar o relógio. No Chrome DevTools
   Protocol, contar `Network.requestWillBeSent` da origem local e somar
   `Network.loadingFinished.encodedDataLength` dos pedidos iniciados na janela.
   Separar a abertura e os WebSockets directos das bolsas. Não atribuir
   zero bytes a transferências canceladas: comparar bytes das APIs à parte.
3. Registar `Performance.getMetrics` e RSS do servidor a cada 30 s.
   Contar no servidor `undici:request:create` por domínio externo, incluindo
   tentativas, redireccionamentos e ligações de curta duração. Não recolher
   cabeçalhos de autenticação, parâmetros ou conteúdo das mensagens.
4. Repor a visibilidade durante 8,5 s e confirmar o regresso do quadro.
   O teste de visibilidade em `e2e/warzone.spec.ts` verifica ainda a falha
   e recuperação do contexto, sem duplicar pedidos nem recarregar a página.

As capturas locais ficam em `data/perf/` (fora do Git). Os volumes não
incluem a compressão específica da CDN nem permitem inferir a facturação
de CPU, memória ou tráfego entre origem e CDN.

## Decisões técnicas

- O quadro mantém a cadência de 30 s após resposta; o navegador recebe
  `vflow` e `pressure` sem a segunda cópia de histórico do bloco `intel`.
  Em falha: 15, 30 e depois 60 s entre tentativas, com uma pausa de 5 s
  por activo e instância no servidor. A validade dos dados não foi prolongada.
- O mapa viaja na grelha original de um byte por célula. O navegador expande
  os valores para as duas faces do mapa sem arredondamento extra. O servidor
  partilha pedidos em curso e guarda resultados válidos 30 s por activo.
- O contexto de mercado é um JSON público a cada 60 s, não uma nova árvore
  React da página. Mantêm-se a fita de notícias a 45 s e o mapa a 5 min.
  Os pedidos periódicos param em segundo plano. No regresso, só se recupera
  cada actualização vencida ou interrompida, sem reproduzir os ciclos perdidos.
- Não introduzir um coordenador de WebSockets entre separadores nesta fase:
  os ocultos já desligam e os visíveis podem ter activos diferentes. Reavaliar
  se houver utilização simultânea significativa em várias janelas visíveis.

## Quota da liquidate.fun

O quadro público não é o serviço pago. Com as durações de cache actuais,
cinco activos e utilização contínua, uma cache partilhada ideal teria por dia:
5 × 4 × 24 = 480 consultas de resumo, 5 × 48 = 240 de gatilhos e
2 × 12 + 48 = 72 de reservas e transferências. Total teórico: 792.
Não é um limite global: falhas, reinícios e caches independentes alteram
o consumo. O tecto por defeito de 1000 é por instância, a reserva de 50
depende dos cabeçalhos do fornecedor e a chave é partilhada com o bot.
Confirmar o total real no fornecedor antes de aumentar a utilização.
