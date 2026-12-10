import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";

import { RangeBar } from "@/components/range-bar";
import { StartSession } from "@/components/start-session";
import { Landing } from "@/components/landing";
import { getDb } from "@/lib/db/client";
import type { StartingLevel } from "@/lib/domain/curriculum";
import { currentPathLevel, loadPathState, pathOverview } from "@/lib/services/curriculum";
import { getWordsOverview } from "@/lib/services/vocab";
import { listErrors } from "@/lib/services/error-library";
import { getProfile } from "@/lib/services/profile";
import { getProgress } from "@/lib/services/progress";
import { listDueReviews } from "@/lib/services/reviews";
import { getActiveSession, getSessionView, localDate } from "@/lib/services/sessions";
import { currentUser } from "@/lib/session";

const SKILL_LABEL = { listening: "Listening", speaking: "Speaking", reading: "Reading", writing: "Writing" } as const;

export default async function Home() {
  await connection();
  const user = await currentUser();
  if (!user) return <Landing />;
  const userId = user.id;
  const db = await getDb();
  const profile = await getProfile(db, userId);
  if (!profile) redirect("/onboarding");

  const now = new Date();
  const active = await getActiveSession(db, userId, now);
  const activeView = active ? await getSessionView(db, userId, active.id) : null;
  const due = await listDueReviews(db, userId, now, 1);
  const progress = await getProgress(db, userId, now);
  const recurring = (await listErrors(db, userId, { status: "active" })).slice(0, 3);
  const pathState = await loadPathState(db, userId, profile.startingLevel as StartingLevel);
  const path = pathOverview(pathState);
  const words = await getWordsOverview(db, userId, profile.startingLevel as StartingLevel, currentPathLevel(pathState), now);

  const daysToExam = profile.examDate
    ? Math.round((new Date(`${profile.examDate}T00:00:00`).getTime() - new Date(`${localDate(now)}T00:00:00`).getTime()) / 86_400_000)
    : null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Bonjour, {profile.displayName}</h1>
        <p className="text-sm text-muted">
          Goal: NCLC {profile.targetNclc} in all four skills
          {daysToExam !== null && daysToExam >= 0 ? ` · TCF Canada in ${daysToExam} days` : ""} ·{" "}
          <Link href="/onboarding" className="underline">
            edit profile
          </Link>
        </p>
      </div>

      <section className="card flex flex-wrap items-center justify-between gap-3" data-testid="path-card">
        <div className="min-w-0">
          <p className="text-xs text-muted">
            Learning path · {path.totals.done}/{path.totals.lessons} lessons
          </p>
          {path.next ? (
            <>
              <p className="font-semibold">
                {path.next.status === "in_progress" ? "Continue" : "Next lesson"}: {path.next.title}
              </p>
              <p className="text-sm text-muted">
                {path.next.level} · {path.next.unitTitle} · {path.next.titleEn}
              </p>
            </>
          ) : (
            <p className="font-semibold">Path complete</p>
          )}
        </div>
        <Link href="/learn" className="btn-ghost">
          Open path
        </Link>
      </section>

      <section className="card flex flex-wrap items-center justify-between gap-3" data-testid="words-card">
        <div>
          <p className="text-xs text-muted">Words · {words.total} learning</p>
          <p className="font-semibold">{words.due > 0 ? `${words.due} word${words.due > 1 ? "s" : ""} to review` : "No words due"}</p>
          <p className="text-sm text-muted">Flashcards with native-speaker audio, spaced so they stick.</p>
        </div>
        <Link href="/words" className="btn-ghost">
          {words.due > 0 ? "Review words" : "Learn new words"}
        </Link>
      </section>

      <section className="card space-y-4" data-testid="today">
        <h2 className="font-semibold">Today&apos;s session</h2>
        {activeView ? (
          <div className="space-y-3">
            <p className="text-sm text-muted">
              {activeView.plannedMinutes}-minute session in progress · {activeView.progress.done}/{activeView.progress.total} done
            </p>
            <Link href={`/session/${activeView.id}`} className="btn-primary">
              Resume session
            </Link>
            <details className="text-sm">
              <summary className="cursor-pointer text-muted">Change length or start over</summary>
              <div className="mt-3">
                <StartSession defaultMinutes={activeView.plannedMinutes} replace compact />
              </div>
            </details>
          </div>
        ) : (
          <>
            <p className="text-sm text-muted">
              Built from your next lesson, due reviews, recurring errors, and weakest concepts.
              {progress.activity.sessionsCompleted > 0 ? ` ${progress.activity.sessionsCompleted} session(s) completed so far.` : ""}
            </p>
            <StartSession defaultMinutes={profile.preferredSessionMinutes} />
          </>
        )}
      </section>

      <div className="grid gap-6 sm:grid-cols-2">
        <section className="card space-y-2">
          <h2 className="font-semibold">Reviews due</h2>
          <p className="text-3xl font-semibold tabular-nums" data-testid="due-count">
            {due.totalDue}
          </p>
          <p className="text-sm text-muted">
            {due.totalDue > 0 ? "Past corrections ready for spaced review." : "Nothing due. Corrections come back the day after a mistake."}
          </p>
          {due.totalDue > 0 && (
            <Link href="/reviews" className="btn-ghost">
              Review now
            </Link>
          )}
        </section>

        <section className="card space-y-2">
          <h2 className="font-semibold">Most frequent errors</h2>
          {recurring.length === 0 ? (
            <p className="text-sm text-muted">No errors recorded yet.</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {recurring.map((e) => (
                <li key={e.id}>
                  <span className="text-bad line-through">{e.original}</span> → <span className="text-good">{e.correction}</span>
                  <span className="ml-1 text-xs text-muted">×{e.failureCount}</span>
                  {e.context && e.context !== e.original && <p className="truncate text-xs text-muted">{e.context}</p>}
                </li>
              ))}
            </ul>
          )}
          <Link href="/errors" className="text-sm text-accent underline">
            Open error library
          </Link>
        </section>
      </div>

      <section className="card flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-semibold">TCF writing practice</h2>
          <p className="text-sm text-muted">Exam-format tasks 1–3, checked against the official word ranges, with a rubric estimate.</p>
        </div>
        <Link href="/writing" className="btn-ghost">
          Practice a task
        </Link>
      </section>

      <section className="card space-y-3">
        <div className="flex items-baseline justify-between">
          <h2 className="font-semibold">Skill estimates</h2>
          <Link href="/progress" className="text-sm text-accent underline">
            Details
          </Link>
        </div>
        {progress.skills.map((s) => (
          <div key={s.skill} className="grid grid-cols-[5.5rem_1fr] items-center gap-3 text-sm">
            <span>{SKILL_LABEL[s.skill]}</span>
            {s.measured && s.estimate ? (
              <RangeBar {...s.estimate} label={SKILL_LABEL[s.skill]} />
            ) : (
              <span className="text-xs text-muted">
                Not measured yet ({s.skill === "listening" || s.skill === "speaking" ? "audio practice comes later" : "no practice yet"}) · self-rated {Math.round(profile.skillConfidence[s.skill] * 100)}%
              </span>
            )}
          </div>
        ))}
        <p className="text-xs text-muted">Ranges narrow as you practice. Estimates are not NCLC scores.</p>
      </section>
    </div>
  );
}
