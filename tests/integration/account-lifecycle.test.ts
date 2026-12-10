import { eq } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

import { buildAuth } from "@/lib/auth";
import type { Db } from "@/lib/db/client";
import {
  appErrors,
  attempts,
  authAccounts,
  authUsers,
  errorOccurrences,
  exercises,
  feedbackReports,
  learnerErrors,
  learnerProfiles,
  lessonSessions,
  masteryStates,
  modelRuns,
  reviewItems,
  writingAssessments,
} from "@/lib/db/schema";
import { DELETED_USER_ID, deleteLearnerData, exportLearnerData } from "@/lib/services/accounts";
import { submitExerciseAttempt } from "@/lib/services/attempts";
import { recordAppError } from "@/lib/services/error-log";
import { submitFeedbackReport } from "@/lib/services/feedback-reports";
import { startWritingTask, submitWritingTask } from "@/lib/services/tcf-writing";
import { ScriptedProvider, T0, evaluation, freshDb, insertExercises, onboard } from "./helpers";

const FILL = { type: "fill_blank" as const, instructions: "Complétez.", prompt: "Hier, nous ___ (aller) au parc.", acceptedAnswers: ["sommes allés"] };

let db: Db;
let provider: ScriptedProvider;

beforeEach(async () => {
  db = await freshDb();
  provider = new ScriptedProvider();
  provider.analyze = async () => evaluation([{ original: "avons allé", correction: "sommes allés" }]);
});

/** A learner with rows in every learner table: profile, session, attempt, error + review, writing, model runs. */
async function fullLearner(userId: string) {
  await onboard(db, userId);
  const { ids } = await insertExercises(db, [{ content: FILL }], userId);
  await submitExerciseAttempt(db, provider, userId, { exerciseId: ids[0], response: "avons allé" }, T0);
  const { exerciseId } = await startWritingTask(db, userId, "t1-nouveau-voisin", T0);
  await submitWritingTask(db, provider, userId, { exerciseId, text: "Bonjour, je suis votre voisine." }, T0);
  await submitFeedbackReport(db, userId, { kind: "bug", message: "The timer froze.", pagePath: "/session" }, T0);
}

async function counts(userId: string) {
  const n = async (table: typeof learnerProfiles | typeof lessonSessions | typeof exercises | typeof attempts | typeof learnerErrors | typeof masteryStates | typeof reviewItems | typeof writingAssessments | typeof feedbackReports | typeof modelRuns) =>
    (await db.select().from(table).where(eq(table.userId, userId))).length;
  return {
    profiles: await n(learnerProfiles),
    sessions: await n(lessonSessions),
    exercises: await n(exercises),
    attempts: await n(attempts),
    errors: await n(learnerErrors),
    mastery: await n(masteryStates),
    reviews: await n(reviewItems),
    writing: await n(writingAssessments),
    reports: await n(feedbackReports),
    modelRuns: await n(modelRuns),
  };
}

describe("deleteLearnerData", () => {
  it("removes every learner table, anonymizes model runs, and leaves other learners alone", async () => {
    await fullLearner("leaving");
    await fullLearner("staying");
    const before = await counts("leaving");
    expect(Object.values(before).every((v) => v > 0)).toBe(true);

    await db.transaction((tx) => deleteLearnerData(tx, "leaving"));

    expect(Object.values(await counts("leaving")).every((v) => v === 0)).toBe(true);
    expect((await db.select().from(errorOccurrences)).length).toBe((await db.select().from(learnerErrors)).length);
    expect((await db.select().from(modelRuns).where(eq(modelRuns.userId, DELETED_USER_ID))).length).toBe(before.modelRuns);
    expect(Object.values(await counts("staying")).every((v) => v > 0)).toBe(true);
  });
});

