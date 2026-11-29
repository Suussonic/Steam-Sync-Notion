"use client";

import { useState } from "react";
import CommandCatalogue from "@/components/dashboard/commands/CommandCatalogue";
import CommandConsole from "@/components/dashboard/commands/CommandConsole";
import NotionCommands from "@/components/dashboard/commands/NotionCommands";
import type { CommandInfo, RunRequest } from "@/components/dashboard/commands/types";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { TabList, TabPanel } from "@/components/ui/Tabs";

interface Props {
  commands: CommandInfo[];
  notionConnected: boolean;
  hasCommandsDb: boolean;
}

const TABS = [
  { id: "console", label: "Console" },
  { id: "notion", label: "Dans Notion" },
  { id: "catalogue", label: "Catalogue" },
];

const ID_PREFIX = "commands";

export default function CommandPanel({ commands, notionConnected, hasCommandsDb }: Props) {
  const [tab, setTab] = useState("console");
  const [request, setRequest] = useState<RunRequest | null>(null);

  function runExample(line: string) {
    setTab("console");
    setRequest({ line, id: Date.now() });
  }

  return (
    <Card>
      <CardHeader
        title="Commandes Steam"
        description="Teste une commande ici, puis écris-la dans une page Notion pour y insérer le résultat."
      />
      <CardBody className="space-y-5">
        <TabList tabs={TABS} active={tab} onChange={setTab} label="Commandes" idPrefix={ID_PREFIX} />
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
