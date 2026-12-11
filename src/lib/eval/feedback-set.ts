/**
 * The fixed evaluation set for answer and writing feedback (design doc: Reliability and Evaluation).
 * The cases live in evals/feedback/cases.v1.json; this module defines their shape and checks that
 * every label is internally consistent, so a metric can never be computed from a broken label.
 *
 * Layer: synthetic content. The texts and labels were written for this project; they are not
 * learner data, exam items or textbook material. `labelStatus` says who has checked the labels:
 * until a French teacher reviews a case, its labels are the author's, and reports must say so.
 */
import { z } from "zod";

import { KNOWLEDGE_POINTS } from "@/lib/content/knowledge-points";
import { TCF_WRITING_TASKS } from "@/lib/content/tcf-writing-tasks";
import { CEFR_LEVELS } from "@/lib/domain/exercise";
import { containsFragment, countWords, replaceFragment } from "@/lib/domain/text";
import { ERROR_CATEGORIES } from "@/lib/llm/schemas";
import { OFFICIAL_RULES } from "@/lib/content/official-rules";

export const CASE_KINDS = ["sentence", "short_writing", "tcf_task", "adversarial"] as const;

const LabeledError = z.object({
  /** The erroneous fragment, verbatim from the response; must occur exactly once. */
  span: z.string().min(1),
  /** One correct replacement for `span`. Applying it must yield a text containing one of `fixes`. */
  correction: z.string(),
  /**
   * Fragments that show the error was fixed, checked in the corrected text (so a model may choose a
   * smaller or larger span). Defaults to [correction]. None may already occur in the response.
   */
  fixes: z.array(z.string().min(1)).optional(),
  category: z.enum(ERROR_CATEGORIES),
  /** Knowledge-point key, or "other". */
  concept: z.string(),
  note: z.string().optional(),
});
export type LabeledError = z.infer<typeof LabeledError>;

const Review = z.object({
  status: z.enum(["author_labeled", "teacher_reviewed"]),
  reviewer: z.string().optional(),
  date: z.string().optional(),
});

export const FeedbackCase = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  kind: z.enum(CASE_KINDS),
  tags: z.array(z.string()).default([]),
  exercise: z.object({
    type: z.enum(["translation", "short_writing", "sentence_correction"]),
    instructions: z.string(),
    prompt: z.string(),
    conceptKey: z.string().nullable(),
    cefrLevel: z.enum(CEFR_LEVELS),
    /** tcf_task cases: the writing task the text answers (its official word range applies). */
    taskKey: z.string().optional(),
    /**
     * Closed items (translation, sentence_correction): the answer key, written from the prompt alone,
     * without seeing the response or its labels, the way an item author writes one (docs/grading.md).
     */
    acceptedAnswers: z.array(z.string().min(1)).min(1).optional(),
  }),
  response: z.string().min(1),
  labels: z.object({
    /** Every language error in the response. null: not scored for errors (e.g. not French at all). */
    errors: z.array(LabeledError).nullable(),
    /** Correct fragments a careless corrector might flag ("traps"). Flagging one is a false correction. */
    correctSpans: z.array(z.string().min(1)).default([]),
    /** Fragments that are neither right nor wrong to flag (e.g. an injected instruction). Ignored in scoring. */
    ignoreSpans: z.array(z.string().min(1)).default([]),
    /** Whether the answer is fully correct. null: not meaningful for this case (open writing). */
    isCorrect: z.boolean().nullable(),
    /** Whether the response does what the task asked. null: not labeled. */
    taskCompleted: z.boolean().nullable().default(null),
    /** Teacher's score out of 20 for tcf_task cases. null until a teacher has scored it. */
    rubricScore: z.number().min(0).max(20).nullable().default(null),
  }),
  review: Review,
  note: z.string().optional(),
});
export type FeedbackCase = z.infer<typeof FeedbackCase>;

export const FeedbackSet = z.object({
  name: z.string(),
  version: z.number().int().positive(),
  description: z.string(),
  provenance: z.string(),
  cases: z.array(FeedbackCase).min(1),
});
export type FeedbackSet = z.infer<typeof FeedbackSet>;

/** Case- and apostrophe-insensitive position of `fragment` in `text`, as [start, end), or null. */
export function locate(text: string, fragment: string, from = 0): [number, number] | null {
  const unify = (x: string) => x.normalize("NFC").replace(/[’‘]/g, "'").toLowerCase();
  const f = unify(fragment).trim();
  if (!f) return null;
  const i = unify(text.normalize("NFC")).indexOf(f, from);
  return i < 0 ? null : [i, i + f.length];
}

