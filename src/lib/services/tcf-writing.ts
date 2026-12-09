import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";

import { nclcRangeForScores, type WritingTaskRule } from "@/lib/content/official-rules";
import { findWritingTask, WRITING_TASK_PROVENANCE, type TcfWritingTask } from "@/lib/content/tcf-writing-tasks";
import type { Db } from "@/lib/db/client";
import { exercises, writingAssessments } from "@/lib/db/schema";
import type { ExerciseContent } from "@/lib/domain/exercise";
import { checkWritingTask, type WritingCheck } from "@/lib/domain/tcf-writing";
import { BadRequestError, ConflictError, NotFoundError } from "@/lib/errors";
import type { LlmProvider } from "@/lib/llm/provider";
import {
  validateWritingAssessment,
  WRITING_ASSESSMENT_VERSION,
  type ValidatedWritingAssessment,
  type WritingAssessmentRequest,
} from "@/lib/llm/writing-assessment";
import { getAttemptFeedback, submitExerciseAttempt } from "./attempts";
import type { AttemptFeedback } from "./feedback";
import { citationOf, getOfficialRule, type RuleCitation } from "./official-rules";
import { getProfile } from "./profile";
import { annotateModelRun, runModel } from "./telemetry";

/** Text sent to the error analysis: the prompt plus the documents, so corrections see the full task. */
function analysisPrompt(task: TcfWritingTask): string {
  return [task.prompt, ...task.documents.map((d, i) => `Document ${i + 1} (${d.author}) : ${d.text}`)].join("\n\n");
}

async function taskRule(db: Db, task: TcfWritingTask) {
  const rule = await getOfficialRule(db, "tcf_canada.ee.tasks");
  const r = rule.value.tasks.find((t) => t.task === task.task);
  if (!r) throw new Error(`No official rule for writing task ${task.task}`);
  return { rule, taskRule: r };
}

/**
 * Start a task: one exercise row per try, outside any session. The stored content has deliberately
 * loose word limits so the attempt pipeline never blocks a short text: the official word count is
 * judged by checkWritingTask, which can rate a task « A1 non atteint » instead.
 */
export async function startWritingTask(db: Db, userId: string, taskKey: unknown, now = new Date()): Promise<{ exerciseId: string }> {
  const task = typeof taskKey === "string" ? findWritingTask(taskKey) : undefined;
  if (!task) throw new BadRequestError("Unknown writing task");
  const content: ExerciseContent = {
    type: "short_writing",
    instructions: task.instructions,
    prompt: analysisPrompt(task),
    hint: null,
    minWords: 1,
    maxWords: 1000,
    requiredElements: [],
  };
  const id = crypto.randomUUID();
  await db.insert(exercises).values({
    id,
    userId,
    sessionId: null,
    blockIndex: 0,
    position: 0,
    type: "short_writing",
    skill: "writing",
    conceptKey: null,
    cefrLevel: "B2",
    difficulty: 0.6,
    content,
    sourceType: "fixed",
    bankId: task.key,
    createdAt: now,
  });
  return { exerciseId: id };
}

export const WritingSubmissionSchema = z.object({
  exerciseId: z.string().uuid(),
  text: z.string().max(5000),
  durationSec: z.number().int().min(0).max(4 * 3600).nullish(),
});

export interface WritingTaskView {
  exerciseId: string;
  task: TcfWritingTask & { minWords: number; maxWords: number };
  provenance: string;
  citation: RuleCitation;
  result: WritingResult | null;
}

export interface WritingResult {
  assessmentId: string;
  verdict: "a1_non_atteint" | "assessed" | "assessment_failed";
  wordCount: number;
  durationSec: number | null;
  checks: WritingCheck[];
  assessment: ValidatedWritingAssessment | null;
  scoreRange: { low: number; high: number } | null;
  /** From the IRCC table. null bound = below NCLC 4. */
  nclcRange: { low: number | null; high: number | null } | null;
  nclcCitation: RuleCitation | null;
  /** Language errors from the normal attempt pipeline (null when no analysis ran). */
  feedback: AttemptFeedback | null;
  createdAt: string;
}