describe("exportLearnerData", () => {
  it("includes the whole learner model and no auth secrets", async () => {
    await fullLearner("u1");
    const data = await exportLearnerData(db, "u1");
    expect(data.format).toBe("tcf-coach-export-v1");
    expect(data.profile?.userId).toBe("u1");
    expect(data.attempts.length).toBeGreaterThan(0);
    expect(data.errors).toHaveLength(1);
    expect(data.errorOccurrences).toHaveLength(1);
    expect(data.reviews).toHaveLength(1);
    expect(data.writingAssessments).toHaveLength(1);
    expect(data.feedbackReports).toHaveLength(1);
    expect(data.modelRuns.length).toBeGreaterThan(0);
    const json = JSON.stringify(data);
    expect(json).not.toMatch(/password|access_token|refresh_token/i);
  });
});

describe("account deletion through Better Auth", () => {
  beforeAll(() => {
    process.env.BETTER_AUTH_SECRET = "test-secret-at-least-32-characters-long!!";
    process.env.BETTER_AUTH_URL = "http://localhost:3000";
    process.env.AUTH_RATE_LIMIT = "off";
  });
  const cookieFrom = (h: Headers) =>
    h
      .getSetCookie()
      .map((c) => c.split(";")[0])
      .join("; ");

  it("an email user must give the right password; then the account and all learning data are gone", async () => {
    const auth = buildAuth(db);
    const signUp = await auth.api.signUpEmail({ body: { name: "Lin", email: "lin@example.com", password: "correct-horse-1" }, returnHeaders: true });
    const headers = new Headers({ cookie: cookieFrom(signUp.headers) });
    const userId = (await auth.api.getSession({ headers }))!.user.id;
    await fullLearner(userId);

    await expect(auth.api.deleteUser({ body: { password: "wrong-password" }, headers })).rejects.toMatchObject({ body: { code: "INVALID_PASSWORD" } });
    expect((await counts(userId)).profiles).toBe(1);

    await auth.api.deleteUser({ body: { password: "correct-horse-1" }, headers });
    expect(await db.select().from(authUsers).where(eq(authUsers.id, userId))).toHaveLength(0);
    expect(await db.select().from(authAccounts).where(eq(authAccounts.userId, userId))).toHaveLength(0);
    expect(Object.values(await counts(userId)).every((v) => v === 0)).toBe(true);
    expect(await auth.api.getSession({ headers })).toBeNull();
  });

  it("a Google/GitHub-only account (no password) can delete with a fresh session", async () => {
    const auth = buildAuth(db);
    const signUp = await auth.api.signUpEmail({ body: { name: "Ana", email: "ana@example.com", password: "correct-horse-1" }, returnHeaders: true });
    const headers = new Headers({ cookie: cookieFrom(signUp.headers) });
    const userId = (await auth.api.getSession({ headers }))!.user.id;
    // Remove the password credential so the account looks like a social-only sign-in.
    await db.delete(authAccounts).where(eq(authAccounts.userId, userId));
    await fullLearner(userId);

    await auth.api.deleteUser({ body: {}, headers });
    expect(await db.select().from(authUsers).where(eq(authUsers.id, userId))).toHaveLength(0);
    expect((await counts(userId)).profiles).toBe(0);
  });

  it("a guest with a fresh session can delete without a password", async () => {
    const auth = buildAuth(db);
    const guest = await auth.api.signInAnonymous({ returnHeaders: true });
    const headers = new Headers({ cookie: cookieFrom(guest.headers) });
    const userId = (await auth.api.getSession({ headers }))!.user.id;
    await fullLearner(userId);

    await auth.api.deleteUser({ body: {}, headers });
    expect(await db.select().from(authUsers).where(eq(authUsers.id, userId))).toHaveLength(0);
    expect((await counts(userId)).profiles).toBe(0);
  });
});

describe("recordAppError", () => {
  it("stores route without query string, message and stack, and never throws", async () => {
    await recordAppError(db, { source: "api", route: "/api/attempts?token=secret", method: "POST", error: new Error("boom") });
    const [row] = await db.select().from(appErrors);
    expect(row).toMatchObject({ source: "api", route: "/api/attempts", method: "POST", message: "boom" });
    expect(row.stack).toContain("boom");

    const broken = { insert: () => { throw new Error("db down"); } } as unknown as Db;
    await expect(recordAppError(broken, { source: "render", route: "/", error: "x" })).resolves.toBeUndefined();
  });
});
