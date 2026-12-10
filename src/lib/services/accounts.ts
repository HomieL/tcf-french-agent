import { eq, inArray } from "drizzle-orm";

import type { Db, Tx } from "@/lib/db/client";
import {
  attempts,
  authUsers,
  errorOccurrences,
  exercises,
  feedbackReports,
  learnerErrors,
  learnerProfiles,
  lessonProgress,
  lessonSessions,
  masteryStates,
  modelRuns,
  reviewItems,
  vocabCards,
  vocabReviews,
  reviewLogs,
  writingAssessments,
} from "@/lib/db/schema";

/** Every learner table keyed by user id. Child rows (occurrences, review logs) hang off these by id. */
const LEARNER_TABLES = [
  learnerProfiles,
  lessonProgress,
  vocabCards,
  vocabReviews,
  lessonSessions,
  exercises,
  attempts,
  learnerErrors,
  masteryStates,
  reviewItems,
  writingAssessments,
  feedbackReports,
] as const;

/** What a deleted user's model-run telemetry is re-keyed to: kept for spend caps and latency stats. */
export const DELETED_USER_ID = "deleted-user";

/**
 * Delete everything a learner wrote or the app learned about them. Children go before parents;
 * cascades remove error occurrences and review logs. Model runs are not deleted but anonymized:
 * they hold no learner text, and deleting them would let someone reset the global spend cap.
 */
export async function deleteLearnerData(tx: Tx, userId: string, opts: { keepModelRuns?: boolean } = {}): Promise<void> {
  await tx.delete(feedbackReports).where(eq(feedbackReports.userId, userId));
  await tx.delete(writingAssessments).where(eq(writingAssessments.userId, userId));
  await tx.delete(reviewItems).where(eq(reviewItems.userId, userId));
  await tx.delete(learnerErrors).where(eq(learnerErrors.userId, userId));
  await tx.delete(masteryStates).where(eq(masteryStates.userId, userId));
  await tx.delete(lessonProgress).where(eq(lessonProgress.userId, userId));
  await tx.delete(vocabReviews).where(eq(vocabReviews.userId, userId));
  await tx.delete(vocabCards).where(eq(vocabCards.userId, userId));
  await tx.delete(attempts).where(eq(attempts.userId, userId));
  await tx.delete(exercises).where(eq(exercises.userId, userId));
  await tx.delete(lessonSessions).where(eq(lessonSessions.userId, userId));
  await tx.delete(learnerProfiles).where(eq(learnerProfiles.userId, userId));
  if (!opts.keepModelRuns) await tx.update(modelRuns).set({ userId: DELETED_USER_ID }).where(eq(modelRuns.userId, userId));
}

export type TransferOutcome = "moved" | "discarded" | "nothing_to_move";

/**
 * Called when a guest signs in or signs up. If the account has no learner data yet, the guest's
 * history moves over wholesale. If the account already has a profile, merging two learner models
 * would corrupt mastery and review state, so the account's data wins and the guest's is discarded.
 * Model runs always move: they are cost telemetry and must keep counting against budgets.
 */
export async function transferLearnerData(db: Db, fromUserId: string, toUserId: string): Promise<TransferOutcome> {
  if (fromUserId === toUserId) return "nothing_to_move";
  return db.transaction(async (tx) => {
    await tx.update(modelRuns).set({ userId: toUserId }).where(eq(modelRuns.userId, fromUserId));

    const [guestProfile] = await tx.select({ id: learnerProfiles.userId }).from(learnerProfiles).where(eq(learnerProfiles.userId, fromUserId));
    if (!guestProfile) return "nothing_to_move";

    const [existing] = await tx.select({ id: learnerProfiles.userId }).from(learnerProfiles).where(eq(learnerProfiles.userId, toUserId));
    if (existing) {
      // Reports are about the app, not the learner model: keep them with the account that sent them.
      await tx.update(feedbackReports).set({ userId: toUserId }).where(eq(feedbackReports.userId, fromUserId));
      await deleteLearnerData(tx, fromUserId, { keepModelRuns: true });
      return "discarded";
    }

    for (const table of LEARNER_TABLES) {
      await tx.update(table).set({ userId: toUserId }).where(eq(table.userId, fromUserId));
    }
    return "moved";
  });
}

/**
 * Everything stored about a learner, as plain JSON (design doc: learners can export their history).
 * Auth secrets (password hashes, OAuth tokens, sessions) are never included.
 */
export async function exportLearnerData(db: Db, userId: string) {
  const [user] = await db
    .select({ id: authUsers.id, name: authUsers.name, email: authUsers.email, isGuest: authUsers.isAnonymous, createdAt: authUsers.createdAt })
    .from(authUsers)
    .where(eq(authUsers.id, userId));
  const errors = await db.select().from(learnerErrors).where(eq(learnerErrors.userId, userId));
  const reviews = await db.select().from(reviewItems).where(eq(reviewItems.userId, userId));
  const errorIds = errors.map((e) => e.id);
  const reviewIds = reviews.map((r) => r.id);
  return {
    exportedAt: new Date().toISOString(),
    format: "tcf-coach-export-v1",
    account: user ? { ...user, isGuest: Boolean(user.isGuest), email: user.isGuest ? null : user.email } : null,
    profile: (await db.select().from(learnerProfiles).where(eq(learnerProfiles.userId, userId)))[0] ?? null,
    sessions: await db.select().from(lessonSessions).where(eq(lessonSessions.userId, userId)),
    exercises: await db.select().from(exercises).where(eq(exercises.userId, userId)),
    attempts: await db.select().from(attempts).where(eq(attempts.userId, userId)),
    errors,
    errorOccurrences: errorIds.length ? await db.select().from(errorOccurrences).where(inArray(errorOccurrences.errorId, errorIds)) : [],
    mastery: await db.select().from(masteryStates).where(eq(masteryStates.userId, userId)),
    lessonProgress: await db.select().from(lessonProgress).where(eq(lessonProgress.userId, userId)),
    vocabCards: await db.select().from(vocabCards).where(eq(vocabCards.userId, userId)),
    vocabReviews: await db.select().from(vocabReviews).where(eq(vocabReviews.userId, userId)),
    reviews,
    reviewLogs: reviewIds.length ? await db.select().from(reviewLogs).where(inArray(reviewLogs.reviewItemId, reviewIds)) : [],
    writingAssessments: await db.select().from(writingAssessments).where(eq(writingAssessments.userId, userId)),
    feedbackReports: await db.select().from(feedbackReports).where(eq(feedbackReports.userId, userId)),
    modelRuns: await db.select().from(modelRuns).where(eq(modelRuns.userId, userId)),
  };
}
