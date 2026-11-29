import Link from "next/link";
import { APP_NAME } from "@/lib/config/app";
import { Logo } from "@/components/ui/Logo";
import { GithubIcon } from "@/components/ui/Icons";

const REPOSITORY_URL = "https://github.com/Suussonic/Steam-Sync-Notion";

export function SiteFooter() {
  return (
    <footer className="border-t border-line">
      <div className="mx-auto w-full max-w-6xl space-y-4 px-4 py-8 text-xs leading-relaxed text-faint sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
          <p className="flex items-center gap-2 font-medium text-muted">
            <Logo size={20} />
            {APP_NAME}
          </p>
          <nav aria-label="Informations légales" className="flex flex-wrap items-center gap-x-5 gap-y-1">
            <Link href="/privacy" className="hover:text-ink">
              Confidentialité
            </Link>
            <Link href="/terms" className="hover:text-ink">
              Conditions d&apos;utilisation
            </Link>
            <a
              href={REPOSITORY_URL}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Code source sur GitHub"
              title="Code source sur GitHub"
              className="inline-flex items-center hover:text-ink"
            >
              <GithubIcon className="h-4.5 w-4.5" />
            </a>
          </nav>
        </div>
        <p>
          Données Steam fournies par Valve Corporation via l&apos;API Web Steam. Steam et le logo Steam sont des marques de
          Valve Corporation. Notion est une marque de Notion Labs, Inc. Ce projet est indépendant : il n&apos;est ni affilié,
          ni approuvé, ni sponsorisé par Valve ou par Notion.
        </p>
      </div>
    </footer>
  );
}
