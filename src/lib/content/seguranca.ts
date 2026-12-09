/**
 * Security/custody lane — educational orientation only, never advice.
 * Same discipline as portugal.ts: dated, sourced, uncertain when unsure.
 */

export type SegurancaSource = {
  labelPt: string;
  labelEn: string;
  url: string;
};

export type SegurancaExample = {
  titlePt: string;
  titleEn: string;
  bodyPt: string;
  bodyEn: string;
};

export type SegurancaSection = {
  id:
    | "seed"
    | "entropia"
    | "metodos"
    | "carteiras"
    | "mercado"
    | "guardar"
    | "multisig"
    | "diaadia"
    | "nunca"
    | "recuperacao";
  titlePt: string;
  titleEn: string;
  /** ISO date — when this card was last reviewed for accuracy. */
  asOf: string;
  bodyPt: string;
  bodyEn: string;
  howToPt: string[];
  howToEn: string[];
  examples: SegurancaExample[];
  sources: SegurancaSource[];
  /** Explicit uncertainty — prefer this over a confident wrong claim. */
  uncertaintyPt?: string;
  uncertaintyEn?: string;
  /** Grelha de categorias (ex.: opções de mercado) — o UI desenha-a como cartões. */
  catalog?: { catPt: string; catEn: string; items: string; itemsEn?: string; notePt: string; noteEn: string }[];
  /** Future media slots (videos etc.) — UI renders them when populated. */
  media?: { kind: "video"; url: string; labelPt: string; labelEn: string }[];
};

export type SegurancaQuizItem = {
  id: string;
  questionPt: string;
  questionEn: string;
  optionsPt: string[];
  optionsEn: string[];
  answerIndex: number;
  explainPt: string;
  explainEn: string;
};

