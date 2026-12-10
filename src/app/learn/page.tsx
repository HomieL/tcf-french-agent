import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";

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

const STATUS: Record<LessonStatus, { icon: string; label: string; className: string }> = {
  completed: { icon: "✓", label: "Done", className: "text-good" },
  placed: { icon: "✓", label: "Placed (counted as known)", className: "text-muted" },
  in_progress: { icon: "▸", label: "In progress", className: "text-accent" },
  next: { icon: "▸", label: "Up next", className: "text-accent" },
  locked: { icon: "·", label: "Locked", className: "text-muted" },
};

export default async function LearnPage() {
  await connection();
  const user = await requireUser();
  const db = await getDb();
  const profile = await getProfile(db, user.id);
  if (!profile) redirect("/onboarding");
  const overview = pathOverview(await loadPathState(db, user.id, profile.startingLevel as StartingLevel));

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Learning path</h1>
        <p className="text-sm text-muted">
          From zero to B2, the level the NCLC 7 target calls for. Each session teaches the next lesson once the previous one is solid,
          and keeps practising everything you have learned. {overview.totals.done}/{overview.totals.lessons} lessons done.
        </p>
      </div>

      {overview.next ? (
        <section className="card flex flex-wrap items-center justify-between gap-3" data-testid="path-next">
          <div>
            <p className="text-xs text-muted">
              {overview.next.status === "in_progress" ? "In progress" : "Up next"} · {overview.next.level} · {overview.next.unitTitle}
            </p>
            <p className="font-semibold">{overview.next.title}</p>
            <p className="text-sm text-muted">{overview.next.titleEn}</p>
          </div>
          <div className="flex gap-2">
            <Link href={`/learn/${overview.next.key}`} className="btn-ghost">
              Preview
            </Link>
            <Link href="/" className="btn-primary">
              Start today&apos;s session
            </Link>
          </div>
        </section>
      ) : (
        <section className="card text-sm">You have completed the whole path. Keep practising with sessions and TCF writing tasks.</section>
      )}

      {overview.levels.map((lv) => (
        <section key={lv.level} className="space-y-3" data-testid="path-level" data-level={lv.level}>
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="text-lg font-semibold">
              {lv.level} <span className="font-normal text-muted">· {LEVEL_NAME[lv.level] ?? ""}</span>
            </h2>
            <span className="text-sm tabular-nums text-muted">
              {lv.done}/{lv.lessons}
            </span>
          </div>
          <div className="h-1.5 rounded-full bg-surface-2">
            <div className="h-full rounded-full bg-accent" style={{ width: `${lv.lessons ? Math.round((lv.done / lv.lessons) * 100) : 0}%` }} />
          </div>
          {lv.units.map((u) => (
            <details key={u.key} className="card" open={u.lessons.some((l) => l.status === "next" || l.status === "in_progress")}>
              <summary className="cursor-pointer">
                <span className="font-medium">
                  Unit {u.number} · {u.title}
                </span>
                <span className="text-sm text-muted"> · {u.titleEn}</span>
              </summary>
              <div className="mt-3 space-y-3">
                <p className="text-sm text-muted">{u.situation}</p>
                <ul className="space-y-1">
                  {u.lessons.map((l) => {
                    const st = STATUS[l.status];
                    const open = l.status !== "locked";
                    return (
                      <li key={l.key} className="flex items-baseline gap-2 text-sm" data-testid="path-lesson" data-status={l.status}>
                        <span className={`w-4 shrink-0 text-center ${st.className}`} title={st.label} aria-label={st.label}>
                          {st.icon}
                        </span>
                        {open ? (
                          <Link href={`/learn/${l.key}`} className="underline-offset-2 hover:underline">
                            {l.title}
                          </Link>
                        ) : (
                          <span className="text-muted">{l.title}</span>
                        )}
                        <span className="text-muted">· {l.titleEn}</span>
                        <span className="ml-auto hidden text-xs text-muted sm:inline">{CATEGORY_LABEL[l.category] ?? l.category}</span>
                      </li>
                    );
                  })}
                </ul>
                <div className="text-sm">
                  <p className="font-medium">After this unit</p>
                  <ul className="ml-5 list-disc text-muted">
                    {u.canDo.map((c) => (
                      <li key={c}>{c}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </details>
          ))}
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
  );
}
