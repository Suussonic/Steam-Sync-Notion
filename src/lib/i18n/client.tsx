"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import { createTranslator, formatDateTime, formatTime, type Locale, type Translator } from "@/lib/i18n";
import type { Messages } from "@/lib/i18n/messages/fr";

interface I18n extends Translator {
  locale: Locale;
  formatDateTime: (iso: string | number | Date) => string;
  formatTime: (date: Date) => string;
}

const I18nContext = createContext<I18n | null>(null);

/** Gives the client components the dictionary chosen by the server for this request. */
export function I18nProvider({ locale, messages, children }: { locale: Locale; messages: Messages; children: ReactNode }) {
  const value = useMemo<I18n>(
    () => ({
      locale,
      ...createTranslator(messages),
      formatDateTime: (iso) => formatDateTime(iso, locale),
      formatTime: (date) => formatTime(date, locale),
    }),
    [locale, messages]
  );
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18n {
  const value = useContext(I18nContext);
  if (!value) throw new Error("useI18n must be used inside <I18nProvider>.");
  return value;
}
