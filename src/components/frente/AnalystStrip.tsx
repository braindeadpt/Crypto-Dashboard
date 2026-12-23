"use client";

import { useLocale, useTranslations } from "next-intl";
import { formatNumber, formatPct, type FormatLocale } from "@/lib/format";
import type { LqBattleState } from "@/lib/hooks/useLiquidateBattle";
import type { HlTriggersView } from "@/lib/frente/lqTriggers";
import { LqUpdateStatus } from "./LqUpdateStatus";

/** Seta pequena: na fonte mono os triângulos saem enormes e partem as linhas. */
function Ar({ up }: { up: boolean }) {
  return (
    <i className="cl-an-ar" aria-hidden="true">
      {up ? "▲" : "▼"}
    </i>
  );
}

/**
 * Barra de leitura do nível Analista (Warzone, vista Topologia): o que estava escondido nos
 * separadores, numa linha densa por baixo do gráfico. Só dados que chegam do stream; o que
 * falta mostra "—". Cores pelo efeito no preço (▲ verde sobe, ▼ rosa desce).
 */
export function AnalystStrip({
  battle,
  livePrice,
  hlTriggers,
  triggersFailed,
}: {
  battle: LqBattleState;
  livePrice: number | null;
  /** Stops e take-profits pendentes na Hyperliquid (±3 %), da API paga da liquidate.fun. */
  hlTriggers?: HlTriggersView | null;
  triggersFailed?: boolean;
}) {
  const t = useTranslations("frente");
  const locale = useLocale();
  const fl: FormatLocale = locale === "pt" ? "pt" : "en";
  // a unidade ($) está no rótulo de cada célula: os valores ficam curtos para caber numa linha
  const usd = (v: number) => formatNumber(v, fl, { compact: true, decimals: v >= 1e9 ? 2 : 1 });
  const cls = (v: number) => (v >= 0 ? "is-up" : "is-down");

  // 1. fluxo líquido a mercado por janela
  const flow = (["5", "15", "60"] as const).map((k) => {
    const w = battle.flowWindows[k];
    return { k, net: w ? w.b - w.s : null };
  });

  // 2. livro a ±1 %: [compras, vendas] em espera
  const book = battle.rest?.b?.["0.01"] ?? null;
  const bookRatio = book && book[1] > 0 ? book[0] / book[1] : null;

  // 3. grupo de alavancagem mais próximo acima (shorts) e abaixo (longs)
  const levels = (battle.heat?.levels ?? []).filter((l) => !l.swept && l.usd > 0);
  const above = livePrice ? levels.filter((l) => l.p > livePrice).sort((a, b) => a.p - b.p)[0] : undefined;
  const below = livePrice ? levels.filter((l) => l.p < livePrice).sort((a, b) => b.p - a.p)[0] : undefined;
  const dist = (p: number) => (livePrice ? ((p - livePrice) / livePrice) * 100 : 0);

  // 4. OI agregado na última hora e funding anualizado
  const troops = battle.troops;
  const rawOi1h = troops?.oiAll1h;
  const oi1h = typeof rawOi1h === "number" ? rawOi1h : (rawOi1h?.pct ?? troops?.oi1h?.pct ?? null);
  const rawFund = troops?.funding;
  const funding = rawFund != null ? (Math.abs(rawFund) < 0.05 ? rawFund * 1095 * 100 : rawFund) : null;

  // 5. quota de contas long
  const rawLong = troops?.long;
  const longPct = rawLong != null ? Math.max(0, Math.min(100, rawLong > 1 ? rawLong : rawLong * 100)) : null;

  const opt = battle.options;
  const when = battle.lastMessageAt
    ? new Date(battle.lastMessageAt).toLocaleTimeString(locale === "pt" ? "pt-PT" : "en-GB", {
        hour: "2-digit",
        minute: "2-digit",
      })
    : "—";

  // 8. gatilhos da Hyperliquid dentro de ±3 %: o que venderia (▼) e compraria (▲) a mercado ao disparar
  const trig =
    hlTriggers && !hlTriggers.error && hlTriggers.levels.length
      ? hlTriggers.levels.reduce((a, lv) => ({ sell: a.sell + lv.sellUsd, buy: a.buy + lv.buyUsd }), { sell: 0, buy: 0 })
      : null;
  const trigAt = hlTriggers?.snapshotAt && Number.isFinite(Date.parse(hlTriggers.snapshotAt))
    ? new Date(hlTriggers.snapshotAt).toLocaleString(locale === "pt" ? "pt-PT" : "en-GB", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Lisbon" })
    : null;

  return (
    <section
      className="cl-analyst-strip"
      aria-label={t("anAria")}
      title={t("anSource")}
      data-testid="analyst-strip"
    >
      <div className="cl-an-cell">
        <span className="cl-an-k">{t("anFlow")}</span>
        <span className="cl-an-v">
          {flow.map((f) =>
            f.net == null ? (
              <span key={f.k}>—</span>
            ) : (
              <span key={f.k} className={cls(f.net)}>
                <Ar up={f.net >= 0} />
                {usd(Math.abs(f.net))}
              </span>
            ),
          )}
        </span>
      </div>

      <div className="cl-an-cell">
        <span className="cl-an-k">{t("anBook")}</span>
        <span className="cl-an-v">
          {book ? (
            <>
              <span className="is-up">
                <Ar up />
                {usd(book[0])}
              </span>
              <span className="is-down">
                <Ar up={false} />
                {usd(book[1])}
              </span>
              {bookRatio != null &&
                (Math.abs(bookRatio - 1) < 0.05 ? (
                  <span className="cl-an-dim">{t("anBookEven")}</span>
                ) : (
                  <span className={cls(bookRatio - 1)}>
                    {bookRatio > 1
                      ? t("anBookBuy", { x: formatNumber(bookRatio, fl, { decimals: 1 }) })
                      : t("anBookSell", { x: formatNumber(1 / bookRatio, fl, { decimals: 1 }) })}
                  </span>
                ))}
            </>
          ) : (
            "—"
          )}
        </span>
      </div>

      <div className="cl-an-cell">
        <span className="cl-an-k">{t("anNearest")}</span>
        <span className="cl-an-v">
          {above ? (
            <span className="is-up">
              <Ar up />
              {usd(above.usd)} {formatPct(dist(above.p), 1, fl)}
            </span>
          ) : (
            <span>—</span>
          )}
          {below ? (
            <span className="is-down">
              <Ar up={false} />
              {usd(below.usd)} {formatPct(dist(below.p), 1, fl)}
            </span>
          ) : (
            <span>—</span>
          )}
        </span>
      </div>

      <div className="cl-an-cell">
        <span className="cl-an-k">{t("anOi")}</span>
        <span className="cl-an-v">
          {oi1h == null ? (
            <span>—</span>
          ) : (
            <span className={cls(oi1h)}>
              <Ar up={oi1h >= 0} />
              {formatPct(Math.abs(oi1h * 100), 2, fl, false)}
            </span>
          )}
          {funding != null && <span className={cls(funding)}>{formatPct(funding, 1, fl)}</span>}
        </span>
      </div>

      <div className="cl-an-cell">
        <span className="cl-an-k">{t("anAccounts")}</span>
        <span className="cl-an-v">{longPct == null ? "—" : formatPct(longPct, 0, fl, false)}</span>
      </div>

      <div className="cl-an-cell">
        <span className="cl-an-k">{t("anOptions")}</span>
        <span className="cl-an-v">
          {opt?.pain ? (
            <span>
              <span className="cl-an-dim">{t("anPain")}</span> {formatNumber(opt.pain, fl, { decimals: 0 })}
            </span>
          ) : (
            <span>—</span>
          )}
          {opt?.flip ? (
            <span>
              <span className="cl-an-dim">{t("anFlip")}</span> {formatNumber(opt.flip, fl, { decimals: 0 })}
            </span>
          ) : null}
        </span>
      </div>

      <div
        className="cl-an-cell"
        title={`${t("anTrigHint")}${trigAt ? ` ${t("anTrigAt", { time: trigAt })}` : ""}`}
        data-testid="an-hl-triggers"
      >
        <span className="cl-an-k">{t("anTrig")}</span>
        <span className="cl-an-v">
          {trig ? (
            <>
              <span className="is-down">
                <Ar up={false} />
                {usd(trig.sell)}
              </span>
              <span className="is-up">
                <Ar up />
                {usd(trig.buy)}
              </span>
            </>
          ) : (
            "—"
          )}
        </span>
        {(hlTriggers?.paused || triggersFailed) ? (
          <LqUpdateStatus compact at={hlTriggers?.lastGoodAt ?? hlTriggers?.snapshotAt} hasData={!!trig} />
        ) : trigAt ? <span className="cl-an-dim">{t("anTrigAt", { time: trigAt })} {hlTriggers?.late && t("lq.late")}</span> : null}
      </div>

      <div className="cl-an-cell">
        <span className="cl-an-k" suppressHydrationWarning>
          {t("anPremium")} · {when}
        </span>
        <span className="cl-an-v">
          {battle.premium == null ? (
            "—"
          ) : (
            <span className={cls(battle.premium)}>{formatPct(battle.premium * 100, 3, fl)}</span>
          )}
        </span>
      </div>
    </section>
  );
}
