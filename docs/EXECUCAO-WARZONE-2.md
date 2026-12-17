# CLAREZA — Plano de execução da Warzone 2.0

**Estado:** 5A implementada localmente. Base da análise: `7a34a80`.
**Próxima entrega:** 5A.2 — validar Fluxos antes de DeFi e Cadeias.

### 5A.2 · Antes de desenhar

1. Em dez segundos: para um activo e uma janela, comparar a direcção das
   execuções agressoras à vista e nos perpétuos. Vendas à esquerda, bolsa
   ao centro, compras à direita. Identificar Binance e Coinbase sem procurar
   entre derivados. A bolsa não identifica a residência de quem negociou.
2. Inspeccionar: montantes por lado, saldo, número de mercados e exclusões.
   Mesma escala dentro de cada painel. As partículas representam intensidade
   agregada, não negócios discretos. Manter a leitura sem animação.
3. Contextualizar: separar as séries diárias do fluxo intradiário. Só 1, 5,
   15, 30 e 60 min têm discriminação por mercado. Não somar janelas móveis.
4. Amostras BTC e ETH de 16/12/2026: 5 spot e 13 perpétuos em cada.
   Comparando 5/15/30/60 min com os campos agregados correspondentes, as
   16 direcções coincidiram, os valores não (até 9,78% num lado). Interpretar
   [compras, vendas] em USD segundo a convenção da integração, não como
   especificação certificada do fornecedor. Só somar linhas válidas da
   mesma fotografia. Hora de recolha, não hora da última transacção.
5. Aceite: testes com mais de sete mercados, falha parcial, zero, mudança
   de activo, filtros e expiração. Diferir CVD histórico por bolsa e sessões
   internacionais até existir uma série não sobreposta com cobertura conhecida.

Objectivo: em dez segundos, perceber o activo, o sentido do fluxo, as liquidações
observadas e a actualidade das fontes. Ficar a acompanhar o mercado deve revelar
mais contexto, não exigir decifrar mais controlos.

Este plano ordena a execução de [Frente — visão](FRENTE-VISAO.md) e do
[plano de produto](PLANO-CLAREZA.md). Mantêm-se as regras de [AGENTS.md](../AGENTS.md).
Não pressupõe migração de alojamento, novas subscrições nem alterações de rotas.

## Responsabilidades e continuidade

- **Responsável principal (Devin):** direcção visual, UX, contratos de dados,
  implementação central, distribuição de tarefas, integração, revisão e validação final.
- **Subagentes SWE 2.1:** sempre que disponíveis no ambiente local, trabalhar
  em tarefas delimitadas e independentes. Exemplos: testes de recuperação,
  alinhamento de séries, verificação PT/EN e auditoria de ecrãs pequenos.
  Uma tarefa por conjunto de ficheiros; o responsável integra alterações comuns
  ao CSS global, traduções e componentes centrais. Sem delegação em cadeia.
- **Proprietário:** decide mudanças de produto, custos e publicação. No fim de
  2A, comparar as duas vistas principais antes de propagar o desenho às outras páginas.
- **Em cada sessão:** ler o estado, confirmar a versão e alterações locais,
  executar a primeira entrega aberta e actualizar o registo com evidência,
  limitações e próximo passo. Não fechar uma entrega só porque o código existe.

### Selecção do modelo

O proprietário configurou Fusion com SWE 2.1 para execução técnica local. A direcção e execução de design, UX/UI e animações ficam exclusivamente com o responsável principal. Delegar lógica e testes, nunca decisões visuais. Não alterar preferências globais nem enviar chaves, ficheiros de ambiente ou dados pessoais nas tarefas.

## Entregas por ordem

### 1 — Dados e custo antes do redesenho

- [x] **1A · Directo e reserva.** Reproduzir arranque sem quadro, interrupção
  após dados válidos, recuperação e troca de activo. Coordenar manchete, mapa,
  fita e totais em `FrenteDesk`. Não atribuir à Binance totais agregados.
  Testar em `e2e/warzone.spec.ts` com relógio controlado. **Aceite:** após o
  limiar aplicável (90 s snapshot, 30 s live, com margem da verificação),
  não há muralhas nem manchetes antigas apresentadas como actuais. A reserva
  identifica a cobertura; o regresso não duplica eventos. Distinguir falha
  de uma sessão válida sem liquidações.
