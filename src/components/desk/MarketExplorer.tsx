"use client";

import { Fragment, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { isFrenteCoin } from "@/lib/frente/coins";
import { deltaClass, formatNumber, formatPct, priceDecimals, type FormatLocale } from "@/lib/format";
import type { MarketFilter, SortKey } from "@/lib/data/marketRows";
import type { BubbleAsset } from "@/components/board/MarketBubbles";
import { Sparkline } from "@/components/board/Sparkline";
import { CompareTrend } from "./CompareTrend";
import s from "./MarketExplorer.module.css";

const filters: MarketFilter[] = ["all","up","down","nonstable","stable"];
const columns: SortKey[] = ["name","price","change1h","change24h","change7d","marketCap","volume24h"];
const metrics = columns.slice(1);
type Controls = {
  sort: SortKey;
  asc: boolean;
  onSort: (key: SortKey) => void;
};
type Picks = {
  selected: BubbleAsset[];
  toggle: (asset: BubbleAsset) => void;
};

function reading(asset: BubbleAsset, key: SortKey, fl: FormatLocale) {
  const value = asset[key];
  if (typeof value !== "number" || !Number.isFinite(value)) return "—";
  if (key === "change24h" && asset.missingChange24h) return "—";
  if (key === "change1h" || key === "change24h" || key === "change7d")
    return <span className={Math.abs(value) < .005 ? s.flat : deltaClass(value)}>{formatPct(value,2,fl)}</span>;
  if (key === "price") return formatNumber(value,fl,{currency:"USD",decimals:priceDecimals(value)});
  return value > 0 ? formatNumber(value,fl,{currency:"USD",compact:true,decimals:1}) : "—";
}

export function MarketFilters({query, onQuery, filter, onFilter, map, equal, setEqual, sort, asc, onSort}: Controls & {
  query:string; onQuery:(q:string) => void; filter:MarketFilter; onFilter:(key:MarketFilter)=>void;
  map:boolean; equal:boolean; setEqual:(value:boolean)=>void;
}) {
  const t = useTranslations("market");
  return <div className={s.filters}>
    <label className={s.search}>
      <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
        <circle cx="8" cy="8" r="5.8"/><path d="m12 12 6 6"/>
      </svg>
      <input type="search" aria-label={t("filterAsset")} value={query} onChange={e=>onQuery(e.target.value)} placeholder={t("filterAsset")} />
    </label>
    <div className={s.segments} role="group" aria-label={t("filtersTitle")}>
      {filters.map(key=><button key={key} type="button" aria-pressed={key === filter} onClick={()=>onFilter(key)}>{t(`filters.${key}`)}</button>)}
    </div>
    <select className={s.mobile} aria-label={t("filtersTitle")} value={filter} onChange={e=>onFilter(e.target.value as MarketFilter)}>
      {filters.map(key=><option key={key} value={key}>{t(`filters.${key}`)}</option>)}
    </select>
    {map ? <div className={s.sizing} role="group" aria-label={t("mapSize")}>
      {[false,true].map(mode=><button key={String(mode)} type="button" data-testid={mode ? "map-equal" : "map-cap"} aria-pressed={equal === mode}
        onClick={()=>setEqual(mode)}>{t(mode ? "sameSize":"byCap")}</button>)}
    </div> : <div className={s.mobileSort}>
      <select value={sort} aria-label={t("sortBy")} onChange={e=>onSort(e.target.value as SortKey)}>
        {columns.map(key=><option key={key} value={key}>{t(`metrics.${key}`)}</option>)}
      </select>
      <button type="button" aria-label={t("reverse")} onClick={()=>onSort(sort)}>{asc ? "↑" : "↓"}</button>
    </div>}
  </div>;
}

export function PickButton({asset,selected,toggle,full=false}: Picks & {asset:BubbleAsset;full?:boolean}) {
  const t=useTranslations("market");
  const checked=selected.some(a=>a.id===asset.id);
  const title=t(checked ? "unpick" : "pick",{name:asset.name});
  return <button type="button" data-testid="compare-asset" className={s.pick} aria-label={title} title={title}
    aria-pressed={checked} disabled={!checked && selected.length>=3} onClick={()=>toggle(asset)}>
    <svg aria-hidden="true" width="17" height="17" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      <path d={checked ? "M3 9 7 13 15 5" : "M9 3v12M3 9h12"}/>
    </svg>
    {full && t(checked ? "inCompare" : "compare")}
  </button>;
}

export function MarketList({rows, sort, asc, onSort, selected, toggle}: Controls & Picks & {rows: BubbleAsset[]}) {
  const t=useTranslations("market");
  const fl=useLocale()==="pt" ? "pt" : "en";
  const [detail,setDetail]=useState<string | null>(null);
  return <table className={s.list}>
    <thead><tr>
      <th aria-label={t("compare")}>+</th>
      {columns.map(key=><th key={key} data-col={key} aria-sort={sort!==key?"none":asc?"ascending":"descending"}>
        <button type="button" data-testid={`sort-${key}`} onClick={()=>onSort(key)}>
          {t(`metrics.${key}`)}<i aria-hidden>{sort===key ? (asc?"↑":"↓") : "↕"}</i>
        </button>
      </th>)}
      <th data-col="spark">{t("spark")}</th>
    </tr></thead>
    <tbody>{rows.map(a=>{
      const sym=a.symbol.toUpperCase();
      const expanded=detail===a.id;
      const canLink=a.assetClass==="crypto" && isFrenteCoin(sym);
      return <Fragment key={a.id}>
        <tr data-picked={selected.some(x=>x.id===a.id)} data-testid="market-row">
          <td><PickButton asset={a} selected={selected} toggle={toggle}/></td>
          <td data-col="name">
            <button type="button" className={s.identity} onClick={()=>setDetail(expanded?null:a.id)} aria-expanded={expanded}>
              <span><b>{sym}</b>{a.preIpo && <em>{t("privateToken")}</em>}<small>{a.name}{a.issuer ? " · "+a.issuer : ""}</small></span>
              <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="m3 6 5 5 5-5"/></svg>
            </button>
          </td>
          {metrics.map(key=><td key={key} data-col={key}>{reading(a,key,fl)}</td>)}
          <td data-col="spark">{a.sparkline7d && a.sparkline7d.length>2 ?
            <Sparkline height={32} points={a.sparkline7d} up={a.sparkline7d[a.sparkline7d.length-1] >= a.sparkline7d[0]}/> : "—"}</td>
        </tr>
        {expanded && <tr><td className={s.detail} colSpan={9}>
          <div>
            <b>{a.name} · {sym}</b>
            {canLink && <Link href={`/?moeda=${sym}`}>Warzone ↗</Link>}
            {a.preIpo && <small>{t("privateNote")}</small>}
          </div>
          <dl>{metrics.map(key=><div key={key}><dt>{t(`metrics.${key}`)}</dt><dd>{reading(a,key,fl)}</dd></div>)}</dl>
          {a.sparkline7d && a.sparkline7d.length>2 && <div className={s.mini}>{t("spark")}<Sparkline height={44} points={a.sparkline7d} up={a.sparkline7d[a.sparkline7d.length-1] >= a.sparkline7d[0]}/></div>}
        </td></tr>}
      </Fragment>;
    })}</tbody>
  </table>;
}

export function CompareTray({selected,toggle,clear,source}: Picks & {clear:()=>void;source:string}) {
  const t=useTranslations("market");
  const fl=useLocale()==="pt" ? "pt" : "en";
  const dialog=useRef<HTMLDialogElement>(null);
  if (!selected.length) return null;
  return <div className={s.tray}>
    <div className={s.tokens}>{selected.map(a=><button type="button" key={a.id} onClick={()=>toggle(a)} aria-label={t("unpick",{name:a.name})}>
      <b>{a.symbol.toUpperCase()}</b> ×</button>)}</div>
    <span role="status">{t(selected.length===1 ? "oneMore" : "compareCount",{n:selected.length})}</span>
    <button className={s.clear} type="button" onClick={clear}>{t("clear")}</button>
    <button data-testid="open-comparison" className={s.open} type="button" disabled={selected.length<2} onClick={()=>dialog.current?.showModal()}>{t("compare")} ({selected.length}/3)</button>
    <dialog ref={dialog} data-testid="asset-comparison" className={s.dialog} aria-labelledby="compare-title"
      onKeyDown={e=>{if(e.key==="Escape") e.stopPropagation();}}>
      <div className={s.dialogHead}>
        <h2 id="compare-title">{t("compareTitle")}</h2>
        <button type="button" aria-label={t("closeCompare")} onClick={()=>dialog.current?.close()}>×</button>
      </div>
      <div className={s.sheet} style={{"--columns":selected.length} as React.CSSProperties}>
        {selected.map(a=><div key={a.id} className={s.coin}>
          <b>{a.symbol.toUpperCase()}</b>
          <small>{a.name}{a.issuer ? " · "+a.issuer : ""}{a.preIpo ? " · "+t("privateToken") : ""}</small>
        </div>)}
        {metrics.map(key=><Fragment key={key}>
          <div className={s.measure}>{t(`metrics.${key}`)}</div>
          {selected.map(a=><div key={a.id}>{reading(a,key,fl)}</div>)}
        </Fragment>)}
      </div>
      {selected.length>1 && <CompareTrend assets={selected}/>}
      {selected.some(a=>a.preIpo) && <p>{t("privateNote")}</p>}
      <p>{source}</p>
    </dialog>
  </div>;
}
