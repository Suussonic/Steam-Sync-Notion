import type { Metadata, Viewport } from "next";
import { SiteFooter } from "@/components/layout/SiteFooter";
import { APP_NAME } from "@/lib/config/app";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: APP_NAME,
    template: `%s · ${APP_NAME}`,
  },
  description:
    "Synchronise ta bibliothèque Steam, tes succès et ton inventaire vers Notion, et interroge Steam directement depuis tes pages avec des commandes comme /steam gamename:cyberpunk header.",
  icons: { icon: { url: "/logo.svg", type: "image/svg+xml" } },
};

export const viewport: Viewport = {
  themeColor: "#0a0e14",
  colorScheme: "dark",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr">
      <body className="flex min-h-screen flex-col">
        <a
          href="#contenu"
          className="sr-only rounded-lg bg-accent px-3 py-2 text-sm font-medium text-on-accent focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50"
        >
          Aller au contenu
        </a>
        {children}
        <SiteFooter />
      </body>
    </html>
  );
}