- [x] **1B · Séries.** Somar ETF BTC e ETH só na mesma sessão; identificar
  cobertura parcial e distinguir data dos dados da hora de recolha. Assinalar
  atrasos e lacunas no Caudal. **Aceite:** testes para datas diferentes,
  mercado fechado, série vazia, zero verdadeiro e recuperação.
- [x] **1C · Consumo.** Medir numa sessão visível de 15 min e noutra oculta:
  pedidos por rota, bytes e chamadas efectivas ao fornecedor quando observáveis.
  Rever `initialOrderflow`, `router.refresh()`, repetição de pedidos falhados e
  actualização do mapa em segundo plano. **Aceite:** comparação antes/depois
  nas mesmas condições; sem pedidos periódicos dispensáveis em segundo plano
  nem perda de actualidade ao regressar. Separar contagem local de quota global.

### 2 — Warzone com o mapa em primeiro plano

- [x] **2A · Primeira versão navegável.** Reorganizar activo, preço, leitura,
  mapa, volume e fita usando dados reais. Em computador, reservar cerca de
  70–75% da largura útil ao palco; no telemóvel, uma linha de activos e camadas
  recolhíveis. **Aceite:** a 390 × 844, em Essencial e escala normal, início
  do mapa até 220 px do topo; a 1440 × 900, preço, mapa, volume e fita
  visíveis sem deslocação. Texto completo ou expansão acessível. Comparar
  capturas antes/depois e registar a decisão visual.
- [x] **2B · Utilização.** Resolver colisões de etiquetas por prioridade,
  disponibilizar detalhe por toque e teclado, um único `main`, títulos e foco
  visível. **Aceite:** sem cortes nem deslocação horizontal da página a 375,
  390, 768, 1024 e 1440 px; testar os três níveis, Papel/Noite e PT/EN.

### 3 — Movimento orientado pelos dados

- [x] **3A · Mapa e fita sincronizados.** Um evento real, um impacto e uma
  entrada na fita, respeitando os filtros. Distinguir evento recente de histórico
  recebido em lote. Usar Maestro e o Canvas existente. **Aceite:** repetir um
  snapshot não repete o impacto; a pausa mantém os valores legíveis e actualizados;
  movimento reduzido não produz tremores. Não inferir execução de uma ordem retirada.
- [x] **3B · Fluxo, instrumentos e modo TV.** Priorizar volume agressivo e CVD,
  depois desenhar instrumentos próprios para sentimento, funding, OI e ETF.
  **Aceite:** unidades e fonte visíveis; comparar tempos de frame, memória
  e pedidos durante 30 min com a fase 1C, identificando dispositivo e navegador.
  Objectivo de 60 FPS em equipamento de referência; reduzir efeitos antes de dados.

- [x] **3C · Desenho adaptativo.** Separar a cena dos efeitos, limitar partículas
  secundárias em sobrecarga, melhorar a leitura em TV e repetir o ensaio 3B.

### 4 — Contexto e sessão

- [x] **4A · Desde que entraste.** Totais observados por activo, duração,
  cobertura e maior evento. **Aceite:** separar sessão de 24 h, marcar
  interrupções e não contar histórico anterior à entrada.
  Registo em memória enquanto a Warzone está montada. Tempo visível não
  equivale a cobertura contínua. O preço de entrada é o primeiro tique válido
  da bolsa do activo; o fluxo só conta negócios identificados dessa bolsa.
  Até 12 intervalos de 15 s de pressão. Liquidações confirmadas sem filtro da
  fita; o primeiro quadro após uma pausa é referência, não actividade nova.
  Sem pedidos adicionais. 198 testes unitários, 24 E2E Warzone, 4 do Resumo
  na repetição dirigida, 60 combinações gerais e 10 verificações da sessão.
