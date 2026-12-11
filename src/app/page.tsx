import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";

import { ArrowRightIcon, BookIcon, CardsIcon, CheckIcon, FlameIcon, LockIcon, PencilIcon, RepeatIcon } from "@/components/icons";
import { Landing } from "@/components/landing";
import { StartSession } from "@/components/start-session";
import { PATH, pathLesson } from "@/lib/content/curriculum";
import { getDb } from "@/lib/db/client";
import type { LessonStatus, StartingLevel } from "@/lib/domain/curriculum";
import { dailyGoal, getActivity, latestSessionNote } from "@/lib/services/activity";
import { currentPathLevel, loadPathState, pathOverview } from "@/lib/services/curriculum";
import { listErrors } from "@/lib/services/error-library";
import { getProfile } from "@/lib/services/profile";
import { listDueReviews } from "@/lib/services/reviews";
import { getActiveSession, getSessionView, localDate } from "@/lib/services/sessions";
import { getWordsOverview } from "@/lib/services/vocab";
import { currentUser } from "@/lib/session";

const DAY = new Intl.DateTimeFormat("en-CA", { weekday: "short" });

function Stat({ label, value, icon }: { label: string; value: React.ReactNode; icon: React.ReactNode }) {
  return (
    <div className="rounded-2xl bg-surface-2 p-4">
      <div className="flex items-center gap-2 text-sm text-muted">
        {icon}
        {label}
      </div>
      <p className="mt-1 font-display text-2xl font-semibold tabular-nums">{value}</p>
    </div>
  );
}

