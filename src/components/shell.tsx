"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { isFocusRoute } from "./nav";
import { ReportProblem } from "./report-problem";

/** Page container: full-bleed in focus routes, otherwise centered with room for the mobile tab bar. */
export function Main({ children, signedIn }: { children: React.ReactNode; signedIn: boolean }) {
  const pathname = usePathname();
  if (isFocusRoute(pathname)) return <main className="flex-1">{children}</main>;
  return <main className={`mx-auto w-full max-w-4xl flex-1 px-4 py-6 sm:py-10 ${signedIn ? "pb-24 sm:pb-10" : ""}`}>{children}</main>;
}

export function Footer({ signedIn }: { signedIn: boolean }) {
  const pathname = usePathname();
  if (isFocusRoute(pathname)) return null;
  return (
    <footer className={`mx-auto w-full max-w-4xl space-y-2 px-4 pb-6 text-xs text-muted ${signedIn ? "mb-16 sm:mb-0" : ""}`}>
      <div className="flex gap-4">
        <Link href="/privacy" className="hover:text-text">
          Privacy
        </Link>
        <Link href="/credits" className="hover:text-text">
          Credits
        </Link>
      </div>
      {signedIn && <ReportProblem />}
    </footer>
  );
}
