/**
 * Tecnologias — como as blockchains funcionam por dentro (Aprender).
 * Mesma disciplina de seguranca.ts: datado, com fontes, incerteza explícita.
 * Nunca recomenda redes nem tokens: explica mecanismos e os riscos de cada um.
 */

import type { SegurancaSection } from "@/lib/content/seguranca";

export type TecnologiaSection = Omit<SegurancaSection, "id"> & {
  id: "modelos" | "consenso" | "camadas" | "pontes" | "tokens";
};

export const TECNOLOGIAS_CONTENT = {
  reviewedAt: "2026-12-09",
  disclaimerPt:
    "Orientação educativa — explica mecanismos, não recomenda redes nem tokens. As tecnologias evoluem; confirma sempre na documentação oficial de cada rede.",
  disclaimerEn:
    "Educational orientation — it explains mechanisms, it doesn't recommend networks or tokens. Technologies evolve; always confirm in each network's official documentation.",
  sections: [
    {
      id: "modelos",
      titlePt: "Moedas ou contas: UTXO vs modelo de contas",
      titleEn: "Coins or accounts: UTXO vs the account model",
      asOf: "2026-12-09",
      bodyPt:
        "O Bitcoin não guarda saldos: guarda «moedas» por gastar (UTXO). Cada vez que recebes, nasce uma moeda nova; quando gastas, consomes moedas inteiras e o que sobra volta para ti como troco. O teu saldo é a soma das moedas que controlas. A Ethereum e as redes EVM funcionam como um banco: cada conta tem um saldo e um contador de transacções (o nonce). A diferença tem consequências práticas: no Bitcoin a taxa depende do tamanho da transacção (quantas moedas juntas), e um endereço novo por recebimento protege a privacidade; nas redes EVM a taxa depende do trabalho que o contrato faz (o gas), e o mesmo endereço é usado para tudo.",
      bodyEn:
        "Bitcoin doesn't store balances: it stores unspent “coins” (UTXOs). Every time you receive, a new coin is born; when you spend, you consume whole coins and the remainder comes back to you as change. Your balance is the sum of the coins you control. Ethereum and EVM networks work like a bank: each account has a balance and a transaction counter (the nonce). The difference has practical consequences: on Bitcoin the fee depends on the transaction's size (how many coins you combine), and a fresh address per receipt protects privacy; on EVM networks the fee depends on how much work the contract does (gas), and the same address is used for everything.",
      howToPt: [
        "No Bitcoin, juntar muitas moedas pequenas sai caro em taxas — consolida-as quando a rede está calma.",
        "Usa um endereço Bitcoin novo para cada recebimento; as carteiras modernas fazem-no sozinhas.",
        "Nas redes EVM, uma transacção presa bloqueia as seguintes (mesmo nonce) até ser confirmada ou substituída.",
      ],
      howToEn: [
        "On Bitcoin, combining many small coins is expensive in fees — consolidate them when the network is quiet.",
        "Use a fresh Bitcoin address for each receipt; modern wallets do it automatically.",
        "On EVM networks, a stuck transaction blocks the following ones (same nonce) until it's confirmed or replaced.",
      ],
      examples: [
        {
          titlePt: "Exemplo — o troco",
          titleEn: "Example — the change",
          bodyPt:
            "Tens uma moeda de 0,5 BTC e pagas 0,1 BTC. A transacção gasta a moeda inteira: 0,1 vai para o destinatário, cerca de 0,4 volta para um endereço teu (o troco) e a diferença fica como taxa para o minerador. Na Carteira do CLAREZA vês as tuas moedas por idade.",
          bodyEn:
            "You have a 0.5 BTC coin and pay 0.1 BTC. The transaction spends the whole coin: 0.1 goes to the recipient, about 0.4 returns to one of your addresses (the change) and the difference is left as the miner's fee. In CLAREZA's Carteira you can see your coins by age.",
        },
      ],
      sources: [
        { labelPt: "Bitcoin — o documento original (Satoshi, 2008)", labelEn: "Bitcoin — the original paper (Satoshi, 2008)", url: "https://bitcoin.org/bitcoin.pdf" },
        { labelPt: "ethereum.org — contas", labelEn: "ethereum.org — accounts", url: "https://ethereum.org/en/developers/docs/accounts/" },
      ],
    },
    {
      id: "consenso",
      titlePt: "Quem decide o próximo bloco: prova de trabalho e de participação",
      titleEn: "Who decides the next block: proof of work and proof of stake",
      asOf: "2026-12-09",
      bodyPt:
        "Uma blockchain precisa de uma regra para decidir quem escreve o bloco seguinte sem haver um dono. Na prova de trabalho (PoW, usada pelo Bitcoin) os mineradores gastam energia a resolver um problema matemático; reescrever a história obrigaria a refazer esse trabalho todo, e é isso que a protege. Na prova de participação (PoS, usada pela Ethereum desde Setembro de 2022) os validadores depositam moedas como garantia; se fizerem batota, perdem parte do depósito (slashing). As duas chegam ao mesmo fim — um registo difícil de alterar — com custos e riscos diferentes: a PoW gasta energia, a PoS concentra poder em quem tem mais moedas depositadas.",
      bodyEn:
        "A blockchain needs a rule to decide who writes the next block without an owner. In proof of work (PoW, used by Bitcoin) miners spend energy solving a mathematical puzzle; rewriting history would mean redoing all that work, and that's what protects it. In proof of stake (PoS, used by Ethereum since September 2022) validators deposit coins as collateral; if they cheat, they lose part of the deposit (slashing). Both reach the same goal — a record that is hard to change — with different costs and risks: PoW spends energy, PoS concentrates power with whoever has the most coins staked.",
      howToPt: [
        "No Bitcoin, a convenção para montantes grandes é esperar cerca de 6 confirmações (cerca de uma hora).",
        "Na Ethereum, uma transacção fica «finalizada» — irreversível sem destruir depósitos enormes — ao fim de cerca de 13 minutos.",
        "Desconfia de redes onde poucas entidades controlam a maioria dos blocos: o que dizem ser descentralizado pode não ser.",
      ],
      howToEn: [
        "On Bitcoin, the convention for large amounts is to wait about 6 confirmations (roughly an hour).",
        "On Ethereum, a transaction becomes “finalised” — irreversible without destroying huge deposits — after about 13 minutes.",
        "Be wary of networks where a few entities control most blocks: what's called decentralised may not be.",
      ],
      examples: [],
      sources: [
        { labelPt: "ethereum.org — prova de participação", labelEn: "ethereum.org — proof of stake", url: "https://ethereum.org/en/developers/docs/consensus-mechanisms/pos/" },
        { labelPt: "ethereum.org — prova de trabalho", labelEn: "ethereum.org — proof of work", url: "https://ethereum.org/en/developers/docs/consensus-mechanisms/pow/" },
      ],
      uncertaintyPt:
        "Os tempos de confirmação e de finalização são valores típicos, não garantias: dependem do estado da rede e podem mudar com actualizações do protocolo.",
      uncertaintyEn:
        "Confirmation and finality times are typical values, not guarantees: they depend on network conditions and may change with protocol upgrades.",
    },
    {
      id: "camadas",
      titlePt: "Segundas camadas: rollups e Lightning",
      titleEn: "Second layers: rollups and Lightning",
      asOf: "2026-12-09",
      bodyPt:
        "A rede principal é segura mas lenta e cara quando está cheia. As segundas camadas (L2) fazem as transacções fora dela e só lá registam o resumo. Na Ethereum dominam os rollups: os optimistas (Arbitrum, Optimism, Base) assumem que está tudo certo e dão um prazo — normalmente 7 dias — para alguém contestar, e é por isso que levantar pela ponte oficial demora uma semana; os de conhecimento zero (ZK, como zkSync, Starknet ou Scroll) publicam uma prova matemática de que as contas estão certas. No Bitcoin, a Lightning abre canais de pagamento entre duas partes, que trocam valores instantaneamente e só fecham o saldo final na rede principal.",
      bodyEn:
        "The main network is secure but slow and expensive when busy. Second layers (L2s) process transactions off it and only record a summary there. On Ethereum, rollups dominate: optimistic ones (Arbitrum, Optimism, Base) assume everything is correct and allow a window — usually 7 days — for anyone to challenge, which is why withdrawing via the official bridge takes a week; zero-knowledge ones (ZK, such as zkSync, Starknet or Scroll) publish a mathematical proof that the books are right. On Bitcoin, Lightning opens payment channels between two parties, who exchange value instantly and only settle the final balance on the main network.",
      howToPt: [
        "Antes de usar uma L2, vê em que fase de descentralização está (o L2BEAT classifica-as): muitas ainda dependem de um operador que pode travar ou alterar o sistema.",
        "Num rollup optimista, levantar pela ponte oficial demora cerca de 7 dias; as pontes «rápidas» encurtam o prazo mas juntam outro intermediário.",
        "Na Lightning, a carteira tem de estar online (ou delegar num serviço) para receber e para vigiar os canais.",
      ],
      howToEn: [
        "Before using an L2, check its decentralisation stage (L2BEAT rates them): many still depend on an operator that can halt or change the system.",
        "On an optimistic rollup, withdrawing via the official bridge takes about 7 days; “fast” bridges shorten that but add another intermediary.",
        "On Lightning, the wallet must be online (or delegate to a service) to receive and to watch its channels.",
      ],
      examples: [],
      sources: [
        { labelPt: "L2BEAT — risco e fases de cada L2", labelEn: "L2BEAT — risk and stages of each L2", url: "https://l2beat.com/" },
        { labelPt: "ethereum.org — camada 2", labelEn: "ethereum.org — layer 2", url: "https://ethereum.org/en/layer-2/" },
        { labelPt: "Lightning Network", labelEn: "Lightning Network", url: "https://lightning.network/" },
      ],
      uncertaintyPt:
        "As fases de descentralização das L2 mudam com frequência; a classificação actual está no L2BEAT, não aqui.",
      uncertaintyEn:
        "L2 decentralisation stages change frequently; the current rating is on L2BEAT, not here.",
    },
    {
      id: "pontes",
      titlePt: "Pontes entre redes: o elo mais atacado",
      titleEn: "Bridges between networks: the most attacked link",
      asOf: "2026-12-09",
      bodyPt:
        "As redes não falam entre si. Uma ponte resolve isso trancando o activo numa rede e emitindo uma representação na outra. O problema é que o cofre onde fica o activo trancado junta muito dinheiro num só sítio, guardado por chaves ou contratos que podem falhar. Os maiores roubos da história cripto aconteceram em pontes — Ronin, Wormhole e Nomad, todos em 2022. Se a ponte for atacada, a representação na outra rede pode deixar de valer o que dizia valer.",
      bodyEn:
        "Networks don't talk to each other. A bridge solves this by locking the asset on one network and issuing a representation on the other. The problem is that the vault holding the locked asset concentrates a lot of money in one place, guarded by keys or contracts that can fail. The largest thefts in crypto history happened on bridges — Ronin, Wormhole and Nomad, all in 2022. If the bridge is hacked, the representation on the other network may stop being worth what it claimed.",
      howToPt: [
        "Prefere a ponte oficial da rede (a do próprio rollup) à de terceiros, mesmo que demore mais.",
        "Não deixes fundos parados numa representação «em ponte» mais tempo do que precisas.",
        "Confirma o endereço do contrato do token na documentação oficial: há imitações com o mesmo nome.",
      ],
      howToEn: [
        "Prefer the network's official bridge (the rollup's own) over third-party ones, even if it's slower.",
        "Don't leave funds sitting in a “bridged” representation longer than you need.",
        "Confirm the token's contract address in the official documentation: there are lookalikes with the same name.",
      ],
      examples: [],
      sources: [
        { labelPt: "ethereum.org — pontes", labelEn: "ethereum.org — bridges", url: "https://ethereum.org/en/bridges/" },
        { labelPt: "DefiLlama — histórico de ataques", labelEn: "DefiLlama — hack history", url: "https://defillama.com/hacks" },
      ],
    },
    {
      id: "tokens",
      titlePt: "Nem tudo o que tem preço é igual: tipos de token",
      titleEn: "Not everything with a price is the same: token types",
      asOf: "2026-12-09",
      bodyPt:
        "A moeda nativa (BTC no Bitcoin, ETH na Ethereum) é a que paga as taxas e existe nas regras da própria rede. Um token é um contrato escrito por alguém em cima da rede (ERC-20 nas redes EVM): o que vale depende de quem o emitiu e das regras desse contrato — que podem incluir congelar saldos ou emitir mais. As stablecoins tentam valer 1 dólar: umas são emitidas por uma empresa com reservas fora da blockchain, em dinheiro e títulos (USDC, USDT); outras são criadas por contratos contra garantias depositadas neles (DAI). Os tokens «embrulhados» (como o WBTC) representam um activo de outra rede e dependem de quem guarda o original.",
      bodyEn:
        "The native coin (BTC on Bitcoin, ETH on Ethereum) pays the fees and exists in the network's own rules. A token is a contract someone wrote on top of the network (ERC-20 on EVM networks): its value depends on who issued it and on that contract's rules — which may include freezing balances or minting more. Stablecoins try to be worth 1 dollar: some are issued by a company holding off-chain reserves in cash and securities (USDC, USDT); others are minted by contracts against collateral deposited in them (DAI). “Wrapped” tokens (like WBTC) represent an asset from another network and depend on whoever holds the original.",
      howToPt: [
        "Pergunta sempre quem emite o token e o que acontece se esse emissor falhar.",
        "As stablecoins emitidas por empresas podem congelar endereços por ordem legal — é uma característica, não um defeito, mas convém sabê-lo.",
        "Tokens que aparecem sozinhos na tua carteira, sem preço, são quase sempre spam: não interajas com eles.",
      ],
      howToEn: [
        "Always ask who issues the token and what happens if that issuer fails.",
        "Company-issued stablecoins can freeze addresses under legal order — a feature, not a bug, but worth knowing.",
        "Tokens that show up unprompted in your wallet, with no price, are almost always spam: don't interact with them.",
      ],
      examples: [],
      sources: [
        { labelPt: "ethereum.org — padrão ERC-20", labelEn: "ethereum.org — ERC-20 standard", url: "https://ethereum.org/en/developers/docs/standards/tokens/erc-20/" },
        { labelPt: "ethereum.org — stablecoins", labelEn: "ethereum.org — stablecoins", url: "https://ethereum.org/en/stablecoins/" },
      ],
    },
  ] satisfies TecnologiaSection[],
};
