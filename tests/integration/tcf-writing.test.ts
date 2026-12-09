import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";

import { nclcForScore, nclcRangeForScores, OFFICIAL_RULES } from "@/lib/content/official-rules";
import { TCF_WRITING_TASKS } from "@/lib/content/tcf-writing-tasks";
import type { Db } from "@/lib/db/client";
import { modelRuns, writingAssessments } from "@/lib/db/schema";
import { checkWritingTask } from "@/lib/domain/tcf-writing";
import { countWords } from "@/lib/domain/text";
import { BadRequestError, ConflictError, NotFoundError } from "@/lib/errors";
import { validateWritingAssessment, type RawWritingAssessment } from "@/lib/llm/writing-assessment";
import { transferLearnerData } from "@/lib/services/accounts";
import { listErrors } from "@/lib/services/error-library";
import { getOfficialRule } from "@/lib/services/official-rules";
import { getWritingTaskView, listWritingHistory, startWritingTask, submitWritingTask } from "@/lib/services/tcf-writing";
import { ScriptedProvider, T0, USER, evaluation, freshDb, onboard } from "./helpers";

const WRITING = OFFICIAL_RULES["ircc.nclc.tcf_canada"].value.writing;

function raw(overrides: Partial<RawWritingAssessment> = {}): RawWritingAssessment {
  return {
    dimensions: (["task", "coherence", "vocabulary", "grammar"] as const).map((key) => ({ key, level: 3, comment: "ok", evidence: [] })),
    estimated_score_low: 10,
    estimated_score_high: 12,
    confidence: 0.7,
    off_topic: false,
    strengths: ["clear"],
    next_steps: ["more connectors"],
    reasons: [],
    ...overrides,
  };
}

/** A text of exactly n words (every word counted by countWords). */
const words = (n: number) => Array.from({ length: n }, (_, i) => (i === 0 ? "Bonjour" : i % 10 === 9 ? "voisin." : "voisin")).join(" ");

