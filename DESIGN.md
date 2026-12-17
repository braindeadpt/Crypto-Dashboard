# Warzone · mesa de observação

Complemento específico do sistema em `src/app/design-system.md`.
O mapa é a superfície principal. Uma fita contínua selecciona o activo;
preço e interpretação ficam lado a lado, sem competir com os controlos.
Na margem direita lêem-se primeiro as liquidações e depois as notícias.
No telemóvel a interpretação passa para depois do mapa, sem corte de texto.

Usar os tipos de display e mono carregados pela aplicação. Preço em escala
de manchete, números tabulares e metadados legíveis. Carbono e platina em
Noite, tinta e papel em Papel. Reservar a cor direccional para dados, usar
também palavras e setas. A régua de fluxo divide-se pelo volume observado,
nunca por uma proporção de substituição. Não animar a ausência de dados.

## Identidade e navegação

O C aberto da CLAREZA e a linha azul de selecção ligam o cabeçalho à fita
dos activos. Noite usa carbono, Papel usa marfim. Os dois temas partilham
os mesmos papéis de cor em `src/app/globals.css`. O mapa usa uma escala
de índigo a ciano para a intensidade. As liquidações mantêm verde e coral.

Na vista compacta, as cinco vistas da Warzone ficam numa linha. O nome
acessível mantém a designação completa. O selector de detalhe aceita as
setas, Home e End. Mudar de idioma preserva a moeda e a âncora do URL.

## Revisão de design

- Para rever a hierarquia e tipografia, consultar [Impeccable](.agents/skills/impeccable/SKILL.md) e a [referência de interfaces de operação](.agents/skills/impeccable/reference/operate.md).
- Para verificar teclado, foco e controlos tácteis, consultar [Web Design Guidelines](.agents/skills/web-design-guidelines/SKILL.md).
- Para comparar a densidade de gráficos, filtros e tabelas, consultar [Interface Design](https://github.com/Dammyjay93/interface-design/blob/main/.claude/skills/interface-design/SKILL.md).
- Para testar o cabeçalho e a fita de activos em Chromium, executar `npm run test:e2e -- e2e/visual-navigation.spec.ts` depois da compilação de produção.

## Leitura e movimento

O índice abre pelo cabeçalho, Ctrl+K ou ⌘K. As setas percorrem resultados,
Enter abre uma página e Escape fecha a pesquisa. O índice só monta os
destinos quando está aberto, sem pré-carregar os pedidos de cada painel.

Na Warzone, o foco conserva activo, período e origem dos dados. Repor
painéis ou premir Escape recupera o contexto. O modo TV é independente.
Na vista de bolhas, a pausa interrompe a simulação enquanto os dados
continuam a actualizar. A preferência de movimento reduzido prevalece.

As gravuras de Aprender, Carteira, Casos e Briefing são elementos
editoriais sem escala de dados. No comparador, as barras partilham a
escala de 0 a 100% do capital das cadeias da amostra.
