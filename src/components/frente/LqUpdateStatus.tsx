"use client";

import { useLocale, useTranslations } from "next-intl";

export function LqUpdateStatus({ at, hasData }: { at?: string | null; hasData: boolean }) {
  const t = useTranslations("lqUpdate");
  const locale = useLocale();
  const valid = at && Number.isFinite(Date.parse(at));
  const time = valid
    ? new Date(at).toLocaleString(locale === "pt" ? "pt-PT" : "en-GB", {
        day: "2-digit", month: "2-digit", year: "numeric",
        hour: "2-digit", minute: "2-digit", timeZone: "Europe/Lisbon",
      })
    : null;
  return (
    <p role="status" className="font-mono text-[0.75rem] text-muted">
      {t("paused")}{!hasData ? ` · ${t("empty")}` : time ? ` · ${t("last", { time })}` : ""}
    </p>
  );
}
