"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { CheckIcon, CopyIcon } from "@/components/ui/Icons";
import { Toggle } from "@/components/ui/Toggle";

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

/** Reads the message of a failed JSON API answer. */
async function failure(res: Response): Promise<Error> {
  const json = (await res.json().catch(() => ({}))) as { error?: string };
  return new Error(json.error ?? `Erreur HTTP ${res.status}`);
}

export default function NotionCommands({ notionConnected, hasCommandsDb }: Props) {
  const [auto, setAuto] = useState<AutoState>({ loaded: false, enabled: false, webhookConfigured: false, error: "" });
  const [watching, setWatching] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [scanMessage, setScanMessage] = useState("");
  const [dbStatus, setDbStatus] = useState<{ type: "idle" | "running" | "ok" | "error"; message: string }>({
    type: "idle",
    message: "",
  });
  const [copied, setCopied] = useState(false);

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
      setAuto((a) => ({ ...a, error: err instanceof Error ? err.message : "Erreur inconnue" }));
    }
  }

  /** Replaces the "/steam ..." lines of the pages edited recently (works without any webhook). */
  const scan = useCallback(async () => {
    setScanning(true);
    try {
      const res = await fetch("/api/commands/scan", { method: "POST" });
      if (!res.ok) throw await failure(res);
      const json = (await res.json()) as { pages?: number; replaced?: number };
      const time = new Date().toLocaleTimeString("fr-FR");
      setScanMessage(
        json.replaced
          ? `${time} : ${json.replaced} ligne(s) remplacée(s).`
          : `${time} : aucune ligne /steam trouvée (${json.pages ?? 0} page(s) récente(s) vérifiée(s)).`
      );
    } catch (err) {
      setScanMessage(err instanceof Error ? err.message : "Erreur inconnue");
    } finally {
      setScanning(false);
    }
  }, []);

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
            ? "Aucune commande en attente (statut « À exécuter »)."
            : `${json.executed} commande(s) exécutée(s)${json.failed ? `, ${json.failed} en erreur` : ""}.`,
      });
    } catch (err) {
      setDbStatus({ type: "error", message: err instanceof Error ? err.message : "Erreur inconnue" });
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
    return <p className="text-sm text-muted">Connecte Notion pour utiliser les commandes directement dans tes pages.</p>;
  }

  return (
    <div className="divide-y divide-line">
      <Section
        title="Écrire une commande dans une page"
        description={
          <>
            Dans une page Notion partagée avec l&apos;intégration, écris <code className="text-accent-strong">/steam gamename:hades header</code>{" "}
            sur une ligne : elle est remplacée par l&apos;image, le tableau ou les statistiques.
          </>
        }
      >
        <div className="flex flex-wrap items-center gap-4">
          <Button size="sm" onClick={() => void scan()} loading={scanning}>
            Analyser mes pages maintenant
          </Button>
          <label className="flex items-center gap-2 text-xs text-muted">
            <Toggle label="Surveiller mes pages" checked={watching} onChange={setWatching} />
            Surveiller toutes les 15 s tant que cet onglet est ouvert
          </label>
        </div>
        {scanMessage && (
          <p role="status" className="text-xs text-muted">
            {scanMessage}
          </p>
        )}
      </Section>

      <Section
        title="Exécution automatique (webhook Notion)"
        description="Les commandes sont exécutées même onglet fermé, environ une minute après ta dernière frappe. Nécessite une application déployée en HTTPS."
        action={<Toggle label="Exécution automatique" checked={auto.enabled} disabled={!auto.loaded} onChange={(value) => void toggleAuto(value)} />}
      >
        {auto.error && (
          <p role="alert" className="text-xs text-danger">
            {auto.error}
          </p>
        )}
        {auto.enabled && (
          <div className="space-y-2 rounded-lg bg-white/[0.03] p-3 text-xs leading-relaxed text-muted">
            <p>
              Ton jeton Notion est conservé chiffré côté serveur pour cette fonction. Désactive l&apos;option ou déconnecte
              Notion pour le supprimer.
            </p>
            {!auto.webhookConfigured && (
              <p className="text-warning">Webhook non configuré : la variable NOTION_WEBHOOK_VERIFICATION_TOKEN est absente.</p>
            )}
            <p>
              Déclare cette URL dans l&apos;onglet « Webhooks » de ton intégration Notion (événements{" "}
              <code>page.created</code>, <code>page.content_updated</code> et <code>page.properties_updated</code>) :
            </p>
            <Button size="sm" icon={copied ? <CheckIcon /> : <CopyIcon />} onClick={() => void copyWebhook()}>
              {copied ? "URL copiée" : "Copier l'URL du webhook"}
            </Button>
          </div>
        )}
      </Section>

      <Section
        title="Base « Commandes Steam »"
        description="Écris une commande dans la colonne Commande (statut « À exécuter »), puis lance-la ici ou pendant la prochaine synchronisation."
      >
        {hasCommandsDb ? (
          <>
            <Button size="sm" onClick={() => void runDatabaseCommands()} loading={dbStatus.type === "running"}>
              Exécuter les commandes en attente
            </Button>
            {(dbStatus.type === "ok" || dbStatus.type === "error") && (
              <p role="status" className={`text-xs ${dbStatus.type === "ok" ? "text-success" : "text-danger"}`}>
                {dbStatus.message}
              </p>
            )}
          </>
        ) : (
          <p className="text-xs text-faint">Elle sera créée, avec des exemples, à la prochaine synchronisation si l&apos;option est activée.</p>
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
