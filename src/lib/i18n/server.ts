import { cache } from "react";
import { cookies, headers } from "next/headers";
import { getSession } from "@/lib/auth/session";
import { createTranslator, LOCALE_COOKIE, resolveLocale, type Locale } from "@/lib/i18n";
import { getMessages } from "@/lib/i18n/messages";

/** Locale of the current request (server components and route handlers). */
export async function getLocale(): Promise<Locale> {
  const [cookieStore, headerStore] = await Promise.all([cookies(), headers()]);
  // The session may be unreadable (missing secret, corrupt cookie): the language must never block a page
  const session = await getSession().catch(() => undefined);
  return resolveLocale({
    cookie: cookieStore.get(LOCALE_COOKIE)?.value,
    configLanguage: session?.notionSyncConfig?.store?.language,
    acceptLanguage: headerStore.get("accept-language"),
  });
}

/** Locale, dictionary and translator of the current request, computed once per request. */
export const getT = cache(async () => {
  const locale = await getLocale();
  const messages = getMessages(locale);
  return { locale, messages, ...createTranslator(messages) };
});
