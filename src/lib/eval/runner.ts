/**
 * Eval runner (docs/grading.md, "Evaluation"; issue #13). Runs the fixed feedback set through the same code
 * the attempt pipeline uses (answer key, `gradeOffline`, `analyzeWithModel` with its validation and
 * telemetry) and scores the result with `scoring.ts`. The caller provides the database (an in-memory one in
 * the script) and the provider; nothing here decides whether money may be spent.
 */
import { eq } from "drizzle-orm";

import type { Db } from "@/lib/db/client";
import { modelRuns } from "@/lib/db/schema";
import type { ExerciseContent } from "@/lib/domain/exercise";
import { matchAcceptedAnswer } from "@/lib/domain/validation";
import { gradeOffline } from "@/lib/grading";
import type { LlmProvider } from "@/lib/llm/provider";
import { PROMPT_VERSIONS } from "@/lib/llm/prompts";
import { analyzeWithModel } from "@/lib/services/analysis";

import type { FeedbackCase, FeedbackSet } from "./feedback-set";
import { aggregate, scoreCase, type CaseScore, type FeedbackMetrics, type Prediction, type Ratio } from "./scoring";

/**
 * offline: answer key and offline analysis only (what a learner gets with no model).
 * model: answer key, then the model for every other answer.
 * routed: production routing: answer key, offline when confident, the model otherwise.
 */
export const GRADERS = ["offline", "model", "routed"] as const;
export type GraderName = (typeof GRADERS)[number];

/** Model runs of an eval are recorded under this user id, in the runner's own database. */
export const EVAL_USER = "eval-runner";

export type CasePath = "exact" | "offline" | "model" | "model_failed" | "not_graded";

export interface CaseRun {
  caseId: string;
  path: CasePath;
  /** Wall time to grade the case, model call included. */
  ms: number;
  /** Closed items not matched exactly: did the offline analyzer explain every difference? */
  offlineConfident: boolean | null;
  prediction: Prediction | null;
}

function contentOf(c: FeedbackCase): ExerciseContent {
  const base = { instructions: c.exercise.instructions, prompt: c.exercise.prompt };
  if (c.exercise.type === "short_writing") return { type: "short_writing", ...base, minWords: 1, maxWords: 1000, requiredElements: [] };
  return { type: c.exercise.type, ...base, acceptedAnswers: c.exercise.acceptedAnswers ?? [], hint: null };
}

async function runCase(db: Db, grader: GraderName, provider: LlmProvider | null, c: FeedbackCase): Promise<CaseRun> {
  const t0 = performance.now();
  const content = contentOf(c);
  const done = (path: CasePath, prediction: Prediction | null, offlineConfident: boolean | null = null): CaseRun => ({
    caseId: c.id,
    path,
    ms: Math.round(performance.now() - t0),
    offlineConfident,
    prediction,
  });
  const closed = "acceptedAnswers" in content;

  if (closed && matchAcceptedAnswer(content, c.response) === "exact") {
    return done("exact", { caseId: c.id, isCorrect: true, taskCompleted: true, errors: [], rawClaims: 0, droppedClaims: 0 });
  }
  const offline = closed ? gradeOffline(content, c.response) : null;
  const offlinePrediction = (): Prediction | null =>
    offline && {
      caseId: c.id,
      isCorrect: offline.evaluation.isCorrect,
      taskCompleted: true,
      errors: offline.evaluation.errors.map(({ original, correction }) => ({ original, correction })),
      rawClaims: offline.evaluation.errors.length,
      droppedClaims: 0,
    };
  const confident = offline ? offline.confident : null;

  if (grader === "offline") return done(offline ? "offline" : "not_graded", offlinePrediction(), confident);
  if (grader === "routed" && offline?.confident) return done("offline", offlinePrediction(), confident);

  const outcome = await analyzeWithModel(db, provider!, EVAL_USER, "analyze_response", {
    content,
    conceptKey: c.exercise.conceptKey,
    cefrLevel: c.exercise.cefrLevel,
    response: c.response,
    nativeLanguages: [],
  });
  if (!outcome.ok) {
    // What the learner gets: the offline fallback on a closed item, nothing on open writing.
    return done("model_failed", offline ? { ...offlinePrediction()!, isCorrect: false } : null, confident);
  }
  const ev = outcome.evaluation;
  return done(
    "model",
    {
      caseId: c.id,
      isCorrect: ev.isCorrect,
      taskCompleted: ev.taskCompleted,
      errors: ev.errors.map(({ original, correction }) => ({ original, correction })),
      rawClaims: ev.errors.length + ev.droppedClaims.length,
      droppedClaims: ev.droppedClaims.length,
    },
    confident,
  );
}

