"use client";

import { useState } from "react";
import CommandCatalogue from "@/components/dashboard/commands/CommandCatalogue";
import CommandConsole from "@/components/dashboard/commands/CommandConsole";
import NotionCommands from "@/components/dashboard/commands/NotionCommands";
import type { CommandInfo, RunRequest } from "@/components/dashboard/commands/types";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { TabList, TabPanel } from "@/components/ui/Tabs";
import { useI18n } from "@/lib/i18n/client";

interface Props {
  commands: CommandInfo[];
  notionConnected: boolean;
  hasCommandsDb: boolean;
}

const ID_PREFIX = "commands";

export default function CommandPanel({ commands, notionConnected, hasCommandsDb }: Props) {
  const { t } = useI18n();
  const [tab, setTab] = useState("console");
  const [request, setRequest] = useState<RunRequest | null>(null);

  const tabs = [
    { id: "console", label: t("commands.tab.console") },
    { id: "notion", label: t("commands.tab.notion") },
    { id: "catalogue", label: t("commands.tab.catalogue") },
  ];

  function runExample(line: string) {
    setTab("console");
    setRequest({ line, id: Date.now() });
  }

  return (
    <Card>
      <CardHeader title={t("commands.title")} description={t("commands.description")} />
      <CardBody className="space-y-5">
        <TabList tabs={tabs} active={tab} onChange={setTab} label={t("commands.tabsLabel")} idPrefix={ID_PREFIX} />
        <TabPanel id="console" idPrefix={ID_PREFIX} active={tab}>
          <CommandConsole request={request} />
        </TabPanel>
        <TabPanel id="notion" idPrefix={ID_PREFIX} active={tab}>
          <NotionCommands notionConnected={notionConnected} hasCommandsDb={hasCommandsDb} />
        </TabPanel>
        <TabPanel id="catalogue" idPrefix={ID_PREFIX} active={tab}>
          <CommandCatalogue commands={commands} onRun={runExample} />
        </TabPanel>
      </CardBody>
    </Card>
  );
}
