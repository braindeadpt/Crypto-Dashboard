"use client";

import { useTranslations } from "next-intl";
import { FRENTE_COINS, type FrenteCoin } from "@/lib/frente/coins";

export function CoinSwitcher({
  coin,
  onChange,
}: {
  coin: FrenteCoin;
  onChange: (c: FrenteCoin) => void;
}) {
  const t = useTranslations("frente");
  return (
    <div
      className="wz-coin-tabs"
      role="tablist"
      aria-label={t("switcherAria")}
    >
      {FRENTE_COINS.map((c) => {
        const active = c === coin;
        return (
          <button
            key={c}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(c)}
            className={`wz-coin-tab${active ? " is-active" : ""}`}
          >
            {c}
          </button>
        );
      })}
    </div>
  );
}
