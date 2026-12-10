import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";

import { ArrowRightIcon, BookIcon, CardsIcon, CheckIcon, FlameIcon, RepeatIcon } from "@/components/icons";
import { Landing } from "@/components/landing";
import { StartSession } from "@/components/start-session";
import { getDb } from "@/lib/db/client";
import type { StartingLevel } from "@/lib/domain/curriculum";
import { getActivity } from "@/lib/services/activity";
import { currentPathLevel, loadPathState, pathOverview } from "@/lib/services/curriculum";
import { getProfile } from "@/lib/services/profile";
import { listDueReviews } from "@/lib/services/reviews";
import { getActiveSession, getSessionView, localDate } from "@/lib/services/sessions";
import { getWordsOverview } from "@/lib/services/vocab";
import { currentUser } from "@/lib/session";

function PlanRow({ icon, children, done = false }: { icon: React.ReactNode; children: React.ReactNode; done?: boolean }) {
  return (
    <li className="flex items-center gap-3">
      <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${done ? "bg-good-soft text-good" : "bg-accent-soft text-accent"}`}>
        {done ? <CheckIcon className="h-5 w-5" /> : icon}
      </span>
      <span className={done ? "text-muted line-through" : ""}>{children}</span>
    </li>
  );
}

export default async function Home() {
  await connection();
  const user = await currentUser();
  if (!user) return <Landing />;
  const userId = user.id;
  const db = await getDb();
  const profile = await getProfile(db, userId);
  if (!profile) redirect("/onboarding");

  const now = new Date();
  const start = profile.startingLevel as StartingLevel;
  const active = await getActiveSession(db, userId, now);
  const activeView = active ? await getSessionView(db, userId, active.id) : null;
  const due = await listDueReviews(db, userId, now, 1);
  const pathState = await loadPathState(db, userId, start);
  const path = pathOverview(pathState);
  const words = await getWordsOverview(db, userId, start, currentPathLevel(pathState), now);
  const activity = await getActivity(db, userId, now);

  const daysToExam = profile.examDate
    ? Math.round((new Date(`${profile.examDate}T00:00:00`).getTime() - new Date(`${localDate(now)}T00:00:00`).getTime()) / 86_400_000)
    : null;
  const currentLevel = path.levels.find((l) => l.level === path.next?.level) ?? path.levels[path.levels.length - 1];
  const doneToday = activity.studiedToday && !activeView;

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-muted">{now.toLocaleDateString("en-CA", { weekday: "long", month: "long", day: "numeric" })}</p>
          <h1 className="text-3xl font-semibold tracking-tight">Bonjour, {profile.displayName}</h1>
        </div>
        <div className="flex flex-wrap gap-2 text-sm">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-semibold ${activity.current > 0 ? "bg-warn-soft text-warn" : "bg-surface-2 text-muted"}`}
            data-testid="streak"
            title="Days in a row with at least one answer or word review"
          >
            <FlameIcon className="h-4 w-4" />
            {activity.current} day{activity.current === 1 ? "" : "s"}
          </span>
          {daysToExam !== null && daysToExam >= 0 && (
            <span className="inline-flex items-center rounded-full bg-surface-2 px-3 py-1 font-semibold text-muted">TCF in {daysToExam} days</span>
          )}
        </div>
      </header>

      <section className="card space-y-5 border-accent/30 p-6 sm:p-8" data-testid="today">
        <div className="space-y-1">
          <p className="text-sm font-semibold uppercase tracking-wide text-accent">{doneToday ? "Done for today" : "Today's plan"}</p>
          <h2 className="text-2xl font-semibold">
            {activeView
              ? "Pick up where you left off"
              : doneToday
                ? "Bien joué ! Want to keep going?"
                : path.next
                  ? path.next.status === "in_progress"
                    ? `Continue: ${path.next.title}`
                    : `Next lesson: ${path.next.title}`
                  : "Keep your French sharp"}
          </h2>
        </div>

        <ul className="space-y-3">
          {path.next && (
            <PlanRow icon={<BookIcon className="h-5 w-5" />}>
              {path.next.status === "in_progress" ? "Finish" : "Learn"} <span className="font-semibold">{path.next.title}</span>
              <span className="text-muted"> · {path.next.titleEn}</span>
            </PlanRow>
          )}
          {due.totalDue > 0 && (
            <PlanRow icon={<RepeatIcon className="h-5 w-5" />}>
              Review <span className="font-semibold" data-testid="due-count">{due.totalDue}</span> past mistake{due.totalDue > 1 ? "s" : ""}
            </PlanRow>
          )}
          <PlanRow icon={<CheckIcon className="h-5 w-5" />} done={doneToday}>
            Practise what you have learned, with listening
          </PlanRow>
        </ul>

        {activeView ? (
          <div className="space-y-3">
            <div className="h-2 rounded-full bg-surface-2">
              <div
                className="h-full rounded-full bg-accent"
                style={{ width: `${activeView.progress.total ? Math.round((activeView.progress.done / activeView.progress.total) * 100) : 0}%` }}
              />
            </div>
            <p className="text-sm text-muted">
              {activeView.plannedMinutes}-minute session · {activeView.progress.done}/{activeView.progress.total} done
            </p>
            <Link href={`/session/${activeView.id}`} className="btn-primary btn-lg w-full sm:w-auto" data-testid="resume-session">
              Continue <ArrowRightIcon className="h-5 w-5" />
            </Link>
            <details className="text-sm">
              <summary className="cursor-pointer text-muted">Change length or start over</summary>
              <div className="mt-3">
                <StartSession defaultMinutes={activeView.plannedMinutes} replace compact />
              </div>
            </details>
          </div>
        ) : (
          <StartSession defaultMinutes={profile.preferredSessionMinutes} />
        )}
      </section>

      <div className="grid gap-4 sm:grid-cols-2">
        <Link href="/words" className="card group flex items-start gap-4 transition-colors hover:border-accent/40" data-testid="words-card">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent">
            <CardsIcon className="h-6 w-6" />
          </span>
          <span className="min-w-0 flex-1 space-y-0.5">
            <span className="block font-semibold">{words.due > 0 ? `${words.due} word${words.due > 1 ? "s" : ""} to review` : "No words due"}</span>
            <span className="block text-sm text-muted">
              {words.total} learning · {words.due > 0 ? "a few minutes with native audio" : "learn new words when you are ready"}
            </span>
          </span>
          <ArrowRightIcon className="h-5 w-5 shrink-0 text-muted transition-transform group-hover:translate-x-0.5" />
        </Link>

        <Link href="/learn" className="card group flex items-start gap-4 transition-colors hover:border-accent/40" data-testid="path-card">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-good-soft text-good">
            <BookIcon className="h-6 w-6" />
          </span>
          <span className="min-w-0 flex-1 space-y-1.5">
            <span className="block font-semibold">
              {path.next ? `${path.next.status === "in_progress" ? "Continue" : "Next lesson"}: ${path.next.title}` : "Path complete"}
            </span>
            <span className="block text-sm text-muted">
              {path.next ? `${path.next.level} · ${path.next.unitTitle}` : "All lessons done"} · {path.totals.done}/{path.totals.lessons} lessons
            </span>
            {currentLevel && (
              <span className="block h-1.5 rounded-full bg-surface-2">
                <span className="block h-full rounded-full bg-good" style={{ width: `${Math.round((currentLevel.done / Math.max(currentLevel.lessons, 1)) * 100)}%` }} />
              </span>
            )}
          </span>
          <ArrowRightIcon className="h-5 w-5 shrink-0 text-muted transition-transform group-hover:translate-x-0.5" />
        </Link>
      </div>

      <p className="text-center text-xs text-muted">
        Goal: NCLC {profile.targetNclc} in all four skills ·{" "}
        <Link href="/onboarding" className="underline">
          edit profile
        </Link>
      </p>
    </div>
  );
}