export const SEGURANCA_CONTENT = {
  disclaimerPt:
    "Orientação educativa — não é aconselhamento de segurança, jurídico nem fiscal. Práticas e ferramentas evoluem; confirma sempre na documentação oficial da wallet que usas.",
  disclaimerEn:
    "Educational orientation — not security, legal or tax advice. Practices and tools evolve; always confirm in the official documentation of the wallet you use.",
  reviewedAt: "2026-12-09",
  /**
   * Percurso de autocustódia (Aprender): a ordem em que alguém aprende de
   * facto — perceber, criar, escolher, guardar, partilhar, usar, herdar.
   */
  path: [
    { id: "perceber", titlePt: "Perceber o que é teu", titleEn: "Understand what's yours", sections: ["seed"] },
    { id: "criar", titlePt: "Criar a seed com entropia", titleEn: "Create the seed with entropy", sections: ["entropia", "metodos"], tool: "entropy" },
    { id: "escolher", titlePt: "Escolher onde vivem as chaves", titleEn: "Choose where the keys live", sections: ["carteiras", "mercado"] },
    { id: "guardar", titlePt: "Guardar a frase", titleEn: "Store the phrase", sections: ["guardar"] },
    { id: "partilhar", titlePt: "Partilhar o controlo (multisig)", titleEn: "Share control (multisig)", sections: ["multisig"] },
    { id: "usar", titlePt: "Usar sem cair em armadilhas", titleEn: "Use it without falling into traps", sections: ["diaadia", "nunca"], tool: "quiz" },
    { id: "herdar", titlePt: "Testar e deixar herança", titleEn: "Test and plan inheritance", sections: ["recuperacao"] },
  ] as const,
  sections: [
    {
      id: "seed",
      titlePt: "O que é uma seed phrase",
      titleEn: "What a seed phrase is",
      asOf: "2026-09-11",
      bodyPt:
        "Uma seed phrase (ou frase de recuperação) são 12 ou 24 palavras tiradas de uma lista fixa de 2048, definida pelo padrão BIP-39. Não é uma password: é a representação legível de um número muito grande — a entropia — de onde derivam todas as chaves privadas e endereços da carteira (árvore HD, BIP-32). A app ou o dispositivo são só janelas: a frase é a carteira. Quem a tem, tem os fundos; quem a perde, perde o acesso — não existe «recuperar password» nem suporte que a restaure.",
      bodyEn:
        "A seed phrase (or recovery phrase) is 12 or 24 words drawn from a fixed 2048-word list defined by the BIP-39 standard. It is not a password: it is the human-readable encoding of a very large number — the entropy — from which all of the wallet's private keys and addresses derive (HD tree, BIP-32). The app or device is just a window: the phrase is the wallet. Whoever holds it holds the funds; whoever loses it loses access — there is no “forgot password” and no support that can restore it.",
      howToPt: [
        "Ao criar uma carteira, escreve a frase em papel (ou aço) — nunca em formato digital.",
        "Confere palavra a palavra contra a lista oficial BIP-39; uma palavra trocada muda a carteira.",
        "Testa a recuperação num segundo dispositivo antes de depositar montantes sérios (ver «Testar e herdar»).",
        "Trata a frase como o bem mais sensível que tens: nem foto, nem cloud, nem email, nem chat.",
      ],
      howToEn: [
        "When creating a wallet, write the phrase on paper (or steel) — never in digital form.",
        "Check word by word against the official BIP-39 list; one swapped word means a different wallet.",
        "Test recovery on a second device before depositing serious amounts (see “Test and inherit”).",
        "Treat the phrase as the most sensitive asset you own: no photo, no cloud, no email, no chat.",
      ],
      examples: [
        {
          titlePt: "Exemplo — mudar de telemóvel",
          titleEn: "Example — changing phones",
          bodyPt:
            "Instalas a app no telemóvel novo, escolhes «restaurar» e digitas as 12 palavras: aparecem exactamente os mesmos endereços e saldos. Isto prova o ponto central — a seed é a carteira; o aparelho é substituível.",
          bodyEn:
            "You install the app on a new phone, choose “restore” and type the 12 words: the exact same addresses and balances appear. This proves the core point — the seed is the wallet; the device is replaceable.",
        },
      ],
      sources: [
        {
          labelPt: "BIP-39 — especificação oficial",
          labelEn: "BIP-39 — official specification",
          url: "https://github.com/bitcoin/bips/blob/master/bip-0039.mediawiki",
        },
        {
          labelPt: "BIP-32 — carteiras HD",
          labelEn: "BIP-32 — HD wallets",
          url: "https://github.com/bitcoin/bips/blob/master/bip-0032.mediawiki",
        },
      ],
      uncertaintyPt:
        "BIP-39 é o padrão dominante mas não universal: algumas wallets usam esquemas próprios (ex.: Electrum) ou SLIP-39/Shamir (família Trezor). Confirma o formato da tua wallet antes de assumir compatibilidade.",
      uncertaintyEn:
        "BIP-39 is the dominant standard but not universal: some wallets use their own schemes (e.g. Electrum) or SLIP-39/Shamir (Trezor family). Confirm your wallet's format before assuming compatibility.",
    },
    {
      id: "entropia",
      titlePt: "Entropia: o número por trás das palavras",
      titleEn: "Entropy: the number behind the words",
      asOf: "2026-09-11",
      bodyPt:
        "Cada palavra codifica 11 bits. Doze palavras = 128 bits de entropia mais 4 de checksum; vinte e quatro = 256 mais 8. Com 128 bits há cerca de 3,4×10³⁸ combinações — adivinhar por força bruta não é realista. O risco real está na geração: humanos são péssimos a produzir aleatoriedade (repetimos padrões, datas, palavras «óbvias»). A fonte correcta é um CSPRNG — um gerador de aleatoriedade criptográfica do sistema operativo ou do hardware da wallet.",
      bodyEn:
        "Each word encodes 11 bits. Twelve words = 128 bits of entropy plus 4 checksum bits; twenty-four = 256 plus 8. With 128 bits there are about 3.4×10³⁸ combinations — brute-force guessing is not realistic. The real risk is generation: humans are terrible at producing randomness (we repeat patterns, dates, “obvious” words). The right source is a CSPRNG — a cryptographic randomness generator from the operating system or the wallet hardware.",
      howToPt: [
        "Nunca inventes palavras nem uses «truques» humanos (datas, letras de músicas, padrões de teclado).",
        "Gera a seed dentro de uma wallet conhecida — software reputado ou hardware wallet.",
        "Se quiseres controlo máximo, usa o método de dados/moedas num computador offline (ver «Métodos»).",
        "Desconfia de qualquer site ou app que «gere uma seed por ti» online — esse é um padrão de roubo.",
      ],
      howToEn: [
        "Never invent words or use human “tricks” (dates, song lyrics, keyboard patterns).",
        "Generate the seed inside a known wallet — reputable software or a hardware wallet.",
        "For maximum control, use the dice/coin method on an offline computer (see “Methods”).",
        "Distrust any site or app that “generates a seed for you” online — that is a theft pattern.",
      ],
      examples: [
        {
          titlePt: "Exemplo — brainwallets",
          titleEn: "Example — brainwallets",
          bodyPt:
            "Frases «memoráveis» escolhidas por pessoas foram sistematicamente varridas por bots e esvaziadas. A lição: o que um humano acha aleatório, um computador encontra em segundos.",
          bodyEn:
            "“Memorable” phrases chosen by people were systematically scanned by bots and drained. The lesson: what a human finds random, a computer finds in seconds.",
        },
      ],
      sources: [
        {
          labelPt: "BIP-39 — wordlist e checksum",
          labelEn: "BIP-39 — wordlist and checksum",
          url: "https://github.com/bitcoin/bips/blob/master/bip-0039.mediawiki",
        },
      ],
      uncertaintyPt:
        "«Impossível de adivinhar» assume boa geração — já houve wallets reais com bugs de aleatoriedade (entropia fraca em implementações más). Daí preferir software e hardware auditados e estabelecidos.",
      uncertaintyEn:
        "“Impossible to guess” assumes good generation — real wallets have had randomness bugs (weak entropy in bad implementations). Hence preferring audited, established software and hardware.",
    },
    {
      id: "metodos",
      titlePt: "Métodos de criação",
      titleEn: "Generation methods",
      asOf: "2026-09-11",
      bodyPt:
        "Quatro caminhos honestos, do mais conveniente ao mais controlado. (a) Wallet de software: usa o CSPRNG do sistema operativo — rápida e gratuita, mas exposta a malware e a um ecrã comprometido. (b) Hardware wallet: a seed é gerada dentro do dispositivo e nunca sai dele — recomendada para montantes sérios. (c) Dados físicos + wordlist: ~50 lançamentos de um dado dão ~128 bits; converte-se para binário, aplica-se o checksum SHA-256 e mapeia-se para palavras — tudo num computador offline, sem rede. (d) Moedas: o mesmo princípio, 128/256 lançamentos, mais lento. Os métodos offline dão controlo total — e total responsabilidade por erros.",
      bodyEn:
        "Four honest paths, from most convenient to most controlled. (a) Software wallet: uses the operating system's CSPRNG — fast and free, but exposed to malware and a compromised screen. (b) Hardware wallet: the seed is generated inside the device and never leaves it — recommended for serious amounts. (c) Physical dice + wordlist: ~50 rolls of a die give ~128 bits; you convert to binary, apply the SHA-256 checksum and map to words — all on an offline computer, no network. (d) Coins: same principle, 128/256 flips, slower. Offline methods give total control — and total responsibility for mistakes.",
      howToPt: [
        "Montante sério → hardware wallet de marca estabelecida, comprada ao fabricante (nunca em revenda).",
        "Para aprender o mecanismo → usa o Instrumento de Entropia desta página (demonstração).",
        "Para controlo máximo → dados/moedas num computador air-gapped com ferramenta verificável (ex.: a página BIP-39 de Ian Coleman, descarregada e corrida offline).",
        "Qualquer que seja o método: a seed nunca toca num dispositivo ligado à internet depois de criada.",
      ],
      howToEn: [
        "Serious amount → established-brand hardware wallet, bought from the manufacturer (never resellers).",
        "To learn the mechanism → use the Entropy Instrument on this page (demonstration).",
        "For maximum control → dice/coins on an air-gapped computer with a verifiable tool (e.g. Ian Coleman's BIP-39 page, downloaded and run offline).",
        "Whatever the method: once created, the seed never touches an internet-connected device.",
      ],
      examples: [
        {
          titlePt: "Exemplo — o montante muda o método",
          titleEn: "Example — the amount changes the method",
          bodyPt:
            "€500 para aprender: uma software wallet conhecida chega. €50 000 de poupança: justifica hardware wallet, backup em aço e talvez multisig. Não há resposta única — há proporcionalidade.",
          bodyEn:
            "€500 to learn: a known software wallet is fine. €50,000 of savings: justifies a hardware wallet, steel backup and maybe multisig. There is no single answer — there is proportionality.",
        },
      ],
      sources: [
        {
          labelPt: "BIP-39 — processo de geração",
          labelEn: "BIP-39 — generation process",
          url: "https://github.com/bitcoin/bips/blob/master/bip-0039.mediawiki",
        },
        {
          labelPt: "Ian Coleman — ferramenta BIP-39 (usar offline)",
          labelEn: "Ian Coleman — BIP-39 tool (use offline)",
          url: "https://iancoleman.io/bip39/",
        },
      ],
      uncertaintyPt:
        "Nenhum método é «100% seguro» — cada um troca conveniência por exposição. O instrumento nesta página é didáctico: seeds geradas num browser ligado à internet não são para uso real.",
      uncertaintyEn:
        "No method is “100% safe” — each trades convenience for exposure. The instrument on this page is didactic: seeds generated in an internet-connected browser are not for real use.",
    },
    {
      id: "guardar",
      titlePt: "Guardar a frase",
      titleEn: "Storing the phrase",
      asOf: "2026-09-11",
      bodyPt:
        "Papel: barato e simples, mas morre com fogo, água e tempo. Aço/metal: grava-se ou estampa-se, resiste a desastres — o padrão quando o montante justifica. Memória: não é backup, é um ponto único de falha. Redundância geográfica (duas cópias em locais separados) protege mais do que uma cópia «muito bem escondida». A passphrase BIP-39 — a «25.ª palavra» — cria uma carteira completamente diferente sobre a mesma seed: protege contra roubo físico e dá negação plausível, mas perdê-la significa perder tudo; é para quem entende o trade-off. Para montantes maiores: SLIP-39/Shamir (partes m-de-n da frase) ou multisig (m-de-n chaves independentes).",
      bodyEn:
        "Paper: cheap and simple, but dies with fire, water and time. Steel/metal: stamped or engraved, survives disasters — the standard when the amount justifies it. Memory: not a backup, a single point of failure. Geographic redundancy (two copies in separate places) protects more than one “very well hidden” copy. The BIP-39 passphrase — the “25th word” — creates a completely different wallet on top of the same seed: it protects against physical theft and gives plausible deniability, but losing it means losing everything; it is for those who understand the trade-off. For larger amounts: SLIP-39/Shamir (m-of-n shares of the phrase) or multisig (m-of-n independent keys).",
      howToPt: [
        "Começa em papel; passa para aço quando o montante justificar o custo.",
        "Duplica geograficamente — duas cópias em locais separados > uma escondida.",
        "Nunca «guardes» a seed em ficheiro, app de notas ou gestor de passwords online.",
        "Passphrase só se conseguires explicar a outra pessoa o que acontece se a perderes.",
        "Multisig/Shamir quando um ponto único de falha já não é aceitável para o montante.",
      ],
      howToEn: [
        "Start on paper; move to steel when the amount justifies the cost.",
        "Duplicate geographically — two copies in separate places > one hidden.",
        "Never “store” the seed in a file, notes app or online password manager.",
        "Passphrase only if you can explain to someone else what happens if you lose it.",
        "Multisig/Shamir when a single point of failure is no longer acceptable for the amount.",
      ],
      examples: [
        {
          titlePt: "Exemplo — desastre físico",
          titleEn: "Example — physical disaster",
          bodyPt:
            "Incêndio ou inundação: a cópia em papel desaparece, a de aço sobrevive. Há casos reais documentados de fortunas perdidas em papel, discos e telemóveis — o backup é parte da carteira, não um extra.",
          bodyEn:
            "Fire or flood: the paper copy is gone, the steel one survives. There are documented real cases of fortunes lost on paper, hard drives and phones — the backup is part of the wallet, not an extra.",
        },
      ],
      sources: [
        {
          labelPt: "SLIP-39 — Shamir backup",
          labelEn: "SLIP-39 — Shamir backup",
          url: "https://github.com/satoshilabs/slips/blob/master/slip-0039.md",
        },
        {
          labelPt: "BIP-39 — passphrase",
          labelEn: "BIP-39 — passphrase",
          url: "https://github.com/bitcoin/bips/blob/master/bip-0039.mediawiki",
        },
      ],
      uncertaintyPt:
        "Seed única vs Shamir vs multisig: a escolha «certa» depende do montante, da tua disciplina e de quem precisa de herdar o acesso. Não há resposta universal — há análise de risco pessoal.",
      uncertaintyEn:
        "Single seed vs Shamir vs multisig: the “right” choice depends on the amount, your discipline and who needs to inherit access. There is no universal answer — there is personal risk analysis.",
    },
    {
      id: "nunca",
      titlePt: "O que nunca fazer",
      titleEn: "What never to do",
      asOf: "2026-09-11",
      bodyPt:
        "Regra absoluta: nenhum site, app, «validador», «sincronização» ou suporte legítimo pede a tua seed — quem pede está a roubar. Fotografias, cloud, email e chats entregam-na. Malware de clipboard troca endereços quando colas — confirma sempre os primeiros e últimos caracteres no ecrã do dispositivo. Address poisoning: golpistas enviam transações de valor zero a partir de endereços parecidos com os teus para poluírem o histórico e te fazerem copiar o errado. Aprovações de tokens (allowances) ilimitadas dão a contratos o poder de mover os teus fundos — revê e revoga regularmente.",
      bodyEn:
        "Absolute rule: no legitimate site, app, “validator”, “sync” or support asks for your seed — whoever asks is stealing. Photos, cloud, email and chats hand it over. Clipboard malware swaps addresses when you paste — always confirm the first and last characters on the device screen. Address poisoning: scammers send zero-value transactions from lookalike addresses to pollute your history and make you copy the wrong one. Unlimited token approvals (allowances) give contracts the power to move your funds — review and revoke regularly.",
      howToPt: [
        "A seed só entra num dispositivo durante recuperação de wallet — em mais nada, nunca.",
        "Ignora DMs e popups de «suporte»: suporte real nunca inicia contacto a pedir credenciais.",
        "Ao colar endereços, confirma início e fim — idealmente no ecrã da hardware wallet.",
        "Não copies destinos a partir do histórico de transações — escreve ou usa address book.",
        "Revê allowances periodicamente (ex.: revoke.cash) e revoga o que não usas.",
      ],
      howToEn: [
        "The seed only ever enters a device during wallet recovery — nothing else, ever.",
        "Ignore DMs and “support” popups: real support never reaches out asking for credentials.",
        "When pasting addresses, confirm start and end — ideally on the hardware wallet screen.",
        "Don't copy destinations from transaction history — type them or use an address book.",
        "Review allowances periodically (e.g. revoke.cash) and revoke what you don't use.",
      ],
      examples: [
        {
          titlePt: "Exemplo — «valida a tua wallet»",
          titleEn: "Example — “validate your wallet”",
          bodyPt:
            "Um site clone pede a seed para «sincronizar» ou «validar» a carteira. Quem cai vê os fundos esvaziados em minutos — a transacção é irreversível e anónima.",
          bodyEn:
            "A clone site asks for the seed to “sync” or “validate” the wallet. Those who fall see funds drained within minutes — the transaction is irreversible and anonymous.",
        },
      ],
      sources: [
        {
          labelPt: "CMVM — alertas a investidores",
          labelEn: "CMVM — investor alerts",
          url: "https://www.cmvm.pt/",
        },
        {
          labelPt: "revoke.cash — rever aprovações de tokens",
          labelEn: "revoke.cash — review token approvals",
          url: "https://revoke.cash/",
        },
      ],
    },
    {
      id: "recuperacao",
      titlePt: "Testar e herdar",
      titleEn: "Test and inherit",
      asOf: "2026-09-11",
      bodyPt:
        "O único teste que conta é restaurar: antes de depositar a sério, recupera a seed num segundo dispositivo ou app compatível e confirma que aparecem os mesmos endereços. Um backup nunca testado é uma esperança, não um plano. Herança: sem plano, os fundos morrem contigo — mas a seed não pode ir escrita num testamento nem num documento digital. O padrão é instruções seladas sobre onde está o backup e como o usar, sem revelar a frase em si.",
      bodyEn:
        "The only test that counts is restoring: before depositing serious amounts, recover the seed on a second compatible device or app and confirm the same addresses appear. An untested backup is a hope, not a plan. Inheritance: without a plan, funds die with you — but the seed cannot be written in a will or a digital document. The pattern is sealed instructions about where the backup is and how to use it, without revealing the phrase itself.",
      howToPt: [
        "Recovery drill: restaura num dispositivo de ensaio com montante pequeno antes de confiar.",
        "Documenta para a família onde está o backup e como o usar — sem incluir a frase no documento.",
        "Para património sério: considera multisig com co-signatários ou serviços dedicados de herança.",
        "Reve o plano uma vez por ano — wallets, contactos e circunstâncias mudam.",
      ],
      howToEn: [
        "Recovery drill: restore on a practice device with a small amount before trusting it.",
        "Document for family where the backup is and how to use it — without including the phrase.",
        "For serious wealth: consider multisig with co-signers or dedicated inheritance services.",
        "Review the plan once a year — wallets, contacts and circumstances change.",
      ],
      examples: [
        {
          titlePt: "Exemplo — duas famílias",
          titleEn: "Example — two families",
          bodyPt:
            "Família A sabe que existe aço no cofre X e instruções seladas na gaveta Y. Família B só sabe que «ele tinha bitcoins». A diferença entre recuperar e perder tudo é este documento — não a tecnologia.",
          bodyEn:
            "Family A knows there is steel in safe X and sealed instructions in drawer Y. Family B only knows “he had bitcoins”. The difference between recovering and losing everything is this document — not the technology.",
        },
      ],
      sources: [
        {
          labelPt: "BIP-39 — recuperação de wallet",
          labelEn: "BIP-39 — wallet recovery",
          url: "https://github.com/bitcoin/bips/blob/master/bip-0039.mediawiki",
        },
      ],
      uncertaintyPt:
        "Soluções de herança cripto evoluem depressa e a legislação sucessória varia — valida a abordagem actual com um profissional antes de a considerar fechada.",
      uncertaintyEn:
        "Crypto inheritance solutions evolve fast and succession law varies — validate the current approach with a professional before considering it settled.",
    },
    {
      id: "carteiras",
      titlePt: "Onde vivem as chaves: tipos de carteira",
      titleEn: "Where the keys live: wallet types",
      asOf: "2026-12-09",
      bodyPt:
        "Uma carteira não guarda moedas — as moedas estão na blockchain. Guarda as chaves que as movem. Há três famílias. A carteira de software vive numa app de telemóvel ou de computador: é prática, mas a chave está num aparelho ligado à internet («quente»). A carteira de hardware é um aparelho dedicado onde a chave nasce e fica: o computador só lhe pede assinaturas e nunca vê a chave («fria»). E há o armazenamento sem aparelho — a seed em papel ou aço — que serve para guardar, não para usar. Por cima de qualquer uma podes juntar duas camadas: a passphrase (a «25.ª palavra» do BIP-39), que a partir da mesma seed abre uma carteira diferente, e o multisig, em que várias chaves têm de assinar.",
      bodyEn:
        "A wallet doesn't store coins — the coins live on the blockchain. It stores the keys that move them. There are three families. A software wallet lives in a phone or computer app: convenient, but the key sits on an internet-connected device (“hot”). A hardware wallet is a dedicated device where the key is born and stays: the computer only asks it for signatures and never sees the key (“cold”). And there is device-less storage — the seed on paper or steel — which is for keeping, not for using. On top of any of them you can add two layers: the passphrase (the BIP-39 “25th word”), which opens a different wallet from the same seed, and multisig, where several keys must sign.",
      howToPt: [
        "Para pequenos montantes do dia-a-dia, uma carteira de software chega; para poupanças, a chave deve viver num aparelho que não navega na internet.",
        "Compra hardware só no site oficial do fabricante ou num revendedor autorizado. Um aparelho que já vem com uma seed escrita é sempre burla.",
        "Confirma o endereço de recepção no ecrã do próprio aparelho, não só no ecrã do computador.",
        "Se usares passphrase, guarda-a separada da seed — e lembra-te de que perdê-la é perder a carteira que ela abre.",
      ],
      howToEn: [
        "For small everyday amounts a software wallet is enough; for savings the key should live on a device that doesn't browse the internet.",
        "Buy hardware only from the manufacturer's official site or an authorised reseller. A device that arrives with a pre-written seed is always a scam.",
        "Confirm the receiving address on the device's own screen, not just on the computer.",
        "If you use a passphrase, store it apart from the seed — and remember that losing it means losing the wallet it opens.",
      ],
      examples: [
        {
          titlePt: "Exemplo — um acento muda a carteira",
          titleEn: "Example — one accent changes the wallet",
          bodyPt:
            "Com a mesma seed, a passphrase «verão-azul» abre uma carteira e «verao-azul» (sem til) abre outra, completamente diferente e vazia. A carteira não avisa que te enganaste: simplesmente mostra outra. Por isso testa a recuperação antes de depositar.",
          bodyEn:
            "With the same seed, the passphrase “verão-azul” opens one wallet and “verao-azul” (no tilde) opens another, completely different and empty. The wallet won't warn you that you mistyped: it simply shows a different one. So test recovery before depositing.",
        },
      ],
      sources: [
        {
          labelPt: "BIP-39 — secção da passphrase",
          labelEn: "BIP-39 — passphrase section",
          url: "https://github.com/bitcoin/bips/blob/master/bip-0039.mediawiki#from-mnemonic-to-seed",
        },
        {
          labelPt: "ethereum.org — o que é uma carteira",
          labelEn: "ethereum.org — what a wallet is",
          url: "https://ethereum.org/en/wallets/",
        },
      ],
      uncertaintyPt:
        "«Fria» não quer dizer invulnerável: um aparelho de hardware protege a chave, mas não te impede de assinar uma transacção maliciosa. Lê sempre o que o ecrã pede.",
      uncertaintyEn:
        "“Cold” doesn't mean invulnerable: a hardware device protects the key but won't stop you signing a malicious transaction. Always read what the screen asks.",
    },
    {
      id: "mercado",
      titlePt: "Que opções existem no mercado",
      titleEn: "What's available on the market",
      asOf: "2026-12-09",
      bodyPt:
        "Os nomes abaixo são exemplos para te orientares, não recomendações — o CLAREZA não recebe nada de nenhum fabricante. Primeiro escolhe a categoria que serve o teu caso; só depois compara produtos dentro dela.",
      bodyEn:
        "The names below are examples to help you orient yourself, not recommendations — CLAREZA receives nothing from any manufacturer. Pick the category that fits your case first; only then compare products within it.",
      catalog: [
        { catPt: "Hardware para várias redes", catEn: "Multi-chain hardware", items: "Ledger · Trezor · Keystone", notePt: "Bitcoin, Ethereum e muitas outras redes no mesmo aparelho.", noteEn: "Bitcoin, Ethereum and many other networks on one device." },
        { catPt: "Hardware só para Bitcoin", catEn: "Bitcoin-only hardware", items: "Coldcard · BitBox02 (edição só-Bitcoin)", itemsEn: "Coldcard · BitBox02 (Bitcoin-only edition)", notePt: "Menos código, menos superfície de ataque.", noteEn: "Less code, smaller attack surface." },
        { catPt: "Software Bitcoin com multisig", catEn: "Bitcoin software with multisig", items: "Sparrow · Electrum · Nunchuk", notePt: "Coordenam vários aparelhos de hardware e multisig.", noteEn: "Coordinate several hardware devices and multisig." },
        { catPt: "Software para redes EVM", catEn: "Software for EVM networks", items: "MetaMask · Rabby", notePt: "Ethereum, Base, Arbitrum… Ligam-se a hardware para assinar.", noteEn: "Ethereum, Base, Arbitrum… Connect to hardware for signing." },
        { catPt: "Multisig em redes EVM", catEn: "Multisig on EVM networks", items: "Safe", notePt: "Um contrato que exige várias assinaturas.", noteEn: "A contract that requires several signatures." },
        { catPt: "Guardar a seed", catEn: "Storing the seed", items: "Placas de aço", itemsEn: "Steel plates", notePt: "Gravas ou encaixas as palavras; resistem a fogo e água.", noteEn: "You stamp or slot the words; they resist fire and water." },
      ],
      howToPt: [
        "Prefere código aberto e verificável: quanto mais gente pode auditar, menos tens de confiar só no fabricante.",
        "Exige um ecrã no próprio aparelho para confirmares endereços e montantes.",
        "Confirma que a carteira usa padrões abertos (BIP-39, PSBT, descritores): assim recuperas os fundos noutra marca se o fabricante desaparecer.",
        "Escolhe o que vais conseguir usar sem erros — a configuração mais segura que não percebes é menos segura do que uma simples que dominas.",
      ],
      howToEn: [
        "Prefer open, verifiable code: the more people can audit it, the less you have to trust the manufacturer alone.",
        "Insist on a screen on the device itself to confirm addresses and amounts.",
        "Check the wallet uses open standards (BIP-39, PSBT, descriptors): that way you can recover funds with another brand if the manufacturer disappears.",
        "Pick what you'll be able to use without mistakes — the safest setup you don't understand is less safe than a simple one you master.",
      ],
      examples: [
        {
          titlePt: "Exemplo — o fabricante fechou",
          titleEn: "Example — the manufacturer shut down",
          bodyPt:
            "Se a marca do teu aparelho desaparecer, a seed BIP-39 continua a abrir os mesmos fundos noutra carteira compatível. É por isso que os padrões abertos contam mais do que a marca.",
          bodyEn:
            "If your device's brand disappears, the BIP-39 seed still opens the same funds in another compatible wallet. That's why open standards matter more than the brand.",
        },
      ],
      sources: [
        {
          labelPt: "WalletScrutiny — verificação independente de carteiras",
          labelEn: "WalletScrutiny — independent wallet verification",
          url: "https://walletscrutiny.com/",
        },
        {
          labelPt: "bitcoin.org — escolher uma carteira",
          labelEn: "bitcoin.org — choose your wallet",
          url: "https://bitcoin.org/en/choose-your-wallet",
        },
        {
          labelPt: "ethereum.org — encontrar uma carteira",
          labelEn: "ethereum.org — find a wallet",
          url: "https://ethereum.org/en/wallets/find-wallet/",
        },
      ],
      uncertaintyPt:
        "O mercado muda depressa: modelos são descontinuados, aparecem funcionalidades novas e há incidentes. Esta lista foi revista na data indicada — confirma o estado actual de cada produto antes de comprar.",
      uncertaintyEn:
        "The market moves fast: models are discontinued, new features appear and incidents happen. This list was reviewed on the date shown — check each product's current status before buying.",
    },
    {
      id: "multisig",
      titlePt: "Multisig: partilhar o controlo",
      titleEn: "Multisig: sharing control",
      asOf: "2026-12-09",
      bodyPt:
        "Num multisig «2 de 3» existem três chaves independentes e basta qualquer combinação de duas para mover os fundos. Perdes uma: continuas a ter acesso. Roubam uma: o ladrão não chega lá sozinho. No Bitcoin é uma regra nativa da própria rede; nas redes EVM é um contrato (o Safe é o mais usado). O preço é a complexidade: além das seeds, tens de guardar a configuração da carteira — o «descritor», com as chaves públicas de todos os participantes. No Bitcoin, sem essa configuração, duas seeds podem não chegar para reconstruir a carteira.",
      bodyEn:
        "In a “2-of-3” multisig there are three independent keys and any two of them can move the funds. Lose one: you still have access. Someone steals one: the thief can't get there alone. On Bitcoin it's a native rule of the network itself; on EVM networks it's a contract (Safe is the most widely used). The price is complexity: besides the seeds you must keep the wallet configuration — the “descriptor”, with every participant's public key. On Bitcoin, without that configuration, two seeds may not be enough to rebuild the wallet.",
      howToPt: [
        "Usa aparelhos de fabricantes diferentes para cada chave — uma falha num modelo não compromete tudo.",
        "Guarda as seeds em sítios diferentes (casa, cofre bancário, pessoa de confiança).",
        "Junta uma cópia do descritor a cada seed. Não serve para roubar fundos, mas revela o teu saldo: guarda-a com discrição.",
        "Faz um ensaio: recebe um valor pequeno e gasta-o assinando com duas chaves diferentes antes de mover poupanças.",
      ],
      howToEn: [
        "Use devices from different manufacturers for each key — a flaw in one model doesn't compromise everything.",
        "Keep the seeds in different places (home, bank safe-deposit box, trusted person).",
        "Keep a copy of the descriptor with each seed. It can't be used to steal funds, but it reveals your balance: store it discreetly.",
        "Do a dry run: receive a small amount and spend it signing with two different keys before moving savings.",
      ],
      examples: [
        {
          titlePt: "Exemplo — 2 de 3 em família",
          titleEn: "Example — 2-of-3 in a family",
          bodyPt:
            "Uma chave em casa, outra no cofre do banco, a terceira com um familiar. Para gastar são precisas duas: um assalto a casa só encontra uma. Se te acontecer alguma coisa, a família junta as outras duas — com a configuração guardada — e recupera os fundos.",
          bodyEn:
            "One key at home, another in a bank safe-deposit box, the third with a relative. Spending needs two: a burglary at home finds only one. If something happens to you, the family brings the other two together — with the saved configuration — and recovers the funds.",
        },
        {
          titlePt: "Exemplo — a rede importa (EVM)",
          titleEn: "Example — the network matters (EVM)",
          bodyPt:
            "Um Safe criado na Ethereum não existe automaticamente na Arbitrum. Se alguém te enviar fundos para o mesmo endereço noutra rede onde o Safe não foi criado, esse endereço não é controlado pelas tuas chaves.",
          bodyEn:
            "A Safe created on Ethereum doesn't automatically exist on Arbitrum. If someone sends funds to the same address on another network where the Safe wasn't deployed, that address isn't controlled by your keys.",
        },
      ],
      sources: [
        {
          labelPt: "Bitcoin Optech — multisig",
          labelEn: "Bitcoin Optech — multisig",
          url: "https://bitcoinops.org/en/topics/multisignature/",
        },
        {
          labelPt: "BIP-380 — descritores de output",
          labelEn: "BIP-380 — output descriptors",
          url: "https://github.com/bitcoin/bips/blob/master/bip-0380.mediawiki",
        },
        {
          labelPt: "Safe — documentação oficial",
          labelEn: "Safe — official documentation",
          url: "https://docs.safe.global/",
        },
      ],
      uncertaintyPt:
        "O multisig baixa o risco de perda e de roubo, mas aumenta o risco de erro de configuração. Para montantes pequenos pode não compensar a complexidade.",
      uncertaintyEn:
        "Multisig lowers the risk of loss and theft but raises the risk of configuration mistakes. For small amounts it may not be worth the complexity.",
    },
    {
      id: "diaadia",
      titlePt: "Cuidados do dia-a-dia",
      titleEn: "Everyday care",
      asOf: "2026-12-09",
      bodyPt:
        "A maior parte das perdas não vem de seeds adivinhadas: vem de assinar algo que não se percebeu. Há três armadilhas frequentes. Autorizações de gasto ilimitadas: um contrato que autorizaste há anos pode levar o token mais tarde, se for atacado. Envenenamento de endereços: alguém envia-te uma transacção de valor zero a partir de um endereço com o mesmo início e o mesmo fim do teu contacto, à espera que o copies do histórico. E assinaturas «às cegas»: mensagens (permit, Permit2) que autorizam gastos sem parecerem uma transacção.",
      bodyEn:
        "Most losses don't come from guessed seeds: they come from signing something you didn't understand. Three traps are common. Unlimited spending approvals: a contract you approved years ago can take the token later if it gets hacked. Address poisoning: someone sends you a zero-value transaction from an address with the same start and end as your contact, hoping you'll copy it from your history. And “blind” signatures: messages (permit, Permit2) that authorise spending without looking like a transaction.",
      howToPt: [
        "Revê as autorizações de gasto na Carteira do CLAREZA e revoga, no explorer oficial, as que já não usas.",
        "Nunca copies endereços do histórico: usa o livro de endereços da carteira e confere o endereço inteiro, não só o início e o fim.",
        "Lê o que o ecrã pede para assinar. Se não percebes o que estás a autorizar, não assines.",
        "Para um endereço novo, envia primeiro um valor pequeno e confirma que chegou.",
        "Actualiza o firmware e a app só a partir da app oficial — nunca por um link recebido.",
      ],
      howToEn: [
        "Review spending approvals in CLAREZA's Carteira and revoke, on the official explorer, the ones you no longer use.",
        "Never copy addresses from your history: use the wallet's address book and check the whole address, not just its start and end.",
        "Read what the screen asks you to sign. If you don't understand what you're authorising, don't sign.",
        "For a new address, send a small amount first and confirm it arrived.",
        "Update firmware and apps only from the official app — never from a link you received.",
      ],
      examples: [
        {
          titlePt: "Exemplo — o endereço quase igual",
          titleEn: "Example — the almost-identical address",
          bodyPt:
            "Pagas todos os meses a 0x8f3a…c91d. Um dia aparece no histórico uma transacção de 0 USDT vinda de 0x8f3a…c91d — mas o meio do endereço é outro. Se copiares esse para o pagamento seguinte, o dinheiro vai para o atacante, sem volta.",
          bodyEn:
            "You pay 0x8f3a…c91d every month. One day a 0 USDT transaction from 0x8f3a…c91d appears in your history — but the middle of the address is different. Copy that one for your next payment and the money goes to the attacker, irreversibly.",
        },
      ],
      sources: [
        {
          labelPt: "Etherscan — verificador de autorizações",
          labelEn: "Etherscan — token approval checker",
          url: "https://etherscan.io/tokenapprovalchecker",
        },
        {
          labelPt: "ethereum.org — segurança e prevenção de fraudes",
          labelEn: "ethereum.org — security and scam prevention",
          url: "https://ethereum.org/en/security/",
        },
      ],
    },
  ] satisfies SegurancaSection[],
  quiz: [
    {
      id: "support-dm",
      questionPt: "Recebes uma DM do «suporte» da tua wallet: para resolver um problema precisam que envies a tua seed phrase.",
      questionEn: "You get a DM from your wallet's “support”: to fix an issue they need you to send your seed phrase.",
      optionsPt: [
        "Envio — se é o suporte oficial, precisam dela",
        "Nunca envio — suporte legítimo não pede a seed",
        "Envio só as primeiras 6 palavras, por segurança",
      ],
      optionsEn: [
        "Send it — official support needs it",
        "Never send it — legitimate support doesn't ask for the seed",
        "Send only the first 6 words, to be safe",
      ],
      answerIndex: 1,
      explainPt:
        "Nenhum suporte legítimo pede a seed — nem parcial. Quem a recebe controla a carteira inteira; seis palavras já revelam parte do segredo.",
      explainEn:
        "No legitimate support asks for the seed — not even partially. Whoever receives it controls the whole wallet; six words already leak part of the secret.",
    },
    {
      id: "history-copy",
      questionPt: "Vês no histórico uma transacção de um endereço quase igual ao da tua exchange habitual. Como envias o próximo depósito?",
      questionEn: "Your history shows a transaction from an address almost identical to your usual exchange. How do you send the next deposit?",
      optionsPt: [
        "Copio do histórico — é o mesmo contacto",
        "Confirmo só os primeiros e últimos caracteres",
        "Verifico o endereço completo ou uso o address book — nunca copio do histórico",
      ],
      optionsEn: [
        "Copy it from history — it's the same contact",
        "Check only the first and last characters",
        "Verify the full address or use the address book — never copy from history",
      ],
      answerIndex: 2,
      explainPt:
        "Address poisoning: golpistas enviam transacções de valor zero de endereços com pontas iguais às do teu contacto real. As pontas não chegam — confirma o meio.",
      explainEn:
        "Address poisoning: scammers send zero-value transactions from addresses whose ends match your real contact. The ends aren't enough — check the middle.",
    },
    {
      id: "airdrop-sync",
      questionPt: "Um site pede a seed phrase para «sincronizar» a carteira antes de um airdrop que expira em 10 minutos.",
      questionEn: "A site asks for the seed phrase to “sync” your wallet before an airdrop that expires in 10 minutes.",
      optionsPt: [
        "Introduzo — o airdrop expira e não quero perder",
        "Recuso — a seed nunca entra em sites",
        "Introduzo, mas num browser separado",
      ],
      optionsEn: [
        "Enter it — the airdrop expires and I don't want to miss out",
        "Refuse — the seed never goes into websites",
        "Enter it, but in a separate browser",
      ],
      answerIndex: 1,
      explainPt:
        "A urgência é a ferramenta do golpista. Nenhum airdrop ou sincronização precisa da seed — assinaturas de wallet bastam, e mesmo essas pedem leitura cuidada.",
      explainEn:
        "Urgency is the scammer's tool. No airdrop or sync needs the seed — wallet signatures suffice, and even those deserve careful reading.",
    },
    {
      id: "store-seed",
      questionPt: "Qual é a forma correcta de guardar uma seed phrase de longo prazo?",
      questionEn: "What's the correct way to store a seed phrase long term?",
      optionsPt: [
        "Fotografia guardada na cloud, bem organizada",
        "Ficheiro encriptado no computador",
        "Papel ou aço, em dois locais físicos separados",
      ],
      optionsEn: [
        "A well-organised photo in the cloud",
        "An encrypted file on the computer",
        "Paper or steel, in two separate physical locations",
      ],
      answerIndex: 2,
      explainPt:
        "Formato digital = superfície de ataque (cloud leaks, malware, backups esquecidos). Papel/aço offline em dois locais resiste a desastre e a hack.",
      explainEn:
        "Digital format = attack surface (cloud leaks, malware, forgotten backups). Offline paper/steel in two places survives disaster and hacking.",
    },
  ] satisfies SegurancaQuizItem[],
  links: [
    {
      labelPt: "BIP-39 — especificação",
      labelEn: "BIP-39 — specification",
      url: "https://github.com/bitcoin/bips/blob/master/bip-0039.mediawiki",
    },
    {
      labelPt: "SLIP-39 — Shamir",
      labelEn: "SLIP-39 — Shamir",
      url: "https://github.com/satoshilabs/slips/blob/master/slip-0039.md",
    },
    {
      labelPt: "Ian Coleman — ferramenta BIP-39 (offline)",
      labelEn: "Ian Coleman — BIP-39 tool (offline)",
      url: "https://iancoleman.io/bip39/",
    },
    {
      labelPt: "CMVM",
      labelEn: "CMVM",
      url: "https://www.cmvm.pt/",
    },
  ],
};