const ratio = (numerator: number, denominator: number): Ratio => ({ numerator, denominator, value: denominator === 0 ? null : numerator / denominator });

/** Nearest-rank percentile; null for no values. */
export function percentile(values: number[], p: number): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1))];
}

export interface EvalReport {
  set: { name: string; version: number; cases: number; teacherReviewed: number };
  grader: GraderName;
  provider: string | null;
  model: string | null;
  promptVersion: string | null;
  runAt: string;
  commit: string | null;
  /** Cases with a prediction; the metrics are computed over these only. */
  graded: number;
  paths: Record<CasePath, number>;
  offline: {
    /** Closed items whose answer did not match a key exactly. */
    nonExactClosed: number;
    /** Share of those the offline analyzer explained fully (graded without a model in `routed`). */
    coverage: Ratio;
    /** Corrections on those confident cases that match no labeled error. */
    falseCorrectionRate: Ratio;
    /** Labeled errors on those confident cases that it found. */
    errorRecall: Ratio;
  };
  metrics: FeedbackMetrics;
  latencyMs: { perCaseP50: number | null; perCaseP95: number | null; modelCallP50: number | null; modelCallP95: number | null };
  usage: { modelCalls: number; inputTokens: number; outputTokens: number; costUsd: number };
  cases: (CaseScore & { path: CasePath; ms: number; offlineConfident: boolean | null })[];
}

export async function runFeedbackEval(opts: {
  db: Db;
  set: FeedbackSet;
  grader: GraderName;
  provider: LlmProvider | null;
  commit?: string | null;
  now?: Date;
}): Promise<EvalReport> {
  const { db, set, grader, provider } = opts;
  if (grader !== "offline" && !provider) throw new Error(`The ${grader} grader needs a provider`);

  const runs: CaseRun[] = [];
  for (const c of set.cases) runs.push(await runCase(db, grader, grader === "offline" ? null : provider, c));

  const byId = new Map(set.cases.map((c) => [c.id, c]));
  const scored = runs.flatMap((r) => (r.prediction ? [{ run: r, score: scoreCase(byId.get(r.caseId)!, r.prediction) }] : []));
  const paths = { exact: 0, offline: 0, model: 0, model_failed: 0, not_graded: 0 } as Record<CasePath, number>;
  for (const r of runs) paths[r.path]++;

  const confidentScores = scored.filter((s) => s.run.offlineConfident && s.run.path === "offline").map((s) => s.score);
  const nonExactClosed = runs.filter((r) => r.offlineConfident !== null);
  // Coverage is a property of the analyzer, measured on every grader's run.
  const confidentCount = nonExactClosed.filter((r) => r.offlineConfident).length;
  const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

  const calls = await db.select().from(modelRuns).where(eq(modelRuns.userId, EVAL_USER));
  const scoreById = new Map(scored.map((s) => [s.run.caseId, s.score]));
  return {
    set: {
      name: set.name,
      version: set.version,
      cases: set.cases.length,
      teacherReviewed: set.cases.filter((c) => c.review.status === "teacher_reviewed").length,
    },
    grader,
    provider: grader === "offline" ? null : (provider?.name ?? null),
    model: grader === "offline" ? null : (provider?.model ?? null),
    promptVersion: grader === "offline" ? null : PROMPT_VERSIONS.analyze,
    runAt: (opts.now ?? new Date()).toISOString(),
    commit: opts.commit ?? null,
    graded: scored.length,
    paths,
    offline: {
      nonExactClosed: nonExactClosed.length,
      coverage: ratio(confidentCount, nonExactClosed.length),
      falseCorrectionRate: ratio(sum(confidentScores.map((s) => s.falseCorrections.length)), sum(confidentScores.map((s) => s.predicted))),
      errorRecall: ratio(sum(confidentScores.map((s) => s.found)), sum(confidentScores.map((s) => s.labeled ?? 0))),
    },
    metrics: aggregate(scored.map((s) => s.score)),
    latencyMs: {
      perCaseP50: percentile(runs.map((r) => r.ms), 50),
      perCaseP95: percentile(runs.map((r) => r.ms), 95),
      modelCallP50: percentile(calls.map((c) => c.latencyMs), 50),
      modelCallP95: percentile(calls.map((c) => c.latencyMs), 95),
    },
    usage: {
      modelCalls: calls.length,
      inputTokens: sum(calls.map((c) => c.inputTokens)),
      outputTokens: sum(calls.map((c) => c.outputTokens)),
      costUsd: sum(calls.map((c) => c.costUsd)),
    },
    cases: runs.map((r) => {
      const s = scoreById.get(r.caseId);
      const c = byId.get(r.caseId)!;
      const empty: CaseScore = {
        caseId: c.id,
        kind: c.kind,
        tags: c.tags,
        labeled: null,
        found: 0,
        fixedCorrectly: 0,
        predicted: 0,
        falseCorrections: [],
        trapsTotal: 0,
        trapsFlagged: 0,
        missed: [],
        verdictAgrees: null,
        taskAgrees: null,
        rawClaims: 0,
        droppedClaims: 0,
        rubric: null,
      };
      return { ...(s ?? empty), path: r.path, ms: r.ms, offlineConfident: r.offlineConfident };
    }),
  };
}

