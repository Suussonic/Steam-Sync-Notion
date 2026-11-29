import type { ReactNode } from "react";
import { SiteHeader } from "@/components/layout/SiteHeader";

interface LegalPageProps {
  title: string;
  intro: string;
  children: ReactNode;
}

/** Shared layout of the legal pages (privacy policy, terms of use). */
export function LegalPage({ title, intro, children }: LegalPageProps) {
  return (
    <>
      <SiteHeader />
      <main id="contenu" className="mx-auto w-full max-w-3xl flex-1 px-4 py-12 sm:px-6">
        <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
        <p className="mt-3 text-sm leading-relaxed text-muted">{intro}</p>
        <div className="mt-10 space-y-10">{children}</div>
      </main>
    </>
  );
}

export function LegalSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold">{title}</h2>
      <div className="space-y-3 text-sm leading-relaxed text-muted [&_a]:text-accent-strong [&_a]:underline [&_a]:underline-offset-2 [&_strong]:font-medium [&_strong]:text-ink [&_ul]:list-disc [&_ul]:space-y-1.5 [&_ul]:pl-5">
        {children}
      </div>
    </section>
  );
}
