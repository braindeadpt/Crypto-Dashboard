import { setRequestLocale } from "next-intl/server";
import { RiverStudy } from "@/components/fluxos/RiverStudy";
import { getRegimeBundle } from "@/lib/data/bundle";
import { MotionProvider } from "@/lib/motion/useMotion";

export const metadata = { robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function RiverPage({ params }: { params: Promise<{ locale: string }> }) {
  setRequestLocale((await params).locale);
  const bundle = await getRegimeBundle().catch(() => null);
  return <MotionProvider readings={bundle?.readings ?? null} realizedVolPct={bundle?.volRealizedPct ?? null}>
    <RiverStudy />
  </MotionProvider>;
}
