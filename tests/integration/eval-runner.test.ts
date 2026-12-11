import { describe, expect, it } from "vitest";

import { loadFeedbackSet } from "@/lib/eval/feedback-set";
import { EVAL_USER, percentile, reportMarkdown, runFeedbackEval } from "@/lib/eval/runner";
import { modelRuns } from "@/lib/db/schema";
import { MockProvider } from "@/lib/llm/mock";

import { freshDb, ScriptedProvider } from "./helpers";

describe("feedback eval runner", () => {
  it("offline: grades closed items only, never calls a model, and makes no false correction when confident", async () => {
    const set = await loadFeedbackSet();
    const db = await freshDb();
    const r = await runFeedbackEval({ db, set, grader: "offline", provider: null });
    const closed = set.cases.filter((c) => c.exercise.acceptedAnswers).length;
    expect(r.graded).toBe(closed);
    expect(r.paths.not_graded).toBe(set.cases.length - closed);
    expect(r.usage.modelCalls).toBe(0);
    expect(r.offline.coverage.numerator).toBeGreaterThan(0);
    expect(r.offline.falseCorrectionRate.numerator).toBe(0);
    expect(r.set.teacherReviewed).toBe(0);
    expect(reportMarkdown(r)).toContain("0 of 57 cases are teacher-reviewed");
  });

  it("routed: asks the model only for answers the offline analyzer cannot explain, and records its runs", async () => {
    const set = await loadFeedbackSet();
    const db = await freshDb();
    const provider = new ScriptedProvider();
    const r = await runFeedbackEval({ db, set, grader: "routed", provider });
    const notExplained = r.cases.filter((c) => c.offlineConfident === false).length;
    const writing = set.cases.filter((c) => !c.exercise.acceptedAnswers).length;
    expect(provider.analyzeCalls).toBe(notExplained + writing);
    expect(r.paths.offline).toBe(r.offline.coverage.numerator);
    const runs = await db.select().from(modelRuns);
    expect(runs).toHaveLength(provider.analyzeCalls);
    expect(runs.every((x) => x.userId === EVAL_USER)).toBe(true);
    expect(r.usage.modelCalls).toBe(runs.length);
  });

  it("model: falls back to what a learner would get when the model fails", async () => {
    const set = await loadFeedbackSet();
    const db = await freshDb();
    const provider = new ScriptedProvider();
    provider.analyze = async () => {
      throw new Error("down");
    };
    const r = await runFeedbackEval({ db, set: { ...set, cases: set.cases.slice(0, 3) }, grader: "model", provider });
    expect(r.paths.model_failed + r.paths.exact).toBe(3);
    expect(r.graded).toBe(3);
  });

  it("needs a provider for model graders", async () => {
    const set = await loadFeedbackSet();
    await expect(runFeedbackEval({ db: await freshDb(), set, grader: "model", provider: null })).rejects.toThrow(/needs a provider/);
    expect(new MockProvider().name).toBe("mock");
  });

  it("computes nearest-rank percentiles", () => {
    expect(percentile([], 50)).toBeNull();
    expect(percentile([5, 1, 3, 2, 4], 50)).toBe(3);
    expect(percentile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 95)).toBe(10);
  });
});
