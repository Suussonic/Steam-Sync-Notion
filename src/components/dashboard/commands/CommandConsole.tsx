"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Button, ButtonLink } from "@/components/ui/Button";
import { CheckIcon, CopyIcon, ExternalIcon } from "@/components/ui/Icons";
import { stripPrefix, type ApiResult, type RunRequest } from "@/components/dashboard/commands/types";
import { useI18n } from "@/lib/i18n/client";
import { rich } from "@/lib/i18n/rich";

/** Marks the answer shown when the server cannot be reached; the text is picked at render time, in the current language. */
const UNREACHABLE = "unreachable";

const QUICK_EXAMPLES = [
  "gamename:cyberpunk header",
  "gamename:hades icon",
  "gameid:730 players",
  "gamename:\"elden ring\" info",
  "me profile",
];

export default function CommandConsole({ request }: { request: RunRequest | null }) {
  const { t } = useI18n();
  const [input, setInput] = useState("");
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<ApiResult | null>(null);
  const [copied, setCopied] = useState("");

  const latest = useRef(0);

  const run = useCallback(async (command: string) => {
    const line = stripPrefix(command);
    if (!line) return;
    // Only the most recent command may display its answer, whatever the order the responses arrive in
    const id = ++latest.current;
    setInput(line);
    setRunning(true);
    setResult(null);
    try {
      const res = await fetch(`/api/steam?q=${encodeURIComponent(line)}&format=json`);
      const json = (await res.json()) as ApiResult;
      if (id === latest.current) setResult(json);
    } catch {
      if (id === latest.current) {
        setResult({ ok: false, command: line, kind: "error", title: "", error: UNREACHABLE });
      }
    } finally {
      if (id === latest.current) setRunning(false);
    }
  }, []);

  useEffect(() => {
    if (request) void run(request.line);
  }, [request, run]);

  const apiUrl = (extra = "") => `${window.location.origin}/api/steam?q=${encodeURIComponent(stripPrefix(input))}${extra}`;

  async function copy(label: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(label);
      setTimeout(() => setCopied(""), 1500);
    } catch {
      // Clipboard unavailable (insecure context)
    }
  }

  const previews = result?.imageUrls?.length ? result.imageUrls : result?.imageUrl ? [result.imageUrl] : [];
  const isImage = result?.ok && result.kind === "image";
  const gallery = result?.layout === "gallery";

  return (
    <div className="space-y-4">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void run(input);
        }}
        className="flex flex-col gap-2 sm:flex-row"
      >
        <label className="flex h-10 flex-1 items-center gap-2 rounded-lg border border-line-strong bg-raised px-3 focus-within:border-accent">
          <span className="font-mono text-sm text-accent-strong" aria-hidden="true">
            /steam
          </span>
          <span className="sr-only">{t("console.input")}</span>
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="gamename:cyberpunk header"
            spellCheck={false}
            autoComplete="off"
            className="w-full bg-transparent font-mono text-sm text-ink outline-none placeholder:text-faint"
          />
        </label>
        <Button type="submit" variant="primary" loading={running} disabled={!stripPrefix(input)}>
          {t("console.run")}
        </Button>
      </form>

      <ul className="flex flex-wrap gap-1.5" aria-label={t("console.examples")}>
        {QUICK_EXAMPLES.map((example) => (
          <li key={example}>
            <button
              type="button"
              onClick={() => void run(example)}
              className="rounded-full border border-line bg-white/[0.03] px-2.5 py-1 font-mono text-[11px] text-muted transition-colors hover:border-line-strong hover:text-ink"
            >
              {example}
            </button>
          </li>
        ))}
      </ul>

      {result && (
        <div
          aria-live="polite"
          className={`overflow-hidden rounded-xl border ${result.ok ? "border-line bg-raised/60" : "border-danger/30 bg-danger/5"}`}
        >
          {result.ok && previews.length > 0 && (
            <div className={previews.length > 1 ? "grid grid-cols-2 gap-px bg-line" : "flex justify-center bg-black/20 p-3"}>
              {previews.map((src) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  key={src}
                  src={src}
                  alt={result.title}
                  loading="lazy"
                  className={previews.length > 1 ? "block w-full" : "block max-h-96 max-w-full rounded-md"}
                />
              ))}
            </div>
          )}

          <div className="space-y-3 p-4 text-sm">
            <p className={`font-semibold ${result.ok ? "text-ink" : "text-danger"}`}>{result.ok ? result.title : result.error === UNREACHABLE ? t("console.unreachable") : result.error}</p>
            {result.ok && result.text && <p className="whitespace-pre-line text-muted">{result.text}</p>}

            {result.ok && result.fields && result.fields.length > 0 && (
              <dl className="divide-y divide-line text-xs">
                {result.fields.slice(0, 12).map((field) => (
                  <div key={`${field.label}-${field.value}`} className="flex justify-between gap-4 py-1.5">
                    <dt className="shrink-0 text-faint">{field.label}</dt>
                    <dd className="break-words text-right text-ink">{field.value}</dd>
                  </div>
                ))}
              </dl>
            )}

            {result.ok && result.items && result.items.length > 0 && (
              <ul className={`max-h-96 overflow-y-auto ${gallery ? "grid grid-cols-2 gap-2 sm:grid-cols-3" : "space-y-1.5"}`}>
                {result.items.map((item, index) => (
                  <li
                    key={`${item.name}-${index}`}
                    className={`rounded-lg bg-black/20 p-2 text-xs ${gallery ? "text-center" : "flex items-center gap-2.5"}`}
                  >
                    {item.imageUrl && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={item.imageUrl}
                        alt=""
                        loading="lazy"
                        className={gallery ? "mx-auto mb-1.5 max-h-32 object-contain" : "h-10 w-10 shrink-0 rounded object-cover"}
                      />
                    )}
                    <div className="min-w-0">
                      <p className="truncate font-medium text-ink">{item.name}</p>
                      {item.description && <p className="text-[11px] text-muted">{item.description}</p>}
                      <p className="text-[10px] text-faint">{[item.group, ...(item.details ?? [])].filter(Boolean).join(" · ")}</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}

            {result.ok && (
              <div className="flex flex-wrap gap-2 pt-1">
                {isImage ? (
                  <Button size="sm" icon={copied === "image" ? <CheckIcon /> : <CopyIcon />} onClick={() => copy("image", apiUrl())}>
                    {copied === "image" ? t("common.copied") : t("console.copyImage")}
                  </Button>
                ) : (
                  <Button size="sm" icon={copied === "card" ? <CheckIcon /> : <CopyIcon />} onClick={() => copy("card", apiUrl("&format=card"))}>
                    {copied === "card" ? t("common.copied") : t("console.copyCard")}
                  </Button>
                )}
                {result.text && (
                  <Button size="sm" icon={copied === "text" ? <CheckIcon /> : <CopyIcon />} onClick={() => copy("text", result.text ?? "")}>
                    {copied === "text" ? t("common.copied") : t("console.copyText")}
                  </Button>
                )}
                {result.url && (
                  <ButtonLink href={result.url} target="_blank" size="sm" icon={<ExternalIcon />}>
                    {t("console.openSteam")}
                  </ButtonLink>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      <p className="text-xs leading-relaxed text-faint">
        {rich(t("console.hint"), { boldClassName: "font-medium text-muted", codeClassName: "text-muted" })}
      </p>
    </div>
  );
}
