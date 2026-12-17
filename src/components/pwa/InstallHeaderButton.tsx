"use client";

import { ControlIcon } from "@/components/brand/ControlIcon";
import { Link, usePathname } from "@/i18n/navigation";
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
      aria-current={active ? "page" : undefined}
      className="site-install"
    >
      <ControlIcon name="install" />
      <span>{t("install")}</span>
    </Link>
  );
}
