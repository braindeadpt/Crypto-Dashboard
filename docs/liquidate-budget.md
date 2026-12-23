# Orçamento da liquidate.fun

O servidor reserva no máximo 500 tentativas por dia UTC para a CLAREZA. A chave é partilhada com outro projeto. O consumo desse projeto só aparece no saldo comunicado pela fonte. O contador da CLAREZA inclui falhas e pode ser conservador se um pedido reservado se perder na rede.

| Recurso | Validade | Pedidos num dia sem erros, com todas as moedas ativas |
|---|---:|---:|
| Últimas 12 h | 2 h | 240 |
| Gatilhos | 1 h | 120 |
| Reservas de BTC e ETH | 6 h | 8 |
| Transferências | 2 h | 12 |
| Total previsto | | 380 |

## Ativação na Vercel

1. Ligar uma base Upstash Redis persistente ao projeto de produção. Desativar a expulsão automática de chaves. A perda do contador permite repetir o orçamento. Todos os ambientes com a mesma chave paga têm de usar a mesma base ou ficar sem acesso à chave.
2. Confirmar o par de variáveis de servidor `UPSTASH_REDIS_REST_URL` e `UPSTASH_REDIS_REST_TOKEN`. Também é aceite o par `KV_REST_API_URL` e `KV_REST_API_TOKEN`. Usar um token de escrita. Com Redis ausente ou indisponível, a aplicação suspende os pedidos pagos.
3. Definir `LQAPI_SITE_DAILY_CAP=500` e `LQAPI_RESERVE=50`. No primeiro dia, descontar do limite os pedidos já realizados pela versão anterior. Se o consumo for desconhecido, usar zero até à próxima meia-noite UTC.
4. Preservar o `CRON_SECRET` existente se já estiver configurado. Caso contrário, gerar 32 bytes aleatórios e guardar o valor como segredo de produção. Este segredo também protege a atualização de snapshots.
5. Fazer novo deploy. Confirmar que um pedido sem credenciais a `/api/lq/status` recebe 401. Uma resposta 503 indica que o segredo está ausente.

## Verificação privada

Com o segredo disponível no ambiente local, executar o comando abaixo sem imprimir o valor do segredo.

```sh
curl -fsS -H "Authorization: Bearer ${CRON_SECRET}" https://clarezacrypto.com/api/lq/status
```

Confirmar `configured`, `redis`, `siteDay`, `siteToday`, `siteCap`, `siteRemaining` e `paused`. O saldo da chave vem da última resposta da fonte e pode estar atrasado. A consulta de estado não consome pedidos pagos.

O Redis mantém a última resposta válida, mesmo quando expira o marcador de frescura. Uma reserva por ferramenta e parâmetros bloqueia novas tentativas durante até 60 segundos em caso de falha. O mapa gratuito continua independente desta configuração.
