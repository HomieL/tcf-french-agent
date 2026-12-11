import { and, desc, eq, gte, inArray, isNotNull, lte, sql } from "drizzle-orm";

import type { Db } from "@/lib/db/client";
import { attempts, lessonSessions, reviewItems, vocabCards, vocabReviews } from "@/lib/db/schema";
import { localDate } from "@/lib/dates";
import { studyStreak } from "@/lib/domain/streak";

/** The learner's most recent note to self from a session summary, if any. */
export async function latestSessionNote(db: Db, userId: string): Promise<{ note: string; localDate: string } | null> {
  const [row] = await db
    .select({ note: lessonSessions.note, localDate: lessonSessions.localDate })
    .from(lessonSessions)
    .where(and(eq(lessonSessions.userId, userId), isNotNull(lessonSessions.note)))
    .orderBy(desc(lessonSessions.createdAt))
    .limit(1);
  return row?.note ? { note: row.note, localDate: row.localDate } : null;
}

/** Answers a day that count as "today's goal met", by preferred session length (about one session's worth). */
export function dailyGoal(preferredMinutes: number): number {
  return preferredMinutes <= 15 ? 8 : preferredMinutes <= 30 ? 15 : 22;
}

/**
 * Streak, today's activity and the last 7 days, from what the learner did (graded answers and word reviews).
 * Nothing extra is tracked.
 */
export async function getActivity(db: Db, userId: string, now: Date) {
  const since = new Date(now.getTime() - 120 * 86_400_000);
  const answered = await db
    .select({ at: attempts.createdAt })
    .from(attempts)
    .where(and(eq(attempts.userId, userId), gte(attempts.createdAt, since), inArray(attempts.status, ["applied", "recorded"])));
  const reviewed = await db
    .select({ at: vocabReviews.reviewedAt })
    .from(vocabReviews)
    .where(and(eq(vocabReviews.userId, userId), gte(vocabReviews.reviewedAt, since)));
  const today = localDate(now);
  const days = [...answered, ...reviewed].map((r) => localDate(r.at));
  const week = Array.from({ length: 7 }, (_, i) => {
    const d = localDate(new Date(now.getTime() - (6 - i) * 86_400_000));
    return {
      day: d,
      answers: answered.filter((r) => localDate(r.at) === d).length,
      words: reviewed.filter((r) => localDate(r.at) === d).length,
    };
  });
  return {
    ...studyStreak(days, today),
    answeredToday: answered.filter((r) => localDate(r.at) === today).length,
    wordsReviewedToday: reviewed.filter((r) => localDate(r.at) === today).length,
    week,
  };
}

/** What the sidebar shows on every page: due counts, streak and today's goal. Cheap counts only. */
export async function getShellStats(db: Db, userId: string, preferredMinutes: number, now: Date) {
  const [words] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(vocabCards)
    .where(and(eq(vocabCards.userId, userId), lte(vocabCards.due, now)));
  const [reviews] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(reviewItems)
    .where(and(eq(reviewItems.userId, userId), lte(reviewItems.due, now)));
  const activity = await getActivity(db, userId, now);
  return {
    wordsDue: words?.n ?? 0,
    reviewsDue: reviews?.n ?? 0,
    streak: activity.current,
    today: activity.answeredToday + activity.wordsReviewedToday,
    goal: dailyGoal(preferredMinutes),
  };
}
export type ShellStats = Awaited<ReturnType<typeof getShellStats>>;
