"use client";

import { useLocale, useTranslations } from "next-intl";
import { usePathname, useRouter } from "@/i18n/navigation";

export function LanguageToggle() {
  const locale = useLocale();
  const pathname = usePathname();
  const router = useRouter();
  const t = useTranslations("chrome");

  return (
    <div
      className="site-languages"
      role="group"
      aria-label={t("language")}
    >
      {(["pt", "en"] as const).map((l) => (
        <button
          key={l}
          type="button"
          onClick={() => {
            if (l !== locale) {
              router.replace(pathname + window.location.search + window.location.hash, { locale: l, scroll: false });
            }
          }}
          lang={l}
          aria-label={l === "pt" ? "Português" : "English"}
          aria-pressed={locale === l}
        >
          {l.toUpperCase()}
        </button>
      ))}
    </div>
  );
}
