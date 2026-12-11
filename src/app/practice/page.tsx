import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";

import { ArrowRightIcon, PencilIcon, RepeatIcon } from "@/components/icons";
import { getDb } from "@/lib/db/client";
import { listErrors } from "@/lib/services/error-library";
import { getProfile } from "@/lib/services/profile";
import { listDueReviews } from "@/lib/services/reviews";
import { requireUser } from "@/lib/session";

/** Everything practised outside the daily session: past mistakes, TCF writing, the error library. */
export default async function PracticePage() {
  await connection();
  const user = await requireUser();
  const db = await getDb();
  if (!(await getProfile(db, user.id))) redirect("/onboarding");
  const now = new Date();
  const due = await listDueReviews(db, user.id, now, 1);
  const recurring = (await listErrors(db, user.id, { status: "active" })).slice(0, 4);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">Practice</h1>
        <p className="text-muted">Extra practice beyond today&apos;s session.</p>
      </div>

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
      <section className="card space-y-3">
        <div className="flex items-start gap-4">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent">
            <RepeatIcon className="h-6 w-6" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-semibold">Past mistakes</h2>
            <p className="text-sm text-muted">Each correction comes back on a schedule until you get it right.</p>
          </div>
          <p className="text-3xl font-semibold tabular-nums" data-testid="due-count">
            {due.totalDue}
          </p>
        </div>
        {due.totalDue > 0 ? (
          <Link href="/reviews" className="btn-primary">
            Review now <ArrowRightIcon className="h-5 w-5" />
          </Link>
        ) : (
          <p className="text-sm text-muted">Nothing due. Corrections come back the day after a mistake.</p>
        )}
      </section>

      <Link href="/writing" className="card group flex items-start gap-4 transition-colors hover:border-accent/40" data-testid="writing-card">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-good-soft text-good">
          <PencilIcon className="h-6 w-6" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-lg font-semibold">TCF writing tasks</span>
          <span className="block text-sm text-muted">Exam-format tasks 1–3, checked against the official word ranges, with a rubric estimate.</span>
        </span>
        <ArrowRightIcon className="h-5 w-5 shrink-0 text-muted transition-transform group-hover:translate-x-0.5" />
      </Link>
      </div>

      <section className="card space-y-3">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-lg font-semibold">Your most frequent mistakes</h2>
          <Link href="/errors" className="text-sm font-semibold text-accent">
            Error library
          </Link>
        </div>
        {recurring.length === 0 ? (
          <p className="text-sm text-muted">No mistakes recorded yet.</p>
        ) : (
          <ul className="divide-y divide-line">
            {recurring.map((e) => (
              <li key={e.id} className="py-2 text-sm">
                <span className="text-bad line-through">{e.original}</span> <span className="text-muted">→</span>{" "}
                <span className="font-semibold text-good">{e.correction}</span>
                <span className="ml-2 chip">×{e.failureCount}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
