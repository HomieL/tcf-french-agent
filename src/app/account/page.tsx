import Link from "next/link";
import { connection } from "next/server";

import { DeleteAccount } from "@/components/account-actions";
import { and, eq } from "drizzle-orm";

import { getDb } from "@/lib/db/client";
import { authAccounts } from "@/lib/db/schema";
import { requireUser } from "@/lib/session";

export default async function AccountPage() {
  await connection();
  const user = await requireUser();
  // Google/GitHub-only accounts have no password: they confirm deletion with a fresh session instead.
  const [credential] = await (await getDb())
    .select({ id: authAccounts.id })
    .from(authAccounts)
    .where(and(eq(authAccounts.userId, user.id), eq(authAccounts.providerId, "credential")));
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Your account</h1>
        <p className="text-sm text-muted">
          {user.isGuest ? (
            <>
              You are using TCF Coach as a guest.{" "}
              <Link href="/sign-in" className="underline">
                Create an account
              </Link>{" "}
              to keep your progress.
            </>
          ) : (
            <>
              Signed in as {user.name} ({user.email}).
            </>
          )}
        </p>
      </div>

      <section className="card space-y-3">
        <h2 className="font-semibold">Download your data</h2>
        <p className="text-sm text-muted">
          One JSON file with your profile, sessions, answers, error library, reviews, writing assessments and AI usage records.
        </p>
        <a href="/api/account/export" className="btn-ghost" download data-testid="export-data">
          Download my data
        </a>
      </section>

      <section className="card space-y-3">
        <h2 className="font-semibold text-bad">Delete {user.isGuest ? "guest data" : "account"}</h2>
        <p className="text-sm text-muted">
          Removes everything you wrote and everything the app learned about you. Anonymous usage counts (tokens, latency, cost) are kept
          without your identity so spending limits keep working. See the{" "}
          <Link href="/privacy" className="underline">
            privacy policy
          </Link>
          .
        </p>
        <DeleteAccount isGuest={user.isGuest} hasPassword={Boolean(credential)} />
      </section>
    </div>
  );
}
