"use client";

import { ExpertiseDial } from "@/components/expertise/ExpertiseDial";
import { LogoMark } from "@/components/brand/LogoMark";
import { Link, usePathname } from "@/i18n/navigation";
import { cn } from "@/lib/format";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { InstallHeaderButton } from "@/components/pwa/InstallHeaderButton";
import "@/components/pwa/installBus";
import { LanguageToggle } from "./LanguageToggle";
import { ThemeToggle } from "./ThemeToggle";

/**
 * Primary destinations — depth over breadth.
 * `wallet` is reserved (VISION) — shown disabled so the IA already has a slot.
 */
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

/** Links da nav — sentence case 13px (F2b; sem uppercase eyebrow). */
function NavLinks({
  pathname,
  t,
  mobile = false,
}: {
  pathname: string;
  t: ReturnType<typeof useTranslations>;
  mobile?: boolean;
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
            className={cn(
              "shrink-0 rounded-md text-[0.8125rem] transition",
              mobile ? "px-3 py-2" : "px-2.5 py-1",
              active
                ? "bg-[color-mix(in_srgb,var(--ink)_10%,transparent)] font-medium text-ink"
                : "text-faint hover:text-ink",
            )}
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
      className={cn(
        "sticky top-0 z-40 w-full print:hidden",
        pathname === "/" ? "cl-site-header" : "bg-bg-elevated desk-site-header",
      )}
      style={{ viewTransitionName: "site-header" }}
    >
      {/* F2b — uma linha de 52px: marca, nav centrada, dial+tema+locale.
          A Sala mede --header-h para caber no ecrã; em mobile a nav passa
          para uma segunda linha com scroll horizontal. */}
      <div className="obs-shell flex h-[52px] items-center justify-between gap-3 section-pad">
        <Link
          href="/"
          transitionTypes={["nav-back"]}
          title={meta("tagline")}
          className="group flex shrink-0 items-center gap-2.5"
        >
          <LogoMark className="h-7 w-7 shrink-0 transition-transform duration-200 group-hover:scale-[1.04]" />
          <span className="font-display text-[0.98rem] font-bold tracking-[0.09em] text-ink">
            CLAREZA
          </span>
        </Link>
        <nav
          className="hidden items-center gap-1 min-[900px]:flex"
          aria-label={t("aria")}
        >
          <NavLinks pathname={pathname} t={t} />
        </nav>
        <div className="flex shrink-0 items-center gap-1.5">
          <LisbonClock />
          <InstallHeaderButton />
          <ExpertiseDial compact />
          <ThemeToggle />
          <LanguageToggle />
        </div>
      </div>
      <nav
        className="scroll-x nav-fade flex gap-0 border-t border-line section-pad min-[900px]:hidden"
        aria-label={t("aria")}
      >
        <NavLinks pathname={pathname} t={t} mobile />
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
            <span className="tracking-[0.06em]">CLAREZA</span>{" "}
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
