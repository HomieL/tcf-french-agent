import { eq } from "drizzle-orm";

import type { Db } from "@/lib/db/client";
import {
  attempts,
  exercises,
  learnerErrors,
  learnerProfiles,
  lessonSessions,
  masteryStates,
  modelRuns,
  reviewItems,
  writingAssessments,
} from "@/lib/db/schema";

/** Every learner table keyed by user id. Child rows (occurrences, review logs) hang off these by id. */
const LEARNER_TABLES = [learnerProfiles, lessonSessions, exercises, attempts, learnerErrors, masteryStates, reviewItems, writingAssessments] as const;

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
      // Children before parents; cascades remove occurrences and review logs.
      await tx.delete(writingAssessments).where(eq(writingAssessments.userId, fromUserId));
      await tx.delete(reviewItems).where(eq(reviewItems.userId, fromUserId));
      await tx.delete(learnerErrors).where(eq(learnerErrors.userId, fromUserId));
      await tx.delete(masteryStates).where(eq(masteryStates.userId, fromUserId));
      await tx.delete(attempts).where(eq(attempts.userId, fromUserId));
      await tx.delete(exercises).where(eq(exercises.userId, fromUserId));
      await tx.delete(lessonSessions).where(eq(lessonSessions.userId, fromUserId));
      await tx.delete(learnerProfiles).where(eq(learnerProfiles.userId, fromUserId));
      return "discarded";
    }

    for (const table of LEARNER_TABLES) {
      await tx.update(table).set({ userId: toUserId }).where(eq(table.userId, fromUserId));
    }
    return "moved";
  });
}
