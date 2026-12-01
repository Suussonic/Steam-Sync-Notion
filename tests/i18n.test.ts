import { createElement, Fragment } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SYNC_SECTIONS } from "@/components/dashboard/config-sections";
import { STORE_COUNTRIES, STORE_LANGUAGES } from "@/lib/config/store-locale";
import {
  countryLabel,
  createTranslator,
  DEFAULT_LOCALE,
  interpolate,
  LOCALES,
  parseAcceptLanguage,
  resolveLocale,
} from "@/lib/i18n";
import { fillLegalText, getLegalDocument, isLegalBlockVisible } from "@/lib/i18n/legal";
import { getMessages } from "@/lib/i18n/messages";
import { rich } from "@/lib/i18n/rich";
import { COMMANDS } from "@/lib/steam/commands";

describe("resolveLocale", () => {
  it("prefers the language picked in the interface", () => {
    expect(resolveLocale({ cookie: "en", configLanguage: "french", acceptLanguage: "fr-FR" })).toBe("en");
  });

  it("then follows the language of the synchronisation settings when it has a translation", () => {
    expect(resolveLocale({ configLanguage: "english", acceptLanguage: "fr-FR" })).toBe("en");
    expect(resolveLocale({ configLanguage: "german", acceptLanguage: "en-GB" })).toBe("en");
  });

  it("then uses the browser language, and French as the last resort", () => {
    expect(resolveLocale({ acceptLanguage: "en-US,en;q=0.9" })).toBe("en");
    expect(resolveLocale({ acceptLanguage: "de-DE" })).toBe(DEFAULT_LOCALE);
    expect(resolveLocale({})).toBe(DEFAULT_LOCALE);
  });

  it("ignores a cookie that is not a supported language", () => {
    expect(resolveLocale({ cookie: "klingon", acceptLanguage: "en" })).toBe("en");
  });
});

describe("parseAcceptLanguage", () => {
  it("honours the q weights, whatever the order", () => {
    expect(parseAcceptLanguage("fr;q=0.4, en;q=0.8")).toBe("en");
    expect(parseAcceptLanguage("de, fr;q=0.2")).toBe("fr");
  });

  it("returns nothing for an unsupported or empty header", () => {
    expect(parseAcceptLanguage("ja,zh;q=0.8")).toBeUndefined();
    expect(parseAcceptLanguage("*")).toBeUndefined();
    expect(parseAcceptLanguage(null)).toBeUndefined();
    expect(parseAcceptLanguage("en;q=0")).toBeUndefined();
  });
});

describe("interpolate", () => {
  it("fills the parameters and leaves unknown ones as written", () => {
    expect(interpolate("{n} games, {missing}", { n: 3 })).toBe("3 games, {missing}");
    expect(interpolate("no parameter")).toBe("no parameter");
  });
});

describe("dictionaries", () => {
  const [first, ...others] = LOCALES;
  const reference = getMessages(first);
  const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

  it.each(others)("%s has exactly the keys of the reference language, with the same parameters", (locale) => {
    const messages = getMessages(locale);
    expect(Object.keys(messages).sort()).toEqual(Object.keys(reference).sort());
    for (const [key, text] of Object.entries(messages)) {
      expect(text.trim(), key).not.toBe("");
      expect(placeholders(text), key).toEqual(placeholders(reference[key as keyof typeof reference]));
    }
  });

  it.each(LOCALES)("%s describes every command, section and Steam language", (locale) => {
    const { tOptional } = createTranslator(getMessages(locale));
    for (const { name } of COMMANDS) expect(tOptional(`command.${name}`), name).toBeTruthy();
    for (const key of SYNC_SECTIONS) {
      expect(tOptional(`section.${key}.title`), key).toBeTruthy();
      expect(tOptional(`section.${key}.description`), key).toBeTruthy();
    }
    for (const { value } of STORE_LANGUAGES) expect(tOptional(`storeLanguage.${value}`), value).toBeTruthy();
  });

  it("returns undefined for a missing key instead of throwing", () => {
    expect(createTranslator(getMessages("en")).tOptional("command.nope")).toBeUndefined();
  });
});

describe("legal pages", () => {
  it.each(["privacy", "terms"] as const)("%s has the same structure in every language", (kind) => {
    const shape = (locale: (typeof LOCALES)[number]) =>
      getLegalDocument(kind, locale).sections.map((s) =>
        s.blocks.map((b) => (b.type === "ul" ? `ul:${b.items.length}` : `p:${b.when ?? ""}`))
      );
    for (const locale of LOCALES) expect(shape(locale)).toEqual(shape(DEFAULT_LOCALE));
  });

  it("fills the placeholders and turns the contact into a mail link", () => {
    const values = { app: "App", operator: "Op", contact: "me@example.com", region: "EU" };
    expect(fillLegalText("{app} by {operator}: {contact} ({region})", values)).toBe(
      "App by Op: [me@example.com](mailto:me@example.com) (EU)"
    );
  });

  it("shows the blocks that match the details the operator gave", () => {
    const withContact = { contact: "me@example.com", region: "" };
    const without = { contact: "", region: "EU" };
    expect(isLegalBlockVisible({ type: "p", text: "", when: "contact" }, withContact)).toBe(true);
    expect(isLegalBlockVisible({ type: "p", text: "", when: "no-contact" }, withContact)).toBe(false);
    expect(isLegalBlockVisible({ type: "p", text: "", when: "no-contact" }, without)).toBe(true);
    expect(isLegalBlockVisible({ type: "p", text: "", when: "region" }, withContact)).toBe(false);
    expect(isLegalBlockVisible({ type: "p", text: "" }, withContact)).toBe(true);
  });
});

describe("rich", () => {
  const html = (text: string) => renderToStaticMarkup(createElement(Fragment, null, ...rich(text)));

  it("renders bold, code and links", () => {
    expect(html("a **b** `c` [d](/e)")).toBe('a <b class="font-medium">b</b> <code>c</code> <a href="/e">d</a>');
  });

  it("never turns other markup into elements", () => {
    expect(html("<script>x</script> <b>y</b>")).toBe("&lt;script&gt;x&lt;/script&gt; &lt;b&gt;y&lt;/b&gt;");
  });
});

describe("countryLabel", () => {
  it("names the country in the language of the interface, with its currency", () => {
    const us = STORE_COUNTRIES.find((c) => c.value === "US")!;
    expect(countryLabel(us, "en")).toBe("United States (USD)");
    expect(countryLabel(us, "fr")).toBe("États-Unis (USD)");
  });
});
