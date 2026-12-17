import { useTranslations } from "next-intl";

/** Reserva espaço para a fita, o gráfico e a coluna de notícias. */
export default function BoardLoading() {
  const t = useTranslations("chrome");
  return (
    <div role="status" className="board-loading">
      <span className="sr-only">{t("loading")}</span>
      <div className="cl-ribbon" aria-hidden="true">
        {Array.from({ length: 5 }, (_, i) => <div key={i} className="skeleton h-[54px]" />)}
      </div>
      <div className="grid grow grid-cols-1 gap-px min-[1180px]:grid-cols-[1fr_27%]" aria-hidden="true">
        <div className="flex flex-col gap-px">
          <div className="skeleton h-[9.5rem]" />
          <div className="skeleton min-h-[340px] grow" />
          <div className="skeleton h-32" />
        </div>
        <div className="hidden grid-rows-2 gap-px min-[1180px]:grid">
          <div className="skeleton" />
          <div className="skeleton" />
        </div>
      </div>
    </div>
  );
}
