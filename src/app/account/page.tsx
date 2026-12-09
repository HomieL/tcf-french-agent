import Link from "next/link";
import { connection } from "next/server";

import { DeleteAccount } from "@/components/account-actions";
import { requireUser } from "@/lib/session";

export default async function AccountPage() {
  await connection();
  const user = await requireUser();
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
        <DeleteAccount isGuest={user.isGuest} />
      </section>
    </div>
  );
}
