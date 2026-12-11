"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { SignOutButton } from "@/components/auth-controls";
import type { ShellStats } from "@/lib/services/activity";
import { CardsIcon, ChartIcon, FlameIcon, HomeIcon, PathIcon, PencilIcon } from "./icons";
import { ReportProblem } from "./report-problem";

type Account = { name: string; isGuest: boolean } | null;

const TABS = [
  { href: "/", label: "Today", icon: HomeIcon, match: (p: string) => p === "/", badge: null },
  { href: "/learn", label: "Path", icon: PathIcon, match: (p: string) => p.startsWith("/learn"), badge: null },
  { href: "/words", label: "Words", icon: CardsIcon, match: (p: string) => p.startsWith("/words"), badge: "wordsDue" as const },
  {
    href: "/practice",
    label: "Practice",
    icon: PencilIcon,
    match: (p: string) => ["/practice", "/writing", "/reviews", "/errors"].some((x) => p.startsWith(x)),
    badge: "reviewsDue" as const,
  },
  { href: "/progress", label: "Progress", icon: ChartIcon, match: (p: string) => p.startsWith("/progress"), badge: null },
];

/** Full-screen study flows bring their own chrome so nothing competes with the exercise. */
export function isFocusRoute(pathname: string) {
  return pathname.startsWith("/session/");
}

function Logo() {
  return (
    <Link href="/" className="font-display text-lg font-semibold tracking-tight text-text">
      TCF <span className="text-accent">Coach</span>
    </Link>
  );
}

function FooterLinks({ signedIn }: { signedIn: boolean }) {
  return (
    <div className="space-y-2 text-xs text-muted">
      <div className="flex gap-4">
        <Link href="/privacy" className="hover:text-text">
          Privacy
        </Link>
        <Link href="/credits" className="hover:text-text">
          Credits
        </Link>
      </div>
      {signedIn && <ReportProblem />}
    </div>
  );
}

function ModeBadge({ mode, model }: { mode: "mock" | "live"; model: string }) {
  return mode === "mock" ? (
    <span
      className="inline-flex rounded-full bg-warn-soft px-2 py-0.5 text-xs font-semibold text-warn"
      title="No ANTHROPIC_API_KEY: exercises come from the seed bank and feedback is rule-based."
      data-testid="provider-badge"
    >
      Mock AI mode
    </span>
  ) : (
    <span className="sr-only" data-testid="provider-badge">
      {`Claude · ${model}`}
    </span>
  );
}

function Sidebar({ pathname, account, stats, mode, model }: { pathname: string; account: NonNullable<Account>; stats: ShellStats | null; mode: "mock" | "live"; model: string }) {
  const pct = stats ? Math.min(100, Math.round((stats.today / Math.max(stats.goal, 1)) * 100)) : 0;
  return (
    <aside className="fixed inset-y-0 left-0 z-30 hidden w-20 flex-col border-r border-line bg-surface md:flex lg:w-64" aria-label="Sidebar">
      <div className="flex h-16 items-center justify-center px-5 lg:justify-start">
        <span className="hidden lg:inline">
          <Logo />
        </span>
        <Link href="/" className="font-display text-xl font-bold text-accent lg:hidden" aria-label="TCF Coach">
          TC
        </Link>
      </div>

      <nav aria-label="Main" className="flex-1 space-y-1 px-3 py-2" data-testid="side-nav">
        {TABS.map((t) => {
          const active = t.match(pathname);
          const Icon = t.icon;
          const count = t.badge && stats ? stats[t.badge] : 0;
          return (
            <Link
              key={t.href}
              href={t.href}
              aria-current={active ? "page" : undefined}
              title={t.label}
              className={`group relative flex min-h-11 items-center justify-center gap-3 rounded-xl px-3 text-[0.95rem] font-semibold transition-colors lg:justify-start ${
                active ? "bg-accent-soft text-accent" : "text-muted hover:bg-surface-2 hover:text-text"
              }`}
            >
              <Icon className="h-5 w-5 shrink-0" />
              <span className="hidden lg:inline">{t.label}</span>
              {count > 0 && (
                <span
                  className="absolute right-2 top-1.5 rounded-full bg-accent px-1.5 text-[0.7rem] font-bold leading-5 text-on-accent lg:static lg:ml-auto"
                  aria-label={`${count} due`}
                >
                  {count}
                </span>
              )}
            </Link>
          );
        })}

        {stats && (
          <div className="mt-6 hidden rounded-2xl bg-surface-2 p-4 lg:block" data-testid="goal">
            <div className="flex items-center justify-between text-sm">
              <span className="font-semibold">Today&apos;s goal</span>
              <span className="tabular-nums text-muted">
                {Math.min(stats.today, stats.goal)}/{stats.goal}
              </span>
            </div>
            <div className="mt-2 h-2 rounded-full bg-surface">
              <div className={`h-full rounded-full ${pct >= 100 ? "bg-good" : "bg-accent"}`} style={{ width: `${pct}%` }} />
            </div>
            <p className="mt-3 flex items-center gap-1.5 text-sm text-muted">
              <FlameIcon className={`h-4 w-4 ${stats.streak > 0 ? "text-warn" : ""}`} />
              <span>
                <span className="font-semibold text-text">{stats.streak}</span> day streak
              </span>
            </p>
          </div>
        )}
      </nav>

      <div className="space-y-3 border-t border-line p-3 lg:p-4">
        <div className="hidden lg:block">
          <ModeBadge mode={mode} model={model} />
        </div>
        {account.isGuest && (
          <Link href="/sign-in" className="btn-secondary hidden min-h-9 w-full text-xs lg:flex" data-testid="save-progress">
            Guest · Save progress
          </Link>
        )}
        <div className="flex items-center justify-center gap-2 lg:justify-start">
          <Link href="/account" className="flex min-w-0 items-center gap-2 rounded-lg p-1 hover:bg-surface-2" data-testid="account-link" title="Account">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-accent-soft font-semibold text-accent">
              {(account.isGuest ? "G" : account.name.trim()[0] ?? "?").toUpperCase()}
            </span>
            <span className="hidden truncate text-sm font-semibold lg:inline">{account.isGuest ? "Guest" : account.name}</span>
          </Link>
          <span className="ml-auto hidden text-sm lg:inline">
            <SignOutButton />
          </span>
        </div>
        <div className="hidden lg:block">
          <FooterLinks signedIn />
        </div>
      </div>
    </aside>
  );
}

