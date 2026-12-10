import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";

import type { Db } from "@/lib/db/client";
import { attempts, feedbackReports } from "@/lib/db/schema";
import { BadRequestError, NotFoundError, TooManyRequestsError } from "@/lib/errors";
import { transferLearnerData } from "@/lib/services/accounts";
import { submitExerciseAttempt } from "@/lib/services/attempts";
import { DAILY_REPORT_LIMIT, submitFeedbackReport } from "@/lib/services/feedback-reports";
import { ScriptedProvider, T0, evaluation, freshDb, insertExercises, onboard } from "./helpers";

const FILL = { type: "fill_blank" as const, instructions: "Complétez.", prompt: "Hier, nous ___ (aller) au parc.", acceptedAnswers: ["sommes allés"] };

let db: Db;
let provider: ScriptedProvider;

beforeEach(async () => {
  db = await freshDb();
  provider = new ScriptedProvider();
  provider.analyze = async () => evaluation([{ original: "avons allé", correction: "sommes allés" }]);
});

async function answer(userId: string) {
  await onboard(db, userId);
  const { ids } = await insertExercises(db, [{ content: FILL }], userId);
  await submitExerciseAttempt(db, provider, userId, { exerciseId: ids[0], response: "avons allé" }, T0);
  const [row] = await db.select({ id: attempts.id }).from(attempts).where(eq(attempts.userId, userId));
  return row.id;
}

describe("submitFeedbackReport", () => {
  it("stores a wrong-feedback report linked to the learner's own answer, with the path stripped of its query", async () => {
    const attemptId = await answer("u1");
    const { id } = await submitFeedbackReport(db, "u1", {
      kind: "wrong_feedback",
      message: "  « sommes allés » is what I wrote later  ",
      pagePath: "/session/abc?token=secret#x",
      attemptId,
    });
    const [row] = await db.select().from(feedbackReports).where(eq(feedbackReports.id, id));
    expect(row).toMatchObject({
      userId: "u1",
      kind: "wrong_feedback",
      message: "« sommes allés » is what I wrote later",
      pagePath: "/session/abc",
      attemptId,
      status: "open",
    });
  });

  it("rejects unknown kinds, empty messages and non-path page values", async () => {
    await expect(submitFeedbackReport(db, "u1", { kind: "spam", message: "hello" })).rejects.toBeInstanceOf(BadRequestError);
    await expect(submitFeedbackReport(db, "u1", { kind: "bug", message: "  a " })).rejects.toBeInstanceOf(BadRequestError);
    await expect(submitFeedbackReport(db, "u1", { kind: "bug", message: "x".repeat(2001) })).rejects.toBeInstanceOf(BadRequestError);
    await expect(submitFeedbackReport(db, "u1", undefined)).rejects.toBeInstanceOf(BadRequestError);

    const { id } = await submitFeedbackReport(db, "u1", { kind: "idea", message: "Dark mode", pagePath: "https://evil.example/x" });
    const [row] = await db.select().from(feedbackReports).where(eq(feedbackReports.id, id));
    expect(row.pagePath).toBeNull();
  });

  it("cannot attach a report to someone else's answer", async () => {
    const theirs = await answer("other");
    await expect(submitFeedbackReport(db, "u1", { kind: "wrong_feedback", message: "Looks wrong", attemptId: theirs })).rejects.toBeInstanceOf(
      NotFoundError,
    );
    expect(await db.select().from(feedbackReports)).toHaveLength(0);
  });

  it(`allows ${DAILY_REPORT_LIMIT} reports per learner per UTC day`, async () => {
    for (let i = 0; i < DAILY_REPORT_LIMIT; i++) await submitFeedbackReport(db, "u1", { kind: "bug", message: `bug ${i}` }, T0);
    await expect(submitFeedbackReport(db, "u1", { kind: "bug", message: "one more" }, T0)).rejects.toBeInstanceOf(TooManyRequestsError);
    // Other learners and the next day are unaffected.
    await expect(submitFeedbackReport(db, "u2", { kind: "bug", message: "mine" }, T0)).resolves.toHaveProperty("id");
    const tomorrow = new Date(T0.getTime() + 86_400_000);
    await expect(submitFeedbackReport(db, "u1", { kind: "bug", message: "new day" }, tomorrow)).resolves.toHaveProperty("id");
  });
});

describe("reports when a guest signs in", () => {
  it("move with the guest's data to a new account", async () => {
    await onboard(db, "guest");
    await submitFeedbackReport(db, "guest", { kind: "bug", message: "Button does nothing" });
    expect(await transferLearnerData(db, "guest", "account")).toBe("moved");
    expect(await db.select().from(feedbackReports).where(eq(feedbackReports.userId, "account"))).toHaveLength(1);
  });

  it("are kept even when the guest's learning data is discarded", async () => {
    await onboard(db, "account");
    const attemptId = await answer("guest");
    await submitFeedbackReport(db, "guest", { kind: "wrong_feedback", message: "Marked wrong", attemptId });
    expect(await transferLearnerData(db, "guest", "account")).toBe("discarded");
    const [row] = await db.select().from(feedbackReports).where(eq(feedbackReports.userId, "account"));
    expect(row.message).toBe("Marked wrong");
    expect(row.attemptId).toBeNull(); // the discarded answer is gone; the report survives
  });
});
