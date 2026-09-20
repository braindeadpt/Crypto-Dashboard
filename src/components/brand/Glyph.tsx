import { useTranslations } from "next-intl";

/**
 * Glyph — conjunto próprio de símbolos (DESENHO-V5 §2.3).
 * SVG inline 16×16, traço currentColor 1.25; só `storm` e `live` têm fill.
 * `live` pulsa via classe `.glyph-live` (cadência do Maestro; reduced-motion
 * desliga). Cada glifo tem aria-label traduzido (namespace `glyph`).
 */

export type GlyphName =
  | "calm"
  | "unsettled"
  | "storm"
  | "weird"
  | "up"
  | "down"
  | "live"
  | "stale"
  | "na"
  | "source"
  | "sort"
  | "updated";

export function Glyph({
  name,
  size = 16,
  className,
}: {
  name: GlyphName;
  size?: 12 | 16;
  className?: string;
}) {
  const t = useTranslations("glyph");
  const label = t(name);

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      role="img"
      aria-label={label}
      className={`inline-block shrink-0 align-[-0.125em]${name === "live" ? " glyph-live" : ""}${className ? ` ${className}` : ""}`}
    >
      {name === "calm" && (
        <circle cx="8" cy="8" r="5" stroke="currentColor" strokeWidth="1.25" />
      )}
      {name === "unsettled" && (
        <>
          <circle cx="8" cy="8" r="5" stroke="currentColor" strokeWidth="1.25" />
          <path d="M8 3v10a5 5 0 0 0 0-10Z" fill="currentColor" />
        </>
      )}
      {name === "storm" && <circle cx="8" cy="8" r="5" fill="currentColor" />}
      {name === "weird" && (
        <path
          d="M8 2.5 13.5 8 8 13.5 2.5 8 8 2.5Z"
          stroke="currentColor"
          strokeWidth="1.25"
          strokeLinejoin="round"
        />
      )}
      {name === "up" && (
        <path
          d="M8 3.5 13 12.5H3L8 3.5Z"
          stroke="currentColor"
          strokeWidth="1.25"
          strokeLinejoin="round"
        />
      )}
      {name === "down" && (
        <path
          d="M8 12.5 3 3.5h10L8 12.5Z"
          stroke="currentColor"
          strokeWidth="1.25"
          strokeLinejoin="round"
        />
      )}
      {name === "live" && <circle cx="8" cy="8" r="4" fill="currentColor" />}
      {name === "stale" && (
        <circle
          cx="8"
          cy="8"
          r="5"
          stroke="currentColor"
          strokeWidth="1.25"
          strokeDasharray="2.2 2.2"
        />
      )}
      {name === "na" && (
        <path
          d="M3 8h10"
          stroke="currentColor"
          strokeWidth="1.25"
          strokeLinecap="round"
        />
      )}
      {name === "source" && (
        <>
          <circle cx="8" cy="8" r="4" stroke="currentColor" strokeWidth="1.25" />
          <path
            d="M8 1.5v3M8 11.5v3M1.5 8h3M11.5 8h3"
            stroke="currentColor"
            strokeWidth="1.25"
            strokeLinecap="round"
          />
        </>
      )}
      {name === "sort" && (
        <path
          d="M5.5 2.5v8M5.5 10.5 3 8M5.5 10.5 8 8M10.5 13.5v-8M10.5 5.5 8 8M10.5 5.5 13 8"
          stroke="currentColor"
          strokeWidth="1.25"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
      {name === "updated" && (
        <>
          <path
            d="M13 8a5 5 0 1 1-1.46-3.54"
            stroke="currentColor"
            strokeWidth="1.25"
            strokeLinecap="round"
          />
          <path
            d="M13 2.5v3h-3"
            stroke="currentColor"
            strokeWidth="1.25"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      )}
    </svg>
  );
}
