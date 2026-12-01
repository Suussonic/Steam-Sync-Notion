"use client";

import { useEffect, useState } from "react";
import { Toggle } from "@/components/ui/Toggle";
import { useI18n } from "@/lib/i18n/client";

interface ScheduleState {
  loaded: boolean;
  enabled: boolean;
  cronConfigured: boolean;
  lastRunAt: string | null;
  lastOutcome: "success" | "partial" | "error" | null;
  lastError: string | null;
}

/** Opt-in to the automatic daily synchronisation (runs on the server, without the browser). */
export default function ScheduleToggle() {
  const { t, formatDateTime } = useI18n();
  const [state, setState] = useState<ScheduleState>({
    loaded: false,
    enabled: false,
    cronConfigured: false,
    lastRunAt: null,
    lastOutcome: null,
    lastError: null,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/sync/schedule")
      .then((res) => (res.ok ? res.json() : null))
      .then((json: Omit<ScheduleState, "loaded"> | null) => json && setState({ ...json, loaded: true }))
      .catch(() => undefined);
  }, []);

  async function toggle(enabled: boolean) {
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/sync/schedule", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled }),
      });
      const json = (await res.json().catch(() => ({}))) as Omit<ScheduleState, "loaded"> & { error?: string };
      if (!res.ok) throw new Error(json.error ?? t("common.httpError", { status: res.status }));
      setState({ ...json, loaded: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : t("common.unknownError"));
    } finally {
      setBusy(false);
    }
  }

  if (!state.loaded) return null;

  return (
    <div className="rounded-lg border border-line p-3">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-sm font-medium">{t("schedule.title")}</p>
          <p className="mt-0.5 text-xs leading-relaxed text-faint">{t("schedule.description")}</p>
        </div>
        <Toggle
          label={t("schedule.title")}
          checked={state.enabled}
          onChange={toggle}
          disabled={busy || (!state.enabled && !state.cronConfigured)}
        />
      </div>

      {!state.cronConfigured && !state.enabled && <p className="mt-2 text-xs text-faint">{t("schedule.unavailable")}</p>}
      {state.enabled && state.lastOutcome && (
        <p className="mt-2 text-xs text-muted">
          {t("schedule.last", {
            outcome: t(`schedule.outcome.${state.lastOutcome}`),
            when:
              state.lastRunAt && state.lastOutcome === "success"
                ? t("schedule.lastOn", { date: formatDateTime(state.lastRunAt) })
                : "",
          })}
          {state.lastOutcome === "error" && state.lastError ? ` ${state.lastError}` : ""}
        </p>
      )}
      {state.enabled && !state.lastOutcome && <p className="mt-2 text-xs text-muted">{t("schedule.enabledNoRun")}</p>}
      {error && (
        <p role="alert" className="mt-2 text-xs text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