export async function getWritingTaskView(db: Db, userId: string, exerciseId: string): Promise<WritingTaskView> {
  const [ex] = await db.select().from(exercises).where(and(eq(exercises.id, exerciseId), eq(exercises.userId, userId)));
  const task = ex?.bankId ? findWritingTask(ex.bankId) : undefined;
  if (!ex || !task) throw new NotFoundError("Writing task not found");
  const { rule, taskRule: r } = await taskRule(db, task);
  const [row] = await db.select().from(writingAssessments).where(eq(writingAssessments.exerciseId, ex.id));
  return {
    exerciseId: ex.id,
    task: { ...task, minWords: r.minWords, maxWords: r.maxWords },
    provenance: WRITING_TASK_PROVENANCE,
    citation: citationOf(rule),
    result: row ? await toResult(db, userId, row) : null,
  };
}

async function toResult(db: Db, userId: string, row: typeof writingAssessments.$inferSelect): Promise<WritingResult> {
  const nclcRule = row.nclcLow !== null || row.nclcHigh !== null || row.scoreLow !== null ? await getOfficialRule(db, "ircc.nclc.tcf_canada") : null;
  return {
    assessmentId: row.id,
    verdict: row.verdict as WritingResult["verdict"],
    wordCount: row.wordCount,
    durationSec: row.durationSec,
    checks: row.checks,
    assessment: row.assessment ?? null,
    scoreRange: row.scoreLow !== null && row.scoreHigh !== null ? { low: row.scoreLow, high: row.scoreHigh } : null,
    nclcRange: row.scoreLow !== null ? { low: row.nclcLow, high: row.nclcHigh } : null,
    nclcCitation: nclcRule ? citationOf(nclcRule) : null,
    feedback: row.attemptId ? await getAttemptFeedback(db, userId, row.attemptId, false) : null,
    createdAt: row.createdAt.toISOString(),
  };
}

/**
 * Submit a writing task. Order: official checks (deterministic) → if « A1 non atteint », stop with no
 * model call → otherwise run the error analysis (attempt pipeline: error library, reviews) and the
 * rubric estimate in parallel → convert the validated score range to NCLC with the IRCC table.
 */
export async function submitWritingTask(db: Db, provider: LlmProvider, userId: string, rawInput: unknown, now = new Date()): Promise<WritingResult> {
  const parsed = WritingSubmissionSchema.safeParse(rawInput);
  if (!parsed.success) throw new BadRequestError("Invalid submission", z.flattenError(parsed.error));
  const { exerciseId, durationSec } = parsed.data;
  const text = parsed.data.text.trim();

  const [ex] = await db.select().from(exercises).where(and(eq(exercises.id, exerciseId), eq(exercises.userId, userId)));
  const task = ex?.bankId ? findWritingTask(ex.bankId) : undefined;
  if (!ex || !task) throw new NotFoundError("Writing task not found");
  const [already] = await db.select({ id: writingAssessments.id }).from(writingAssessments).where(eq(writingAssessments.exerciseId, ex.id));
  if (already) throw new ConflictError("This task was already submitted. Start a new try.");

  const { rule: tasksRule, taskRule: r } = await taskRule(db, task);
  const check = checkWritingTask(r, text);
  const id = crypto.randomUUID();
  const base = {
    id,
    userId,
    exerciseId: ex.id,
    taskNumber: task.task,
    taskKey: task.key,
    wordCount: check.wordCount,
    durationSec: durationSec ?? null,
    checks: check.checks,
    createdAt: now,
  };

  if (check.a1NonAtteint) {
    await db.transaction(async (tx) => {
      await tx.insert(writingAssessments).values({ ...base, verdict: "a1_non_atteint", rulesUsed: { [tasksRule.key]: tasksRule.version } });
      await tx.update(exercises).set({ status: "completed" }).where(eq(exercises.id, ex.id));
    });
    return (await getWritingTaskView(db, userId, ex.id)).result!;
  }

  const profile = await getProfile(db, userId);
  const [feedback, assessment] = await Promise.all([
    submitExerciseAttempt(db, provider, userId, { exerciseId: ex.id, response: text, latencyMs: durationSec ? durationSec * 1000 : null }, now),
    assess(db, provider, userId, task, r, text, check.wordCount, profile?.nativeLanguages ?? []),
  ]);

  const nclcRule = await getOfficialRule(db, "ircc.nclc.tcf_canada");
  const validated = assessment.ok ? assessment.assessment : null;
  const nclc = validated ? nclcRangeForScores(nclcRule.value.writing, validated.scoreLow, validated.scoreHigh) : null;
  await db.insert(writingAssessments).values({
    ...base,
    attemptId: feedback.status === "applied" ? feedback.attemptId : null,
    verdict: validated ? "assessed" : "assessment_failed",
    assessment: validated,
    scoreLow: validated?.scoreLow ?? null,
    scoreHigh: validated?.scoreHigh ?? null,
    nclcLow: nclc?.low ?? null,
    nclcHigh: nclc?.high ?? null,
    rulesUsed: { [tasksRule.key]: tasksRule.version, [nclcRule.key]: nclcRule.version, rubric: 1 },
    modelRunId: assessment.modelRunId,
  });
  return (await getWritingTaskView(db, userId, ex.id)).result!;
}

