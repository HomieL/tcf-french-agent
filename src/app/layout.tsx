import type { Metadata } from "next";
import { Lexend, Source_Sans_3 } from "next/font/google";
import { connection } from "next/server";

import { AppShell } from "@/components/app-shell";
import { getDb } from "@/lib/db/client";
import { getProvider } from "@/lib/llm";
import { getShellStats } from "@/lib/services/activity";
import { getProfile } from "@/lib/services/profile";
import { currentUser } from "@/lib/session";
import "./globals.css";

// Self-hosted at build time by next/font: no request to Google from the learner's browser.
// Lexend (headings) was designed for reading ease; Source Sans 3 (body) covers every French accent.
const heading = Lexend({ variable: "--font-heading", subsets: ["latin", "latin-ext"], weight: ["500", "600", "700"] });
const body = Source_Sans_3({ variable: "--font-body", subsets: ["latin", "latin-ext"] });

export const metadata: Metadata = {
  title: "TCF Coach",
  description: "Adaptive TCF Canada French practice with a persistent learner model.",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  // Rendered per request so the mode badge reflects the runtime environment, not the build.
  await connection();
  const provider = getProvider();
  const user = await currentUser();
  let stats = null;
  if (user) {
    const db = await getDb();
    const profile = await getProfile(db, user.id);
    if (profile) stats = await getShellStats(db, user.id, profile.preferredSessionMinutes, new Date());
  }
  return (
    <html lang="en" className={`${heading.variable} ${body.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col font-sans">
        <AppShell
          mode={provider.name === "mock" ? "mock" : "live"}
          model={provider.model}
          account={user ? { name: user.name, isGuest: user.isGuest } : null}
          stats={stats}
        >
          {children}
        </AppShell>
      </body>
    </html>
  );
}
