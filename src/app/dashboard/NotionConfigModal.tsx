"use client";

import { useState } from "react";
import {
  DEFAULT_NOTION_SYNC_CONFIG,
  type NotionSyncConfig,
  type CoverImageType,
  type AchievementsMode,
} from "@/lib/notionConfig";

interface Props {
  initialConfig: NotionSyncConfig;
}

export default function NotionConfigModal({ initialConfig }: Props) {
  const [open, setOpen] = useState(false);
  // Merge with defaults so that new sections added after the config was saved
  // are always present (avoids "Cannot read properties of undefined" on new fields).
  const [config, setConfig] = useState<NotionSyncConfig>({
    ...DEFAULT_NOTION_SYNC_CONFIG,
    ...initialConfig,
    communityItems: { ...DEFAULT_NOTION_SYNC_CONFIG.communityItems, ...(initialConfig.communityItems ?? {}) },
  });
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "reset">("idle");

  // ── Helpers ──────────────────────────────────────────────────────────────

  function toggleSection<K extends keyof NotionSyncConfig>(section: K) {
    setConfig((prev) => ({
      ...prev,
      [section]: { ...prev[section], enabled: !prev[section].enabled },
    }));
  }

  function setField<K extends keyof NotionSyncConfig, F extends keyof NotionSyncConfig[K]>(
    section: K,
    field: F,
    value: NotionSyncConfig[K][F]
  ) {
    setConfig((prev) => ({
      ...prev,
      [section]: { ...prev[section], [field]: value },
    }));
  }

  // ── Actions ───────────────────────────────────────────────────────────────

  async function handleSave() {
    setStatus("saving");
    try {
      await fetch("/api/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(config),
      });
      setStatus("saved");
      setTimeout(() => {
        setStatus("idle");
        setOpen(false);
      }, 900);
    } catch {
      setStatus("idle");
    }
  }

  async function handleReset() {
    setConfig(DEFAULT_NOTION_SYNC_CONFIG);
    setStatus("saving");
    try {
      await fetch("/api/config", { method: "DELETE" });
      setStatus("reset");
      setTimeout(() => {
        setStatus("idle");
        setOpen(false);
      }, 900);
    } catch {
      setStatus("idle");
    }
  }

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <>
      {/* Trigger button */}
      <button
        onClick={() => setOpen(true)}
        className="inline-flex items-center justify-center gap-2 rounded-lg bg-gray-700 px-4 py-2.5 text-sm font-medium text-gray-300 hover:bg-gray-600 hover:text-white transition-colors"
        title="Configurer la synchronisation"
      >
        <GearIcon />
        Configurer
      </button>

      {/* Modal overlay */}
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
          onClick={(e) => e.target === e.currentTarget && setOpen(false)}
        >
          <div className="bg-gray-900 rounded-xl ring-1 ring-white/10 w-full max-w-lg flex flex-col max-h-[90vh]">

            {/* Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-white/10 shrink-0">
              <div>
                <h2 className="text-base font-semibold text-white">
                  Configuration de la synchronisation
                </h2>
                <p className="text-xs text-gray-400 mt-0.5">
                  Choisissez les sections à synchroniser et leur format.
                </p>
              </div>
              <button
                onClick={() => setOpen(false)}
                className="text-gray-500 hover:text-white transition-colors ml-4"
              >
                <CloseIcon />
              </button>
            </div>

            {/* Scrollable content */}
            <div className="overflow-y-auto px-6 py-4 space-y-3 flex-1">

              <SectionCard
                emoji="📚"
                title="Bibliothèque Steam"
                description="Tous tes jeux avec temps de jeu, succès et couvertures."
                enabled={config.library.enabled}
                onToggle={() => toggleSection("library")}
              >
                <SubRow label="Image de couverture">
                  <select
                    value={config.library.coverImageType}
                    onChange={(e) =>
                      setField("library", "coverImageType", e.target.value as CoverImageType)
                    }
                    className="bg-gray-700 border border-white/10 text-xs rounded-md px-2 py-1 text-white focus:outline-none focus:ring-1 focus:ring-indigo-500"
                  >
                    <option value="header">Header (460×215)</option>
                    <option value="capsule">Capsule (616×353)</option>
                    <option value="hero">Hero (1920×620)</option>
                    <option value="icon">Icône du jeu</option>
                  </select>
                </SubRow>
                <SubRow label="Inclure les DLC">
                  <MiniToggle
                    enabled={config.library.includeDLC}
                    onToggle={() => setField("library", "includeDLC", !config.library.includeDLC)}
                  />
                </SubRow>
              </SectionCard>

              <SectionCard
                emoji="🏆"
                title="Succès"
                description="Succès débloqués avec taux mondial et date."
                enabled={config.achievements.enabled}
                onToggle={() => toggleSection("achievements")}
              >
                <SubRow label="Portée des succès">
                  <select
                    value={config.achievements.mode}
                    onChange={(e) =>
                      setField("achievements", "mode", e.target.value as AchievementsMode)
                    }
                    className="bg-gray-700 border border-white/10 text-xs rounded-md px-2 py-1 text-white focus:outline-none focus:ring-1 focus:ring-indigo-500"
                  >
                    <option value="recent">Jeux récents uniquement (top 50, rapide)</option>
                    <option value="all">Tous les jeux avec stats (lent)</option>
                  </select>
                </SubRow>
              </SectionCard>

              <SectionCard
                emoji="👤"
                title="Profil Steam"
                description="Page avec niveau, statistiques générales et bans."
                enabled={config.profile.enabled}
                onToggle={() => toggleSection("profile")}
              />

              <SectionCard
                emoji="📋"
                title="Liste de souhaits"
                description="Jeux dans ta liste de souhaits Steam."
                enabled={config.wishlist.enabled}
                onToggle={() => toggleSection("wishlist")}
              />

              <SectionCard
                emoji="👥"
                title="Amis"
                description="Ta liste d'amis Steam avec profils et statuts."
                enabled={config.friends.enabled}
                onToggle={() => toggleSection("friends")}
              />

              <SectionCard
                emoji="🏅"
                title="Badges Steam"
                description="Badges obtenus et cartes à échanger."
                enabled={config.badges.enabled}
                onToggle={() => toggleSection("badges")}
              />

              <SectionCard
                emoji="🎒"
                title="Inventaire Steam"
                description="Objets communautaires de ton inventaire Steam."
                enabled={config.inventory.enabled}
                onToggle={() => toggleSection("inventory")}
              />

              <SectionCard
                emoji="🔧"
                title="Workshop Steam"
                description="Éléments publiés sur le Workshop Steam."
                enabled={config.workshop.enabled}
                onToggle={() => toggleSection("workshop")}
              />

              <SectionCard
                emoji="👥"
                title="Groupes Steam"
                description="Groupes Steam dont tu es membre."
                enabled={config.groups.enabled}
                onToggle={() => toggleSection("groups")}
              />

              <SectionCard
                emoji="📊"
                title="Statistiques in-game"
                description="Statistiques détaillées des jeux récemment joués."
                enabled={config.stats.enabled}
                onToggle={() => toggleSection("stats")}
              />

              <SectionCard
                emoji="🃏"
                title="Objets de Communauté"
                description="Cartes à échanger, fonds de profil, émoticônes et packs Booster disponibles pour chaque jeu."
                enabled={config.communityItems.enabled}
                onToggle={() => toggleSection("communityItems")}
              >
                <SubRow label="Nombre max de jeux">
                  <select
                    value={config.communityItems.maxGames}
                    onChange={(e) =>
                      setField("communityItems", "maxGames", Number(e.target.value))
                    }
                    className="bg-gray-700 border border-white/10 text-xs rounded-md px-2 py-1 text-white focus:outline-none focus:ring-1 focus:ring-indigo-500"
                  >
                    <option value={25}>25 jeux (rapide)</option>
                    <option value={50}>50 jeux</option>
                    <option value={100}>100 jeux (défaut)</option>
                    <option value={200}>200 jeux (lent)</option>
                  </select>
                </SubRow>
              </SectionCard>
            </div>

            {/* Footer actions */}
            <div className="px-6 py-4 border-t border-white/10 flex items-center gap-3 shrink-0">
              <button
                onClick={handleSave}
                disabled={status === "saving" || status === "saved"}
                className="flex-1 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-60 transition-colors"
              >
                {status === "saving"
                  ? "Sauvegarde..."
                  : status === "saved"
                  ? "✓ Sauvegardé"
                  : "Sauvegarder"}
              </button>
              <button
                onClick={handleReset}
                disabled={status === "saving"}
                className="rounded-lg bg-gray-700 px-4 py-2.5 text-sm font-medium text-gray-300 hover:bg-gray-600 hover:text-white disabled:opacity-60 transition-colors"
                title="Remettre la configuration par défaut"
              >
                {status === "reset" ? "✓ Réinitialisé" : "Par défaut"}
              </button>
              <button
                onClick={() => setOpen(false)}
                className="rounded-lg px-4 py-2.5 text-sm font-medium text-gray-500 hover:text-gray-300 transition-colors"
              >
                Annuler
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