- [x] **4B · Replay local e notícias.** Reproduzir apenas o período recolhido,
  com retenção limitada. **Aceite:** directo e reprodução inequívocos, lacunas
  assinaladas, regresso ao presente sem eventos repetidos. Uma notícia marca
  uma hora, não uma causa. Histórico global fica fora desta entrega.
  Sessão → Rever sessão. Gravação fixa ao abrir, por activo, até 15 minutos
  (900 posições incluindo o segundo em curso). Último preço, fluxo observado,
  contagem e maior liquidação por segundo; uma manchete por segundo, quando
  recebida no feed e associada ao activo. Sem reconstruir o livro nem o mapa.
  O feed existente mantém-se montado na Sessão. 200 testes unitários, 29 E2E
  Warzone/Resumo, 60 verificações gerais, 10 da sessão e capturas de Replay
  PT/Noite 1440 e EN/Papel 390.

### 5 — Restantes páginas, uma entrega de cada vez

- [x] **5A · Mercado e Fluxos:** explicar as escalas, filtros e janelas;
  separar tipos de activos e não confundir valorização com entradas de capital.
  Bolhas por defeito, modo TV na janela, mapa por capitalização, amplitude
  de 24 h e lista. TradFi: contratos xyz na Hyperliquid, não índices oficiais.
  Uma consulta agregada em cache por 120 s, sem polling; aviso aos 5 min.
  Fluxos: barras com cursor comum de 30 dias UTC e regresso ao último
  valor por série. Quatro testes dirigidos e oito capturas PT/EN sem
  transbordo da página. Tabela ETF com deslocação horizontal local.
- [ ] **5B · DeFi e Cadeias:** comparar períodos e unidades equivalentes;
  mostrar cobertura, origem dos rendimentos e risco.
- [ ] **5C · Briefing, Casos e Aprender:** retirar linguagem interna, resumir
  antes de aprofundar e preservar ligações directas a casos, módulos e Atlas.
- [ ] **5D · Mesa e Carteira:** distinguir análise avançada de acompanhamento
  em directo; testar relatórios com fixtures, sem chaves privadas. Fiscalidade
  com fontes, data de revisão e indicação para contabilista certificado.
- [ ] **5E · Metodologia e Estilo:** publicar definições, cadências e estados
  reais das fontes; reconciliar os exemplos visuais com os componentes usados.

**Aceite por página:** tarefa principal identificável no primeiro ecrã, navegação
por teclado e toque, formatação local, estados vazio/parcial/atrasado e teste
de regressão da função principal. Não retirar rotas para simplificar menus.

### 6 — Validação de lançamento

- [ ] Comparar medições com 1C, estimar consumo mensal por horas de utilização
  e confrontar com quotas reais da conta e da API. Manter Vercel Hobby em
  `snapshot`, sem ligação permanente no servidor. Se não couber, apresentar
  alternativas com custos e compromissos antes de mudar de plataforma.
- [ ] Verificar navegação, traduções, recuperação da rede, acessibilidade,
  sessões prolongadas e regressões. Documentar versão candidata, limitações,
  forma de regressar à versão anterior e decisão de publicação.

## Regra de fecho

Em cada entrega: rever a alteração integrada, executar verificações específicas
e registar resultados reais. Antes de qualquer commit, pela ordem do projecto:

```sh
npm run lint && npm run typecheck && npm run test:unit && npm run build && npm run test:e2e
```

Não substituir por `npm run ci` enquanto omitir os testes unitários. Distinguir
falhas externas de regressões; não declarar verificações incompletas como aprovadas.
Capturas e medições ficam nas pastas ignoradas pelo Git.

