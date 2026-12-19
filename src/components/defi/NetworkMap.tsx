"use client";

import { useState, type CSSProperties } from "react";
import { useLocale, useTranslations } from "next-intl";
import { deltaClass, formatNumber, formatPct } from "@/lib/format";
import { useMotion } from "@/lib/motion/useMotion";
import type { DefiSnapshot } from "@/lib/types";
import s from "./NetworkMap.module.css";

type Selection = { side: "chain" | "protocol"; key: string };
const position = (i: number, count: number) => 1000 * (i + .5) / count;
const tint = (i: number) => ({ "--network": `var(--chain-${i})` }) as CSSProperties;

export function NetworkMap({ chains, protocols }: Pick<DefiSnapshot, "chains" | "protocols">) {
  const t = useTranslations("defi");
  const lang = useLocale() === "pt" ? "pt" : "en";
  const { subdued } = useMotion();
  const money = (n: number) => formatNumber(n, lang, { compact: true, decimals: 1, currency: "USD" });
  const [picked, setPicked] = useState<Selection | null>(null);
  const [hover, setHover] = useState<Selection | null>(null);
  const active = hover ?? picked;
  const total = chains.reduce((sum, item) => sum + item.tvl, 0);
  const links = chains.flatMap((c, i) => protocols.flatMap((p, j) => {
    if (!p.chains.includes(c.name)) return [];
    return [{i, j, chain: c.name, slug: p.slug}];
  }));
  const shown = links.filter(edge => !active ||
    (active.side === "chain" ? edge.chain === active.key : edge.slug === active.key));
  const title = active?.side === "protocol" ? protocols.find(p => p.slug === active.key)?.name : active?.key;
  function attrs(side: Selection["side"], key: string) {
    const chosen = picked?.side === side && picked.key === key;
    const related = shown.some(l => (side === "chain" ? l.chain : l.slug) === key);
    const selected = active?.side === side && active.key === key;
    return {
      "aria-pressed": chosen,
      "data-current": selected,
      "data-muted": !!active && !related && !selected,
      onClick: () => { setPicked(chosen ? null : {side, key}); setHover(null); },
      onPointerEnter: (e: React.PointerEvent) => { if (e.pointerType === "mouse") setHover({side, key}); },
      onPointerLeave: () => setHover(null),
    };
  }
  if (!chains.length || !protocols.length) return <p>{t("mapEmpty")}</p>;
  return <div data-testid="defi-map" className={s.wrap} data-still={subdued}
    onKeyDown={e => { if (e.key === "Escape") { setPicked(null); setHover(null); } }}>
    <div className={s.caption}>
      <span>{t("networkShare", { n: chains.length })}</span>
      <span>{t("protocolTvl")}</span>
    </div>
    <div className={s.field} style={{ "--rows": Math.max(chains.length, protocols.length) } as CSSProperties}>
      <div className={s.chains}>
        {chains.map((c,i) => {
          const share = total ? c.tvl / total * 100 : 0;
          return <button type="button" key={c.name} {...attrs("chain",c.name)} style={tint(i)}
            data-testid="defi-chain">
            <span className={s.label}>{c.name}</span>
            <span className={s.value}>{money(c.tvl)}</span>
            <span className={s.share}>{total ? formatPct(share, 1, lang, false) : "—"}</span>
            <span className={s.track} aria-hidden="true"><i style={{width: share + "%"}}/></span>
          </button>;
        })}
      </div>
      <svg className={s.edges} viewBox="0 0 640 1000" preserveAspectRatio="none" aria-hidden="true">
        {links.map(edge => {
          const y = position(edge.i, chains.length);
          const z = position(edge.j, protocols.length);
          const d = `M0 ${y} C 260 ${y} 380 ${z} 640 ${z}`;
          return <g key={edge.chain + ":" + edge.slug} style={tint(edge.i)}
            data-mode={!active ? "all" : shown.includes(edge) ? "active" : "muted"}>
            <path vectorEffect="non-scaling-stroke" d={d} />
            <path vectorEffect="non-scaling-stroke" d={d} strokeDasharray="1 23" strokeLinecap="round" />
          </g>;
        })}
      </svg>
      <div className={s.protocols}>
        {protocols.map(p => <button type="button" key={p.slug} {...attrs("protocol", p.slug)} data-testid="defi-protocol">
          <span className={s.label}>{p.name}</span>
          <span className={s.value}>{money(p.tvl)}</span>
          <span className={p.change1d == null ? s.share : deltaClass(p.change1d)}>
            {p.change1d == null ? "—" : formatPct(p.change1d, 1, lang)}
          </span>
        </button>)}
      </div>
    </div>
    <div className={s.footer}>
      <span role="status">{title ? <><b>{title}</b> · {t("connections",{n:shown.length})}</> : t("explore")}</span>
      {picked && <button type="button" data-testid="defi-reset" onClick={() => {setPicked(null); setHover(null);}}>{t("resetMap")} ×</button>}
      <span>{t("mapScope")}</span>
    </div>
  </div>;
}
