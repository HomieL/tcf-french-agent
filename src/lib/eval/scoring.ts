/**
 * Score feedback predictions against the fixed set's labels. Pure: the runner (#13) produces one
 * `Prediction` per case from the validated evaluation; this module only compares.
 *
 * Matching: a predicted error finds a labeled error when their spans overlap in the response, so a
 * model may quote a little more or less than the label. Each label matches at most one prediction.
 * A matched error is correctly fixed when applying the predicted correction leaves one of the
 * label's `fixes` in the text.
 */
import { containsFragment, replaceFragment } from "@/lib/domain/text";

import { fixesOf, locate, type FeedbackCase } from "./feedback-set";

export interface Prediction {
  caseId: string;
  isCorrect: boolean;
  taskCompleted: boolean;
  /** Errors that survived validation (validateEvaluation). */
  errors: { original: string; correction: string }[];
  /** Claims the model made, before validation, and how many validation dropped as unsupported. */
  rawClaims: number;
  droppedClaims: number;
  /** tcf_task cases: the validated score range out of 20, when an assessment ran. */
  scoreRange?: { low: number; high: number } | null;
}

export interface CaseScore {
  caseId: string;
  kind: FeedbackCase["kind"];
  tags: string[];
  /** null when the case is not scored for errors. */
  labeled: number | null;
  found: number;
  fixedCorrectly: number;
  predicted: number;
  /** Predicted errors that match no labeled error: correct language marked wrong. */
  falseCorrections: { original: string; correction: string }[];
  trapsTotal: number;
  trapsFlagged: number;
  missed: string[];
  verdictAgrees: boolean | null;
  taskAgrees: boolean | null;
  rawClaims: number;
  droppedClaims: number;
  rubric: { teacher: number; low: number; high: number } | null;
}

const overlaps = (a: [number, number], b: [number, number]) => a[0] < b[1] && b[0] < a[1];

export function scoreCase(c: FeedbackCase, p: Prediction): CaseScore {
  const labels = c.labels.errors;
  const ignored = c.labels.ignoreSpans.map((t) => locate(c.response, t)!);
  const predicted = p.errors
    .map((e) => ({ ...e, at: locate(c.response, e.original) }))
    .filter((e) => !(e.at && ignored.some((g) => overlaps(g, e.at!))));
  const used = new Set<number>();
  let found = 0;
  let fixedCorrectly = 0;
  const missed: string[] = [];

  for (const label of labels ?? []) {
    const at = locate(c.response, label.span)!;
    const i = predicted.findIndex((e, j) => !used.has(j) && e.at !== null && overlaps(e.at, at));
    if (i < 0) {
      missed.push(label.span);
      continue;
    }
    used.add(i);
    found++;
    const corrected = replaceFragment(c.response, predicted[i].original, predicted[i].correction);
    if (fixesOf(label).some((f) => containsFragment(corrected, f))) fixedCorrectly++;
  }

  const traps = c.labels.correctSpans.map((t) => locate(c.response, t)!);
  const unmatched = predicted.filter((_, j) => !used.has(j));
  const range = p.scoreRange ?? null;

  return {
    caseId: c.id,
    kind: c.kind,
    tags: c.tags,
    labeled: labels === null ? null : labels.length,
    found,
    fixedCorrectly,
    predicted: labels === null ? 0 : predicted.length,
    falseCorrections: labels === null ? [] : unmatched.map(({ original, correction }) => ({ original, correction })),
    trapsTotal: traps.length,
    trapsFlagged: traps.filter((t) => predicted.some((e) => e.at !== null && overlaps(e.at, t))).length,
    missed,
    verdictAgrees: c.labels.isCorrect === null ? null : c.labels.isCorrect === p.isCorrect,
    taskAgrees: c.labels.taskCompleted === null ? null : c.labels.taskCompleted === p.taskCompleted,
    rawClaims: p.rawClaims,
    droppedClaims: p.droppedClaims,
    rubric: c.labels.rubricScore !== null && range ? { teacher: c.labels.rubricScore, low: range.low, high: range.high } : null,
  };
}

export interface Ratio {
  value: number | null;
  numerator: number;
  denominator: number;
}

const ratio = (numerator: number, denominator: number): Ratio => ({ numerator, denominator, value: denominator === 0 ? null : numerator / denominator });
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

export interface FeedbackMetrics {
  cases: number;
  /** Labeled errors the model found. */
  errorRecall: Ratio;
  /** Found errors whose correction actually fixes them. */
  correctionAccuracy: Ratio;
  /** Share of the model's (validated) corrections that point at correct language. */
  falseCorrectionRate: Ratio;
  /** Error-free responses where the model still flagged something. */
  cleanResponseFlagRate: Ratio;
  /** Known-correct "trap" fragments the model flagged. */
  trapFlagRate: Ratio;
  verdictAgreement: Ratio;
  taskCompletionAgreement: Ratio;
  /** Claims dropped by validation because they did not quote the learner, of all claims made. */
  unsupportedClaimRate: Ratio;
  /** tcf_task cases with a teacher score: does the estimated range contain it, and how far is the midpoint. */
  rubric: { scored: number; rangeContainsTeacher: Ratio; midpointMae: number | null };
}

export function aggregate(scores: CaseScore[]): FeedbackMetrics {
  const errorScored = scores.filter((s) => s.labeled !== null);
  const clean = errorScored.filter((s) => s.labeled === 0);
  const verdicts = scores.filter((s) => s.verdictAgrees !== null);
  const tasks = scores.filter((s) => s.taskAgrees !== null);
  const rubric = scores.flatMap((s) => (s.rubric ? [s.rubric] : []));
  return {
    cases: scores.length,
    errorRecall: ratio(sum(errorScored.map((s) => s.found)), sum(errorScored.map((s) => s.labeled ?? 0))),
    correctionAccuracy: ratio(sum(errorScored.map((s) => s.fixedCorrectly)), sum(errorScored.map((s) => s.found))),
    falseCorrectionRate: ratio(sum(errorScored.map((s) => s.falseCorrections.length)), sum(errorScored.map((s) => s.predicted))),
    cleanResponseFlagRate: ratio(clean.filter((s) => s.predicted > 0).length, clean.length),
    trapFlagRate: ratio(sum(scores.map((s) => s.trapsFlagged)), sum(scores.map((s) => s.trapsTotal))),
    verdictAgreement: ratio(verdicts.filter((s) => s.verdictAgrees).length, verdicts.length),
    taskCompletionAgreement: ratio(tasks.filter((s) => s.taskAgrees).length, tasks.length),
    unsupportedClaimRate: ratio(sum(scores.map((s) => s.droppedClaims)), sum(scores.map((s) => s.rawClaims))),
    rubric: {
      scored: rubric.length,
      rangeContainsTeacher: ratio(rubric.filter((r) => r.low <= r.teacher && r.teacher <= r.high).length, rubric.length),
      midpointMae: rubric.length ? sum(rubric.map((r) => Math.abs((r.low + r.high) / 2 - r.teacher))) / rubric.length : null,
    },
  };
}
