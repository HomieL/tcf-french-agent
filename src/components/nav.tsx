"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { SignOutButton } from "@/components/auth-controls";
import { CardsIcon, ChartIcon, HomeIcon, PathIcon, PencilIcon, UserIcon } from "./icons";

const TABS = [
  { href: "/", label: "Today", icon: HomeIcon, match: (p: string) => p === "/" },
  { href: "/learn", label: "Path", icon: PathIcon, match: (p: string) => p.startsWith("/learn") },
  { href: "/words", label: "Words", icon: CardsIcon, match: (p: string) => p.startsWith("/words") },
  {
    href: "/practice",
    label: "Practice",
    icon: PencilIcon,
    match: (p: string) => ["/practice", "/writing", "/reviews", "/errors"].some((x) => p.startsWith(x)),
  },
  { href: "/progress", label: "Progress", icon: ChartIcon, match: (p: string) => p.startsWith("/progress") },
];

/** Full-screen study flows hide the app chrome so nothing competes with the exercise. */
export function isFocusRoute(pathname: string) {
  return pathname.startsWith("/session/");
}

export function Nav({
  mode,
  model,
  account,
}: {
  mode: "mock" | "live";
  model: string;
  account: { name: string; isGuest: boolean } | null;
}) {
  const pathname = usePathname();
  if (isFocusRoute(pathname)) return null;
  const onboarding = pathname.startsWith("/onboarding");

  return (
    <>
      <header className="sticky top-0 z-30 border-b border-line bg-surface/90 backdrop-blur">
        <div className="mx-auto flex h-14 w-full max-w-4xl items-center gap-6 px-4">
          <Link href="/" className="font-display text-lg font-semibold tracking-tight text-text">
            TCF <span className="text-accent">Coach</span>
          </Link>
          {account && !onboarding && (
            <nav aria-label="Main" className="hidden gap-1 sm:flex" data-testid="top-nav">
              {TABS.map((t) => {
                const active = t.match(pathname);
                return (
                  <Link
                    key={t.href}
                    href={t.href}
                    aria-current={active ? "page" : undefined}
                    className={`rounded-lg px-3 py-1.5 text-sm font-semibold transition-colors ${
                      active ? "bg-accent-soft text-accent" : "text-muted hover:bg-surface-2 hover:text-text"
                    }`}
                  >
                    {t.label}
                  </Link>
                );
              })}
            </nav>
          )}
          <div className="ml-auto flex items-center gap-2 text-sm">
            {mode === "mock" && (
              <span
                className="hidden rounded-full bg-warn-soft px-2 py-0.5 text-xs font-medium text-warn md:inline"
                title="No ANTHROPIC_API_KEY: exercises come from the seed bank and feedback is rule-based."
                data-testid="provider-badge"
              >
                Mock AI mode
              </span>
            )}
            {mode === "live" && (
              <span className="sr-only" data-testid="provider-badge">
                {`Claude · ${model}`}
              </span>
            )}
            {account?.isGuest && (
              <Link href="/sign-in" className="btn-secondary min-h-9 px-3 text-xs" data-testid="save-progress">
                Guest · Save progress
              </Link>
            )}
            {account && (
              <Link
                href="/account"
                className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2 text-muted hover:bg-surface-2 hover:text-text"
                data-testid="account-link"
                aria-label="Account"
              >
                <UserIcon className="h-5 w-5" />
                <span className="hidden md:inline">{account.isGuest ? "Account" : account.name}</span>
              </Link>
            )}
            {account && (
              <span className="hidden sm:inline">
                <SignOutButton />
              </span>
            )}
            {!account && pathname !== "/sign-in" && (
              <Link href="/sign-in" className="btn-ghost min-h-9 px-3 text-sm">
                Sign in
              </Link>
            )}
          </div>
        </div>
      </header>

      {account && !onboarding && (
        <nav
          aria-label="Main"
          className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur sm:hidden"
          data-testid="bottom-nav"
        >
          <ul className="mx-auto grid max-w-md grid-cols-5">
            {TABS.map((t) => {
              const active = t.match(pathname);
              const Icon = t.icon;
              return (
                <li key={t.href}>
                  <Link
                    href={t.href}
                    aria-current={active ? "page" : undefined}
                    className={`flex min-h-14 flex-col items-center justify-center gap-0.5 text-[0.7rem] font-semibold ${active ? "text-accent" : "text-muted"}`}
                  >
                    <Icon className="h-5 w-5" />
                    {t.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      )}
    </>
  );
}
