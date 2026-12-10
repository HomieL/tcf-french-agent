import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";

import { LessonContent } from "@/components/lesson-content";
import { pathLesson } from "@/lib/content/curriculum";
import { getDb } from "@/lib/db/client";
import type { StartingLevel } from "@/lib/domain/curriculum";
import { canOpenLesson, loadPathState, toPublicLesson } from "@/lib/services/curriculum";
import { getProfile } from "@/lib/services/profile";
import { requireUser } from "@/lib/session";

export default async function LessonPage({ params }: PageProps<"/learn/[key]">) {
  await connection();
  const user = await requireUser();
  const { key } = await params;
  const lesson = pathLesson(key);
  if (!lesson) notFound();
  const db = await getDb();
  const profile = await getProfile(db, user.id);
  if (!profile) redirect("/onboarding");
  const state = await loadPathState(db, user.id, profile.startingLevel as StartingLevel);
  if (!canOpenLesson(state, key)) redirect("/learn");
  const status = state.statuses.get(key);

  return (
    <div className="space-y-6">
      <Link href="/learn" className="text-sm text-muted hover:text-text">
        ← Learning path
      </Link>
      <article className="card">
        <LessonContent lesson={toPublicLesson(lesson)} headingLevel={1} />
      </article>
      <div className="card flex flex-wrap items-center justify-between gap-3 text-sm">
        <p className="text-muted">
          {status === "next"
            ? "This lesson and its practice come in your next session."
            : status === "in_progress"
              ? "Its practice continues in your next session."
              : "Practice for this lesson comes back in your sessions as drills and reviews."}
        </p>
        <Link href="/" className="btn-primary">
          Go to today&apos;s session
        </Link>
      </div>
    </div>
  );
}
