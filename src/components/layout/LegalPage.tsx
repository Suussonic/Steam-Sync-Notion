import type { ReactNode } from "react";
import { SiteHeader } from "@/components/layout/SiteHeader";
import { APP_NAME, CONTACT_EMAIL, DATA_REGION, OPERATOR_NAME } from "@/lib/config/app";
import { fillLegalText, getLegalDocument, isLegalBlockVisible } from "@/lib/i18n/legal";
import type { LegalKind } from "@/lib/i18n/legal/types";
import { rich } from "@/lib/i18n/rich";
import { getT } from "@/lib/i18n/server";

/** Shared layout of the legal pages (privacy policy, terms of use), in the language of the request. */
export async function LegalPage({ kind }: { kind: LegalKind }) {
  const { locale, t } = await getT();
  const document = getLegalDocument(kind, locale);
  const values = {
    app: APP_NAME,
    operator: OPERATOR_NAME || t("legal.operatorDefault"),
    contact: CONTACT_EMAIL,
    region: DATA_REGION,
  };
  const text = (source: string) => rich(fillLegalText(source, values));

  return (
    <>
      <SiteHeader />
      <main id="contenu" className="mx-auto w-full max-w-3xl flex-1 px-4 py-12 sm:px-6">
        <h1 className="text-3xl font-semibold tracking-tight">{document.title}</h1>
        <p className="mt-3 text-sm leading-relaxed text-muted">{text(document.intro)}</p>
        <div className="mt-10 space-y-10">
          {document.sections.map((section) => (
            <LegalSection key={section.title} title={section.title}>
              {section.blocks
                .filter((block) => isLegalBlockVisible(block, values))
                .map((block, index) =>
                  block.type === "ul" ? (
                    <ul key={index}>
                      {block.items.map((item) => (
                        <li key={item}>{text(item)}</li>
                      ))}
                    </ul>
                  ) : (
                    <p key={index}>{text(block.text)}</p>
                  )
                )}
            </LegalSection>
          ))}
        </div>
      </main>
    </>
  );
}

function LegalSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold">{title}</h2>
      <div className="space-y-3 text-sm leading-relaxed text-muted [&_a]:text-accent-strong [&_a]:underline [&_a]:underline-offset-2 [&_strong]:font-medium [&_strong]:text-ink [&_b]:font-medium [&_b]:text-ink [&_ul]:list-disc [&_ul]:space-y-1.5 [&_ul]:pl-5">
        {children}
      </div>
    </section>
  );
}
