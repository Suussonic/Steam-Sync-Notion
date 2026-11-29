import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth/session";
import { SiteHeader } from "@/components/layout/SiteHeader";
import { Card } from "@/components/ui/Card";
import { Logo } from "@/components/ui/Logo";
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
  {
    icon: LibraryIcon,
    title: "Bibliothèque complète",
    text: "Tous tes jeux avec temps de jeu, genres, prix, couvertures et galerie d'images vérifiées.",
  },
  {
    icon: TrophyIcon,
    title: "Succès et badges",
    text: "Tableau des succès de chaque jeu avec image, description, taux d'obtention et rareté.",
  },
  {
    icon: LayersIcon,
    title: "Cartes et objets",
    text: "Cartes à échanger, fonds de profil, émoticônes et boutique de points, avec leur cote sur le Marché.",
  },
  {
    icon: UsersIcon,
    title: "Amis, groupes, souhaits",
    text: "Ton réseau Steam et ta liste de souhaits, mis à jour à chaque synchronisation.",
  },
  {
    icon: BoltIcon,
    title: "Rapide",
    text: "Chargement en parallèle et cache : une re-synchronisation ne réécrit que ce qui a changé.",
  },
  {
    icon: SlidersIcon,
    title: "Personnalisable",
    text: "Active uniquement les sections voulues et choisis le style de couverture de tes pages.",
  },
];

const STEPS = [
  { title: "Connecte Steam", text: "Connexion officielle Steam (OpenID). Ton mot de passe ne transite jamais par l'application." },
  { title: "Autorise Notion", text: "Tu choisis les pages auxquelles l'intégration a accès, et tu peux les retirer à tout moment." },
  { title: "Synchronise et commande", text: "Une page Notion complète est créée, puis tu y écris des commandes /steam directement dans tes documents." },
];

const COMMANDS = [
  "/steam gamename:cyberpunk header",
  "/steam gameid:730 players",
  "/steam gamename:\"elden ring\" price",
  "/steam gamename:hades achievements",
  "/steam me profile",
];

const ERRORS: Record<string, string> = {
  auth_failed: "La connexion Steam a échoué ou a expiré. Réessaie.",
};

export default async function Home({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const session = await getSession();
  if (session.isLoggedIn) redirect("/dashboard");

  const { error } = await searchParams;

  return (
    <>
      <SiteHeader />
      <main id="contenu" className="flex-1">
        <section className="bg-hero-glow">
          <div className="mx-auto flex w-full max-w-4xl flex-col items-center gap-6 px-4 pb-20 pt-20 text-center sm:px-6 sm:pt-28">
            {error && ERRORS[error] && (
              <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 px-4 py-2 text-sm text-danger">
                {ERRORS[error]}
              </p>
            )}
            <Logo size={88} className="drop-shadow-[0_8px_32px_rgb(59_158_255/0.25)]" />
            <span className="rounded-full border border-line-strong bg-white/5 px-3 py-1 text-xs font-medium text-accent-strong">
              Intégration Steam pour Notion
            </span>
            <h1 className="text-balance text-4xl font-semibold tracking-tight sm:text-6xl">
              Ta bibliothèque Steam, directement dans Notion.
            </h1>
            <p className="max-w-2xl text-pretty text-base leading-relaxed text-muted sm:text-lg">
              Synchronise tes jeux, succès, badges et objets, puis insère images et statistiques entre les lignes de tes
              documents avec une simple commande /steam.
            </p>
            <div className="mt-2 flex flex-col items-center gap-3">
              <a href="/api/auth/steam" aria-label="Se connecter avec Steam" className="rounded-md transition-opacity hover:opacity-90">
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
            <div className="border-b border-line px-5 py-3 text-xs font-medium text-muted">Dans une page Notion</div>
            <ul className="space-y-1.5 p-4 font-mono text-sm">
              {COMMANDS.map((command) => (
                <li key={command} className="rounded-md bg-black/30 px-3 py-2 text-accent-strong">
                  {command}
                </li>
              ))}
            </ul>
            <p className="border-t border-line px-5 py-3 text-xs leading-relaxed text-faint">
              Écris la commande sur une ligne, l&apos;intégration la remplace par l&apos;image, le tableau ou les
              statistiques correspondants.
            </p>
          </Card>

          <section aria-labelledby="fonctionnalites" className="space-y-6">
            <h2 id="fonctionnalites" className="text-center text-2xl font-semibold tracking-tight">
              Tout ce que Steam sait de toi, au bon endroit
            </h2>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {FEATURES.map(({ icon: Icon, title, text }) => (
                <Card key={title} className="p-5">
                  <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-accent/10 text-accent">
                    <Icon className="h-5 w-5" />
                  </span>
                  <h3 className="mt-4 text-sm font-semibold">{title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted">{text}</p>
                </Card>
              ))}
            </div>
          </section>

          <section aria-labelledby="fonctionnement" className="space-y-6">
            <h2 id="fonctionnement" className="text-center text-2xl font-semibold tracking-tight">
              Trois étapes
            </h2>
            <ol className="grid gap-4 md:grid-cols-3">
              {STEPS.map((step, index) => (
                <li key={step.title}>
                  <Card className="h-full p-5">
                    <span className="flex h-7 w-7 items-center justify-center rounded-full bg-accent text-xs font-semibold text-on-accent">
                      {index + 1}
                    </span>
                    <h3 className="mt-4 text-sm font-semibold">{step.title}</h3>
                    <p className="mt-1.5 text-sm leading-relaxed text-muted">{step.text}</p>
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
              <h2 className="text-sm font-semibold">Tes données restent les tiennes</h2>
              <p className="mt-1.5 text-sm leading-relaxed text-muted">
                Aucun mot de passe n&apos;est demandé ni conservé. Tu peux déconnecter Notion à tout moment : le jeton
                d&apos;accès est alors révoqué et supprimé. Le détail de ce qui est conservé figure dans la{" "}
                <a href="/privacy" className="text-accent-strong underline underline-offset-2 hover:text-accent">
                  politique de confidentialité
                </a>
                .
              </p>
            </div>
          </Card>
        </div>
      </main>
    </>
  );
}
