"use client";

import { Link, usePathname } from "@/i18n/navigation";
import { cn } from "@/lib/format";
import { useTranslations } from "next-intl";

export function InstallHeaderButton() {
  const t = useTranslations("nav");
  const pathname = usePathname();
  const active = pathname.startsWith("/instalar");

  return (
    <Link
      href="/instalar"
      transitionTypes={["nav-forward"]}
      title={t("install")}
      aria-label={t("install")}
      className={cn(
        "flex h-8 items-center gap-1.5 border px-2 text-[0.75rem] transition",
        active
          ? "border-accent bg-accent-dim text-accent"
          : "border-line text-faint hover:border-line-strong hover:text-ink",
      )}
    >
      <svg
        viewBox="0 0 16 16"
        className="h-3.5 w-3.5"
        fill="none"
        aria-hidden="true"
      >
        <rect
          x="4.25"
          y="1.75"
          width="7.5"
          height="12.5"
          rx="1.4"
          stroke="currentColor"
          strokeWidth="1.2"
        />
        <path
          d="M8 4.25v5.2M5.9 7.35 8 9.45l2.1-2.1"
          stroke="currentColor"
          strokeWidth="1.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M6.6 12.2h2.8"
          stroke="currentColor"
          strokeWidth="1.2"
          strokeLinecap="round"
        />
      </svg>
      <span className="hidden xl:inline">{t("install")}</span>
    </Link>
  );
}
