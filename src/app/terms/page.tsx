import type { Metadata } from "next";
import { LegalPage } from "@/components/layout/LegalPage";
import { getLegalDocument } from "@/lib/i18n/legal";
import { getT } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { locale } = await getT();
  return { title: getLegalDocument("terms", locale).title };
}

export default function TermsPage() {
  return <LegalPage kind="terms" />;
}
