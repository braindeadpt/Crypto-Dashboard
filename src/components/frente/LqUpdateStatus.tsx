"use client";

import { useLocale, useTranslations } from "next-intl";

export function LqUpdateStatus({ at, hasData, compact = false }: { compact?: boolean; at?: string | null; hasData: boolean }) {
  const t = useTranslations("lqUpdate");
  const locale = useLocale();
  const valid = at && Number.isFinite(Date.parse(at));
  const time = valid
    ? new Date(at).toLocaleString(locale === "pt" ? "pt-PT" : "en-GB", {
        day: "2-digit", month: "2-digit", year: "numeric",
        hour: "2-digit", minute: "2-digit", timeZone: "Europe/Lisbon",
      })
    : null;
  const description = t("paused") + (!hasData ? ` · ${t("empty")}` : time ? ` · ${t("last", { time })}` : "");
  if (compact) {
    return (
      <span role="status" className="cl-an-dim text-xs" title={description}>
        <span className="sr-only">{description}</span>
        <span aria-hidden="true">
          {t("short")}
          {hasData && time && <><br />{time.slice(0, 5)} {time.slice(-5)}</>}
        </span>
      </span>
    );
  }
  return (
    <p role="status" className="font-mono text-[0.75rem] text-muted">
      {description}
    </p>
  );
}