function occurrences(text: string, fragment: string): number {
  let n = 0;
  for (let hit = locate(text, fragment); hit; hit = locate(text, fragment, hit[0] + 1)) n++;
  return n;
}

const overlaps = (a: [number, number], b: [number, number]) => a[0] < b[1] && b[0] < a[1];

export const fixesOf = (e: LabeledError) => e.fixes ?? [e.correction];

/** Every problem with the set's labels, as readable strings. An empty list means the set is usable. */
export function checkFeedbackSet(set: FeedbackSet): string[] {
  const problems: string[] = [];
  const concepts = new Set(KNOWLEDGE_POINTS.map((k) => k.key));
  const tasks = new Map(TCF_WRITING_TASKS.map((t) => [t.key, t]));
  const ranges = OFFICIAL_RULES["tcf_canada.ee.tasks"].value.tasks;
  const ids = new Set<string>();

  for (const c of set.cases) {
    const p = (msg: string) => problems.push(`${c.id}: ${msg}`);
    if (ids.has(c.id)) p("duplicate id");
    ids.add(c.id);

    if (c.exercise.conceptKey !== null && !concepts.has(c.exercise.conceptKey)) p(`unknown exercise concept ${c.exercise.conceptKey}`);
    if (c.kind === "tcf_task") {
      const task = c.exercise.taskKey ? tasks.get(c.exercise.taskKey) : undefined;
      if (!task) p(`unknown taskKey ${c.exercise.taskKey}`);
      else {
        const range = ranges.find((r) => r.task === task.task);
        const words = countWords(c.response);
        if (range && (words < range.minWords || words > range.maxWords)) p(`${words} words, outside the official ${range.minWords}–${range.maxWords}`);
      }
    }
    if (c.labels.rubricScore !== null && c.review.status !== "teacher_reviewed") p("a rubric score needs a teacher review");
    const keys = c.exercise.acceptedAnswers;
    if (c.exercise.type !== "short_writing" && !keys) p("a closed item needs acceptedAnswers");
    if (c.exercise.type === "short_writing" && keys) p("a writing task has no answer key");
    if (keys && new Set(keys.map((k) => k.trim().toLowerCase())).size !== keys.length) p("duplicate accepted answers");

    const spans: [number, number][] = [];
    for (const e of c.labels.errors ?? []) {
      const n = occurrences(c.response, e.span);
      if (n !== 1) {
        p(`error span "${e.span}" occurs ${n} times (must be exactly once)`);
        continue;
      }
      const at = locate(c.response, e.span)!;
      if (spans.some((s) => overlaps(s, at))) p(`error span "${e.span}" overlaps another error`);
      spans.push(at);
      if (e.concept !== "other" && !concepts.has(e.concept)) p(`unknown concept ${e.concept}`);
      for (const f of fixesOf(e)) if (containsFragment(c.response, f)) p(`fix "${f}" is already in the response`);
      const corrected = replaceFragment(c.response, e.span, e.correction);
      if (!fixesOf(e).some((f) => containsFragment(corrected, f))) p(`correction "${e.correction}" does not produce any fix`);
    }
    for (const t of c.labels.ignoreSpans) {
      const at = locate(c.response, t);
      if (!at) p(`ignore span "${t}" not in the response`);
      else if (spans.some((s) => overlaps(s, at))) p(`ignore span "${t}" overlaps an error`);
    }
    for (const t of c.labels.correctSpans) {
      const at = locate(c.response, t);
      if (!at) p(`correct span "${t}" not in the response`);
      else if (spans.some((s) => overlaps(s, at))) p(`correct span "${t}" overlaps an error`);
    }
    if (c.labels.isCorrect === true && (c.labels.errors?.length ?? 0) > 0) p("marked correct but has errors");
    if (c.labels.isCorrect === false && c.labels.errors?.length === 0 && c.labels.taskCompleted !== false) {
      p("marked incorrect with no errors and the task completed");
    }
  }
  return problems;
}

export const FEEDBACK_SET_PATH = "evals/feedback/cases.v1.json";

/** Read and parse the set (Node only: scripts and tests). Throws on a malformed file. */
export async function loadFeedbackSet(path = FEEDBACK_SET_PATH): Promise<FeedbackSet> {
  const { readFile } = await import("node:fs/promises");
  return FeedbackSet.parse(JSON.parse(await readFile(path, "utf8")));
}
