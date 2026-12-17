/** A legenda ou o nome acessível fica sempre no controlo. */
const strokes = {
  index: "M2 4h3m3 0h10M2 10h3m3 0h10M2 16h3m3 0h10",
  close: "M4 4l12 12M4 16 16 4",
  arrow: "M2 10h15m-6-6 6 6-6 6",
  install: "M10 2v9m0 0 4-4m-4 4-4-4M4 17h12",
  search: "M8 2a6 6 0 1 0 0 12A6 6 0 0 0 8 2m4.5 10.5L18 18",
  focus: "M2 3h16v14H2zM13 3v14m-8-7h5m-2-2 2 2-2 2",
  restore: "M2 3h16v14H2zM13 3v14m-8-7h5M7 8l-2 2 2 2",
  sun: "M10 6a4 4 0 1 0 0 8 4 4 0 1 0 0-8ZM10 1v2m0 14v2M1 10h2m14 0h2M3.6 3.6 5 5m10 10 1.4 1.4m0-12.8L15 5M5 15l-1.4 1.4",
  moon: "M17.9 11.3A8 8 0 0 1 8.7 2.1a7 7 0 0 0 9.2 9.2Z",
  guide: "M10 2a8 8 0 1 0 0 16 8 8 0 1 0 0-16ZM7.6 7.6a2.45 2.45 0 1 1 3.65 2.15Q10 10.4 10 11.6M10 14h.01",
  pause: "M6.5 4v12m7-12v12",
  play: "M5 3.5 16 10 5 16.5Z",
  timer: "M10 5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 1 0 0-13ZM8 2h4m-2 6v3.5l2 1m3-6 1.5-1.5",
  tape: "M2 10h3l3-7 4 14 3-7h3",
  news: "M3 3h12v12a2 2 0 0 0 4 0V7M3 3v12a2 2 0 0 0 2 2h12M6 7h6M6 10h6m-6 3h3",
  layers: "m2 6 8-4 8 4-8 4Zm0 4 8 4 8-4M2 14l8 4 8-4",
};

export function ControlIcon({ name }: { name: keyof typeof strokes }) {
  return (
    <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor"
      strokeWidth={name === "pause" ? 2.5 : 1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={strokes[name]} />
    </svg>
  );
}