| Entrega | Estado | Evidência / bloqueios | A seguir |
|---|---|---|---|
| Plano | Concluído | Análise inicial: 179 testes unitários aprovados; sem nova build nem E2E integral. CLI local sem autenticação para listar modelos. | 1A |
| 1A | Concluída | Build, TypeScript, ESLint dirigido, 7 testes unitários e 14 testes da Warzone em Chromium. Falha e recuperação simuladas em snapshot; modo live apenas nos limites unitários. | 1B |
| 1B | Concluída | Build, TypeScript, ESLint dirigido e 189 testes unitários. Warzone + Fluxos: 17/17 na repetição; uma falha intermitente de selector duplicado em Fluxos na primeira execução. PT e EN verificados fora do fuso de Lisboa. | 1C |
| 1C | Concluída | [Medições da Warzone](CONSUMO-WARZONE.md): 148 → 66 pedidos visíveis, 3 → 0 ocultos. Build, TypeScript, lint (98 avisos), 192 testes unitários e 19 E2E da Warzone e Resumo. | 2A |
| 2A | Prévia local | Palco a 73%, preço e leitura separados dos controlos, liquidações antes das notícias, fluxo observado sem nova API. Build, 21 E2E dirigidos, 15 repetidos após afinação e controlo móvel testado. | Validação visual → 2B |
| 2B | Concluída localmente | Toque, setas, Home/End e Esc; leitura anunciada por gesto, reservas de espaço no canvas, título localizado, foco e `main` único. TypeScript, ESLint dirigido, build e 23 E2E. | 3A |
| 3A | Concluída localmente | Filtro por nível partilhado, janela de 4 s e realce da linha no arranque do impacto visível na curva. 195 testes unitários, 23 E2E Warzone/Resumo, TypeScript, lint dirigido e build. | 3B |
| 3B | Implementada; meta de fluidez em aberto | CVD observado, OI a 1 h quando comparável, funding bipolar, sentimento, dominância e até 12 sessões ETF. Modo TV com alternativa sem ecrã inteiro. 195 unitários, 25 E2E dirigidos, 60 combinações. [Ensaio de 30 min](CONSUMO-WARZONE.md): 43,45 Hz médios em rAF. | Optimizar canvas |
| 3C | Implementada e medida | [30 min](CONSUMO-WARZONE.md): 54,53 Hz em rAF, 423,81 s em tarefas, 132 pedidos. Build, TypeScript, lint dirigido, 26 E2E e 60 combinações. | 4A |

3A: arranque com fotografia recente, duplicado, filtro, pausa e movimento
reduzido testados com mensagens simuladas. A fita não anima estimativas nem
repete o histórico quando reaparece. Limites visuais: 60 impactos em fila,
dois por fotograma, 180 partículas, 24 clarões e 12 anéis. Em sobrecarga
descartam-se efeitos, não se alteram os totais. A captura `3a-simulated.jpg`
é de teste e não representa o mercado. A medição prolongada continua na 3B.

2B: `data/perf/2b-report.json` e `audit-shots/2b-*.jpg` locais. 60/60
combinações Chromium (375, 390, 768, 1024 e 1440 × PT/EN × Papel/Noite ×
três níveis), com `/api/lq/*` indisponível. A revisão visual detectou cortes
no selector de idioma a 375 e 1024 px; após correcção repetiu-se a matriz
com o cabeçalho incluído. Painel a 202–203 px em Essencial móvel. Verificação
de geometria, não certificação WCAG nem teste com leitor de ecrã físico.

Capturas locais em `audit-shots/2a-*.jpg`: a 390 × 844 o contentor do mapa
começa a 204 px, incluindo os controlos. A 1440 × 900, Operador, mede
1040 × 492 px. Papel em inglês e Noite em português; `/api/lq/*` pago
simulado indisponível, sem substituir `/api/frente/*`. Em 2B rever etiquetas
concorrentes e leitura ao toque. O proprietário pediu que só GPT-6.3 Astra
execute o design; interromper se este modelo deixar de estar disponível.

Para a validação global em produção, medir também o pedido condicional de OI diário em Fluxos
(Binance, cache de uma hora, sem escrita no histórico). A Farside respondeu
403 na consulta directa; a leitura da tabela foi testada com HTML sintético
e a apresentação com o snapshot local. A frescura dos ETF admite publicação
até à meia-noite de Nova Iorque; rever o [calendário NYSE](https://www.nyse.com/trade/hours-calendars)
antes de 2029. A Balança usa a mesma data civil, não fechos simultâneos.