async function assess(
  db: Db,
  provider: LlmProvider,
  userId: string,
  task: TcfWritingTask,
  r: WritingTaskRule,
  text: string,
  wordCount: number,
  nativeLanguages: string[],
): Promise<{ ok: true; assessment: ValidatedWritingAssessment; modelRunId: string } | { ok: false; modelRunId: string }> {
  const req: WritingAssessmentRequest = {
    task: {
      number: task.task,
      kind: r.kind,
      instructions: task.instructions,
      prompt: task.prompt,
      documents: task.documents.map((d) => `${d.author} : ${d.text}`),
      minWords: r.minWords,
      maxWords: r.maxWords,
    },
    text,
    wordCount,
    nativeLanguages,
  };
  const run = await runModel(db, { userId, purpose: "assess_writing", provider, promptVersion: WRITING_ASSESSMENT_VERSION }, () =>
    provider.assessWriting(req),
  );
  if (!run.ok) return { ok: false, modelRunId: run.runId };
  const assessment = validateWritingAssessment(run.result.output, { text, provider: `${provider.name}:${run.result.model}` });
  if (assessment.droppedClaims.length) await annotateModelRun(db, run.runId, { unsupportedClaims: assessment.droppedClaims.length });
  return { ok: true, assessment, modelRunId: run.runId };
}

export interface WritingHistoryItem {
  exerciseId: string;
  taskKey: string;
  taskNumber: number;
  title: string;
  verdict: WritingResult["verdict"];
  wordCount: number;
  scoreRange: { low: number; high: number } | null;
  nclcRange: { low: number | null; high: number | null } | null;
  createdAt: string;
}

export async function listWritingHistory(db: Db, userId: string, limit = 20): Promise<WritingHistoryItem[]> {
  const rows = await db
    .select()
    .from(writingAssessments)
    .where(eq(writingAssessments.userId, userId))
    .orderBy(desc(writingAssessments.createdAt))
    .limit(limit);
  return rows.map((r) => ({
    exerciseId: r.exerciseId,
    taskKey: r.taskKey,
    taskNumber: r.taskNumber,
    title: findWritingTask(r.taskKey)?.title ?? r.taskKey,
    verdict: r.verdict as WritingResult["verdict"],
    wordCount: r.wordCount,
    scoreRange: r.scoreLow !== null && r.scoreHigh !== null ? { low: r.scoreLow, high: r.scoreHigh } : null,
    nclcRange: r.scoreLow !== null ? { low: r.nclcLow, high: r.nclcHigh } : null,
    createdAt: r.createdAt.toISOString(),
  }));
}
