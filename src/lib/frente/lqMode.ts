/**
 * Como a Warzone recebe o quadro da liquidate.fun:
 * - "snapshot" (por defeito): fotografia partilhada, de 30 em 30 s. Preço,
 *   fluxo e liquidações da Binance continuam ao segundo, directos da bolsa.
 * - "live": ligação aberta por visitante (/api/frente/lqstream). Na Vercel
 *   só num plano pago — ver o comentário nessa rota.
 */
export const LQ_MODE: "snapshot" | "live" =
  process.env.NEXT_PUBLIC_LQ_MODE === "live" ? "live" : "snapshot";

export const LQ_SNAPSHOT_MS = 30_000;

/** A partir desta idade o quadro já não serve e a página passa à reserva. */
export const LQ_STALE_MS = LQ_MODE === "live" ? 30_000 : 90_000;

/** Verdadeiro quando já não há quadro digno de mostrar: 20 s de graça antes
 * da primeira mensagem; depois, a idade máxima da última fotografia/frame. */
export function isBoardExpired(now: number, startedAt: number, lastAt: number | null, staleMs = LQ_STALE_MS) {
  return lastAt == null ? now - startedAt > 20_000 : now - lastAt > staleMs;
}