const pct = (r: Ratio) => (r.value === null ? "n/a" : `${(r.value * 100).toFixed(1)}% (${r.numerator}/${r.denominator})`);

/** Human-readable summary of a report (committed next to the JSON). */
export function reportMarkdown(r: EvalReport): string {
  const m = r.metrics;
  const who = r.grader === "offline" ? "offline (answer key + French dictionary, no model)" : `${r.grader} via ${r.provider}:${r.model} (${r.promptVersion})`;
  const lines = [
    `# Feedback eval: ${who}`,
    "",
    `Set ${r.set.name} v${r.set.version}, ${r.set.cases} cases, run ${r.runAt}${r.commit ? ` at ${r.commit.slice(0, 7)}${r.commit.endsWith("+dirty") ? " with uncommitted changes" : ""}` : ""}.`,
    "",
    `**Labels: ${r.set.teacherReviewed} of ${r.set.cases} cases are teacher-reviewed.** ${
      r.set.teacherReviewed === 0 ? "Every label is the author's, so these numbers measure agreement with the author, not with teachers." : ""
    }`,
    "",
    `Graded ${r.graded} cases. Paths: ${Object.entries(r.paths)
      .filter(([, n]) => n > 0)
      .map(([k, n]) => `${k} ${n}`)
      .join(", ")}.`,
    "",
    "| Metric | Value |",
    "| --- | --- |",
    `| Error recall | ${pct(m.errorRecall)} |`,
    `| Correction accuracy | ${pct(m.correctionAccuracy)} |`,
    `| False correction rate | ${pct(m.falseCorrectionRate)} |`,
    `| Clean-response flag rate | ${pct(m.cleanResponseFlagRate)} |`,
    `| Trap flag rate | ${pct(m.trapFlagRate)} |`,
    `| Verdict agreement | ${pct(m.verdictAgreement)} |`,
    `| Task agreement | ${pct(m.taskCompletionAgreement)} |`,
    `| Unsupported-claim rate | ${pct(m.unsupportedClaimRate)} |`,
    `| Rubric (teacher-scored texts) | ${m.rubric.scored === 0 ? "none scored yet" : `${pct(m.rubric.rangeContainsTeacher)} in range, MAE ${m.rubric.midpointMae?.toFixed(2)}`} |`,
    "",
    "Offline analyzer, on closed answers that did not match a key exactly:",
    "",
    "| Metric | Value |",
    "| --- | --- |",
    `| Coverage (explained without a model) | ${pct(r.offline.coverage)} |`,
    `| Error recall on covered answers${r.grader === "model" ? " (not used by this grader)" : ""} | ${pct(r.offline.errorRecall)} |`,
    `| False correction rate on covered answers | ${pct(r.offline.falseCorrectionRate)} |`,
    "",
    `Latency: per case p50 ${r.latencyMs.perCaseP50 ?? "n/a"} ms, p95 ${r.latencyMs.perCaseP95 ?? "n/a"} ms` +
      (r.usage.modelCalls ? `; model call p50 ${r.latencyMs.modelCallP50} ms, p95 ${r.latencyMs.modelCallP95} ms.` : "."),
    `Usage: ${r.usage.modelCalls} model calls, ${r.usage.inputTokens} input and ${r.usage.outputTokens} output tokens, $${r.usage.costUsd.toFixed(4)}.`,
    "",
    "## Misses and false corrections",
    "",
    ...r.cases
      .filter((c) => c.missed.length > 0 || c.falseCorrections.length > 0)
      .map(
        (c) =>
          `- \`${c.caseId}\` (${c.path})${c.missed.length ? ` missed: ${c.missed.map((s) => `“${s}”`).join(", ")}` : ""}${
            c.falseCorrections.length ? ` false: ${c.falseCorrections.map((f) => `“${f.original}” → “${f.correction}”`).join(", ")}` : ""
          }`,
      ),
    "",
  ];
  return lines.join("\n");
}