describe("official rules (Layer 1)", () => {
  it("maps TCF writing scores to NCLC exactly as the IRCC table does", () => {
    expect(nclcForScore(WRITING, 3)).toBeNull();
    expect(nclcForScore(WRITING, 4)).toBe(4);
    expect(nclcForScore(WRITING, 6)).toBe(5);
    expect(nclcForScore(WRITING, 9)).toBe(6);
    expect(nclcForScore(WRITING, 10)).toBe(7);
    expect(nclcForScore(WRITING, 11)).toBe(7);
    expect(nclcForScore(WRITING, 12)).toBe(8);
    expect(nclcForScore(WRITING, 15)).toBe(9);
    expect(nclcForScore(WRITING, 16)).toBe(10);
    expect(nclcForScore(WRITING, 20)).toBe(10);
    expect(nclcRangeForScores(WRITING, 9, 12)).toEqual({ low: 6, high: 8 });
  });

  it("every band is contiguous from 4 to 20, so no score falls between bands", () => {
    for (let s = 4; s <= 20; s++) expect(nclcForScore(WRITING, s)).not.toBeNull();
  });

  it("is seeded with provenance and read by exact key", async () => {
    const db = await freshDb();
    const rule = await getOfficialRule(db, "tcf_canada.ee.tasks");
    expect(rule.publisher).toBe("France Éducation international");
    expect(rule.sourceUrl).toMatch(/^https:\/\/www\.france-education-international\.fr\//);
    expect(rule.value.tasks.map((t) => [t.minWords, t.maxWords])).toEqual([
      [60, 120],
      [120, 150],
      [120, 180],
    ]);
    expect((await getOfficialRule(db, "ircc.nclc.tcf_canada")).publisher).toBe("IRCC");
  });

  it("every bank task has a matching official task rule", () => {
    const numbers = new Set(OFFICIAL_RULES["tcf_canada.ee.tasks"].value.tasks.map((t) => t.task));
    for (const t of TCF_WRITING_TASKS) expect(numbers.has(t.task)).toBe(true);
    for (const t of TCF_WRITING_TASKS.filter((x) => x.task === 3)) expect(t.documents).toHaveLength(2);
  });
});

describe("checkWritingTask", () => {
  const rule = OFFICIAL_RULES["tcf_canada.ee.tasks"].value.tasks[0];
  it("rates a text under the official minimum « A1 non atteint »", () => {
    const r = checkWritingTask(rule, words(59));
    expect(r.wordCount).toBe(59);
    expect(r.a1NonAtteint).toBe(true);
  });
  it("accepts the minimum and only warns above the maximum", () => {
    expect(checkWritingTask(rule, words(60)).a1NonAtteint).toBe(false);
    const long = checkWritingTask(rule, words(121));
    expect(long.a1NonAtteint).toBe(false);
    expect(long.checks.find((c) => c.name === "word_count_max")).toMatchObject({ passed: false, severity: "warn" });
  });
  it("treats an empty text as a task not done", () => {
    expect(checkWritingTask(rule, "   ").a1NonAtteint).toBe(true);
  });
});

describe("validateWritingAssessment", () => {
  const text = "Je vous invite samedi à dix heures. Mon appartement est au deuxième étage.";
  const v = (r: RawWritingAssessment) => validateWritingAssessment(r, { text, provider: "test" });

  it("keeps verbatim evidence and drops fragments the learner did not write", () => {
    const out = v(raw({ dimensions: [{ key: "task", level: 4, comment: "c", evidence: ["Je vous invite samedi", "texte inventé"] }] }));
    expect(out.dimensions.find((d) => d.key === "task")!.evidence).toEqual(["Je vous invite samedi"]);
    expect(out.droppedClaims.some((c) => c.includes("texte inventé"))).toBe(true);
  });

  it("widens a falsely precise range to at least 3 points and keeps it inside 0-20", () => {
    expect(v(raw({ estimated_score_low: 11, estimated_score_high: 11 }))).toMatchObject({ scoreLow: 10, scoreHigh: 12 });
    expect(v(raw({ estimated_score_low: 20, estimated_score_high: 20 }))).toMatchObject({ scoreLow: 18, scoreHigh: 20 });
    expect(v(raw({ estimated_score_low: 0, estimated_score_high: 0 }))).toMatchObject({ scoreLow: 0, scoreHigh: 2 });
    expect(v(raw({ estimated_score_low: 15, estimated_score_high: 8 }))).toMatchObject({ scoreLow: 8, scoreHigh: 15 });
    expect(v(raw({ estimated_score_low: -5, estimated_score_high: 40 }))).toMatchObject({ scoreLow: 0, scoreHigh: 20 });
  });

  it("recommends human review when confidence is low, the text is off-topic, or a dimension is missing", () => {
    expect(v(raw()).humanReviewRecommended).toBe(false);
    expect(v(raw({ confidence: 0.3 })).humanReviewRecommended).toBe(true);
    expect(v(raw({ off_topic: true })).humanReviewRecommended).toBe(true);
    expect(v(raw({ dimensions: [] })).humanReviewRecommended).toBe(true);
  });
});

describe("writing task flow", () => {
  let db: Db;
  let provider: ScriptedProvider;
  const T1 = TCF_WRITING_TASKS.find((t) => t.task === 1)!;

  beforeEach(async () => {
    db = await freshDb();
    provider = new ScriptedProvider();
    await onboard(db);
  });

  const validText = `${words(70)} Nous sommes allé au parc.`;

  it("stops at « A1 non atteint » below the official minimum, without any model call", async () => {
    const { exerciseId } = await startWritingTask(db, USER, T1.key, T0);
    const r = await submitWritingTask(db, provider, USER, { exerciseId, text: words(30) }, T0);
    expect(r).toMatchObject({ verdict: "a1_non_atteint", wordCount: 30, assessment: null, scoreRange: null, feedback: null });
    expect(provider.analyzeCalls + provider.assessCalls).toBe(0);
    expect(await db.select().from(modelRuns)).toHaveLength(0);
  });

  it("assesses a valid text: rubric range, NCLC from the IRCC table, and errors in the library", async () => {
    provider.analyze = async () => evaluation([{ original: "sommes allé", correction: "sommes allés", concept: "accord_participe" }]);
    provider.assess = async () => ({ output: raw({ estimated_score_low: 9, estimated_score_high: 12 }), model: "scripted", usage: { inputTokens: 10, outputTokens: 5 }, toolCalls: [] });
    const { exerciseId } = await startWritingTask(db, USER, T1.key, T0);
    const r = await submitWritingTask(db, provider, USER, { exerciseId, text: validText, durationSec: 600 }, T0);

    expect(r.verdict).toBe("assessed");
    expect(r.wordCount).toBe(countWords(validText));
    expect(r.scoreRange).toEqual({ low: 9, high: 12 });
    expect(r.nclcRange).toEqual({ low: 6, high: 8 });
    expect(r.nclcCitation?.publisher).toBe("IRCC");
    // Corrections are withheld for self-correction first, exactly like other writing.
    expect(r.feedback).toMatchObject({ status: "applied", revealed: false, canRevise: true });
    expect(await listErrors(db, USER)).toHaveLength(1);

    const runs = await db.select().from(modelRuns).where(eq(modelRuns.purpose, "assess_writing"));
    expect(runs).toHaveLength(1);
    const [row] = await db.select().from(writingAssessments);
    expect(row.rulesUsed).toEqual({ "tcf_canada.ee.tasks": 1, "ircc.nclc.tcf_canada": 1, rubric: 1 });

    const history = await listWritingHistory(db, USER);
    expect(history[0]).toMatchObject({ taskKey: T1.key, verdict: "assessed", nclcRange: { low: 6, high: 8 } });
  });

  it("records a failed rubric estimate without losing the error analysis", async () => {
    provider.assess = async () => {
      throw new Error("boom");
    };
    const { exerciseId } = await startWritingTask(db, USER, T1.key, T0);
    const r = await submitWritingTask(db, provider, USER, { exerciseId, text: validText }, T0);
    expect(r).toMatchObject({ verdict: "assessment_failed", scoreRange: null, nclcRange: null });
    expect(r.feedback?.status).toBe("applied");
    const [run] = await db.select().from(modelRuns).where(eq(modelRuns.purpose, "assess_writing"));
    expect(run.status).toBe("error");
  });

  it("allows one submission per try, isolates learners, and rejects unknown tasks", async () => {
    const { exerciseId } = await startWritingTask(db, USER, T1.key, T0);
    await submitWritingTask(db, provider, USER, { exerciseId, text: validText }, T0);
    await expect(submitWritingTask(db, provider, USER, { exerciseId, text: validText }, T0)).rejects.toBeInstanceOf(ConflictError);
    await expect(getWritingTaskView(db, "someone-else", exerciseId)).rejects.toBeInstanceOf(NotFoundError);
    await expect(submitWritingTask(db, provider, "someone-else", { exerciseId, text: validText }, T0)).rejects.toBeInstanceOf(NotFoundError);
    await expect(startWritingTask(db, USER, "nope")).rejects.toBeInstanceOf(BadRequestError);
    await expect(submitWritingTask(db, provider, USER, { exerciseId: "x", text: "" })).rejects.toBeInstanceOf(BadRequestError);
  });

  it("serves the official word range and the task's provenance in the view", async () => {
    const t3 = TCF_WRITING_TASKS.find((t) => t.task === 3)!;
    const { exerciseId } = await startWritingTask(db, USER, t3.key, T0);
    const view = await getWritingTaskView(db, USER, exerciseId);
    expect(view.task).toMatchObject({ minWords: 120, maxWords: 180 });
    expect(view.citation.publisher).toBe("France Éducation international");
    expect(view.provenance).toMatch(/Not an exam item/);
    expect(view.result).toBeNull();
  });

  it("moves writing history with the rest of a guest's data", async () => {
    const { exerciseId } = await startWritingTask(db, USER, T1.key, T0);
    await submitWritingTask(db, provider, USER, { exerciseId, text: words(30) }, T0);
    await transferLearnerData(db, USER, "account");
    expect(await listWritingHistory(db, USER)).toHaveLength(0);
    expect(await listWritingHistory(db, "account")).toHaveLength(1);
  });
});

describe("mock writing assessment", () => {
  it("finds connectors (accents, apostrophes, any case) and quotes them verbatim", async () => {
    const { MockProvider } = await import("@/lib/llm/mock");
    const text = "D'abord, je suis d'accord. Ensuite, c'est cher, mais utile. Cependant, Enfin non.";
    const r = await new MockProvider().assessWriting({
      task: { number: 3, kind: "k", instructions: "i", prompt: "p", documents: [], minWords: 120, maxWords: 180 },
      text,
      wordCount: 15,
      nativeLanguages: [],
    });
    const coherence = r.output.dimensions.find((d) => d.key === "coherence")!;
    expect(coherence.comment).toContain("5 connector(s)");
    const validated = validateWritingAssessment(r.output, { text, provider: "mock" });
    // First two connectors in list order, quoted with the learner's own casing.
    expect(validated.dimensions.find((d) => d.key === "coherence")!.evidence).toEqual(["mais", "Cependant"]);
    expect(validated.droppedClaims).toEqual([]);
    expect(validated.humanReviewRecommended).toBe(true);
  });
});