// ─── Sub-components ───────────────────────────────────────────────────────────

interface SectionCardProps {
  emoji: string;
  title: string;
  description: string;
  enabled: boolean;
  onToggle: () => void;
  children?: React.ReactNode;
}

function SectionCard({ emoji, title, description, enabled, onToggle, children }: SectionCardProps) {
  return (
    <div
      className={`rounded-lg border p-4 transition-all ${
        enabled
          ? "border-white/10 bg-gray-800/60"
          : "border-white/5 bg-gray-800/20"
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <span className="text-base mt-0.5 shrink-0">{emoji}</span>
          <div className="min-w-0">
            <p className={`text-sm font-medium ${enabled ? "text-white" : "text-gray-500"}`}>
              {title}
            </p>
            <p className="text-xs text-gray-500 mt-0.5">{description}</p>
          </div>
        </div>
        <Toggle enabled={enabled} onToggle={onToggle} />
      </div>

      {enabled && children && (
        <div className="mt-3 pt-3 border-t border-white/5 space-y-2">
          {children}
        </div>
      )}
    </div>
  );
}

interface SubRowProps {
  label: string;
  children: React.ReactNode;
}

function SubRow({ label, children }: SubRowProps) {
  return (
    <div className="flex items-center justify-between gap-4">
      <span className="text-xs text-gray-400">{label}</span>
      {children}
    </div>
  );
}

interface ToggleProps {
  enabled: boolean;
  onToggle: () => void;
}

function Toggle({ enabled, onToggle }: ToggleProps) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={enabled}
      className={`relative shrink-0 inline-flex h-5 w-9 items-center rounded-full transition-colors focus:outline-none ${
        enabled ? "bg-indigo-600" : "bg-gray-600"
      }`}
    >
      <span
        className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow-sm transition-transform ${
          enabled ? "translate-x-[18px]" : "translate-x-[3px]"
        }`}
      />
    </button>
  );
}

