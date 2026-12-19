"use client";

import { Fragment, useState, type ReactNode } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useExpertise } from "@/components/expertise/ExpertiseProvider";
import type { WalletView } from "@/lib/data/etherscan";
import { filterPositions, positions, type Position, type PositionFilter } from "@/lib/wallet/positions";
import { formatNumber, formatPct, priceDecimals } from "@/lib/format";
import s from "./Holdings.module.css";

const filters: PositionFilter[] = ["all", "priced", "unpriced", "estimated"];
const palette = ["var(--accent)", "var(--up)", "var(--warn)", "var(--muted)"];

export function WalletHoldings({view, explorer, summary, facts, children, qty, usd}: {
  view: WalletView;
  explorer: string;
  summary: ReactNode;
  facts: ReactNode;
  children: ReactNode;
  qty: (amount: number) => string;
  usd: (amount: number) => string;
}) {
  const t = useTranslations("carteira");
  const fl = useLocale() === "pt" ? "pt" : "en";
  const { show } = useExpertise();
  const [picked, setPicked] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<PositionFilter>("all");
  const [expanded, setExpanded] = useState(false);
  const rows = positions(view, t("an.nativeRow"));
  const priced = rows.filter(r => r.value !== null);
  const leaders = rows.filter(r => r.share !== null && r.share > 0).slice(0, 4);
  const selected = rows.find(r=>r.key===picked);
  const sum = leaders.reduce((v,r) => v + (r.share ?? 0), 0);
  // A resposta pode omitir posições pequenas. O denominador é o total da fonte.
  const remainder = Math.max(0, 1 - sum);
  const limit = show("walletLab") ? 12 : 6;
  const initial = rows.filter(r => r.key === "native" || r.value !== null).slice(0, limit);
  const searching = filter !== "all" || query.trim() !== "";
  const visible = searching ? filterPositions(rows, query, filter) : expanded ? rows : initial;
  const percent = (v: number | null) => v == null ? "—" : v > 0 && v < .001
    ? "< " + formatPct(.1, 1, fl, false) : formatPct(v * 100, 1, fl, false);
  const price = (r: Position) => r.price == null ? "—" :
    formatNumber(r.price, fl, {currency:"USD", decimals: priceDecimals(r.price)});
  const value = (r: Position) => r.value == null ? "—" :
    r.value > 0 && r.value < .01 ? "< " + usd(.01) : usd(r.value);
  const badge = (r: Position) => t(r.exact ? "an.badgeExact" : "an.badgeEst");
  const color = (r: Position) => palette[leaders.indexOf(r)] ?? "var(--line-strong)";
  function reset() {
    setQuery("");
    setFilter("all");
    setPicked(null);
    setExpanded(false);
  }
  function toggle(r: Position) {
    setPicked(picked === r.key ? null : r.key);
  }

  return <>
    <section className={s.hero} data-testid="wallet-hero">
      <div className={s.overview}>
        <div className={s.summary}>
          {summary}
          <div className={s.jumps}>
            <button type="button" onClick={()=>document.getElementById("wallet-positions")?.scrollIntoView()}>{t("an.posTitle")} ↓</button>
            <button type="button" onClick={()=>document.getElementById("wallet-activity")?.scrollIntoView()}>{t("hold.activityJump")} ↓</button>
          </div>
        </div>
        <div className={s.allocation}>
          <div className={s.heading}>
            <h2>{t("an.compTitle")}</h2>
            <span>{t("hold.coverage", {n: priced.length, total: rows.length})}</span>
          </div>
          {leaders.length && sum <= 1.000001 ? <>
            <div className={s.bar} aria-hidden="true">
              {leaders.map(r => <i key={r.key} style={{width:(r.share ?? 0) * 100 + "%", backgroundColor:color(r)}} />)}
            </div>
            <div className={s.key}>
              {leaders.map(r => <button key={r.key} type="button" data-testid="allocation-pick"
                aria-pressed={picked === r.key} aria-controls="wallet-positions"
                onClick={() => {reset(); toggle(r);}}>
                <i style={{backgroundColor:color(r)}} />
                <b>{r.symbol}</b><span>{percent(r.share)}</span>
              </button>)}
            </div>
            {remainder > .000001 && <p>{t("hold.remainder")} · {percent(remainder)}</p>}
          </> : <p>{t("hold.noAllocation")}</p>}
          <p role="status">{selected ?
            <strong>{qty(selected.amount)} {selected.symbol} · {value(selected)} · {badge(selected)}</strong> :
            view.chainId !== "btc" ? t("hold.coverageNote") : null}</p>
        </div>
      </div>
      {facts}
    </section>
    {children}
    <section className={s.panel} id="wallet-positions" data-testid="wallet-positions">
      <div className={s.tools}>
        <h2>{t("an.posTitle")}</h2>
        {rows.length > 1 && <div className={s.inputs}>
          <input type="search" data-testid="position-search" placeholder={t("hold.search")} aria-label={t("hold.search")}
            value={query} onChange={e=>{setQuery(e.target.value); setPicked(null);}}/>
          <select data-testid="position-filter" aria-label={t("hold.filter")} value={filter}
            onChange={e=>{setFilter(e.target.value as PositionFilter); setPicked(null);}}>
            {filters.map(f=><option key={f} value={f}>{t(`hold.${f}`)}</option>)}
          </select>
          {searching && <button type="button" data-testid="position-reset" onClick={reset}>{t("hold.reset")}</button>}
        </div>}
      </div>
      <table className={s.table}>
        <thead><tr>
          <th>{t("an.colAsset")}</th>
          <th>{t("an.colQty")}</th>
          <th className={s.wide}>{t("an.colPrice")}</th>
          <th>{t("an.colValue")}</th>
          <th className={s.wide}>{t("an.colShare")}</th>
        </tr></thead>
        <tbody>
          {visible.map(r=>{
            const active = picked === r.key;
            const native = r.key === "native";
            return <Fragment key={r.key}>
              <tr data-testid="position-row" data-picked={active}>
                <td>
                  <button className={s.asset} type="button" data-testid="position-toggle" aria-expanded={active} onClick={()=>toggle(r)}>
                    <svg width="13" height="13" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="m3 6 5 5 5-5"/></svg>
                    <span><b>{r.symbol.slice(0,14)}</b>
                      {!native && <em>{badge(r)}</em>}
                      {r.value == null && <em className={s.warn}>{t(r.suspect ? "an.badgeSpam" : "an.badgeNoPrice")}</em>}
                      <small>{r.name}</small>
                    </span>
                  </button>
                </td>
                <td>{qty(r.amount)}</td>
                <td className={s.wide}>{price(r)}</td>
                <td><strong>{value(r)}</strong><small className={s.mobile}>{percent(r.share)}</small></td>
                <td className={s.wide}>
                  <div className={s.weight}><span><i style={{width:Math.min(1,r.share ?? 0)*100+"%",backgroundColor:color(r)}}/></span>{percent(r.share)}</div>
                </td>
              </tr>
              {active && <tr><td className={s.detail} colSpan={5} data-testid="position-detail">
                <div>
                  <b>{r.symbol}{r.name && " · "+r.name}</b>
                  <span>{t("an.colQty")} {formatNumber(r.amount, fl, {decimals:8})}</span>
                  <span>{t("an.colPrice")} {price(r)}</span>
                  <span>{t("an.colShare")} {percent(r.share)}</span>
                  <span>{badge(r)}</span>
                </div>
                {!native && <p>{t("hold.contract")} · {r.key}</p>}
                {!native && !r.suspect && /^0x[0-9a-f]{40}$/i.test(r.key) &&
                  <a href={explorer+"/token/"+r.key} target="_blank" rel="noopener noreferrer">{t("hold.explorer")} ↗</a>}
              </td></tr>}
            </Fragment>;
          })}
        </tbody>
      </table>
      {!visible.length && <p role="status">{t("hold.none")}</p>}
      {!searching && initial.length < rows.length && <button type="button" className={s.more}
        aria-expanded={expanded} onClick={()=>{setExpanded(!expanded); setPicked(null);}}>
        {expanded ? t("an.posLess") : t("an.posMore",{n:rows.length})}
      </button>}
      <p>{view.chainId === "btc" ? t("tokensBtc") : t("an.posHint", {n:view.tokenScan.rows})}</p>
    </section>
  </>;
}
