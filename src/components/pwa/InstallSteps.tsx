import { useTranslations } from "next-intl";
import type { InstallPlatform } from "./useInstallState";
import { StepVisual } from "./StepVisual";

export function InstallSteps({ platform }: { platform: InstallPlatform }) {
  const t = useTranslations("install");
  const steps = ([1, 2, 3] as const).map((number) => ({
    number,
    title: t(`${platform}Steps.${["one", "two", "three"][number - 1]}Title`),
    body: t(`${platform}Steps.${["one", "two", "three"][number - 1]}Body`),
  }));

  return (
    <section className="mt-10" aria-label={t("stepsLabel")}>
      <div className="grid border border-line bg-surface md:grid-cols-3 md:divide-x md:divide-line">
        {steps.map((step) => (
          <article
            key={step.number}
            className="relative border-b border-line last:border-b-0 md:border-b-0"
          >
            <StepVisual platform={platform} step={step.number} />
            <div className="relative min-h-48 px-5 py-5">
              <span className="pointer-events-none absolute right-4 top-3 font-mono text-[4.5rem] font-light leading-none text-faint/25 tabular-nums">
                {String(step.number).padStart(2, "0")}
              </span>
              <p className="text-label text-faint">
                {t("step", { number: step.number })}
              </p>
              <h2 className="mt-2 max-w-[12rem] text-title leading-tight text-ink">
                {step.title}
              </h2>
              <p className="mt-3 text-body leading-relaxed text-muted">
                {step.body}
              </p>
            </div>
          </article>
        ))}
      </div>

      <div className="border border-t-0 border-line bg-bg-elevated px-4 py-3">
        <p className="text-label text-ink">{t("missingOptionTitle")}</p>
        <p className="mt-1 max-w-4xl text-meta leading-relaxed text-muted">
          {platform === "android"
            ? t("missingOptionAndroid")
            : t("missingOptionIphone")}
        </p>
      </div>
    </section>
  );
}