function MiniToggle({ enabled, onToggle }: ToggleProps) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={enabled}
      className={`relative shrink-0 inline-flex h-4 w-7 items-center rounded-full transition-colors focus:outline-none ${
        enabled ? "bg-indigo-600" : "bg-gray-600"
      }`}
    >
      <span
        className={`inline-block h-3 w-3 rounded-full bg-white shadow-sm transition-transform ${
          enabled ? "translate-x-[13px]" : "translate-x-[2px]"
        }`}
      />
    </button>
  );
}

// ─── Icons ────────────────────────────────────────────────────────────────────

function GearIcon() {
  return (
    <svg
      className="h-4 w-4"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M9.594 3.94c.09-.542.56-.94 1.11-.94h2.593c.55 0 1.02.398 1.11.94l.213 1.281c.063.374.313.686.645.87.074.04.147.083.22.127.325.196.72.257 1.075.124l1.217-.456a1.125 1.125 0 0 1 1.37.49l1.296 2.247a1.125 1.125 0 0 1-.26 1.431l-1.003.827c-.293.241-.438.613-.43.992a7.723 7.723 0 0 1 0 .255c-.008.378.137.75.43.991l1.004.827c.424.35.534.955.26 1.43l-1.298 2.247a1.125 1.125 0 0 1-1.369.491l-1.217-.456c-.355-.133-.75-.072-1.076.124a6.47 6.47 0 0 1-.22.128c-.331.183-.581.495-.644.869l-.213 1.281c-.09.543-.56.94-1.11.94h-2.594c-.55 0-1.019-.398-1.11-.94l-.213-1.281c-.062-.374-.312-.686-.644-.87a6.52 6.52 0 0 1-.22-.127c-.325-.196-.72-.257-1.076-.124l-1.217.456a1.125 1.125 0 0 1-1.369-.49l-1.297-2.247a1.125 1.125 0 0 1 .26-1.431l1.004-.827c.292-.24.437-.613.43-.991a6.932 6.932 0 0 1 0-.255c.007-.38-.138-.751-.43-.992l-1.004-.827a1.125 1.125 0 0 1-.26-1.43l1.297-2.247a1.125 1.125 0 0 1 1.37-.491l1.216.456c.356.133.751.072 1.076-.124.072-.044.146-.086.22-.128.332-.183.582-.495.644-.869l.214-1.28Z"
      />
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z"
      />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg
      className="h-5 w-5"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
    >
      <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
    </svg>
  );
}
