import { and, eq, gte, inArray } from "drizzle-orm";

import type { Db } from "@/lib/db/client";
import { attempts, vocabReviews } from "@/lib/db/schema";
import { localDate } from "@/lib/dates";
import { studyStreak } from "@/lib/domain/streak";

/** Streak and today's activity, from what the learner did (graded answers, word reviews): no extra tracking. */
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
  return {
    ...studyStreak(days, today),
    answeredToday: answered.filter((r) => localDate(r.at) === today).length,
    wordsReviewedToday: reviewed.filter((r) => localDate(r.at) === today).length,
  };
}
