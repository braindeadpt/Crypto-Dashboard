/** Dois arcos concêntricos abertos na mesma diagonal, como as curvas do mapa. */
export function LogoMark({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" fill="none" strokeWidth="5" aria-hidden="true" className={className}>
      <path d="M26.55 7.45a13.25 13.25 0 1 0 0 17.1" stroke="var(--accent)" />
      <path d="M21.2 11.96a6.25 6.25 0 1 0 0 8.08" stroke="var(--ink)" />
      <path d="M24 16h7" stroke="var(--ink)" />
    </svg>
  );
}

export function Wordmark() {
  return (
    <span className="brand-lockup">
      <LogoMark />
      <span>CLAREZA</span>
    </span>
  );
}
