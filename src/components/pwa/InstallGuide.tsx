"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/format";
import { InstallStatus } from "./InstallStatus";
import { InstallSteps } from "./InstallSteps";
import {
  useInstallState,
  type InstallPlatform,
} from "./useInstallState";

export function InstallGuide() {
  const t = useTranslations("install");
  const { deferredPrompt, standalone, detectedPlatform } = useInstallState();
  const [chosenPlatform, setChosenPlatform] = useState<InstallPlatform | null>(null);
  const platform = chosenPlatform ?? detectedPlatform;

  return (
    <div className="obs-shell section-pad pb-20 pt-8 enter">
      <header className="max-w-5xl">
        <p className="text-label text-faint">CLAREZA · {t("eyebrow")}</p>
        <h1 className="mt-3 max-w-4xl text-display leading-[0.95] text-ink sm:text-[4.75rem]">
          {t("title")}
        </h1>
        <p className="mt-4 max-w-2xl text-lead leading-relaxed text-muted">
          {t("lead")}
        </p>
      </header>

      <InstallStatus installed={standalone} deferredPrompt={deferredPrompt} />

      <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div
          className="inline-flex w-fit border border-line bg-surface p-0.5"
          role="group"
          aria-label={t("platformGroup")}
        >
          {(["android", "iphone"] as const).map((item) => (
            <button
              key={item}
              type="button"
              aria-pressed={platform === item}
              onClick={() => setChosenPlatform(item)}
              className={cn(
                "min-w-28 px-4 py-2 text-label transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus",
                platform === item
                  ? "bg-surface-2 font-medium text-ink"
                  : "text-faint hover:text-ink",
              )}
            >
              {t(item)}
            </button>
          ))}
        </div>
        <p className="hidden max-w-xl text-meta leading-relaxed text-faint sm:block">
          {t("desktopNote")}
        </p>
      </div>

      <InstallSteps platform={platform} />

      <section className="mt-12 border-y border-line py-8" aria-labelledby="install-facts">
        <h2 id="install-facts" className="text-title text-ink">
          {t("factsTitle")}
        </h2>
        <div className="mt-5 grid gap-px border border-line bg-line md:grid-cols-3">
          {([
            ["factWindowTitle", "factWindowBody"],
            ["factLaunchTitle", "factLaunchBody"],
            ["factReadOnlyTitle", "factReadOnlyBody"],
          ] as const).map(([titleKey, bodyKey]) => (
            <div key={titleKey} className="bg-bg px-4 py-4">
              <h3 className="text-body font-medium text-ink">{t(titleKey)}</h3>
              <p className="mt-2 text-meta leading-relaxed text-muted">
                {t(bodyKey)}
              </p>
            </div>
          ))}
        </div>
        <p className="mt-4 max-w-3xl border-l-2 border-accent/50 pl-3 text-meta leading-relaxed text-muted">
          {t("connectionNote")}
        </p>
      </section>
    </div>
  );
}
