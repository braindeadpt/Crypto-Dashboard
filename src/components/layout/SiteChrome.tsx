"use client";

import { ExpertiseDial } from "@/components/expertise/ExpertiseDial";
import { Wordmark } from "@/components/brand/LogoMark";
import { Link, usePathname } from "@/i18n/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { InstallHeaderButton } from "@/components/pwa/InstallHeaderButton";
import "@/components/pwa/installBus";
import { LanguageToggle } from "./LanguageToggle";
import { ThemeToggle } from "./ThemeToggle";
import { SiteIndex } from "./SiteIndex";

const LINKS: {
  href: "/" | "/mercado" | "/fluxos" | "/defi" | "/aprender" | "/ferramentas";
  key: "now" | "market" | "flows" | "defi" | "learn" | "tools";
}[] = [
  { href: "/", key: "now" },
  { href: "/mercado", key: "market" },
  { href: "/fluxos", key: "flows" },
  { href: "/defi", key: "defi" },
  { href: "/aprender", key: "learn" },
  { href: "/ferramentas", key: "tools" },
];

/** Relógio de Lisboa no header (F2) — mono 11, actualiza ao minuto. */
function LisbonClock() {
  const t = useTranslations("sala");
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    const tick = () => setNow(new Date());
    tick();
    const delay = 60_000 - (Date.now() % 60_000);
    let iv: ReturnType<typeof setInterval> | null = null;
    const to = setTimeout(() => {
      tick();
      iv = setInterval(tick, 60_000);
    }, delay);
    return () => {
      clearTimeout(to);
      if (iv) clearInterval(iv);
    };
  }, []);
  return (
    <span
      className="site-clock"
      suppressHydrationWarning
      title={t("clockTz")}
    >
      {now != null
        ? `${new Intl.DateTimeFormat("pt-PT", {
            hour: "2-digit",
            minute: "2-digit",
            timeZone: "Europe/Lisbon",
          }).format(now)} ${t("clockSuffix")}`
        : ""}
    </span>
  );
}

/** Links da nav — sentence case 13px (F2b; sem uppercase eyebrow). */
function NavLinks({
  pathname,
  t,
}: {
  pathname: string;
  t: ReturnType<typeof useTranslations>;
}) {
  return (
    <>
      {LINKS.map((link) => {
        const active =
          link.href === "/"
            ? pathname === "/"
            : pathname.startsWith(link.href);
        return (
          <Link
            key={link.href}
            href={link.href}
            transitionTypes={[link.href === "/" ? "nav-back" : "nav-forward"]}
            aria-current={active ? "page" : undefined}
          >
            {t(link.key)}
          </Link>
        );
      })}
    </>
  );
}

export function SiteHeader() {
  const t = useTranslations("nav");
  const meta = useTranslations("meta");
  const pathname = usePathname();

  /* --header-h medido — a Sala encaixa no ecrã sem scroll (F2). */
  const headerRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = headerRef.current;
    if (!el) return;
    const set = () =>
      document.documentElement.style.setProperty(
        "--header-h",
        `${el.offsetHeight}px`,
      );
    set();
    const ro = new ResizeObserver(set);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return (
    <header
      ref={headerRef}
      className={`site-header sticky top-0 z-40 print:hidden ${pathname === "/" ? "cl-site-header" : "desk-site-header"}`}
      style={{ viewTransitionName: "site-header" }}
    >
      <div className="site-bar">
        <Link href="/" transitionTypes={["nav-back"]} title={meta("tagline")}>
          <Wordmark />
        </Link>
        <nav className="site-nav scroll-x" aria-label={t("aria")}>
          <NavLinks pathname={pathname} t={t} />
        </nav>
        <div className="site-preferences">
          <LisbonClock />
          <InstallHeaderButton />
          <SiteIndex />
          <ExpertiseDial compact />
          <ThemeToggle />
          <LanguageToggle />
        </div>
      </div>
    </header>
  );
}

export function SiteFooter() {
  const meta = useTranslations("meta");
  const t = useTranslations("chrome");
  const pathname = usePathname();
  /* F2 — a Sala cabe num ecrã; o rodapé editorial não tem lugar na entrada. */
  if (pathname === "/") return null;
  return (
    <footer className="w-full bg-bg-elevated print:hidden">
      <div className="rule-double" aria-hidden />
      <div className="obs-shell flex flex-col gap-3 section-pad py-10 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="flex items-center gap-2.5 font-display text-title text-ink">
            <Wordmark />
            <span className="font-normal text-muted">Crypto</span>
          </p>
          <p className="mt-2 max-w-xl text-meta text-muted">{meta("disclaimer")}</p>
          <p className="mt-3 flex gap-4">
            <Link href="/estilo" className="text-label text-faint hover:text-accent">
              {t("styleGuide")}
            </Link>
            <Link
              href="/metodologia"
              className="text-label text-faint hover:text-accent"
            >
              {t("methodology")}
            </Link>
            <Link
              href="/instalar"
              className="text-label text-faint hover:text-accent"
            >
              {t("install")}
            </Link>
          </p>
        </div>
        <p className="text-label text-faint">{t("footerNote")}</p>
      </div>
    </footer>
  );
}
