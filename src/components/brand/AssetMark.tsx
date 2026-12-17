import type { FrenteCoin } from "@/lib/frente/coins";

/** Silhuetas locais. O símbolo textual adjacente dá o nome acessível. */
const marks = {
  BTC: (
    <>
      <circle cx="16" cy="16" r="16" fill="#F3961C" />
      <g transform="rotate(14 16 16)" fill="white">
        <path fillRule="evenodd" d="M9 8h8c6 0 7 6.2 3.2 7.5 5.2 1.3 3.7 8.5-2.8 8.5H9v-2.5h2v-11H9Zm6 2.5v4.1h1.6c3.9 0 3.9-4.1 0-4.1Zm0 6.4v4.6h2c4.8 0 4.8-4.6 0-4.6Z" />
        <path d="M13 5v4m4-4v4m-4 14v4m4-4v4" stroke="white" strokeWidth="2" />
      </g>
    </>
  ),
  ETH: (
    <>
      <circle cx="16" cy="16" r="16" fill="#637FDC" />
      <path d="m16 3 7.4 13-7.4 4.2L8.6 16Zm0 19 7.4-4.3L16 29 8.6 17.7Z" fill="white" />
      <path d="M16 3v17.2l7.4-4.2Zm0 19v7l7.4-11.3Z" fill="#B5C9FF" />
      <path d="m8.6 16 7.4-3.5 7.4 3.5-7.4 4.2Z" fill="#3654A5" opacity=".35" />
    </>
  ),
  HYPE: (
    <>
      <circle cx="16" cy="16" r="16" fill="#073B3B" />
      <path d="M3 16c0-5.8 2.4-9 5.4-9 4.5 0 4.2 7.5 7.8 7.5 3.7 0 4-6.2 7.8-6.2 3.2 0 5 3.7 5 7.7s-1.8 7.7-5 7.7c-3.8 0-4.1-6.2-7.8-6.2-3.6 0-3.3 7.5-7.8 7.5C5.4 25 3 21.8 3 16Z" fill="#91FCE4" />
    </>
  ),
  SOL: (
    <>
      <circle cx="16" cy="16" r="15.5" fill="#10121A" stroke="#424652" />
      <path d="M9.5 7.5H26l-3.5 4H6Z" fill="#5DF2BF" />
      <path d="M6 14h16.5l3.5 4H9.5Z" fill="#70B4FF" />
      <path d="M9.5 20.5H26l-3.5 4H6Z" fill="#BE8FFF" />
    </>
  ),
  XMR: (
    <>
      <circle cx="16" cy="16" r="16" fill="#F46B22" />
      <path d="M.8 21H9v-9l7 7 7-7v9h8.2A16 16 0 0 1 .8 21Z" fill="#535762" />
      <path d="M.1 18H6V5l10 10L26 5v13h5.9l-.8 3H23v-9l-7 7-7-7v9H.9Z" fill="white" />
    </>
  ),
} satisfies Record<FrenteCoin, React.ReactNode>;

export function AssetMark({ coin }: { coin: FrenteCoin }) {
  return <svg viewBox="0 0 32 32" width="26" height="26" aria-hidden="true">{marks[coin]}</svg>;
}
