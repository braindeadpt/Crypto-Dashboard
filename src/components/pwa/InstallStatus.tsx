"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Glyph } from "@/components/brand/Glyph";
import { cn } from "@/lib/format";
import {
  clearDeferredInstallPrompt,
  type BeforeInstallPromptEvent,
} from "./installBus";

type PromptState = "idle" | "prompting" | "accepted" | "dismissed";

export function InstallStatus({
  installed,
  deferredPrompt,
}: {
  installed: boolean;
  deferredPrompt: BeforeInstallPromptEvent | null;
}) {
  const t = useTranslations("install");
  const [promptState, setPromptState] = useState<PromptState>("idle");

  const canPrompt = deferredPrompt != null && !installed;
  const status =
    installed || promptState === "accepted"
      ? "installed"
      : canPrompt
        ? "native"
        : "manual";

  async function promptInstall() {
    if (!deferredPrompt || promptState === "prompting") return;
    setPromptState("prompting");
    try {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      setPromptState(choice.outcome === "accepted" ? "accepted" : "dismissed");
    } catch {
      setPromptState("dismissed");
    } finally {
      clearDeferredInstallPrompt();
    }
  }

  const title =
    status === "installed"
      ? t("statusInstalled")
      : status === "native"
        ? t("statusNative")
        : t("statusManual");
  const body =
    status === "installed"
      ? promptState === "accepted"
        ? t("installAccepted")
        : t("statusInstalledBody")
      : status === "native"
        ? t("statusNativeBody")
        : promptState === "dismissed"
          ? t("installDismissed")
          : t("statusManualBody");

  return (
    <section
      className="mt-8 border border-line bg-surface"
      aria-live="polite"
      aria-atomic="true"
    >
      <div className="flex flex-col gap-4 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
        <div className="flex min-w-0 items-start gap-3">
          <span
            aria-hidden="true"
            className={cn(
              "mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center border",
              status === "installed"
                ? "border-up/40 text-up"
                : status === "native"
                  ? "border-accent/50 text-accent"
                  : "border-line text-faint",
            )}
          >
            <Glyph
              name={status === "installed" ? "live" : status === "native" ? "updated" : "source"}
              size={16}
            />
          </span>
          <div className="min-w-0">
            <p className="text-body font-medium text-ink">{title}</p>
            <p className="mt-1 max-w-2xl text-meta leading-relaxed text-muted">
              {body}
            </p>
          </div>
        </div>
        {canPrompt && (
          <button
            type="button"
            onClick={promptInstall}
            disabled={promptState === "prompting"}
            className="shrink-0 border border-accent bg-accent px-4 py-2.5 text-label font-semibold text-bg transition hover:brightness-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:cursor-wait disabled:opacity-60"
          >
            {promptState === "prompting" ? t("installing") : t("installNow")}
          </button>
        )}
      </div>
    </section>
  );
}
