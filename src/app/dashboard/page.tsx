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
import { getT } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("meta.dashboard"), robots: { index: false } };
}

const ERROR_KEYS = {
  notion_denied: "dashboard.error.notion_denied",
  notion_invalid: "dashboard.error.notion_invalid",
  notion_csrf: "dashboard.error.notion_csrf",
  notion_token: "dashboard.error.notion_token",
} as const;

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const session = await getSession();
  if (!session.isLoggedIn || !session.steamId) redirect("/");

  const { error } = await searchParams;
  const { t, tOptional } = await getT();
  const notionConnected = !!session.notionToken;
  const name = session.profile?.personaname ?? t("dashboard.defaultName");
  const errorKey = error && error in ERROR_KEYS ? ERROR_KEYS[error as keyof typeof ERROR_KEYS] : undefined;

  return (
    <>
      <SiteHeader user={{ name, avatarUrl: session.profile?.avatarfull }} />
      <main id="contenu" className="mx-auto w-full max-w-6xl flex-1 space-y-6 px-4 py-8 sm:px-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{t("dashboard.title")}</h1>
          <p className="mt-1 text-sm text-muted">{t("dashboard.subtitle")}</p>
        </div>

        {errorKey && (
          <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-danger">
            {t(errorKey)}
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
              label: t("dashboard.tab.sync"),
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
              label: t("dashboard.tab.commands"),
              content: (
                <CommandPanel
                  commands={COMMANDS.map(({ name, group, description, example }) => ({
                    name,
                    group,
                    description: tOptional(`command.${name}`) ?? description,
                    example,
                  }))}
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
