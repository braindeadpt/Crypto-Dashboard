"use client";

import { useLocale, useTranslations } from "next-intl";
import { formatNumber, formatPct } from "@/lib/format";
import type { BoardContext } from "@/lib/frente/boardContext";
import { useMotion } from "@/lib/motion/useMotion";

export function FearDial({ value }: { value: number }) {
  const motion = useMotion();
  if (!(value >= 0 && value <= 100)) return null;
  return (
    <svg className="cl-fear-dial" viewBox="0 0 108 59" aria-hidden="true">
      {Array.from({ length: 31 }, (_, i) => (
        <path key={i} transform={`rotate(${i * 6 - 90} 54 53)`} d={`M54 3v${i % 5 ? 9 : 14}`}
          stroke={i < 12 ? "var(--wz-down)" : i > 18 ? "var(--wz-up)" : "var(--wz-muted)"}
          strokeWidth="3" opacity={Math.abs(i / 30 - value / 100) < .12 ? 1 : .48} />
      ))}
      <path d="M51 53L54 13L57 53Z" fill="currentColor" style={{
        transformOrigin: "54px 53px", transform: `rotate(${value * 1.8 - 90}deg)`,
        transition: motion.subdued ? "none" : `transform calc(var(--dur-med) * ${motion.cadence}) var(--ease-out)`,
      }} />
      <circle cx="54" cy="53" r="4" fill="currentColor" />
    </svg>
  );
}

export function FundingScale({ rate }: { rate: number }) {
  const t = useTranslations("frente.desk");
  const locale = useLocale() === "pt" ? "pt" : "en";
  if (!Number.isFinite(rate)) return null;
  const limit = Math.max(25, Math.ceil(Math.abs(rate) / 25) * 25);
  return (
    <div className="cl-funding-scale" title={t("funding", { max: limit })} aria-hidden="true">
      <span>{formatPct(-limit, 0, locale)}</span>
      <div><i className={rate < 0 ? "is-down" : rate > 0 ? "is-up" : ""}
        style={{ transform: `scaleX(${rate / limit})` }} /></div>
      <span>{formatPct(limit, 0, locale)}</span>
    </div>
  );
}

export function EtfHistory({ sessions }: { sessions: BoardContext["context"]["etfSessions"] }) {
  const t = useTranslations("frente");
  const locale = useLocale() === "pt" ? "pt" : "en";
  if (!sessions?.some(({ v }) => v != null)) return null;
  const max = Math.max(...sessions.map(({ v }) => Math.abs(v ?? 0))) || 1;
  return (
    <div className="cl-etf-history" role="group" aria-label={t("desk.sessions", { n: sessions.length })}>
      {sessions.map(({ t: day, v }) => {
        const text = `${day} · ${v == null ? t("vitalNoData") : formatNumber(v * 1e6, locale, { currency: "USD", compact: true, sign: true })}`;
        return (
          <span key={day} title={text} role="img" aria-label={text}>
            {v != null && <i className={v < 0 ? "is-down" : v > 0 ? "is-up" : ""}
              style={{ height: v === 0 ? 1 : `${Math.abs(v) / max * 48}%`, [v > 0 ? "bottom" : "top"]: "50%" }} />}
          </span>
        );
      })}
    </div>
  );
}
