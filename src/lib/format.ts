export function formatUsd(value: number, compact = false): string {
  if (!Number.isFinite(value)) return "—";
  if (compact) {
    return new Intl.NumberFormat("en", {
      style: "currency",
      currency: "USD",
      notation: "compact",
      maximumFractionDigits: value >= 1e9 ? 2 : 1,
    }).format(value);
  }
  if (value >= 1000) {
    return new Intl.NumberFormat("en", {
      style: "currency",
      currency: "USD",
      maximumFractionDigits: 0,
    }).format(value);
  }
  if (value >= 1) {
    return new Intl.NumberFormat("en", {
      style: "currency",
      currency: "USD",
      maximumFractionDigits: 2,
    }).format(value);
  }
  return new Intl.NumberFormat("en", {
    style: "currency",
    currency: "USD",
    maximumSignificantDigits: 4,
  }).format(value);
}

const numberFormats = new Map<string, Intl.NumberFormat>();
function formatter(locale: string, digits: number, sign?: "exceptZero" | "auto") {
  const key = `${locale}:${digits}:${sign ?? "max"}`;
  let fmt = numberFormats.get(key);
  if (!fmt) {
    fmt = new Intl.NumberFormat(locale, {
      maximumFractionDigits: digits,
      ...(sign ? { signDisplay: sign, minimumFractionDigits: digits } : {}),
    });
    numberFormats.set(key, fmt);
  }
  return fmt;
}

export function formatPct(
  value: number,
  digits = 2,
  locale?: FormatLocale,
  /** false para valores sem direcção (quotas, dominância): sem "+". */
  signed = true,
): string {
  if (!Number.isFinite(value)) return "—";
  const intl = locale === "pt" ? "pt-PT" : "en-US";
  const num = formatter(intl, digits, signed ? "exceptZero" : "auto").format(value);
  return locale === "pt" ? `${num}\u202f%` : `${num}%`;
}

/** Casas decimais para um preço nunca arredondar para 0 (ex.: SHIB ≈ 0,0000087 $). */
export function priceDecimals(p: number): number {
  if (!(p > 0)) return 2;
  if (p >= 1000) return 0;
  if (p >= 1) return 2;
  return Math.min(10, Math.ceil(-Math.log10(p)) + 2);
}

/** ETF flow amounts reported in US$ millions (Farside convention). */
export function formatUsdMillions(m: number, digits = 1): string {
  if (!Number.isFinite(m)) return "—";
  const sign = m > 0 ? "+" : "";
  return `${sign}${m.toFixed(digits)}M`;
}

export type FormatLocale = "pt" | "en";

export type FormatNumberOpts = {
  decimals?: number;
  /** k/M/B/T nos dois locales — convenção cripto; só a decimal muda. */
  compact?: boolean;
  sign?: boolean;
  currency?: "USD" | "EUR";
};

/**
 * Sufixos compactos. EN: k/M/B/T. PT-PT: "bilião" é 10¹², por isso "B" em PT
 * seria lido mil vezes acima — usa-se mil / M / mil M / biliões (Dez 2026).
 */
const COMPACT_STEPS: [number, string, string][] = [
  [1e12, "T", "biliões"],
  [1e9, "B", "mil M"],
  [1e6, "M", "M"],
  [1e3, "k", "mil"],
];

/**
 * Único formatador de números (DESENHO-V5 §2.1).
 * PT: milhares com espaço fino U+202F, decimal vírgula. EN: `,`/`.`.
 * Proibido `toLocaleString`/`Intl.NumberFormat` soltos nos componentes.
 */
export function formatNumber(
  value: number,
  locale: FormatLocale = "en",
  opts: FormatNumberOpts = {},
): string {
  if (!Number.isFinite(value)) return "—";
  const intl = locale === "pt" ? "pt-PT" : "en-US";
  let num: string;
  let suffix = "";
  if (opts.compact) {
    // Intl compact em pt-PT é inconsistente ("mM"): a tabela é explícita.
    const abs = Math.abs(value);
    const step = COMPACT_STEPS.find(([d]) => abs >= d);
    const [div, sufEn, sufPt] = step ?? [1, "", ""];
    num = formatter(intl, opts.decimals ?? 1).format(value / div);
    suffix = locale === "pt" ? (sufPt === "biliões" && num === "1" ? "bilião" : sufPt) : sufEn;
  } else {
    num = formatter(intl, opts.decimals ?? 2).format(value);
  }
  if (opts.sign && value > 0) num = `+${num}`;
  let s = suffix ? `${num} ${suffix}` : num;
  if (opts.currency) {
    // Símbolo, nunca código ISO: "$8.67 B" em EN, "8,67 B $" em PT.
    const sym = opts.currency === "EUR" ? "€" : "$";
    s = locale === "pt" ? `${s} ${sym}` : `${sym}${s}`;
  }
  // CLDR pode devolver U+00A0 em pt-PT — o contrato é espaço fino U+202F.
  if (locale === "pt") s = s.replace(/[   ]/g, " ");
  return s;
}

/**
 * Oldest timestamp wins: for computed artefacts (regime, readings) the honest
 * data age is the stalest input, not the render time.
 */
export function oldestIso(
  ...isos: Array<string | null | undefined>
): string | null {
  let oldest: number | null = null;
  for (const iso of isos) {
    if (!iso) continue;
    const t = Date.parse(iso);
    if (Number.isFinite(t) && (oldest == null || t < oldest)) oldest = t;
  }
  return oldest == null ? null : new Date(oldest).toISOString();
}

export function cn(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

export function deltaClass(value: number): string {
  if (value > 0) return "delta-up";
  if (value < 0) return "delta-down";
  return "text-muted";
}