function PlanItem({ href, icon, title, detail, minutes, done = false }: { href: string; icon: React.ReactNode; title: React.ReactNode; detail: string; minutes: string; done?: boolean }) {
  return (
    <li>
      <Link href={href} className="group flex items-center gap-4 rounded-xl px-3 py-3 transition-colors hover:bg-surface-2">
        <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${done ? "bg-good-soft text-good" : "bg-accent-soft text-accent"}`}>
          {done ? <CheckIcon className="h-5 w-5" /> : icon}
        </span>
        <span className="min-w-0 flex-1">
          <span className={`block font-semibold ${done ? "text-muted line-through" : ""}`}>{title}</span>
          <span className="block truncate text-sm text-muted">{detail}</span>
        </span>
        <span className="hidden text-sm tabular-nums text-muted sm:inline">{minutes}</span>
        <ArrowRightIcon className="h-4 w-4 shrink-0 text-muted transition-transform group-hover:translate-x-0.5" />
      </Link>
    </li>
  );
}

const DOT: Record<LessonStatus, string> = {
  completed: "bg-good",
  placed: "bg-good/50",
  in_progress: "bg-accent ring-4 ring-accent-soft",
  next: "bg-accent ring-4 ring-accent-soft",
  locked: "bg-line",
};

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
  const weak = (await listErrors(db, userId, { status: "active" })).slice(0, 3);
  const lastNote = await latestSessionNote(db, userId);

  const daysToExam = profile.examDate
    ? Math.round((new Date(`${profile.examDate}T00:00:00`).getTime() - new Date(`${localDate(now)}T00:00:00`).getTime()) / 86_400_000)
    : null;
  const next = path.next ? pathLesson(path.next.key) : null;
  const unit = path.levels.flatMap((l) => l.units).find((u) => u.lessons.some((l) => l.key === path.next?.key)) ?? null;
  const upcoming = next ? PATH.filter((l) => l.order > next.order).slice(0, 3) : [];
  const goal = dailyGoal(profile.preferredSessionMinutes);
  const doneToday = activity.answeredToday + activity.wordsReviewedToday;
  const weekTotal = activity.week.reduce((a, d) => a + d.answers + d.words, 0);
  const weekMax = Math.max(1, ...activity.week.map((d) => d.answers + d.words));

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-muted">{now.toLocaleDateString("en-CA", { weekday: "long", month: "long", day: "numeric" })}</p>
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Bonjour, {profile.displayName}</h1>
        </div>
        <div className="flex flex-wrap gap-2 text-sm">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 font-semibold ${activity.current > 0 ? "bg-warn-soft text-warn" : "bg-surface text-muted"}`}
            data-testid="streak"
            title="Days in a row with at least one answer or word review"
          >
            <FlameIcon className="h-4 w-4" />
            {activity.current} day{activity.current === 1 ? "" : "s"}
          </span>
          {daysToExam !== null && daysToExam >= 0 && (
            <span className="inline-flex items-center rounded-full bg-surface px-3 py-1.5 font-semibold text-muted">TCF in {daysToExam} days</span>
          )}
        </div>
      </header>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-8">
          {/* The one thing to do next. */}
          <section className="card overflow-hidden p-0" data-testid="today">
            <div className="space-y-5 bg-gradient-to-br from-accent-soft/70 to-transparent p-6 sm:p-8">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="font-semibold uppercase tracking-wide text-accent">{activeView ? "In progress" : "Today's plan"}</span>
                {unit && (
                  <span className="chip bg-surface">
                    {path.next?.level} · Unit {unit.number} · {unit.title}
                  </span>
                )}
              </div>
              <div className="space-y-2">
                <h2 className="text-2xl font-semibold sm:text-3xl">
                  {activeView ? "Pick up where you left off" : next ? `${path.next?.status === "in_progress" ? "Continue" : "Next lesson"}: ${next.title}` : "Keep your French sharp"}
                </h2>
                {next && <p className="max-w-2xl text-muted">{next.goal}</p>}
              </div>
              {unit && (
                <div className="flex flex-wrap items-center gap-3" aria-label="Lessons in this unit">
                  {unit.lessons.map((l) => (
                    <span key={l.key} className="flex items-center gap-2 text-sm" title={`${l.title} (${l.status})`}>
                      <span className={`h-2.5 w-2.5 rounded-full ${DOT[l.status]}`} />
                      <span className={l.key === path.next?.key ? "font-semibold" : "hidden text-muted xl:inline"}>{l.title}</span>
                    </span>
                  ))}
                </div>
              )}
              {activeView ? (
                <div className="space-y-3">
                  <div className="h-2 max-w-md rounded-full bg-surface">
                    <div
                      className="h-full rounded-full bg-accent"
                      style={{ width: `${activeView.progress.total ? Math.round((activeView.progress.done / activeView.progress.total) * 100) : 0}%` }}
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-4">
                    <Link href={`/session/${activeView.id}`} className="btn-primary btn-lg" data-testid="resume-session">
                      Continue <ArrowRightIcon className="h-5 w-5" />
                    </Link>
                    <span className="text-sm text-muted">
                      {activeView.plannedMinutes}-minute session · {activeView.progress.done}/{activeView.progress.total} done
                    </span>
                  </div>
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
            </div>
          </section>

          <section className="card space-y-2">
            <div className="flex items-baseline justify-between px-3">
              <h2 className="text-lg font-semibold">Today&apos;s plan</h2>
              <span className="text-sm text-muted">about {profile.preferredSessionMinutes} min</span>
            </div>
            <ul className="divide-y divide-line">
              {next && (
                <PlanItem
                  href={activeView ? `/session/${activeView.id}` : "/learn"}
                  icon={<BookIcon className="h-5 w-5" />}
                  title={<>{path.next?.status === "in_progress" ? "Finish" : "Learn"} {next.title}</>}
                  detail={`${next.titleEn} · lesson, practice and listening`}
                  minutes="10–15 min"
                />
              )}
              {due.totalDue > 0 && (
                <PlanItem
                  href="/reviews"
                  icon={<RepeatIcon className="h-5 w-5" />}
                  title={<>Review {due.totalDue} past mistake{due.totalDue > 1 ? "s" : ""}</>}
                  detail="Corrections come back until you get them right"
                  minutes={`${Math.max(2, due.totalDue)} min`}
                />
              )}
              <PlanItem
                href="/words"
                icon={<CardsIcon className="h-5 w-5" />}
                title={words.due > 0 ? `Review ${words.due} word${words.due > 1 ? "s" : ""}` : "Learn new words"}
                detail={words.due > 0 ? "Flashcards with native audio" : `${words.available} words waiting at your level`}
                minutes={words.due > 0 ? `${Math.max(2, Math.ceil(words.due / 4))} min` : "5 min"}
                done={words.due === 0 && activity.wordsReviewedToday > 0}
              />
              <PlanItem href="/practice" icon={<PencilIcon className="h-5 w-5" />} title="TCF writing task" detail="Exam-format task with a rubric estimate" minutes="15 min" />
            </ul>
          </section>

          <section className="card space-y-4">
            <div className="flex items-baseline justify-between">
              <h2 className="text-lg font-semibold">This week</h2>
              <span className="text-sm text-muted">{weekTotal} answers and word reviews</span>
            </div>
            {weekTotal === 0 && (
              <p className="text-sm text-muted">Your answers and word reviews will build up here day by day. Start today&apos;s lesson to add the first bar.</p>
            )}
            <div className={`grid ${weekTotal === 0 ? "h-16" : "h-36"} grid-cols-7 items-end gap-3`} role="img" aria-label={`Activity over the last 7 days: ${activity.week.map((d) => d.answers + d.words).join(", ")}`}>
              {activity.week.map((d) => {
                const n = d.answers + d.words;
                const today = d.day === localDate(now);
                return (
                  <div key={d.day} className="flex h-full flex-col items-center justify-end gap-1.5">
                    <span className="text-xs tabular-nums text-muted">{n > 0 ? n : ""}</span>
                    <div
                      className={`w-full max-w-10 rounded-t-lg ${n > 0 ? (today ? "bg-accent" : "bg-accent/45") : "bg-surface-2"}`}
                      style={{ height: `${n > 0 ? Math.max(8, Math.round((n / weekMax) * 100)) : 6}%` }}
                    />
                    <span className={`text-xs ${today ? "font-semibold text-text" : "text-muted"}`}>{DAY.format(new Date(`${d.day}T12:00:00`))}</span>
                  </div>
                );
              })}
            </div>
          </section>
        </div>

        <aside className="space-y-6 lg:col-span-4" aria-label="Your progress">
          <section className="card space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold">Daily goal</h2>
              <span className="text-sm tabular-nums text-muted">
                {Math.min(doneToday, goal)}/{goal}
              </span>
            </div>
            <div className="h-2.5 rounded-full bg-surface-2">
              <div className={`h-full rounded-full ${doneToday >= goal ? "bg-good" : "bg-accent"}`} style={{ width: `${Math.min(100, Math.round((doneToday / goal) * 100))}%` }} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Stat label="Streak" value={`${activity.current} d`} icon={<FlameIcon className="h-4 w-4" />} />
              <Stat label="Lessons" value={`${path.totals.done}/${path.totals.lessons}`} icon={<BookIcon className="h-4 w-4" />} />
              <Stat label="Words" value={words.total} icon={<CardsIcon className="h-4 w-4" />} />
              <Stat label="This week" value={weekTotal} icon={<CheckIcon className="h-4 w-4" />} />
            </div>
          </section>

          <Link href="/words" className="card group block space-y-3 transition-colors hover:border-accent/40" data-testid="words-card">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent-soft text-accent">
                <CardsIcon className="h-5 w-5" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{words.due > 0 ? `${words.due} word${words.due > 1 ? "s" : ""} to review` : "No words due"}</p>
                <p className="text-sm text-muted">{words.total} learning · native audio</p>
              </div>
              <ArrowRightIcon className="h-4 w-4 text-muted transition-transform group-hover:translate-x-0.5" />
            </div>
          </Link>

          {lastNote && (
            <section className="card space-y-1.5" data-testid="last-note">
              <h2 className="text-sm font-semibold text-muted">Your note from last time</h2>
              <p>{lastNote.note}</p>
            </section>
          )}

          <section className="card space-y-3" data-testid="weak-spots">
            <div className="flex items-baseline justify-between">
              <h2 className="text-lg font-semibold">Weak spots</h2>
              <Link href="/errors" className="text-sm font-semibold text-accent">
                All mistakes
              </Link>
            </div>
            {weak.length === 0 ? (
              <p className="text-sm text-muted">Your most frequent mistakes will show up here, with a way to practise them.</p>
            ) : (
              <ul className="space-y-2">
                {weak.map((e) => (
                  <li key={e.id} className="rounded-xl bg-surface-2 p-3 text-sm">
                    <span className="text-bad line-through">{e.original}</span> <span className="text-muted">→</span>{" "}
                    <span className="font-semibold text-good">{e.correction}</span>
                    <span className="ml-1 text-xs text-muted">×{e.failureCount}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <Link href="/learn" className="card group block space-y-3 transition-colors hover:border-accent/40" data-testid="path-card">
            <div className="flex items-baseline justify-between">
              <h2 className="text-lg font-semibold">Coming up</h2>
              <span className="text-sm text-muted">
                {path.totals.done}/{path.totals.lessons} lessons
              </span>
            </div>
            {next ? (
              <ol className="space-y-2 text-sm">
                <li className="flex items-center gap-2 font-semibold">
                  <span className="h-2.5 w-2.5 rounded-full bg-accent" />
                  {path.next?.status === "in_progress" ? "Continue" : "Next lesson"}: {next.title}
                  <span className="font-normal text-muted">· {next.level}</span>
                </li>
                {upcoming.map((l) => (
                  <li key={l.key} className="flex items-center gap-2 text-muted">
                    <LockIcon className="h-3 w-3" />
                    {l.title}
                  </li>
                ))}
              </ol>
            ) : (
              <p className="text-sm text-muted">Path complete.</p>
            )}
          </Link>
        </aside>
      </div>

      <p className="text-xs text-muted">
        Goal: NCLC {profile.targetNclc} in all four skills ·{" "}
        <Link href="/onboarding" className="underline">
          edit profile
        </Link>
      </p>
    </div>
  );
}
