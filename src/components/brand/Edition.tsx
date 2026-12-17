import type { ReactNode } from "react";
import s from "./Edition.module.css";

type Motif = "book" | "vault" | "lens" | "dawn";

/** Gravuras vectoriais da edição. As linhas não codificam dados. */
export function Engraving({ motif }: { motif: Motif }) {
  return (
    <svg viewBox="0 0 360 128" className={s.engraving} fill="none" stroke="currentColor" aria-hidden="true">
      {Array.from({ length: 28 }, (_, i) => {
        const d = i * 3;
        const path = {
          book: `M180 111 Q${103 + d * .7} ${87 - d} ${32 + d} ${104 - d} L${32 + d} ${92 - d} Q${130 + d * .35} ${87 - d} 180 104 Q${230 - d * .35} ${87 - d} ${328 - d} ${92 - d} L${328 - d} ${104 - d} Q${257 - d * .7} ${87 - d} 180 111`,
          vault: `M${42 + d * 1.65} 100V61a49 49 0 0 1 98 0v9a22 22 0 0 0 44 0V43`,
          lens: `M${224 + d} 64a52 52 0 1 1 -104 0a52 52 0 1 1 104 0Z`,
          dawn: `M${38 + d * 1.6} 108Q180 ${-82 + d * 2.2} ${322 - d * 1.6} 108Z`,
        }[motif];
        return <path key={i} pathLength={1} d={path} style={{animationDelay: i * 12 + "ms"}} />;
      })}
      {motif === "lens" && <path d="M22 64H338M212 6v116" stroke="var(--ink)" strokeDasharray="3 4" />}
      {motif === "vault" && <path d="M38 115h141m14 0h130" stroke="var(--ink)" />}
    </svg>
  );
}

export function Edition({ motif, children }: { motif: Motif; children: ReactNode }) {
  return (
    <header className={s.edition}>
      <div>{children}</div>
      <Engraving motif={motif} />
    </header>
  );
}
