"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { CheckIcon, CopyIcon } from "@/components/ui/Icons";
import { Toggle } from "@/components/ui/Toggle";
import { useI18n } from "@/lib/i18n/client";
import { rich } from "@/lib/i18n/rich";

interface Props {
  notionConnected: boolean;
  hasCommandsDb: boolean;
}

interface AutoState {
  loaded: boolean;
  enabled: boolean;
  webhookConfigured: boolean;
  error: string;
}

const SCAN_INTERVAL_MS = 15_000;

export default function NotionCommands({ notionConnected, hasCommandsDb }: Props) {
  const { t, formatTime } = useI18n();
  const [auto, setAuto] = useState<AutoState>({ loaded: false, enabled: false, webhookConfigured: false, error: "" });
  const [watching, setWatching] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [scanMessage, setScanMessage] = useState("");
  const [dbStatus, setDbStatus] = useState<{ type: "idle" | "running" | "ok" | "error"; message: string }>({
    type: "idle",
    message: "",
  });
  const [copied, setCopied] = useState(false);

  /** Reads the message of a failed JSON API answer. */
  const failure = useCallback(
    async (res: Response): Promise<Error> => {
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      return new Error(json.error ?? t("common.httpError", { status: res.status }));
    },
    [t]
  );
  const messageOf = (err: unknown) => (err instanceof Error ? err.message : t("common.unknownError"));

  useEffect(() => {
    if (!notionConnected) return;
    fetch("/api/commands/auto")
      .then((res) => (res.ok ? res.json() : null))
      .then((json: { enabled: boolean; webhookConfigured: boolean } | null) => {
        if (json) setAuto({ loaded: true, enabled: json.enabled, webhookConfigured: json.webhookConfigured, error: "" });
      })
      .catch(() => undefined);
  }, [notionConnected]);

  async function toggleAuto(enabled: boolean) {
    setAuto((a) => ({ ...a, error: "" }));
    try {
      const res = await fetch("/api/commands/auto", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled }),
      });
      if (!res.ok) throw await failure(res);
      const json = (await res.json()) as { enabled?: boolean; webhookConfigured?: boolean };
      setAuto({ loaded: true, enabled: !!json.enabled, webhookConfigured: !!json.webhookConfigured, error: "" });
    } catch (err) {
      setAuto((a) => ({ ...a, error: messageOf(err) }));
    }
  }

  /** Replaces the "/steam ..." lines of the pages edited recently (works without any webhook). */
  const scan = useCallback(async () => {
    setScanning(true);
    try {
      const res = await fetch("/api/commands/scan", { method: "POST" });
      if (!res.ok) throw await failure(res);
      const json = (await res.json()) as { pages?: number; replaced?: number };
      const time = formatTime(new Date());
      setScanMessage(
        json.replaced
          ? t("notion.scanReplaced", { time, count: json.replaced })
          : t("notion.scanNone", { time, pages: json.pages ?? 0 })
      );
    } catch (err) {
      setScanMessage(err instanceof Error ? err.message : t("common.unknownError"));
    } finally {
      setScanning(false);
    }
  }, [failure, formatTime, t]);

  useEffect(() => {
    if (!watching) return;
    void scan();
    const timer = setInterval(() => void scan(), SCAN_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [watching, scan]);

  async function runDatabaseCommands() {
    setDbStatus({ type: "running", message: "" });
    try {
      const res = await fetch("/api/commands", { method: "POST" });
      if (!res.ok) throw await failure(res);
      const json = (await res.json()) as { executed?: number; failed?: number };
      const total = (json.executed ?? 0) + (json.failed ?? 0);
      setDbStatus({
        type: "ok",
        message:
          total === 0
            ? t("notion.database.none")
            : `${t("notion.database.executed", { executed: json.executed ?? 0 })}${
                json.failed ? t("notion.database.failed", { failed: json.failed }) : ""
              }.`,
      });
    } catch (err) {
      setDbStatus({ type: "error", message: messageOf(err) });
    }
  }

  async function copyWebhook() {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/api/notion/webhook`);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard unavailable (insecure context)
    }
  }

  if (!notionConnected) {
    return <p className="text-sm text-muted">{t("notion.connectFirst")}</p>;
  }

  return (
    <div className="divide-y divide-line">
      <Section
        title={t("notion.write.title")}
        description={rich(t("notion.write.description"), { codeClassName: "text-accent-strong" })}
      >
        <div className="flex flex-wrap items-center gap-4">
          <Button size="sm" onClick={() => void scan()} loading={scanning}>
            {t("notion.scanNow")}
          </Button>
          <label className="flex items-center gap-2 text-xs text-muted">
            <Toggle label={t("notion.watchAria")} checked={watching} onChange={setWatching} />
            {t("notion.watch")}
          </label>
        </div>
        {scanMessage && (
          <p role="status" className="text-xs text-muted">
            {scanMessage}
          </p>
        )}
      </Section>

      <Section
        title={t("notion.auto.title")}
        description={t("notion.auto.description")}
        action={<Toggle label={t("notion.auto.aria")} checked={auto.enabled} disabled={!auto.loaded} onChange={(value) => void toggleAuto(value)} />}
      >
        {auto.error && (
          <p role="alert" className="text-xs text-danger">
            {auto.error}
          </p>
        )}
        {auto.enabled && (
          <div className="space-y-2 rounded-lg bg-white/[0.03] p-3 text-xs leading-relaxed text-muted">
            <p>{t("notion.auto.token")}</p>
            {!auto.webhookConfigured && <p className="text-warning">{t("notion.auto.noToken")}</p>}
            <p>{rich(t("notion.auto.declare"))}</p>
            <Button size="sm" icon={copied ? <CheckIcon /> : <CopyIcon />} onClick={() => void copyWebhook()}>
              {copied ? t("notion.auto.urlCopied") : t("notion.auto.copyUrl")}
            </Button>
          </div>
        )}
      </Section>

      <Section title={t("notion.database.title")} description={t("notion.database.description")}>
        {hasCommandsDb ? (
          <>
            <Button size="sm" onClick={() => void runDatabaseCommands()} loading={dbStatus.type === "running"}>
              {t("notion.database.run")}
            </Button>
            {(dbStatus.type === "ok" || dbStatus.type === "error") && (
              <p role="status" className={`text-xs ${dbStatus.type === "ok" ? "text-success" : "text-danger"}`}>
                {dbStatus.message}
              </p>
            )}
          </>
        ) : (
          <p className="text-xs text-faint">{t("notion.database.willCreate")}</p>
        )}
      </Section>
    </div>
  );
}

function Section({
  title,
  description,
  action,
  children,
}: {
  title: string;
  description: ReactNode;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="space-y-3 py-5 first:pt-0 last:pb-0">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h3 className="text-sm font-medium">{title}</h3>
          <p className="mt-1 text-xs leading-relaxed text-muted">{description}</p>
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}
