import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";

import { ArrowRightIcon, CheckIcon, LockIcon } from "@/components/icons";
import { CATEGORY_LABEL } from "@/components/lesson-content";
import { getDb } from "@/lib/db/client";
import type { LessonStatus, StartingLevel } from "@/lib/domain/curriculum";
import { loadPathState, pathOverview } from "@/lib/services/curriculum";
import { getProfile } from "@/lib/services/profile";
import { requireUser } from "@/lib/session";

const LEVEL_NAME: Record<string, string> = {
  A1: "Premiers pas · First steps",
  A2: "Se débrouiller · Getting by",
  B1: "Être autonome · Independent",
  B2: "Argumenter · Arguing a point",
};

const STATUS_LABEL: Record<LessonStatus, string> = {
  completed: "Done",
  placed: "Counted as known (your starting level)",
  in_progress: "In progress",
  next: "Up next",
  locked: "Locked",
};

function Node({ status }: { status: LessonStatus }) {
  if (status === "completed" || status === "placed")
    return (
      <span className={`flex h-8 w-8 items-center justify-center rounded-full ${status === "completed" ? "bg-good text-on-accent" : "bg-good-soft text-good"}`}>
        <CheckIcon className="h-4 w-4" />
      </span>
    );
  if (status === "next" || status === "in_progress")
    return (
      <span className="flex h-8 w-8 items-center justify-center rounded-full bg-accent text-on-accent ring-4 ring-accent-soft">
        <ArrowRightIcon className="h-4 w-4" />
      </span>
    );
  return (
    <span className="flex h-8 w-8 items-center justify-center rounded-full bg-surface-2 text-muted">
      <LockIcon className="h-3.5 w-3.5" />
    </span>
  );
}

