"use client";

import { useState, type ReactNode } from "react";
import { TabList, TabPanel } from "@/components/ui/Tabs";
import { useI18n } from "@/lib/i18n/client";

interface Props {
  tabs: Array<{ id: string; label: string; content: ReactNode }>;
}

const ID_PREFIX = "dashboard";

/** Main sections of the dashboard. Every panel stays mounted so a running synchronisation is never interrupted. */
export default function DashboardTabs({ tabs }: Props) {
  const { t } = useI18n();
  const [active, setActive] = useState(tabs[0].id);

  return (
    <div className="space-y-5">
      <TabList
        tabs={tabs.map(({ id, label }) => ({ id, label }))}
        active={active}
        onChange={setActive}
        label={t("dashboard.tabsLabel")}
        idPrefix={ID_PREFIX}
      />
      {tabs.map(({ id, content }) => (
        <TabPanel key={id} id={id} idPrefix={ID_PREFIX} active={active}>
          {content}
        </TabPanel>
      ))}
    </div>
  );
}
