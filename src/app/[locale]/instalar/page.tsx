import { InstallGuide } from "@/components/pwa/InstallGuide";
import { getTranslations, setRequestLocale } from "next-intl/server";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const install = await getTranslations({ locale, namespace: "install" });
  const nav = await getTranslations({ locale, namespace: "nav" });
  return {
    title: `${nav("install")} · CLAREZA Crypto`,
    description: install("lead"),
  };
}

export default async function InstalarPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  return <InstallGuide />;
}
