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

interface Props {
  config: NotionSyncConfig;
  /** Called when the dialog has closed, whatever the reason. */
  onClose: () => void;
  onSaved: (config: NotionSyncConfig) => void;
}

type Status = "idle" | "saving" | "error";

/** Settings of the synchronisation. Mounted only while open, so its draft always starts from the saved config. */
export default function ConfigDialog({ config, onClose, onSaved }: Props) {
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
            <OptionRow label="Image de couverture">
              <Select
                aria-label="Image de couverture"
                value={draft.library.coverImageType}
                onChange={(e) => setOption("library", "coverImageType", e.target.value as CoverImageType)}
              >
                <option value="header">En-tête (460x215)</option>
                <option value="capsule">Capsule (616x353)</option>
                <option value="hero">Hero (1920x620)</option>
                <option value="icon">Icône du jeu</option>
              </Select>
            </OptionRow>
            <OptionRow label="Tableau des DLC sur chaque page">
              <Toggle
                label="Tableau des DLC"
                checked={draft.library.includeDLC}
                onChange={(value) => setOption("library", "includeDLC", value)}
              />
            </OptionRow>
            <p className="text-[11px] leading-relaxed text-faint">
              Chaque DLC a ses images (en-tête, capsules, captures). Steam ne dit pas quels DLC tu possèdes : coche
              « Tous les DLC possédés » sur la page du jeu, ou la case « Possédé » de chaque DLC. La synchronisation ne
              les décoche jamais.
            </p>
            <OptionRow label="Objets de communauté sur chaque page">
              <Toggle
                label="Objets de communauté sur chaque page"
                checked={draft.library.includeCommunityItems}
                onChange={(value) => setOption("library", "includeCommunityItems", value)}
              />
            </OptionRow>
            <OptionRow label="Base détaillée des objets par jeu (très lent)">
              <Toggle
                label="Base détaillée des objets par jeu"
                checked={draft.library.communityInlineDatabase}
                onChange={(value) => setOption("library", "communityInlineDatabase", value)}
              />
            </OptionRow>
          </>
        );
      case "achievements":
        return (
          <>
            <OptionRow label="Portée des succès">
              <Select
                aria-label="Portée des succès"
                value={draft.achievements.mode}
                onChange={(e) => setOption("achievements", "mode", e.target.value as AchievementsMode)}
              >
                <option value="recent">Jeux récents (50, rapide)</option>
                <option value="all">Tous les jeux (lent)</option>
              </Select>
            </OptionRow>
            <OptionRow label="Tableau des succès sur chaque page de jeu">
              <Toggle
                label="Tableau des succès sur chaque page de jeu"
                checked={draft.achievements.inGamePages}
                onChange={(value) => setOption("achievements", "inGamePages", value)}
              />
            </OptionRow>
          </>
        );
      case "communityItems":
        return (
          <OptionRow label="Nombre maximal de jeux">
            <Select
              aria-label="Nombre maximal de jeux"
              value={draft.communityItems.maxGames}
              onChange={(e) => setOption("communityItems", "maxGames", Number(e.target.value))}
            >
              <option value={25}>25 (rapide)</option>
              <option value={50}>50</option>
              <option value={100}>100 (défaut)</option>
              <option value={200}>200 (lent)</option>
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
              Configuration de la synchronisation
            </h2>
            <p className="mt-0.5 text-xs text-muted">Choisis les sections à synchroniser et leur format.</p>
          </div>
          <Button variant="ghost" size="sm" aria-label="Fermer" onClick={requestClose} icon={<CloseIcon />} />
        </header>

        <div className="divide-y divide-line overflow-y-auto px-5">
          <div className="py-4">
            <p className="text-sm font-medium text-ink">Langue et région des données</p>
            <p className="mt-0.5 text-xs leading-relaxed text-faint">
              Noms, descriptions et tags dans la langue choisie ; les prix sont ceux du Store du pays choisi, dans sa devise.
            </p>
            <div className="mt-3 space-y-2.5 rounded-lg bg-white/[0.03] p-3">
              <OptionRow label="Langue">
                <Select
                  aria-label="Langue des données"
                  value={draft.store.language}
                  onChange={(e) => setOption("store", "language", e.target.value)}
                >
                  {STORE_LANGUAGES.map(({ value, label }) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </Select>
              </OptionRow>
              <OptionRow label="Pays (devise des prix)">
                <Select
                  aria-label="Pays des prix"
                  value={draft.store.country}
                  onChange={(e) => setOption("store", "country", e.target.value)}
                >
                  {STORE_COUNTRIES.map(({ value, label }) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </Select>
              </OptionRow>
              <OptionRow label="Tags Steam par jeu">
                <Select
                  aria-label="Nombre de tags par jeu"
                  value={draft.store.maxTags}
                  onChange={(e) => setOption("store", "maxTags", Number(e.target.value))}
                >
                  <option value={0}>Aucun</option>
                  <option value={5}>5</option>
                  <option value={10}>10 (défaut)</option>
                  <option value={20}>20</option>
                </Select>
              </OptionRow>
            </div>
          </div>
          {SYNC_SECTIONS.map(({ key, title, description }) => {
            const enabled = draft[key].enabled;
            const options = enabled ? renderOptions(key) : null;
            return (
              <div key={key} className="py-4">
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <p className={`text-sm font-medium ${enabled ? "text-ink" : "text-muted"}`}>{title}</p>
                    <p className="mt-0.5 text-xs leading-relaxed text-faint">{description}</p>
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
            Enregistrer
          </Button>
          <Button onClick={reset} disabled={status === "saving"}>
            Valeurs par défaut
          </Button>
          <Button variant="ghost" onClick={requestClose} className="ml-auto">
            Annuler
          </Button>
        </footer>
        <p role="status" className="sr-only">
          {status === "saving" ? "Enregistrement en cours" : ""}
        </p>
        {status === "error" && (
          <p role="alert" className="border-t border-danger/30 bg-danger/10 px-5 py-2.5 text-xs text-danger">
            La configuration n&apos;a pas pu être enregistrée. Réessaie.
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
