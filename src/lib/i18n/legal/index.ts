import type { Locale } from "@/lib/i18n";
import { legalEn } from "@/lib/i18n/legal/en";
import { legalFr } from "@/lib/i18n/legal/fr";
import type { LegalBlock, LegalDocument, LegalDocuments, LegalKind } from "@/lib/i18n/legal/types";

const DOCUMENTS: Record<Locale, LegalDocuments> = { fr: legalFr, en: legalEn };

export const getLegalDocument = (kind: LegalKind, locale: Locale): LegalDocument => DOCUMENTS[locale][kind];

export interface LegalValues {
  app: string;
  operator: string;
  /** Contact e-mail address, empty when the operator gave none. */
  contact: string;
  /** Hosting region, empty when unknown. */
  region: string;
}

/** Replaces {app}, {operator}, {contact} (as a mail link) and {region}. */
export function fillLegalText(text: string, { app, operator, contact, region }: LegalValues): string {
  return text
    .replaceAll("{app}", app)
    .replaceAll("{operator}", operator)
    .replaceAll("{contact}", contact ? `[${contact}](mailto:${contact})` : "")
    .replaceAll("{region}", region);
}

/** Whether a block applies, given the details the operator provided. */
export function isLegalBlockVisible(block: LegalBlock, { contact, region }: Pick<LegalValues, "contact" | "region">): boolean {
  if (block.type === "ul" || !block.when) return true;
  if (block.when === "contact") return !!contact;
  if (block.when === "no-contact") return !contact;
  return !!region;
}
