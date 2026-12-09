import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";

import type { Db } from "@/lib/db/client";
import { exercises, modelRuns } from "@/lib/db/schema";
import { RoutedProvider } from "@/lib/llm";
import { MockProvider } from "@/lib/llm/mock";
import type { ExerciseGenerator } from "@/lib/llm/provider";
import { planSession } from "@/lib/services/sessions";
import { T0, USER, freshDb, onboard } from "./helpers";

/** A generator that behaves like Gemini: serves valid items (borrowed from the mock) tagged as gemini. */
function fakeGemini(fail = false): ExerciseGenerator {
  const mock = new MockProvider();
  return {
    name: "gemini",
    model: "gemini-fake",
    async generateExercises(req) {
      if (fail) throw new Error("Gemini API error 429: quota");
      const r = await mock.generateExercises(req);
      // Make prompts unique so they count as new generated content rather than bank repeats.
      r.output.exercises = r.output.exercises.map((e, i) => ({ ...e, prompt: `${e.prompt} (${req.concept.key} ${i})` }));
      return { ...r, model: "gemini-fake", provider: "gemini" };
    },
  };
}

describe("routed exercise generation", () => {
  let db: Db;
  beforeEach(async () => {
    db = await freshDb();
    await onboard(db);
  });

  it("labels Gemini items as generated and records the runs under gemini", async () => {
    await planSession(db, new RoutedProvider(new MockProvider(), fakeGemini()), USER, { minutes: 15 }, T0);
    const runs = await db.select().from(modelRuns).where(eq(modelRuns.purpose, "generate_exercises"));
    expect(runs.length).toBeGreaterThan(0);
    expect(runs.every((r) => r.provider === "gemini" && r.model === "gemini-fake" && r.costUsd === 0)).toBe(true);
    const generated = await db.select().from(exercises).where(eq(exercises.sourceType, "generated"));
    expect(generated.length).toBeGreaterThan(0);
  });

  it("still builds the session from the bank when Gemini fails, and records the failure under gemini", async () => {
    const view = await planSession(db, new RoutedProvider(new MockProvider(), fakeGemini(true)), USER, { minutes: 15 }, T0);
    expect(view.progress.total).toBeGreaterThan(0);
    const runs = await db.select().from(modelRuns).where(eq(modelRuns.purpose, "generate_exercises"));
    expect(runs.length).toBeGreaterThan(0);
    expect(runs.every((r) => r.provider === "gemini" && r.status === "error")).toBe(true);
  });
});
