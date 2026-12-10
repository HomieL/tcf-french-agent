import type { Metadata } from "next";
import Link from "next/link";
import { Geist, Geist_Mono } from "next/font/google";
import { connection } from "next/server";

import { Nav } from "@/components/nav";
import { ReportProblem } from "@/components/report-problem";
import { getProvider } from "@/lib/llm";
import { currentUser } from "@/lib/session";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "TCF Coach",
  description: "Adaptive TCF Canada French practice with a persistent learner model.",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  // Rendered per request so the mode badge reflects the runtime environment, not the build.
  await connection();
  const provider = getProvider();
  const user = await currentUser();
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col font-sans">
        <Nav
          mode={provider.name === "mock" ? "mock" : "live"}
          model={provider.model}
          account={user ? { name: user.name, isGuest: user.isGuest } : null}
        />
        <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-8">{children}</main>
        <footer className="mx-auto w-full max-w-3xl space-y-2 px-4 pb-6 text-xs text-muted">
          <div className="flex gap-4">
            <Link href="/privacy" className="hover:text-text">
              Privacy
            </Link>
            <Link href="/credits" className="hover:text-text">
              Credits
            </Link>
          </div>
          {user && <ReportProblem />}
        </footer>
      </body>
    </html>
  );
}
