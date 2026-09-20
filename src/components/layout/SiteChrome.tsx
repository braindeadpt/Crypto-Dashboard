"use client";

import { ExpertiseDial } from "@/components/expertise/ExpertiseDial";
import { useExpertise } from "@/components/expertise/ExpertiseProvider";
import { LogoMark } from "@/components/brand/LogoMark";
import { Link, usePathname } from "@/i18n/navigation";
import { cn } from "@/lib/format";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { LanguageToggle } from "./LanguageToggle";
import { ThemeToggle } from "./ThemeToggle";

/**
 * Primary destinations — depth over breadth.
 * `wallet` is reserved (VISION) — shown disabled so the IA already has a slot.
 */
const LINKS: {
  href:
    | "/"
    | "/mercado"
    | "/fluxos"
    | "/defi"
    | "/cadeias"
    | "/casos"
    | "/aprender"
    | "/ferramentas"
    | "/mesa";
  key:
    | "now"
    | "market"
    | "flows"
    | "defi"
    | "chains"
    | "cases"
    | "learn"
    | "tools"
    | "desk";
}[] = [
  { href: "/", key: "now" },
  { href: "/mercado", key: "market" },
  { href: "/fluxos", key: "flows" },
  { href: "/defi", key: "defi" },
  { href: "/cadeias", key: "chains" },
  { href: "/casos", key: "cases" },
  { href: "/aprender", key: "learn" },
  { href: "/ferramentas", key: "tools" },
  { href: "/mesa", key: "desk" },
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
      className="hidden font-mono text-[0.6875rem] tabular-nums text-faint sm:inline"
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

export function SiteHeader() {
  const t = useTranslations("nav");
  const meta = useTranslations("meta");
  const pathname = usePathname();
  const { level } = useExpertise();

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
      className="sticky top-0 z-40 w-full bg-bg-elevated print:hidden"
      style={{ viewTransitionName: "site-header" }}
    >
      <div className="obs-shell flex items-center justify-between gap-2 section-pad py-2.5 sm:gap-4 sm:py-3">
        <Link
          href="/"
          transitionTypes={["nav-back"]}
          className="flex min-w-0 shrink items-center gap-2 sm:gap-3"
        >
          <LogoMark className="h-7 w-7 shrink-0 sm:h-8 sm:w-8" />
          <span className="min-w-0 leading-tight">
            <span className="block font-display text-[1.05rem] leading-tight text-ink sm:text-title">
              CLAREZA{" "}
              <span className="text-accent">Crypto</span>
            </span>
            <span className="site-chrome__brand-tag text-label text-faint">
              {meta("tagline")}
            </span>
          </span>
        </Link>
        <div className="flex shrink-0 items-center gap-1 sm:gap-2">
          <LisbonClock />
          <ExpertiseDial compact />
          <ThemeToggle />
          <LanguageToggle />
        </div>
      </div>
      <nav
        className="obs-shell scroll-x nav-fade flex gap-0 border-t border-line section-pad"
        aria-label={t("aria")}
      >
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
              className={cn(
                "shrink-0 border-b-2 px-3 py-2.5 text-label transition",
                active
                  ? "border-accent text-accent"
                  : link.key === "desk" && level === "analyst"
                    ? "border-transparent text-accent"
                    : "border-transparent text-faint hover:text-muted",
              )}
            >
              {t(link.key)}
            </Link>
          );
        })}
      </nav>
      <div className="rule-double" aria-hidden />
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
            <LogoMark className="h-6 w-6" />
            CLAREZA <span className="text-accent">Crypto</span>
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
          </p>
        </div>
        <p className="text-label text-faint">{t("footerNote")}</p>
      </div>
    </footer>
  );
}
