"use client";

import { useExpertise } from "@/components/expertise/ExpertiseProvider";
import { EXPERTISE_LEVELS, type ExpertiseLevel } from "@/lib/expertise";
import { useTranslations } from "next-intl";

/**
 * Expertise dial — changes real density across the product (not cosmetic).
 * Muda a densidade na página onde estás e nunca muda de página: o antigo
 * atalho Analista → /mesa tirava as pessoas da Warzone sem aviso.
 */
export function ExpertiseDial({ compact = false }: { compact?: boolean }) {
  const t = useTranslations("expertise");
  const { level, setLevel } = useExpertise();

  const bars: Record<ExpertiseLevel, number> = {
    citizen: 1,
    operator: 2,
    analyst: 3,
  };

  function choose(id: ExpertiseLevel) {
    setLevel(id);
  }

  return (
    <div
      className="site-density"
      role="radiogroup"
      aria-label={t("label")}
      title={t("hint")}
    >
      {EXPERTISE_LEVELS.map((id, index) => {
        const active = level === id;
        return (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={t(`levels.${id}`)}
            title={t(`levels.${id}`)}
            tabIndex={active ? 0 : -1}
            onClick={() => choose(id)}
            onKeyDown={(e) => {
              const last = EXPERTISE_LEVELS.length - 1;
              const targets: Record<string, number> = {
                ArrowLeft: index === 0 ? last : index - 1,
                ArrowUp: index === 0 ? last : index - 1,
                ArrowRight: index === last ? 0 : index + 1,
                ArrowDown: index === last ? 0 : index + 1,
                Home: 0,
                End: last,
              };
              const next = targets[e.key];
              if (next == null) return;
              e.preventDefault();
              choose(EXPERTISE_LEVELS[next]);
              e.currentTarget.parentElement?.querySelectorAll("button")[next]?.focus();
            }}
          >
            {compact ? (
              <>
                <span className="sm:hidden" aria-hidden>
                  <svg viewBox="0 0 14 12" className="h-3 w-3.5">
                    {[0, 1, 2].map((i) => (
                      <rect
                        key={i}
                        x={i * 5}
                        y={10 - (i + 1) * 3}
                        width="3.4"
                        height={(i + 1) * 3}
                        rx="0.6"
                        fill="currentColor"
                        opacity={i < bars[id] ? 1 : 0.22}
                      />
                    ))}
                  </svg>
                </span>
                <span className="site-chrome__dial-label">{t(`levels.${id}`)}</span>
              </>
            ) : (
              t(`levels.${id}`)
            )}
          </button>
        );
      })}
    </div>
  );
}
