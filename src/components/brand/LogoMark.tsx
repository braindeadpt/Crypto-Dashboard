/**
 * Marca CLAREZA — abertura óptica / mira de precisão em Carbono + Platina
 * com núcleo vivo em esmeralda. Adapta-se automaticamente a Noite e Papel.
 */
export function LogoMark({ className = "" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      {/* Moldura arquitectónica subtil */}
      <rect
        x="1.25"
        y="1.25"
        width="29.5"
        height="29.5"
        rx="7.5"
        fill="color-mix(in srgb, var(--ink) 6%, transparent)"
        stroke="color-mix(in srgb, var(--ink) 18%, transparent)"
        strokeWidth="1.2"
      />
      {/* Pontos de mira cardeais muito subtis */}
      <path
        d="M16 4.2V6.6M16 25.4V27.8M4.2 16H6.6M25.4 16H27.8"
        stroke="color-mix(in srgb, var(--ink) 28%, transparent)"
        strokeWidth="1.2"
        strokeLinecap="round"
      />
      {/* Arco geométrico "C" de CLAREZA em Platina / Obsidiana */}
      <path
        d="M22.2 10.6A8.2 8.2 0 1 0 22.2 21.4"
        stroke="var(--ink)"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
      {/* Núcleo vivo de sinal em esmeralda */}
      <circle cx="16.4" cy="16" r="2.75" fill="var(--up)" />
      {/* Micro-feixe direccional para a abertura */}
      <path
        d="M20.2 16H23.6"
        stroke="var(--up)"
        strokeWidth="1.6"
        strokeLinecap="round"
        opacity="0.75"
      />
    </svg>
  );
}
