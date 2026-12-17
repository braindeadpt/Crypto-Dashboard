import { Archivo, Martian_Mono, Newsreader } from "next/font/google";
import type { ReactNode } from "react";
import type { Metadata, Viewport } from "next";
import { themeBootstrapScript } from "@/lib/theme";
import { entryBootstrapScript } from "@/lib/motion";
import "./globals.css";

/**
 * O Observatório — três famílias, três papéis (DESENHO-V5 §2.1).
 * Loaded via next/font (self-hosted at build time; no Google runtime requests).
 *
 * Archivo (wght 100–900, wdth 62–125) serve display e UI — a mesma família
 * com eixos diferentes. Martian Mono é a voz dos dados (wdth 87.5 de base).
 * Newsreader mantém a voz editorial de /atlas e /aprender.
 */
const archivo = Archivo({
  subsets: ["latin"],
  weight: "variable",
  axes: ["wdth"],
  variable: "--font-display",
  display: "swap",
  adjustFontFallback: true,
});

const mono = Martian_Mono({
  subsets: ["latin"],
  weight: "variable",
  axes: ["wdth"],
  variable: "--font-mono",
  display: "swap",
  adjustFontFallback: true,
});

const serif = Newsreader({
  subsets: ["latin"],
  style: ["normal", "italic"],
  variable: "--font-serif",
  display: "swap",
  adjustFontFallback: true,
});

export const metadata: Metadata = {
  applicationName: "CLAREZA Crypto",
  title: "CLAREZA Crypto — Observatório de mercado",
  description:
    "Observatório de mercado crypto para operadores: preços, derivados, liquidações ao vivo, DeFi e contexto — PT-PT.",
  appleWebApp: {
    capable: true,
    title: "CLAREZA",
    statusBarStyle: "black",
  },
  other: {
    "apple-mobile-web-app-capable": "yes",
  },
  alternates: {
    types: {
      "application/rss+xml": "/feed.xml",
    },
  },
};

export const viewport: Viewport = {
  themeColor: "#080a0d",
  colorScheme: "dark light",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="pt"
      data-theme="light"
      data-scroll-behavior="smooth"
      suppressHydrationWarning
      className={`${archivo.variable} ${mono.variable} ${serif.variable}`}
    >
      <head>
        <script
          dangerouslySetInnerHTML={{ __html: themeBootstrapScript }}
        />
        <script
          dangerouslySetInnerHTML={{ __html: entryBootstrapScript }}
        />
      </head>
      <body className="antialiased">{children}</body>
    </html>
  );
}
