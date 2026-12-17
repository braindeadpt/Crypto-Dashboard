# CLAREZA Crypto — Sistema de design «O Observatório»

Instrumento de observação do mercado: calibrado, editorial, denso.  
Pergunta de teste: *parece um instrumento com escala, ou mais um dashboard SaaS?*

## Decisões (com justificação)

| Escolha | Porquê |
|--------|--------|
| **Newsreader** (serif editorial) | A voz de publicação: manchete do dia, títulos de placa, artigos do Atlas. Óptica e delicada — separa "a nossa voz" da "voz do instrumento". |
| **Archivo** (display + UI, V5) | Variable `wght` 100–900 + `wdth` 62–125. A mesma família serve manchete, títulos de instrumento, navegação e corpo — os eixos fazem o papel, não outra família. |
| **Martian Mono** (dados, V5) | Variable `wght` 100–800 + `wdth` 75–112.5, base `wdth 87.5`. Todos os números tabulares com `tabular-nums slashed-zero` (classe `.num`). |
| **Respiração tipográfica** | `@property --wght/--wdth` + `.breathe`: a letra respira ±40 wght / ±4 wdth na cadência do Maestro (`--cadence`, `--breathe-amp` saem do `MotionProvider`). Só display/títulos, nunca corpo. |
| **Placas numeradas** | Cada acto é uma placa gravada: número mono, título serif, coordenada à direita, idade da fonte. `.placa-head` + `ActHead` (prop `num`). |
| **Noite e Papel** | Noite (`#0a0e14`) é o tema de entrada. O botão com o sol abre Papel (`#f5f4ee`). A lua repõe Noite. |
| **Azul de selecção** | `--accent` usa `#88acff` em Noite e `#2351bc` em Papel. Identifica a marca, o activo e os controlos seleccionados. |
| **Ciano** | `--accent-2` usa `#38bdf8` em Noite e `#006d8c` em Papel para destaques secundários. |
| **Direcção** | Verde e coral acompanham sinais, setas e termos como long e short. O âmbar identifica avisos. |
| **Foco** | O contorno `--focus` fica dentro dos elementos das barras com deslocação horizontal. |
| **Elevação por superfície + sombra curta** | Poucos níveis claros; sem glassmorphism / blur. |
| **Radius 2px** | Instrumento, não cartão app. |
| **Movimento só com significado** | Flash em mudança de valor; limiar; live-dot. Tokens `--dur-*` / `--ease-*`. `prefers-reduced-motion` desliga animações. |

## Escala tipográfica (V5 §2.1)

| Token | px | Uso |
|-------|-----|-----|
| `--text-micro` | 11 | Proveniência, rodapés — nunca informação primária |
| `--text-label` | 13 | Chrome, rótulos mono uppercase (`--text-meta`/`--text-data` são alias) |
| `--text-body` | 15 | Texto corrido |
| `--text-lead` | 18 | Linha de destaque |
| `--text-title` | 24 | Títulos de secção |
| `--text-display` | 40 | Momentos editoriais |
| `--text-hero` | 96 | Número / leitura dominante |
| `--text-colossal` | 96→160 fluido (`clamp(96px, 11vw, 160px)`) | Só o preço BTC |
| `.text-serif-display` | 30→54 fluido | Manchete e títulos de placa (Newsreader) |

Números: `formatNumber(locale)` em `src/lib/format.ts` — PT com espaço fino
U+202F e vírgula decimal, EN `,`/`.`, compacto k/M/B/T nos dois locales.

Classes: `.text-micro` … `.text-colossal`, `.text-serif-display`, `.num`,
`.font-display`, `.font-mono`, `.breathe`.

## Papéis da cor

| Token | Papel |
|-------|--------|
| `--accent` | Marca, links, live, acção |
| `--up` / `--down` | Direcção de preço / fluxo (sempre com glifo ▲▼) |
| `--calm` / `--unsettled` / `--storm` / `--weird` | Estado de regime |
| `--focus` | `:focus-visible` |
| `--bg` … `--surface-3` | Elevação cromática |
| `--ink` / `--muted` / `--faint` | Hierarquia de texto |
| `--seam` (V5) | A junta de 1 px entre instrumentos — a `.sala` tem juntas, os instrumentos não têm borda |
| `--phosphor` (V5) | Texto "ao vivo" — só timestamps e o ponto de ligação |
| `--stale` (V5) | Âmbar de "desactualizado", sempre com glifo ◌ |

## Marca e controlos

