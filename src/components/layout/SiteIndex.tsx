"use client";

import { ControlIcon } from "@/components/brand/ControlIcon";
import { Link } from "@/i18n/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import styles from "./SiteIndex.module.css";

const entries = [
  ["observe", [["/", "nav.now"], ["/mercado", "nav.market"], ["/fluxos", "nav.flows"],
    ["/fluxos/rio", "directory.venues"], ["/defi", "nav.defi"], ["/cadeias", "nav.chains"], ["/mesa", "nav.desk"]]],
  ["read", [["/brief", "brief.title"], ["/casos", "nav.cases"], ["/aprender", "nav.learn"],
    ["/aprender#tecnologias", "contexto.tabTech"], ["/aprender#ciclo", "contexto.tabCycle"],
    ["/aprender#atlas", "directory.atlas"]]],
  ["consult", [["/ferramentas", "nav.tools"], ["/ferramentas#impostos", "carteira.tabTax"],
    ["/instalar", "nav.install"], ["/metodologia", "chrome.methodology"], ["/estilo", "chrome.styleGuide"]]],
] as const;

const normalize = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();

export function SiteIndex() {
  const t = useTranslations();
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [query, setQuery] = useState("");
  const q = normalize(query);
  const groups = entries.map(([group, items]) => ({
    group,
    links: items.filter(([href, key]) => normalize(t(key) + " " + href).includes(q)),
  }));

  function open() {
    if (document.fullscreenElement || document.querySelector("dialog[open]")) return;
    setExpanded(true);
    dialog.current?.showModal();
    input.current?.focus();
  }

  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== "k" || e.altKey || e.shiftKey) return;
      e.preventDefault();
      if (dialog.current?.open) dialog.current.close();
      else open();
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, []);

  return (
    <>
      <button type="button" className={styles.trigger} data-testid="index-trigger"
        aria-haspopup="dialog" aria-keyshortcuts="Control+k Meta+k"
        title={t("directory.shortcut")} aria-label={t("directory.title")} onClick={open}>
        <ControlIcon name="index" /><span>{t("directory.title")}</span>
      </button>
      <dialog ref={dialog} className={styles.index} data-testid="site-index" aria-labelledby="index-title"
        onClose={() => { setExpanded(false); setQuery(""); }}
        onClick={(event) => {
          if (event.target === event.currentTarget) dialog.current?.close();
        }}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          const links = Array.from(e.currentTarget.querySelectorAll("a"));
          if (e.key === "Enter" && e.target === input.current) {
            e.preventDefault();
            links[0]?.click();
          } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            const i = links.indexOf(e.target as HTMLAnchorElement);
            const next = e.key === "ArrowDown" ? i + 1 : i === -1 ? links.length - 1 : i - 1;
            (links[next] ?? input.current)?.focus();
          }
        }}>
        <div className={styles.sheet}>
          <div className={styles.top}>
            <h2 id="index-title">{t("directory.title")}</h2>
            <button type="button" aria-label={t("directory.close")} onClick={() => dialog.current?.close()}>
              <ControlIcon name="close" />
            </button>
          </div>
          <label className={styles.search}>
            <ControlIcon name="search" />
            <input ref={input} type="search" autoComplete="off" placeholder={t("directory.search")}
              aria-label={t("directory.search")} value={query} onChange={(e) => setQuery(e.target.value)} />
          </label>
          <div className={styles.groups}>
            {expanded && groups.map(({group, links}) => links.length > 0 && (
              <section key={group}>
                <h3>{t(`directory.${group}`)}</h3>
                {links.map(([href, key]) => (
                  <Link key={href} href={href} prefetch={false} transitionTypes={["nav-forward"]}
                    onClick={(e) => {
                      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                      dialog.current?.close();
                      // The learning and wallet tabs also listen for same-page hash changes.
                      if (e.currentTarget.pathname === location.pathname) {
                        e.preventDefault();
                        history.pushState(null, "", e.currentTarget.href);
                        window.dispatchEvent(new HashChangeEvent("hashchange"));
                        window.scrollTo(0, 0);
                      }
                    }}>
                    {t(key)}<ControlIcon name="arrow" />
                  </Link>
                ))}
              </section>
            ))}
            {expanded && groups.every(({links}) => !links.length) && <p role="status">{t("directory.empty")}</p>}
          </div>
        </div>
      </dialog>
    </>
  );
}
