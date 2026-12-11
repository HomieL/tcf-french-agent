/**
 * Grading module (docs/grading.md). `gradeOffline` is the single entry point the attempt pipeline and the
 * eval runner share, so the eval measures exactly what learners get.
 */
import { KNOWLEDGE_POINTS } from "@/lib/content/knowledge-points";
import type { ExerciseContent } from "@/lib/domain/exercise";
import { validateEvaluation, type ValidatedEvaluation } from "@/lib/llm/schemas";

import { analyzeOffline, OFFLINE_GRADER, offlineProposal, type OfflineResult } from "./offline";

export { OFFLINE_GRADER } from "./offline";
export type { EditClass, OfflineEdit, OfflineResult } from "./offline";

const KNOWN_CONCEPTS: ReadonlySet<string> = new Set(KNOWLEDGE_POINTS.map((k) => k.key));
const words = (s: string) => s.split(/\s+/).filter(Boolean).length;

export interface OfflineGrade {
  result: OfflineResult;
  /** Every difference explained and every explanation quotes the learner: safe to grade without a model. */
  confident: boolean;
  /** The classified edits, validated like a model proposal (fragments must quote the learner). */
  evaluation: ValidatedEvaluation;
}

/**
 * Offline analysis of an answer to an item with an answer key. Fill-in items are compared as whole
 * sentences (the blank filled in), so an explanation can use the words around the blank.
 */
export function gradeOffline(content: Extract<ExerciseContent, { acceptedAnswers: string[] }>, response: string): OfflineGrade | null {
  let answer = response;
  let keys = content.acceptedAnswers;
  if (content.type === "fill_blank" && content.prompt.includes("___")) {
    const fill = (x: string) => content.prompt.replace("___", x);
    // A learner may type only the missing words or the whole sentence.
    if (words(response) < words(content.prompt) - 1) answer = fill(response);
    keys = keys.map(fill);
  }
  const result = analyzeOffline(answer, keys);
  if (!result) return null;
  const evaluation = validateEvaluation(offlineProposal(result), {
    response,
    knownConcepts: KNOWN_CONCEPTS,
    existingErrorIds: new Set(),
    closedAnswer: true,
    provider: OFFLINE_GRADER,
  });
  // An edit whose fragment is not the learner's own (possible when a fill-in is expanded) makes the result unsure.
  return {
    result,
    confident: result.confident && evaluation.droppedClaims.length === 0,
    evaluation: { ...evaluation, source: "deterministic", isCorrect: result.isCorrect, score: result.isCorrect ? 1 : 0, droppedClaims: [] },
  };
}
