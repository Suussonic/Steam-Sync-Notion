import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth/session";
import { resolveSyncConfig } from "@/lib/config/sync-config";
import { COMMANDS } from "@/lib/steam/commands";
import { SiteHeader } from "@/components/layout/SiteHeader";
import DashboardTabs from "@/components/dashboard/DashboardTabs";
import SetupSteps from "@/components/dashboard/SetupSteps";
import SyncPanel from "@/components/dashboard/SyncPanel";
import CommandPanel from "@/components/dashboard/commands/CommandPanel";

export const metadata: Metadata = {
  title: "Tableau de bord",
  robots: { index: false },
};

const ERRORS: Record<string, string> = {
  notion_denied: "L'autorisation Notion a été refusée.",
  notion_invalid: "Les paramètres de retour de Notion sont invalides.",
  notion_csrf: "Erreur de sécurité lors de la connexion Notion. Réessaie.",
  notion_token: "Impossible d'obtenir l'accès à Notion. Réessaie.",
};

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const session = await getSession();
  if (!session.isLoggedIn || !session.steamId) redirect("/");

  const { error } = await searchParams;
  const notionConnected = !!session.notionToken;
  const name = session.profile?.personaname ?? "Utilisateur Steam";

  return (
    <>
      <SiteHeader user={{ name, avatarUrl: session.profile?.avatarfull }} />
      <main id="contenu" className="mx-auto w-full max-w-6xl flex-1 space-y-6 px-4 py-8 sm:px-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Tableau de bord</h1>
          <p className="mt-1 text-sm text-muted">Synchronise ta bibliothèque Steam et pilote Steam depuis Notion.</p>
        </div>

        {error && ERRORS[error] && (
          <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-danger">
            {ERRORS[error]}
          </p>
        )}

        <SetupSteps
          steam={{ name, id: session.steamId, avatarUrl: session.profile?.avatarfull }}
          notion={{ connected: notionConnected, workspaceName: session.notionWorkspaceName }}
          lastSyncAt={session.lastSyncAt}
          pageUrl={session.notionSyncPageUrl}
        />

        <DashboardTabs
          tabs={[
            {
              id: "sync",
              label: "Synchronisation",
              content: (
                <SyncPanel
                  notionConnected={notionConnected}
                  initialConfig={resolveSyncConfig(session.notionSyncConfig)}
                  lastSyncAt={session.lastSyncAt}
                  lastSyncStats={session.lastSyncStats}
                  pageUrl={session.notionSyncPageUrl}
                />
              ),
            },
            {
              id: "commands",
              label: "Commandes",
              content: (
                <CommandPanel
                  commands={COMMANDS.map(({ name, group, description, example }) => ({ name, group, description, example }))}
                  notionConnected={notionConnected}
                  hasCommandsDb={!!session.notionCommandsDbId}
                />
              ),
            },
          ]}
        />
      </main>
    </>
  );
}
