import Image from "next/image";
import Link from "next/link";
import { APP_NAME } from "@/lib/config/app";
import { buttonClasses } from "@/components/ui/Button";
import { LanguageSwitch } from "@/components/layout/LanguageSwitch";
import { Logo } from "@/components/ui/Logo";
import { getT } from "@/lib/i18n/server";

interface SiteHeaderProps {
  user?: { name: string; avatarUrl?: string };
}

export async function SiteHeader({ user }: SiteHeaderProps) {
  const { t } = await getT();

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-canvas/80 backdrop-blur">
      <div className="mx-auto flex h-14 w-full max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link href={user ? "/dashboard" : "/"} className="flex items-center gap-2.5 rounded-lg">
          <Logo size={32} />
          <span className="text-sm font-semibold tracking-tight">{APP_NAME}</span>
        </Link>

        <div className="flex items-center gap-3">
          <LanguageSwitch />
          {user && (
            <>
              <div className="flex items-center gap-2">
                {user.avatarUrl && (
                  <Image src={user.avatarUrl} alt="" width={28} height={28} className="rounded-full ring-1 ring-line-strong" />
                )}
                <span className="hidden max-w-40 truncate text-sm text-muted sm:block">{user.name}</span>
              </div>
              <form action="/api/auth/logout" method="post">
                <button type="submit" className={buttonClasses("ghost", "sm")}>
                  {t("header.logout")}
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
