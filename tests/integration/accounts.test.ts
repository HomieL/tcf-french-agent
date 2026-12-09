import { eq } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

import { buildAuth } from "@/lib/auth";
import type { Db } from "@/lib/db/client";
import { learnerProfiles, modelRuns } from "@/lib/db/schema";
import { transferLearnerData } from "@/lib/services/accounts";
import { submitExerciseAttempt } from "@/lib/services/attempts";
import { checkBudget, startOfUtcDay } from "@/lib/services/budget";
import { listErrors } from "@/lib/services/error-library";
import { getProfile } from "@/lib/services/profile";
import { listDueReviews } from "@/lib/services/reviews";
import { ScriptedProvider, T0, days, evaluation, freshDb, insertExercises, onboard } from "./helpers";

const FILL = {
  type: "fill_blank" as const,
  instructions: "Complétez la phrase.",
  prompt: "Hier, nous ___ (aller) au cinéma.",
  acceptedAnswers: ["sommes allés"],
};

let db: Db;
let provider: ScriptedProvider;

beforeEach(async () => {
  db = await freshDb();
  provider = new ScriptedProvider();
  provider.analyze = async () => evaluation([{ original: "avons allé", correction: "sommes allés" }]);
});

/** Give a learner a profile, one recorded error with a review card, and a model run. */
async function practiced(userId: string) {
  await onboard(db, userId);
  const { ids } = await insertExercises(db, [{ content: FILL }], userId);
  await submitExerciseAttempt(db, provider, userId, { exerciseId: ids[0], response: "avons allé" }, T0);
}

describe("transferLearnerData", () => {
  it("moves a guest's whole learner model onto a fresh account", async () => {
    await practiced("guest");
    expect(await transferLearnerData(db, "guest", "account")).toBe("moved");

    expect(await getProfile(db, "guest")).toBeNull();
    expect(await getProfile(db, "account")).not.toBeNull();
    expect(await listErrors(db, "account")).toHaveLength(1);
    expect((await listDueReviews(db, "account", days(2))).totalDue).toBe(1);
    expect(await listErrors(db, "guest")).toHaveLength(0);
  });

  it("keeps the account's data when it already has a learner model, and discards the guest's", async () => {
    await practiced("guest");
    await onboard(db, "account");
    expect(await transferLearnerData(db, "guest", "account")).toBe("discarded");

    expect(await getProfile(db, "guest")).toBeNull();
    expect(await listErrors(db, "account")).toHaveLength(0);
    expect(await listErrors(db, "guest")).toHaveLength(0);
  });

  it("always moves model-run telemetry so spend keeps counting", async () => {
    await practiced("guest");
    await onboard(db, "account");
    await transferLearnerData(db, "guest", "account");
    const runs = await db.select().from(modelRuns).where(eq(modelRuns.userId, "account"));
    expect(runs.length).toBeGreaterThan(0);
  });

  it("is a no-op for a guest who never onboarded", async () => {
    expect(await transferLearnerData(db, "guest", "account")).toBe("nothing_to_move");
    expect(await transferLearnerData(db, "same", "same")).toBe("nothing_to_move");
  });
});

describe("checkBudget", () => {
  const limits = { guestDailyUsd: 0.25, userDailyUsd: 1, globalDailyUsd: 2 };
  const now = new Date("2026-09-24T15:00:00Z");

  async function spend(userId: string, costUsd: number, opts: { provider?: string; at?: Date } = {}) {
    await db.insert(modelRuns).values({
      id: crypto.randomUUID(),
      userId,
      purpose: "analyze_response",
      provider: opts.provider ?? "anthropic",
      model: "claude-opus-5",
      promptVersion: "test",
      status: "ok",
      latencyMs: 100,
      costUsd,
      createdAt: opts.at ?? now,
    });
  }

  it("allows a user under every cap", async () => {
    await spend("u1", 0.1);
    const d = await checkBudget(db, { userId: "u1", isGuest: true, now, limits });
    expect(d).toMatchObject({ allowed: true, userSpentUsd: 0.1, globalSpentUsd: 0.1 });
  });

  it("applies the lower cap to guests than to signed-in users", async () => {
    await spend("u1", 0.3);
    expect(await checkBudget(db, { userId: "u1", isGuest: true, now, limits })).toMatchObject({ allowed: false, reason: "user_limit" });
    expect(await checkBudget(db, { userId: "u1", isGuest: false, now, limits })).toMatchObject({ allowed: true });
  });

  it("stops everyone once the global cap is reached", async () => {
    await spend("a", 1);
    await spend("b", 1);
    expect(await checkBudget(db, { userId: "fresh", isGuest: false, now, limits })).toMatchObject({ allowed: false, reason: "global_limit" });
  });

  it("ignores mock runs and yesterday's spend", async () => {
    await spend("u1", 5, { provider: "mock" });
    await spend("u1", 5, { at: new Date(startOfUtcDay(now).getTime() - 1) });
    expect(await checkBudget(db, { userId: "u1", isGuest: true, now, limits })).toMatchObject({ allowed: true, userSpentUsd: 0, globalSpentUsd: 0 });
  });
});

describe("Better Auth wiring", () => {
  beforeAll(() => {
    process.env.BETTER_AUTH_SECRET = "test-secret-at-least-32-characters-long!!";
    process.env.BETTER_AUTH_URL = "http://localhost:3000";
    process.env.AUTH_RATE_LIMIT = "off";
  });

  const cookieFrom = (headers: Headers) =>
    headers
      .getSetCookie()
      .map((c) => c.split(";")[0])
      .join("; ");

  it("a guest who signs up keeps their practice history under the new account", async () => {
    const auth = buildAuth(db);
    const guest = await auth.api.signInAnonymous({ returnHeaders: true });
    const guestCookie = new Headers({ cookie: cookieFrom(guest.headers) });
    const guestSession = await auth.api.getSession({ headers: guestCookie });
    expect(guestSession?.user.isAnonymous).toBe(true);
    const guestId = guestSession!.user.id;

    await practiced(guestId);

    const signedUp = await auth.api.signUpEmail({
      body: { name: "Homie", email: "homie@example.com", password: "correct-horse-1" },
      headers: guestCookie,
      returnHeaders: true,
    });
    const session = await auth.api.getSession({ headers: new Headers({ cookie: cookieFrom(signedUp.headers) }) });
    expect(session?.user.isAnonymous).toBeFalsy();
    const accountId = session!.user.id;
    expect(accountId).not.toBe(guestId);

    expect(await listErrors(db, accountId)).toHaveLength(1);
    const [profile] = await db.select().from(learnerProfiles).where(eq(learnerProfiles.userId, accountId));
    expect(profile).toBeDefined();
    expect(await getProfile(db, guestId)).toBeNull();
  });
});
