/**
 * Structure of a legal page. Texts use the markup of `rich()` (**bold**, [label](url)) and the placeholders
 * {app} (product name), {operator}, {contact} (mail link) and {region}, filled in by the page.
 */
export type LegalCondition = "contact" | "no-contact" | "region";

export type LegalBlock =
  | { type: "p"; text: string; when?: LegalCondition }
  | { type: "ul"; items: string[] };

export interface LegalSectionData {
  title: string;
  blocks: LegalBlock[];
}

export interface LegalDocument {
  title: string;
  intro: string;
  sections: LegalSectionData[];
}

export type LegalKind = "privacy" | "terms";
export type LegalDocuments = Record<LegalKind, LegalDocument>;
