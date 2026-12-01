"use client";

import { useEffect, useState } from "react";
import ConfigDialog from "@/components/dashboard/ConfigDialog";
import ScheduleToggle from "@/components/dashboard/ScheduleToggle";
import { SYNC_SECTIONS } from "@/components/dashboard/config-sections";
import { Badge } from "@/components/ui/Badge";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { CheckIcon, ExternalIcon, GearIcon, RefreshIcon } from "@/components/ui/Icons";
import type { NotionSyncConfig } from "@/lib/config/sync-config";
import { useI18n } from "@/lib/i18n/client";

interface Props {
  notionConnected: boolean;
  initialConfig: NotionSyncConfig;
  lastSyncAt?: string;
  lastSyncStats?: { games: number; achievements: number };
  pageUrl?: string;
}

type Status = "idle" | "syncing" | "done" | "error";
type Counts = Record<string, number | undefined>;

const COUNT_KEYS = [
  "gamesCount",
  "achievementsCount",
  "wishlistCount",
  "friendsCount",
  "badgesCount",
  "inventoryCount",
  "workshopCount",
  "groupsCount",
  "statsCount",
  "communityItemsCount",
  "commandsCount",
] as const;
/** Seconds elapsed since `active` became true. */
function useElapsedSeconds(active: boolean): number {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    if (!active) return;
    const startedAt = Date.now();
    const timer = setInterval(() => setSeconds(Math.floor((Date.now() - startedAt) / 1000)), 1000);
    return () => {
      clearInterval(timer);
      setSeconds(0);
    };
  }, [active]);
  return seconds;
}

export default function SyncPanel({ notionConnected, initialConfig, lastSyncAt, lastSyncStats, pageUrl }: Props) {
  const { t, formatDateTime } = useI18n();
  const [config, setConfig] = useState(initialConfig);
  const [configOpen, setConfigOpen] = useState(false);
  const [status, setStatus] = useState<Status>("idle");
  const [progress, setProgress] = useState("");
  const [counts, setCounts] = useState<Counts>({});
  const [resultUrl, setResultUrl] = useState(pageUrl ?? "");
  const [error, setError] = useState("");
  const elapsed = useElapsedSeconds(status === "syncing");

  const formatDuration = (seconds: number) =>
    seconds >= 60
      ? t("sync.minutes", { minutes: Math.floor(seconds / 60), seconds: seconds % 60 })
      : t("sync.seconds", { seconds });

  async function handleSync() {
    setStatus("syncing");
    setProgress(t("sync.connecting"));
    setError("");

    try {
      const res = await fetch("/api/sync", { method: "POST" });
      if (!res.ok) {
        const json = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(json.error ?? t("common.httpError", { status: res.status }));
      }
      if (!res.body) throw new Error(t("sync.noStream"));

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let donePayload: Record<string, unknown> | null = null;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";

        for (const line of lines) {
          if (!line.startsWith("data: ")) continue;
          let event: Record<string, unknown>;
          try {
            event = JSON.parse(line.slice(6));
          } catch {
            continue;
          }

          if (event.type === "progress") {
            setProgress(String(event.message));
          } else if (event.type === "done") {
            donePayload = event;
            setResultUrl(typeof event.pageUrl === "string" ? event.pageUrl : "");
            setCounts(event as Counts);
            setStatus("done");
          } else if (event.type === "error") {
            throw new Error(String(event.message));
          }
        }
      }

      // The session cookie cannot be written while streaming: persist the identifiers afterwards
      if (donePayload) {
        await fetch("/api/sync", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(donePayload),
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t("common.unknownError"));
      setStatus("error");
    }
  }

  const syncing = status === "syncing";
  const enabledSections = SYNC_SECTIONS.filter((key) => config[key].enabled);
  const resultTiles = COUNT_KEYS.filter((key) => (counts[key] ?? 0) > 0);

  return (
    <>
      <Card>
        <CardHeader
          title={t("sync.title")}
          description={t("sync.description")}
          action={
            notionConnected && (
              <Button size="sm" icon={<GearIcon />} onClick={() => setConfigOpen(true)} disabled={syncing}>
                {t("sync.configure")}
              </Button>
            )
          }
        />
        <CardBody className="space-y-5">
          {!notionConnected ? (
            <div className="rounded-xl border border-dashed border-line-strong p-6 text-center">
              <p className="text-sm font-medium">{t("sync.notConnected")}</p>
              <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-muted">{t("sync.notConnectedHint")}</p>
              <ButtonLink href="/api/auth/notion" variant="primary" className="mt-4">
                {t("common.connectNotion")}
              </ButtonLink>
            </div>
          ) : (
            <>
              <div>
                <p className="text-xs font-medium text-muted">{t("sync.sections")}</p>
                <ul className="mt-2 flex flex-wrap gap-1.5">
                  {enabledSections.map((key) => (
                    <li key={key}>
                      <Badge tone="accent">{t(`section.${key}.title`)}</Badge>
                    </li>
                  ))}
                  {enabledSections.length === 0 && <li className="text-xs text-faint">{t("sync.noSection")}</li>}
                </ul>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <Button
                  variant="primary"
                  size="lg"
                  loading={syncing}
                  disabled={enabledSections.length === 0}
                  icon={<RefreshIcon />}
                  onClick={handleSync}
                >
                  {syncing ? t("sync.running") : lastSyncAt || status === "done" ? t("sync.again") : t("sync.start")}
                </Button>
                {resultUrl && !syncing && (
                  <ButtonLink href={resultUrl} target="_blank" size="lg" icon={<ExternalIcon />}>
                    {t("common.openInNotion")}
                  </ButtonLink>
                )}
              </div>

              {syncing && (
                <div className="space-y-2" aria-live="polite">
                  <div className="progress-indeterminate h-1 overflow-hidden rounded-full bg-white/10" role="progressbar" aria-label={t("sync.running")} />
                  <p className="text-sm text-ink">{progress}</p>
                  <p className="text-xs text-faint">
                    {formatDuration(elapsed)} · {t("sync.durationHint")}
                  </p>
                </div>
              )}

              {status === "error" && (
                <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-danger">
                  {error}
                </p>
              )}

              {status === "done" && (
                <div className="rounded-xl border border-success/25 bg-success/5 p-4">
                  <p className="flex items-center gap-2 text-sm font-medium text-success">
                    <CheckIcon /> {t("sync.finished")}
                  </p>
                  <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                    {resultTiles.map((key) => (
                      <div key={key} className="rounded-lg bg-black/20 px-3 py-2">
                        <dt className="text-[11px] text-muted">{t(`count.${key}`)}</dt>
                        <dd className="text-lg font-semibold tabular-nums">{counts[key]}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              )}

              {status === "idle" && lastSyncAt && (
                <p className="text-xs text-muted">
                  {t("sync.last")} {formatDateTime(lastSyncAt)}
                  {lastSyncStats && ` · ${t("sync.lastStats", { games: lastSyncStats.games, achievements: lastSyncStats.achievements })}`}
                </p>
              )}

              <ScheduleToggle />
            </>
          )}
        </CardBody>
      </Card>

      {configOpen && (
        <ConfigDialog config={config} onClose={() => setConfigOpen(false)} onSaved={setConfig} />
      )}
    </>
  );
}
