"use client";

import { GROUP_ORDER, type CommandInfo } from "@/components/dashboard/commands/types";
import { useI18n } from "@/lib/i18n/client";

interface Props {
  commands: CommandInfo[];
  /** Runs the example of a command in the console. */
  onRun: (example: string) => void;
}

export default function CommandCatalogue({ commands, onRun }: Props) {
  const { t } = useI18n();
  const groups = GROUP_ORDER.map((group) => ({ group, items: commands.filter((c) => c.group === group) })).filter(
    (g) => g.items.length > 0
  );

  return (
    <div className="space-y-6">
      <p className="text-xs text-muted">{t("catalogue.count", { count: commands.length })}</p>
      {groups.map(({ group, items }) => (
        <section key={group}>
          <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-faint">{t(`commands.group.${group}`)}</h3>
          <ul className="divide-y divide-line rounded-xl border border-line">
            {items.map((command) => (
              <li key={command.name}>
                <button
                  type="button"
                  onClick={() => onRun(command.example)}
                  className="flex w-full items-baseline justify-between gap-4 px-3 py-2.5 text-left transition-colors hover:bg-white/[0.03]"
                >
                  <span className="min-w-0">
                    <span className="font-mono text-xs text-accent-strong">{command.name}</span>
                    <span className="ml-2 text-xs text-muted">{command.description}</span>
                  </span>
                  <span className="hidden shrink-0 font-mono text-[11px] text-faint lg:block">{command.example}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
