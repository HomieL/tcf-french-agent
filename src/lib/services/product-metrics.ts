import { count, eq, min, sql } from "drizzle-orm";

import type { Db } from "@/lib/db/client";
import { attempts, authUsers, learnerProfiles, lessonSessions, reviewItems, reviewLogs, writingAssessments } from "@/lib/db/schema";
import { computeProductMetrics, type LearnerActivity, type ProductMetrics } from "@/lib/domain/product-metrics";

const utcDayOf = (col: unknown) => sql<string>`to_char(${col} at time zone 'UTC', 'YYYY-MM-DD')`;

/**
 * One activity summary per account, read from the learner tables (see domain/product-metrics.ts
 * for the definitions). Deleted accounts are gone from these tables, so they are not counted.
 */
export async function loadLearnerActivity(db: Db): Promise<LearnerActivity[]> {
  const [users, profiles, firstAnswers, firstWritings, sessions, answerDays, reviewDays, writingDays] = await Promise.all([
    db.select({ id: authUsers.id, isGuest: authUsers.isAnonymous, createdAt: authUsers.createdAt }).from(authUsers),
    db.select({ userId: learnerProfiles.userId, createdAt: learnerProfiles.createdAt }).from(learnerProfiles),
    db.select({ userId: attempts.userId, at: min(attempts.createdAt) }).from(attempts).groupBy(attempts.userId),
    // A writing task rated « A1 non atteint » is stored without an attempt, so writing counts separately.
    db.select({ userId: writingAssessments.userId, at: min(writingAssessments.createdAt) }).from(writingAssessments).groupBy(writingAssessments.userId),
    db
      .select({ userId: lessonSessions.userId, n: count() })
      .from(lessonSessions)
      .where(eq(lessonSessions.status, "completed"))
      .groupBy(lessonSessions.userId),
    db.selectDistinct({ userId: attempts.userId, day: utcDayOf(attempts.createdAt) }).from(attempts),
    db
      .selectDistinct({ userId: reviewItems.userId, day: utcDayOf(reviewLogs.reviewedAt) })
      .from(reviewLogs)
      .innerJoin(reviewItems, eq(reviewItems.id, reviewLogs.reviewItemId)),
    db.selectDistinct({ userId: writingAssessments.userId, day: utcDayOf(writingAssessments.createdAt) }).from(writingAssessments),
  ]);

  const profileAt = new Map(profiles.map((p) => [p.userId, p.createdAt]));
  const firstAt = new Map<string, Date>();
  for (const { userId, at } of [...firstAnswers, ...firstWritings]) {
    const prev = firstAt.get(userId);
    if (at && (!prev || at < prev)) firstAt.set(userId, at);
  }
  const completed = new Map(sessions.map((s) => [s.userId, s.n]));
  const days = new Map<string, string[]>();
  for (const { userId, day } of [...answerDays, ...reviewDays, ...writingDays]) days.set(userId, [...(days.get(userId) ?? []), day]);

  return users.map((u) => ({
    userId: u.id,
    accountCreatedAt: u.createdAt,
    isGuest: Boolean(u.isGuest),
    profileCreatedAt: profileAt.get(u.id) ?? null,
    firstAnswerAt: firstAt.get(u.id) ?? null,
    completedSessions: completed.get(u.id) ?? 0,
    activeDays: days.get(u.id) ?? [],
  }));
}

export async function getProductMetrics(db: Db, now = new Date(), windowDays = 28): Promise<ProductMetrics> {
  return computeProductMetrics(await loadLearnerActivity(db), now, windowDays);
}