export default async function LearnPage() {
  await connection();
  const user = await requireUser();
  const db = await getDb();
  const profile = await getProfile(db, user.id);
  if (!profile) redirect("/onboarding");
  const overview = pathOverview(await loadPathState(db, user.id, profile.startingLevel as StartingLevel));

  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-[220px_minmax(0,1fr)]">
      <nav aria-label="Levels" className="hidden lg:block">
        <div className="sticky top-8 space-y-1">
          <p className="mb-2 px-3 text-xs font-semibold uppercase tracking-wide text-muted">Levels</p>
          {overview.levels.map((lv) => (
            <a key={lv.level} href={`#level-${lv.level}`} className="block rounded-xl px-3 py-2 hover:bg-surface">
              <span className="flex items-baseline justify-between">
                <span className="font-semibold">{lv.level}</span>
                <span className="text-xs tabular-nums text-muted">
                  {lv.done}/{lv.lessons}
                </span>
              </span>
              <span className="block text-xs text-muted">{LEVEL_NAME[lv.level]?.split(" · ")[1]}</span>
              <span className="mt-1.5 block h-1.5 rounded-full bg-surface-2">
                <span className="block h-full rounded-full bg-good" style={{ width: `${lv.lessons ? Math.round((lv.done / lv.lessons) * 100) : 0}%` }} />
              </span>
            </a>
          ))}
        </div>
      </nav>
    <div className="min-w-0 space-y-8">
      <div className="space-y-1">
        <h1 className="text-3xl font-semibold tracking-tight">Your path</h1>
        <p className="text-muted">
          From zero to B2, the level NCLC 7 calls for. {overview.totals.done}/{overview.totals.lessons} lessons done.
        </p>
      </div>

      {overview.next ? (
        <section className="card flex flex-col gap-4 border-accent/30 p-6 sm:flex-row sm:items-center" data-testid="path-next">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold uppercase tracking-wide text-accent">
              {overview.next.status === "in_progress" ? "In progress" : "Up next"} · {overview.next.level}
            </p>
            <p className="text-2xl font-semibold">{overview.next.title}</p>
            <p className="text-muted">
              {overview.next.titleEn} · {overview.next.unitTitle}
            </p>
          </div>
          <div className="flex gap-2">
            <Link href={`/learn/${overview.next.key}`} className="btn-ghost">
              Preview
            </Link>
            <Link href="/" className="btn-primary">
              Start <ArrowRightIcon className="h-5 w-5" />
            </Link>
          </div>
        </section>
      ) : (
        <section className="card">You have completed the whole path. Keep practising with sessions, words and TCF writing tasks.</section>
      )}

      {overview.levels.map((lv) => (
        <section key={lv.level} id={`level-${lv.level}`} className="scroll-mt-8 space-y-4" data-testid="path-level" data-level={lv.level}>
          <div className="space-y-2">
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="text-xl font-semibold">
                {lv.level} <span className="font-normal text-muted">· {LEVEL_NAME[lv.level] ?? ""}</span>
              </h2>
              <span className="text-sm font-semibold tabular-nums text-muted">
                {lv.done}/{lv.lessons}
              </span>
            </div>
            <div className="h-2 rounded-full bg-surface-2">
              <div className="h-full rounded-full bg-good" style={{ width: `${lv.lessons ? Math.round((lv.done / lv.lessons) * 100) : 0}%` }} />
            </div>
          </div>

          <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
          {lv.units.map((u) => {
            const current = u.lessons.some((l) => l.status === "next" || l.status === "in_progress");
            const doneCount = u.lessons.filter((l) => l.status === "completed" || l.status === "placed").length;
            return (
              <details key={u.key} className={`card p-0 ${current ? "border-accent/40" : ""}`} open={current}>
                <summary className="flex cursor-pointer list-none items-center gap-3 p-5">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-surface-2 font-display font-semibold text-muted">{u.number}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">{u.title}</span>
                    <span className="block text-sm text-muted">{u.titleEn}</span>
                  </span>
                  <span className="text-sm tabular-nums text-muted">
                    {doneCount}/{u.lessons.length}
                  </span>
                </summary>
                <div className="space-y-4 border-t border-line px-5 pb-5 pt-4">
                  <p className="text-sm text-muted">{u.situation}</p>
                  <ol className="relative space-y-1">
                    {u.lessons.map((l, i) => {
                      const open = l.status !== "locked";
                      return (
                        <li key={l.key} className="relative flex items-center gap-3 py-1.5" data-testid="path-lesson" data-status={l.status}>
                          {i < u.lessons.length - 1 && <span className="absolute left-4 top-10 h-[calc(100%-1.5rem)] w-0.5 bg-line" aria-hidden="true" />}
                          <Node status={l.status} />
                          <span className="sr-only">{STATUS_LABEL[l.status]}:</span>
                          <div className="min-w-0 flex-1">
                            {open ? (
                              <Link href={`/learn/${l.key}`} className="font-semibold underline-offset-2 hover:underline">
                                {l.title}
                              </Link>
                            ) : (
                              <span className="font-semibold text-muted">{l.title}</span>
                            )}
                            <span className="block text-sm text-muted">
                              {l.titleEn} · {CATEGORY_LABEL[l.category] ?? l.category}
                            </span>
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                  <div className="rounded-xl bg-surface-2 p-3 text-sm">
                    <p className="font-semibold">After this unit</p>
                    <ul className="ml-5 list-disc text-muted">
                      {u.canDo.map((c) => (
                        <li key={c}>{c}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </details>
            );
          })}
          </div>
        </section>
      ))}

      <p className="text-xs text-muted">
        Lessons are original material ordered after the Eaquals/CIEP inventory of CEFR key content and Québec&apos;s programme-cadre for adult
        immigrants. They have not been reviewed by a teacher yet; CEFR levels order the material and are not an official NCLC
        equivalence. Starting level: {overview.start === "none" ? "from zero" : overview.start} (
        <Link href="/onboarding" className="underline">
          change
        </Link>
        ).
      </p>
    </div>
    </div>
  );
}