Os dois arcos do C partilham a abertura e deixam passar um traço horizontal.
O símbolo e o nome usam `Wordmark` no cabeçalho e no rodapé. O nome usa Archivo
com largura 116 e peso 820. Para as cotações em destaque, a largura desce
para 92 e o peso para 715. Os ícones de separador replicam a geometria do C.

Os símbolos dos cinco activos em `AssetMark` acompanham sempre o código.
As linhas em miniatura representam sete dias, enquanto a percentagem mede
a variação em 24 horas. As cores podem diferir entre as duas leituras.
Os gráficos em canvas lêem a paleta e as famílias tipográficas do CSS
ao montar e quando o tema muda.

## Glifos (V5 §2.3)

Conjunto próprio em SVG (`src/components/brand/Glyph.tsx`), 12/16 px, traço
1.25 `currentColor`, sem fill salvo `storm`/`live`; `live` pulsa com
`--cadence`. Nomes: `calm ○ · unsettled ◐ · storm ● · weird ◇ · up ▲ ·
down ▼ · live ● · stale ◌ · na — · source ⌖ · sort ⇅ · updated ⟲`.
`aria-label` traduzido (`glyph.*` nas messages).

Temas: `[data-theme="dark"]` (Noite — default) e `[data-theme="light"]` (Papel).  
Preferência: `localStorage` (`clareza-theme`) → Noite.

## Elevação e superfícies

| Nível | Token / padrão |
|-------|----------------|
| 0 flat | só `--line` |
| 1 raised | `--elev-1` + `--surface` |
| 2 float | `--elev-2` + `--surface-2` |
| hero | `--elev-hero` + `.panel-hero` (~20% do ecrã) |
| placa | `.placa` — superfície gravada: hairline + aresta luminosa `.lum-hero` + numeral |
| registo | `.registo` — referência/proveniência: fundo quase plano, texto micro |

Layout: `.obs-shell` (container único) + `.section-pad` (ritmo lateral).

## Movimento

- `--dur-fast` 120ms · `--dur-med` 280ms · `--dur-slow` 480ms  
- `--ease-out` / `--ease-in-out`  
- Classes: `.tape-flash-up/down`, `.threshold-flash`, `.live-dot--on`, `.enter`

## Contraste AA (verificado)

Pares principais (aproximação WCAG sobre sRGB):

| Par | Tema claro | Tema escuro |
|-----|------------|-------------|
| ink / bg | 15.7:1 | 17.9:1 |
| muted / bg | 7.5:1 | 9.5:1 |
| faint / bg | 5.6:1 | 7.0:1 |
| accent / bg | 6.4:1 | 8.6:1 |
| up / bg | 5.5:1 | 10.8:1 |
| down / bg | 5.6:1 | 7.3:1 |

## O Maestro (movimento)

`src/lib/motion/conductor.ts` + `src/lib/motion/useMotion.tsx` — UM estado
de movimento global derivado das leituras reais. Nenhum componente inventa
a sua própria duração ou amplitude: todos subscrevem `useMotion()`.

| Canal | Fonte real | Codifica |
|---|---|---|
| `cadence` | volatilidade realizada BTC (`vol_realized_btc`) | × duração das transições |
| `agitation` | leitura de Risco (0–100, smoothstep 30→85) | amplitude/densidade do campo |
| `temperature` | leitura de Direcção (−100..+100) | energia cromática |
| `subdued` | reduced-motion, página oculta, confiança < 0.6 | repouso total |

Regras: `prefers-reduced-motion` vence sempre; `visibilitychange` pausa;
confiança fraca força `MOTION_REST` — o ecrã nunca finge energia que os
dados não sustentam. Tecto de agitação `0.85`: num crash é quando mais se
precisa de ler. Referência viva dos quatro canais em `/estilo` (secção
Movimento, com dados reais do dia).

## Ambient field

`AmbientField` (home hero) — canvas decorativo de partículas + ligações,
tingido pelos tokens `--accent`/`--accent-2`, com fade nas bordas
(`.field-fade`). Subscreve o canal Agitação do Maestro (`intensity` é o
fallback fora de provider). Regras: `aria-hidden`, `pointer-events-none`,
frame estático em repouso, nunca compete com a leitura.

## Referência viva

`/[locale]/estilo` — prova do sistema (tipografia, papéis, elevação, movimento).

## Lista negra (proibido)

Verde/roxo néon em preto absoluto · Inter · cartões iguais rounded-xl · glass/blur/mesh · emoji-ícones · paleta Tailwind default · herói com gradiente · animação decorativa · microcopy vazio · layout genérico centrado max-w-7xl.