function MobileBars({ pathname, account, stats, mode, model }: { pathname: string; account: NonNullable<Account>; stats: ShellStats | null; mode: "mock" | "live"; model: string }) {
  return (
    <>
      <header className="sticky top-0 z-30 border-b border-line bg-surface/95 backdrop-blur md:hidden">
        <div className="flex h-14 items-center gap-3 px-4">
          <Logo />
          <div className="ml-auto flex items-center gap-2">
            <span className="hidden min-[420px]:inline">
              <ModeBadge mode={mode} model={model} />
            </span>
            {stats && (
              <span className="inline-flex items-center gap-1 rounded-full bg-surface-2 px-2.5 py-1 text-sm font-semibold" title="Day streak">
                <FlameIcon className={`h-4 w-4 ${stats.streak > 0 ? "text-warn" : "text-muted"}`} />
                {stats.streak}
              </span>
            )}
            {account.isGuest && (
              <Link href="/sign-in" className="btn-secondary min-h-9 px-3 text-xs" data-testid="save-progress-mobile">
                Save progress
              </Link>
            )}
            <Link href="/account" className="flex h-9 w-9 items-center justify-center rounded-full bg-accent-soft font-semibold text-accent" aria-label="Account">
              {(account.isGuest ? "G" : account.name.trim()[0] ?? "?").toUpperCase()}
            </Link>
          </div>
        </div>
      </header>
      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
        data-testid="bottom-nav"
      >
        <ul className="grid grid-cols-5">
          {TABS.map((t) => {
            const active = t.match(pathname);
            const Icon = t.icon;
            const count = t.badge && stats ? stats[t.badge] : 0;
            return (
              <li key={t.href}>
                <Link
                  href={t.href}
                  aria-current={active ? "page" : undefined}
                  className={`relative flex min-h-14 flex-col items-center justify-center gap-0.5 text-[0.7rem] font-semibold ${active ? "text-accent" : "text-muted"}`}
                >
                  <Icon className="h-5 w-5" />
                  {t.label}
                  {count > 0 && <span className="absolute right-[22%] top-1.5 h-2 w-2 rounded-full bg-accent" aria-label={`${count} due`} />}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </>
  );
}

/**
 * The app frame. Signed-in pages get a sidebar on desktop (icon rail on tablets, top bar + bottom tabs on phones)
 * and a wide content column next to it; focus routes, onboarding and signed-out pages get their own simpler frames.
 */
export function AppShell({
  account,
  stats,
  mode,
  model,
  children,
}: {
  account: Account;
  stats: ShellStats | null;
  mode: "mock" | "live";
  model: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  if (isFocusRoute(pathname)) return <main className="flex-1">{children}</main>;

  const onboarding = pathname.startsWith("/onboarding");
  if (!account || onboarding) {
    return (
      <>
        <header className="border-b border-line bg-surface">
          <div className="mx-auto flex h-16 w-full max-w-6xl items-center gap-4 px-6">
            <Logo />
            <div className="ml-auto flex items-center gap-3 text-sm">
              <ModeBadge mode={mode} model={model} />
              {account?.isGuest && (
                <Link href="/sign-in" className="btn-secondary min-h-9 px-3 text-xs" data-testid="save-progress">
                  Guest · Save progress
                </Link>
              )}
              {!account && pathname !== "/sign-in" && (
                <Link href="/sign-in" className="btn-ghost min-h-9 px-3 text-sm">
                  Sign in
                </Link>
              )}
              {account && <SignOutButton />}
            </div>
          </div>
        </header>
        <main className={`mx-auto w-full flex-1 px-6 py-10 ${onboarding ? "max-w-2xl" : "max-w-6xl"}`}>{children}</main>
        <footer className="mx-auto w-full max-w-6xl px-6 pb-8">
          <FooterLinks signedIn={Boolean(account)} />
        </footer>
      </>
    );
  }

  return (
    <div className="min-h-dvh">
      <Sidebar pathname={pathname} account={account} stats={stats} mode={mode} model={model} />
      <MobileBars pathname={pathname} account={account} stats={stats} mode={mode} model={model} />
      <div className="md:pl-20 lg:pl-64">
        <main className="mx-auto w-full max-w-[1320px] px-4 pb-28 pt-6 sm:px-6 md:px-8 md:pb-12 md:pt-8 xl:px-10">{children}</main>
        <footer className="px-4 pb-24 md:hidden">
          <FooterLinks signedIn />
        </footer>
      </div>
    </div>
  );
}
