"use client";

import { useRouter } from "next/navigation";
import { LOCALES, LOCALE_COOKIE, LOCALE_NAMES, type Locale } from "@/lib/i18n";
import { useI18n } from "@/lib/i18n/client";

const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365;

/** Picks the interface language: remembered in a cookie, then the server renders the page again in that language. */
export function LanguageSwitch() {
  const { locale, t } = useI18n();
  const router = useRouter();

  function choose(next: Locale) {
    if (next === locale) return;
    const secure = window.location.protocol === "https:" ? "; secure" : "";
    document.cookie = `${LOCALE_COOKIE}=${next}; path=/; max-age=${ONE_YEAR_SECONDS}; samesite=lax${secure}`;
    router.refresh();
  }

  return (
    <div role="group" aria-label={t("common.language")} className="flex items-center rounded-lg border border-line p-0.5 text-xs">
      {LOCALES.map((code) => (
        <button
          key={code}
          type="button"
          lang={code}
          aria-pressed={code === locale}
          title={LOCALE_NAMES[code]}
          onClick={() => choose(code)}
          className={`rounded-md px-2 py-1 font-medium uppercase transition-colors ${
            code === locale ? "bg-white/10 text-ink" : "text-muted hover:text-ink"
          }`}
        >
          {code}
        </button>
      ))}
    </div>
  );
}
