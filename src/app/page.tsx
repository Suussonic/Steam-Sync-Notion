import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth/session";
import { SiteHeader } from "@/components/layout/SiteHeader";
import { Card } from "@/components/ui/Card";
import { Logo } from "@/components/ui/Logo";
import { getT } from "@/lib/i18n/server";
import { rich } from "@/lib/i18n/rich";
import {
  BoltIcon,
  LayersIcon,
  LibraryIcon,
  ShieldIcon,
  SlidersIcon,
  TrophyIcon,
  UsersIcon,
} from "@/components/ui/Icons";

const FEATURES = [
  { icon: LibraryIcon, key: "library" },
  { icon: TrophyIcon, key: "achievements" },
  { icon: LayersIcon, key: "items" },
  { icon: UsersIcon, key: "network" },
  { icon: BoltIcon, key: "fast" },
  { icon: SlidersIcon, key: "custom" },
] as const;

const STEPS = ["steam", "notion", "sync"] as const;

const COMMANDS = [
  "/steam gamename:cyberpunk header",
  "/steam gameid:730 players",
  "/steam gamename:\"elden ring\" price",
  "/steam gamename:hades achievements",
  "/steam me profile",
];

export default async function Home({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const session = await getSession();
  if (session.isLoggedIn) redirect("/dashboard");

  const { error } = await searchParams;
  const { t } = await getT();

  return (
    <>
      <SiteHeader />
      <main id="contenu" className="flex-1">
        <section className="bg-hero-glow">
          <div className="mx-auto flex w-full max-w-4xl flex-col items-center gap-6 px-4 pb-20 pt-20 text-center sm:px-6 sm:pt-28">
            {error === "auth_failed" && (
              <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 px-4 py-2 text-sm text-danger">
                {t("home.error.auth_failed")}
              </p>
            )}
            <Logo size={88} className="drop-shadow-[0_8px_32px_rgb(59_158_255/0.25)]" />
            <span className="rounded-full border border-line-strong bg-white/5 px-3 py-1 text-xs font-medium text-accent-strong">
              {t("home.badge")}
            </span>
            <h1 className="text-balance text-4xl font-semibold tracking-tight sm:text-6xl">{t("home.title")}</h1>
            <p className="max-w-2xl text-pretty text-base leading-relaxed text-muted sm:text-lg">{t("home.lead")}</p>
            <div className="mt-2 flex flex-col items-center gap-3">
              <a href="/api/auth/steam" aria-label={t("home.signIn")} className="rounded-md transition-opacity hover:opacity-90">
                {/* Official "Sign in through Steam" button, served by Steam */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="https://community.fastly.steamstatic.com/public/images/signinthroughsteam/sits_01.png"
                  alt="Sign in through Steam"
                  width={180}
                  height={35}
                />
              </a>
            </div>
          </div>
        </section>

        <div className="mx-auto flex w-full max-w-6xl flex-col gap-20 px-4 pb-24 sm:px-6">
          <Card className="mx-auto w-full max-w-2xl">
            <div className="border-b border-line px-5 py-3 text-xs font-medium text-muted">{t("home.inNotion")}</div>
            <ul className="space-y-1.5 p-4 font-mono text-sm">
              {COMMANDS.map((command) => (
                <li key={command} className="rounded-md bg-black/30 px-3 py-2 text-accent-strong">
                  {command}
                </li>
              ))}
            </ul>
            <p className="border-t border-line px-5 py-3 text-xs leading-relaxed text-faint">{t("home.inNotionHint")}</p>
          </Card>

          <section aria-labelledby="fonctionnalites" className="space-y-6">
            <h2 id="fonctionnalites" className="text-center text-2xl font-semibold tracking-tight">
              {t("home.features.title")}
            </h2>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {FEATURES.map(({ icon: Icon, key }) => (
                <Card key={key} className="p-5">
                  <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-accent/10 text-accent">
                    <Icon className="h-5 w-5" />
                  </span>
                  <h3 className="mt-4 text-sm font-semibold">{t(`home.feature.${key}.title`)}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted">{t(`home.feature.${key}.text`)}</p>
                </Card>
              ))}
            </div>
          </section>

          <section aria-labelledby="fonctionnement" className="space-y-6">
            <h2 id="fonctionnement" className="text-center text-2xl font-semibold tracking-tight">
              {t("home.steps.title")}
            </h2>
            <ol className="grid gap-4 md:grid-cols-3">
              {STEPS.map((step, index) => (
                <li key={step}>
                  <Card className="h-full p-5">
                    <span className="flex h-7 w-7 items-center justify-center rounded-full bg-accent text-xs font-semibold text-on-accent">
                      {index + 1}
                    </span>
                    <h3 className="mt-4 text-sm font-semibold">{t(`home.step.${step}.title`)}</h3>
                    <p className="mt-1.5 text-sm leading-relaxed text-muted">{t(`home.step.${step}.text`)}</p>
                  </Card>
                </li>
              ))}
            </ol>
          </section>

          <Card className="mx-auto flex w-full max-w-3xl items-start gap-4 p-5">
            <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-success/10 text-success">
              <ShieldIcon className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-sm font-semibold">{t("home.privacy.title")}</h2>
              <p className="mt-1.5 text-sm leading-relaxed text-muted">
                {rich(t("home.privacy.text"), { linkClassName: "text-accent-strong underline underline-offset-2 hover:text-accent" })}
              </p>
            </div>
          </Card>
        </div>
      </main>
    </>
  );
}
