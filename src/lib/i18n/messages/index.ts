import type { Locale } from "@/lib/i18n";
import { en } from "@/lib/i18n/messages/en";
import { fr, type Messages } from "@/lib/i18n/messages/fr";

const DICTIONARIES: Record<Locale, Messages> = { fr, en };

export const getMessages = (locale: Locale): Messages => DICTIONARIES[locale];
