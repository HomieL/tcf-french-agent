import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";

import type { Db } from "@/lib/db/client";
import { authUsers, reviewItems } from "@/lib/db/schema";
import { submitExerciseAttempt } from "@/lib/services/attempts";
import { upsertProfile } from "@/lib/services/profile";
import { getProductMetrics, loadLearnerActivity } from "@/lib/services/product-metrics";
import { completeReview } from "@/lib/services/reviews";
import { startWritingTask, submitWritingTask } from "@/lib/services/tcf-writing";
import { PROFILE, ScriptedProvider, T0, days, evaluation, freshDb, insertExercises } from "./helpers";

const FILL = { type: "fill_blank" as const, instructions: "Complétez.", prompt: "Hier, nous ___ (aller) au parc.", acceptedAnswers: ["sommes allés"] };

let db: Db;
let provider: ScriptedProvider;

beforeEach(async () => {
  db = await freshDb();
  provider = new ScriptedProvider();
  provider.analyze = async () => evaluation([{ original: "avons allé", correction: "sommes allés" }]);
});

const account = (id: string, createdAt: Date, isAnonymous = true) =>
  db.insert(authUsers).values({ id, name: id, email: `${id}@test.invalid`, isAnonymous, createdAt, updatedAt: createdAt });

describe("product metrics from the learner tables", () => {
  it("derives start, first answer, completed sessions and active days from what learners did", async () => {
    // Answers on day 0 (wrong, so a review is created), reviews it on day 1, then signs up on day 3.
    await account("ana", days(3), false);
    await upsertProfile(db, "ana", PROFILE, T0);
    const { ids } = await insertExercises(db, [{ content: FILL }], "ana");
    await submitExerciseAttempt(db, provider, "ana", { exerciseId: ids[0], response: "avons allé" }, T0);
    const [item] = await db.select().from(reviewItems).where(eq(reviewItems.userId, "ana"));
    await completeReview(db, provider, "ana", item.id, { response: "Hier, nous sommes allés au parc." }, days(1));

    // Starts as a guest and never gets past onboarding.
    await account("bo", T0);

    // Only submits one TCF writing task (too short: no model call), on day 2.
    await account("cy", days(2));
    await upsertProfile(db, "cy", PROFILE, days(2));
    const { exerciseId } = await startWritingTask(db, "cy", "t1-nouveau-voisin", days(2));
    await submitWritingTask(db, provider, "cy", { exerciseId, text: "Bonjour." }, days(2));

    // Learner data with no account (deleted or test rows) is ignored.
    await upsertProfile(db, "orphan", PROFILE, T0);

    const activity = Object.fromEntries((await loadLearnerActivity(db)).map((a) => [a.userId, a]));
    expect(Object.keys(activity).sort()).toEqual(["ana", "bo", "cy"]);
    expect(activity.ana).toMatchObject({ isGuest: false, profileCreatedAt: T0, firstAnswerAt: T0 });
    expect(new Set(activity.ana.activeDays)).toEqual(new Set(["2026-09-24", "2026-09-25"]));
    expect(activity.bo).toMatchObject({ profileCreatedAt: null, firstAnswerAt: null, activeDays: [] });
    expect(activity.cy.activeDays).toContain("2026-09-26");

    const m = await getProductMetrics(db, days(10));
    // ana's one-exercise session completed when she answered it.
    expect(m.funnel).toEqual({ started: 3, onboarded: 2, answered: 2, completedSession: 1, signedUp: 1 });
    // ana answered on her start day and came back on day 1; cy's first answer was her writing task.
    expect(m.activated).toEqual({ eligible: 3, count: 2, rate: 2 / 3 });
    expect(m.d1).toEqual({ eligible: 3, count: 1, rate: 1 / 3 });
    expect(m.w1).toEqual({ eligible: 3, count: 1, rate: 1 / 3 });
  });
});
