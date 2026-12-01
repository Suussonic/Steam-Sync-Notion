import Image from "next/image";
import type { ReactNode } from "react";
import { Badge } from "@/components/ui/Badge";
import { ButtonLink, buttonClasses } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { CheckIcon, ExternalIcon } from "@/components/ui/Icons";
import { formatDateTime } from "@/lib/i18n";
import { getT } from "@/lib/i18n/server";

interface Props {
  steam: { name: string; id: string; avatarUrl?: string };
  notion: { connected: boolean; workspaceName?: string };
  lastSyncAt?: string;
  pageUrl?: string;
}

/** The three set-up steps (Steam, Notion, first synchronisation) with their current state. */
export default async function SetupSteps({ steam, notion, lastSyncAt, pageUrl }: Props) {
  const { t, locale } = await getT();

  return (
    <ol className="grid gap-4 md:grid-cols-3" aria-label={t("setup.label")}>
      <Step index={1} done title="Steam" status={<Badge tone="success">{t("setup.connected")}</Badge>}>
        <div className="flex items-center gap-3">
          {steam.avatarUrl ? (
            <Image
              src={steam.avatarUrl}
              alt=""
              width={48}
              height={48}
              className="h-12 w-12 shrink-0 rounded-full ring-1 ring-line-strong"
            />
          ) : (
            <span
              aria-hidden="true"
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-white/10 text-base font-semibold text-muted"
            >
              {steam.name.charAt(0).toUpperCase()}
            </span>
          )}
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-ink">{steam.name}</p>
            <p className="font-mono text-xs text-faint">{steam.id}</p>
          </div>
        </div>
      </Step>

      <Step
        index={2}
        done={notion.connected}
        title="Notion"
        status={<Badge tone={notion.connected ? "success" : "warning"}>{notion.connected ? t("setup.connected") : t("setup.toConnect")}</Badge>}
      >
        {notion.connected ? (
          <>
            <p className="truncate text-sm text-ink">{notion.workspaceName}</p>
            <form action="/api/auth/notion/disconnect" method="post" className="mt-2">
              <button type="submit" className={buttonClasses("ghost", "sm", "-ml-3")}>
                {t("setup.disconnect")}
              </button>
            </form>
          </>
        ) : (
          <>
            <p className="text-xs leading-relaxed text-muted">{t("setup.authorize")}</p>
            <ButtonLink href="/api/auth/notion" variant="primary" size="sm" className="mt-3">
              {t("common.connectNotion")}
            </ButtonLink>
          </>
        )}
      </Step>

      <Step
        index={3}
        done={!!lastSyncAt}
        title={t("setup.sync")}
        status={<Badge tone={lastSyncAt ? "success" : "neutral"}>{lastSyncAt ? t("setup.done") : t("setup.pending")}</Badge>}
      >
        {lastSyncAt ? (
          <>
            <p className="text-sm text-ink">{formatDateTime(lastSyncAt, locale)}</p>
            {pageUrl && (
              <ButtonLink href={pageUrl} target="_blank" variant="ghost" size="sm" icon={<ExternalIcon />} className="-ml-3 mt-1">
                {t("common.openInNotion")}
              </ButtonLink>
            )}
          </>
        ) : (
          <p className="text-xs leading-relaxed text-muted">
            {notion.connected ? t("setup.firstSync") : t("setup.connectToStart")}
          </p>
        )}
      </Step>
    </ol>
  );
}

function Step({
  index,
  done,
  title,
  status,
  children,
}: {
  index: number;
  done: boolean;
  title: string;
  status: ReactNode;
  children: ReactNode;
}) {
  return (
    <li>
      <Card className="h-full p-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span
              className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold ${
                done ? "bg-success/15 text-success" : "bg-white/10 text-muted"
              }`}
            >
              {done ? <CheckIcon className="h-3.5 w-3.5" /> : index}
            </span>
            <h2 className="text-sm font-semibold">{title}</h2>
          </div>
          {status}
        </div>
        <div className="mt-3 min-w-0">{children}</div>
      </Card>
    </li>
  );
}
