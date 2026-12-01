"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { CloseIcon } from "@/components/ui/Icons";
import { Select } from "@/components/ui/Select";
import { Toggle } from "@/components/ui/Toggle";
import {
  DEFAULT_NOTION_SYNC_CONFIG,
  type AchievementsMode,
  type CoverImageType,
  type NotionSyncConfig,
} from "@/lib/config/sync-config";
import { STORE_COUNTRIES, STORE_LANGUAGES } from "@/lib/config/store-locale";
import { SYNC_SECTIONS } from "@/components/dashboard/config-sections";
import { countryLabel } from "@/lib/i18n";
import { useI18n } from "@/lib/i18n/client";

interface Props {
  config: NotionSyncConfig;
  /** Called when the dialog has closed, whatever the reason. */
  onClose: () => void;
  onSaved: (config: NotionSyncConfig) => void;
}

type Status = "idle" | "saving" | "error";

/** Settings of the synchronisation. Mounted only while open, so its draft always starts from the saved config. */
export default function ConfigDialog({ config, onClose, onSaved }: Props) {
  const { t, tOptional, locale } = useI18n();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState<NotionSyncConfig>(config);
  const [status, setStatus] = useState<Status>("idle");

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  const requestClose = () => dialogRef.current?.close();

  function setOption<K extends keyof NotionSyncConfig, F extends keyof NotionSyncConfig[K]>(
    section: K,
    field: F,
    value: NotionSyncConfig[K][F]
  ) {
    setDraft((prev) => ({ ...prev, [section]: { ...prev[section], [field]: value } }));
  }

  async function persist(next: NotionSyncConfig, request: RequestInit) {
    setStatus("saving");
    try {
      const res = await fetch("/api/config", request);
      if (!res.ok) throw new Error();
      onSaved(next);
      requestClose();
    } catch {
      setStatus("error");
    }
  }

  const save = () =>
    persist(draft, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(draft) });
  const reset = () => persist(DEFAULT_NOTION_SYNC_CONFIG, { method: "DELETE" });

  function renderOptions(key: keyof NotionSyncConfig): ReactNode {
    switch (key) {
      case "library":
        return (
          <>
            <OptionRow label={t("config.cover")}>
              <Select
                aria-label={t("config.cover")}
                value={draft.library.coverImageType}
                onChange={(e) => setOption("library", "coverImageType", e.target.value as CoverImageType)}
              >
                <option value="header">{t("config.cover.header")}</option>
                <option value="capsule">{t("config.cover.capsule")}</option>
                <option value="hero">{t("config.cover.hero")}</option>
                <option value="icon">{t("config.cover.icon")}</option>
              </Select>
            </OptionRow>
            <OptionRow label={t("config.dlcTable")}>
              <Toggle
                label={t("config.dlcTableAria")}
                checked={draft.library.includeDLC}
                onChange={(value) => setOption("library", "includeDLC", value)}
              />
            </OptionRow>
            <p className="text-[11px] leading-relaxed text-faint">{t("config.dlcHelp")}</p>
            <OptionRow label={t("config.communityPages")}>
              <Toggle
                label={t("config.communityPages")}
                checked={draft.library.includeCommunityItems}
                onChange={(value) => setOption("library", "includeCommunityItems", value)}
              />
            </OptionRow>
            <OptionRow label={t("config.communityDb")}>
              <Toggle
                label={t("config.communityDbAria")}
                checked={draft.library.communityInlineDatabase}
                onChange={(value) => setOption("library", "communityInlineDatabase", value)}
              />
            </OptionRow>
          </>
        );
      case "achievements":
        return (
          <>
            <OptionRow label={t("config.achScope")}>
              <Select
                aria-label={t("config.achScope")}
                value={draft.achievements.mode}
                onChange={(e) => setOption("achievements", "mode", e.target.value as AchievementsMode)}
              >
                <option value="recent">{t("config.achScope.recent")}</option>
                <option value="all">{t("config.achScope.all")}</option>
              </Select>
            </OptionRow>
            <OptionRow label={t("config.achInPages")}>
              <Toggle
                label={t("config.achInPages")}
                checked={draft.achievements.inGamePages}
                onChange={(value) => setOption("achievements", "inGamePages", value)}
              />
            </OptionRow>
          </>
        );
      case "wishlist":
        return (
          <OptionRow label={t("config.releaseViews")}>
            <Toggle
              label={t("config.releaseViews")}
              checked={draft.wishlist.releaseViews}
              onChange={(value) => setOption("wishlist", "releaseViews", value)}
            />
          </OptionRow>
        );
      case "communityItems":
        return (
          <OptionRow label={t("config.maxGames")}>
            <Select
              aria-label={t("config.maxGames")}
              value={draft.communityItems.maxGames}
              onChange={(e) => setOption("communityItems", "maxGames", Number(e.target.value))}
            >
              <option value={25}>{t("config.maxGames.25")}</option>
              <option value={50}>50</option>
              <option value={100}>{t("config.maxGames.100")}</option>
              <option value={200}>{t("config.maxGames.200")}</option>
            </Select>
          </OptionRow>
        );
      default:
        return null;
    }
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="config-title"
      onClose={onClose}
      onClick={(e) => e.target === e.currentTarget && requestClose()}
      className="m-auto w-[calc(100%-2rem)] max-w-xl rounded-2xl border border-line bg-surface p-0 text-ink shadow-2xl backdrop:bg-black/70"
    >
      <div className="flex max-h-[85vh] flex-col">
        <header className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
          <div>
            <h2 id="config-title" className="text-base font-semibold">
              {t("config.title")}
            </h2>
            <p className="mt-0.5 text-xs text-muted">{t("config.subtitle")}</p>
          </div>
          <Button variant="ghost" size="sm" aria-label={t("common.close")} onClick={requestClose} icon={<CloseIcon />} />
        </header>

        <div className="divide-y divide-line overflow-y-auto px-5">
          <div className="py-4">
            <p className="text-sm font-medium text-ink">{t("config.region.title")}</p>
            <p className="mt-0.5 text-xs leading-relaxed text-faint">{t("config.region.help")}</p>
            <div className="mt-3 space-y-2.5 rounded-lg bg-white/[0.03] p-3">
              <OptionRow label={t("config.language")}>
                <Select
                  aria-label={t("config.languageAria")}
                  value={draft.store.language}
                  onChange={(e) => setOption("store", "language", e.target.value)}
                >
                  {STORE_LANGUAGES.map(({ value, label }) => (
                    <option key={value} value={value}>
                      {tOptional(`storeLanguage.${value}`) ?? label}
                    </option>
                  ))}
                </Select>
              </OptionRow>
              <OptionRow label={t("config.country")}>
                <Select
                  aria-label={t("config.countryAria")}
                  value={draft.store.country}
                  onChange={(e) => setOption("store", "country", e.target.value)}
                >
                  {STORE_COUNTRIES.map((country) => (
                    <option key={country.value} value={country.value}>
                      {countryLabel(country, locale)}
                    </option>
                  ))}
                </Select>
              </OptionRow>
              <OptionRow label={t("config.tags")}>
                <Select
                  aria-label={t("config.tagsAria")}
                  value={draft.store.maxTags}
                  onChange={(e) => setOption("store", "maxTags", Number(e.target.value))}
                >
                  <option value={0}>{t("config.tags.none")}</option>
                  <option value={5}>5</option>
                  <option value={10}>{t("config.tags.default")}</option>
                  <option value={20}>20</option>
                </Select>
              </OptionRow>
            </div>
          </div>
          {SYNC_SECTIONS.map((key) => {
            const enabled = draft[key].enabled;
            const options = enabled ? renderOptions(key) : null;
            const title = t(`section.${key}.title`);
            return (
              <div key={key} className="py-4">
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <p className={`text-sm font-medium ${enabled ? "text-ink" : "text-muted"}`}>{title}</p>
                    <p className="mt-0.5 text-xs leading-relaxed text-faint">{t(`section.${key}.description`)}</p>
                  </div>
                  <Toggle label={title} checked={enabled} onChange={(value) => setOption(key, "enabled", value)} />
                </div>
                {options && <div className="mt-3 space-y-2.5 rounded-lg bg-white/[0.03] p-3">{options}</div>}
              </div>
            );
          })}
        </div>

        <footer className="flex items-center gap-3 border-t border-line px-5 py-4">
          <Button variant="primary" onClick={save} loading={status === "saving"}>
            {t("config.save")}
          </Button>
          <Button onClick={reset} disabled={status === "saving"}>
            {t("config.reset")}
          </Button>
          <Button variant="ghost" onClick={requestClose} className="ml-auto">
            {t("config.cancel")}
          </Button>
        </footer>
        <p role="status" className="sr-only">
          {status === "saving" ? t("config.saving") : ""}
        </p>
        {status === "error" && (
          <p role="alert" className="border-t border-danger/30 bg-danger/10 px-5 py-2.5 text-xs text-danger">
            {t("config.saveError")}
          </p>
        )}
      </div>
    </dialog>
  );
}

function OptionRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <span className="text-xs text-muted">{label}</span>
      {children}
    </div>
  );
}
