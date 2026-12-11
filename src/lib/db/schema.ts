import {
  bigint,
  boolean,
  doublePrecision,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  index,
} from "drizzle-orm/pg-core";

import type { SkillConfidence, SessionPlan } from "@/lib/domain/types";
import type { ExerciseContent } from "@/lib/domain/exercise";
import type { ValidatedEvaluation } from "@/lib/llm/schemas";
import type { PipelineTraceEntry, ValidationResult } from "@/lib/domain/attempt-pipeline";
import type { WritingCheck } from "@/lib/domain/tcf-writing";
import type { ValidatedWritingAssessment } from "@/lib/llm/writing-assessment";

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });

export const learnerProfiles = pgTable("learner_profiles", {
  userId: text("user_id").primaryKey(),
  displayName: text("display_name").notNull(),
  targetExam: text("target_exam").notNull().default("tcf_canada"),
  targetNclc: integer("target_nclc").notNull().default(7),
  examDate: text("exam_date"),
  weeklyHours: integer("weekly_hours").notNull(),
  preferredSessionMinutes: integer("preferred_session_minutes").notNull(),
  nativeLanguages: jsonb("native_languages").$type<string[]>().notNull(),
  frenchExperience: text("french_experience").notNull(),
  skillConfidence: jsonb("skill_confidence").$type<SkillConfidence>().notNull(),
  /** Learning-path placement: none | A1 | A2 | B1 (lessons up to this level count as known). */
  startingLevel: text("starting_level").notNull().default("none"),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

/** Layer 2: curated language knowledge. Original summaries written for this project. */
export const knowledgePoints = pgTable("knowledge_points", {
  key: text("key").primaryKey(),
  title: text("title").notNull(),
  category: text("category").notNull(),
  skill: text("skill").notNull(),
  cefrLevel: text("cefr_level").notNull(),
  ruleSummary: text("rule_summary").notNull(),
  examples: jsonb("examples").$type<string[]>().notNull(),
  sourceType: text("source_type").notNull().default("curated"),
  provenance: text("provenance").notNull(),
  version: integer("version").notNull().default(1),
});

/** Learner data: where each learner is on the learning path (content in src/lib/content/curriculum). */
export const lessonProgress = pgTable(
  "lesson_progress",
  {
    userId: text("user_id").notNull(),
    lessonKey: text("lesson_key").notNull(),
    /** introduced: taught in a session, practice unfinished | completed: all lesson practice answered */
    status: text("status").notNull(),
    /** Session that first taught the lesson. Not a foreign key: sessions may be deleted, progress stays. */
    sessionId: text("session_id"),
    introducedAt: ts("introduced_at").notNull(),
    completedAt: ts("completed_at"),
  },
  (t) => [primaryKey({ columns: [t.userId, t.lessonKey] })],
);

/** Learner data: one spaced-repetition card per word the learner has met (word content in src/lib/content/vocab). */
export const vocabCards = pgTable(
  "vocab_cards",
  {
    userId: text("user_id").notNull(),
    wordKey: text("word_key").notNull(),
    /** Head word, so the same word is never carded twice from two sources. */
    lemma: text("lemma").notNull(),
    /** lesson: introduced with a learning-path lesson | core: added from the core word list */
    source: text("source").notNull(),
    card: jsonb("card").$type<Record<string, unknown>>().notNull(),
    due: ts("due").notNull(),
    reps: integer("reps").notNull().default(0),
    lapses: integer("lapses").notNull().default(0),
    lastReviewedAt: ts("last_reviewed_at"),
    introducedAt: ts("introduced_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.wordKey] }), index("vocab_cards_due_idx").on(t.userId, t.due)],
);

export const vocabReviews = pgTable(
  "vocab_reviews",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull(),
    wordKey: text("word_key").notNull(),
    rating: integer("rating").notNull(),
    previousDue: ts("previous_due").notNull(),
    nextDue: ts("next_due").notNull(),
    reviewedAt: ts("reviewed_at").notNull(),
  },
  (t) => [index("vocab_reviews_user_idx").on(t.userId, t.reviewedAt)],
);

export const lessonSessions = pgTable(
  "lesson_sessions",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull(),
    localDate: text("local_date").notNull(),
    plannedMinutes: integer("planned_minutes").notNull(),
    status: text("status").notNull(),
    plan: jsonb("plan").$type<SessionPlan>().notNull(),
    plannerVersion: text("planner_version").notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
    startedAt: ts("started_at"),
    completedAt: ts("completed_at"),
    /** Optional note from the summary ("anything that felt hard today?"). Learner data. */
    note: text("note"),
  },
  (t) => [index("lesson_sessions_user_date_idx").on(t.userId, t.localDate)],
);

export const modelRuns = pgTable(
  "model_runs",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull(),
    purpose: text("purpose").notNull(),
    provider: text("provider").notNull(),
    model: text("model").notNull(),
    promptVersion: text("prompt_version").notNull(),
    status: text("status").notNull(),
    latencyMs: integer("latency_ms").notNull(),
    inputTokens: integer("input_tokens").notNull().default(0),
    outputTokens: integer("output_tokens").notNull().default(0),
    costUsd: doublePrecision("cost_usd").notNull().default(0),
    toolCalls: jsonb("tool_calls").$type<string[]>().notNull().default([]),
    unsupportedClaims: integer("unsupported_claims").notNull().default(0),
    errorMessage: text("error_message"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("model_runs_user_idx").on(t.userId, t.createdAt)],
);

export const exercises = pgTable(
  "exercises",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull(),
    sessionId: text("session_id").references(() => lessonSessions.id, { onDelete: "cascade" }),
    blockIndex: integer("block_index").notNull(),
    position: integer("position").notNull(),
    type: text("type").notNull(),
    skill: text("skill").notNull(),
    conceptKey: text("concept_key").references(() => knowledgePoints.key),
    cefrLevel: text("cefr_level").notNull(),
    difficulty: doublePrecision("difficulty").notNull(),
    content: jsonb("content").$type<ExerciseContent>().notNull(),
    /** generated (Layer 4 synthetic) | bank (seed content) | fixed (app-authored prompts) */
    sourceType: text("source_type").notNull(),
    bankId: text("bank_id"),
    modelRunId: text("model_run_id").references(() => modelRuns.id),
    promptVersion: text("prompt_version"),
    status: text("status").notNull().default("pending"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("exercises_session_idx").on(t.sessionId, t.blockIndex, t.position)],
);

export const attempts = pgTable(
  "attempts",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull(),
    exerciseId: text("exercise_id").references(() => exercises.id, { onDelete: "cascade" }),
    reviewItemId: text("review_item_id"),
    sessionId: text("session_id"),
    parentAttemptId: text("parent_attempt_id"),
    response: text("response").notNull(),
    latencyMs: integer("latency_ms"),
    hintsUsed: integer("hints_used").notNull().default(0),
    status: text("status").notNull(),
    pipelineTrace: jsonb("pipeline_trace").$type<PipelineTraceEntry[]>().notNull(),
    validation: jsonb("validation").$type<ValidationResult>(),
    evaluation: jsonb("evaluation").$type<ValidatedEvaluation>(),
    evaluationSource: text("evaluation_source").notNull().default("none"),
    isCorrect: boolean("is_correct"),
    score: doublePrecision("score"),
    confidence: doublePrecision("confidence"),
    modelRunId: text("model_run_id").references(() => modelRuns.id),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("attempts_user_idx").on(t.userId, t.createdAt), index("attempts_exercise_idx").on(t.exerciseId)],
);

export const learnerErrors = pgTable(
  "errors",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull(),
    category: text("category").notNull(),
    conceptKey: text("concept_key").references(() => knowledgePoints.key),
    original: text("original").notNull(),
    correction: text("correction").notNull(),
    explanation: text("explanation").notNull(),
    hint: text("hint"),
    /** Where the error happened: the exercise prompt, or the learner's sentence for open writing. */
    context: text("context"),
    fingerprint: text("fingerprint").notNull(),
    failureCount: integer("failure_count").notNull().default(1),
    successStreak: integer("success_streak").notNull().default(0),
    status: text("status").notNull().default("active"),
    firstAttemptId: text("first_attempt_id").notNull(),
    lastSeenAt: ts("last_seen_at").notNull().defaultNow(),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("errors_user_fingerprint_idx").on(t.userId, t.fingerprint)],
);

export const errorOccurrences = pgTable("error_occurrences", {
  id: text("id").primaryKey(),
  errorId: text("error_id")
    .notNull()
    .references(() => learnerErrors.id, { onDelete: "cascade" }),
  attemptId: text("attempt_id")
    .notNull()
    .references(() => attempts.id, { onDelete: "cascade" }),
  original: text("original").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const masteryStates = pgTable(
  "mastery_states",
  {
    userId: text("user_id").notNull(),
    conceptKey: text("concept_key")
      .notNull()
      .references(() => knowledgePoints.key),
    alpha: doublePrecision("alpha").notNull(),
    beta: doublePrecision("beta").notNull(),
    evidenceCount: integer("evidence_count").notNull().default(0),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.conceptKey] })],
);

export const reviewItems = pgTable(
  "review_items",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull(),
    errorId: text("error_id")
      .notNull()
      .references(() => learnerErrors.id, { onDelete: "cascade" }),
    conceptKey: text("concept_key"),
    /** Closed items are retried as-is; writing errors become sentence_correction of the learner's sentence. */
    exerciseType: text("exercise_type").notNull().default("sentence_correction"),
    instructions: text("instructions").notNull().default("Corrigez la phrase."),
    prompt: text("prompt").notNull(),
    answer: text("answer").notNull(),
    acceptedAnswers: jsonb("accepted_answers").$type<string[]>().notNull().default([]),
    explanation: text("explanation").notNull(),
    /** Serialized ts-fsrs Card (dates as ISO strings). */
    card: jsonb("card").$type<Record<string, unknown>>().notNull(),
    due: ts("due").notNull(),
    reps: integer("reps").notNull().default(0),
    lapses: integer("lapses").notNull().default(0),
    lastReviewedAt: ts("last_reviewed_at"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("review_items_error_idx").on(t.errorId), index("review_items_due_idx").on(t.userId, t.due)],
);

export const reviewLogs = pgTable("review_logs", {
  id: text("id").primaryKey(),
  reviewItemId: text("review_item_id")
    .notNull()
    .references(() => reviewItems.id, { onDelete: "cascade" }),
  attemptId: text("attempt_id").references(() => attempts.id, { onDelete: "set null" }),
  rating: integer("rating").notNull(),
  previousDue: ts("previous_due").notNull(),
  nextDue: ts("next_due").notNull(),
  reviewedAt: ts("reviewed_at").notNull().defaultNow(),
});

/* ---------------------------------------------------------------------------------------------
 * Auth (Better Auth). Learner tables keep a plain `user_id` text column with no foreign key, so
 * guest data can be re-keyed onto a real account when a guest signs up (see lib/auth.ts).
 * ------------------------------------------------------------------------------------------- */

export const authUsers = pgTable("auth_user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  isAnonymous: boolean("is_anonymous").default(false),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const authSessions = pgTable(
  "auth_session",
  {
    id: text("id").primaryKey(),
    expiresAt: ts("expires_at").notNull(),
    token: text("token").notNull().unique(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => authUsers.id, { onDelete: "cascade" }),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [index("auth_session_user_idx").on(t.userId)],
);

export const authAccounts = pgTable(
  "auth_account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => authUsers.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: ts("access_token_expires_at"),
    refreshTokenExpiresAt: ts("refresh_token_expires_at"),
    scope: text("scope"),
    password: text("password"),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [index("auth_account_user_idx").on(t.userId)],
);

export const authVerifications = pgTable(
  "auth_verification",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: ts("expires_at").notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [index("auth_verification_identifier_idx").on(t.identifier)],
);

/** Better Auth's rate-limit counters, stored in Postgres because serverless memory is not shared. */
export const authRateLimits = pgTable("auth_rate_limit", {
  id: text("id").primaryKey(),
  key: text("key").notNull().unique(),
  count: integer("count").notNull(),
  lastRequest: bigint("last_request", { mode: "number" }).notNull(),
});

/** Layer 1: official rules, copied from named official pages with provenance (see content/official-rules.ts). */
export const officialRules = pgTable("official_rules", {
  key: text("key").primaryKey(),
  summary: text("summary").notNull(),
  value: jsonb("value").notNull(),
  publisher: text("publisher").notNull(),
  sourceUrl: text("source_url").notNull(),
  sourceDate: text("source_date"),
  lastVerifiedAt: text("last_verified_at").notNull(),
  version: integer("version").notNull(),
});

/**
 * One TCF writing-task submission. The language errors go through the normal attempt pipeline (the
 * linked attempt); this row holds the exam-specific part: official checks and the rubric estimate.
 */
export const writingAssessments = pgTable(
  "writing_assessments",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull(),
    exerciseId: text("exercise_id")
      .notNull()
      .references(() => exercises.id, { onDelete: "cascade" }),
    attemptId: text("attempt_id").references(() => attempts.id, { onDelete: "set null" }),
    taskNumber: integer("task_number").notNull(),
    taskKey: text("task_key").notNull(),
    wordCount: integer("word_count").notNull(),
    durationSec: integer("duration_sec"),
    /** a1_non_atteint (official word count not met: no model call) | assessed | assessment_failed */
    verdict: text("verdict").notNull(),
    checks: jsonb("checks").$type<WritingCheck[]>().notNull(),
    assessment: jsonb("assessment").$type<ValidatedWritingAssessment>(),
    scoreLow: integer("score_low"),
    scoreHigh: integer("score_high"),
    nclcLow: integer("nclc_low"),
    nclcHigh: integer("nclc_high"),
    /** Versions of the official rules used, e.g. { "tcf_canada.ee.tasks": 1, "ircc.nclc.tcf_canada": 1 }. */
    rulesUsed: jsonb("rules_used").$type<Record<string, number>>().notNull(),
    modelRunId: text("model_run_id").references(() => modelRuns.id),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("writing_assessments_user_idx").on(t.userId, t.createdAt), uniqueIndex("writing_assessments_exercise_idx").on(t.exerciseId)],
);

/**
 * Server errors (5xx API responses and uncaught render/route errors), for monitoring without a
 * third-party service. Never stores request headers or bodies, so no cookies or learner text.
 */
export const appErrors = pgTable(
  "app_errors",
  {
    id: text("id").primaryKey(),
    source: text("source").notNull(),
    route: text("route").notNull(),
    method: text("method"),
    message: text("message").notNull(),
    digest: text("digest"),
    stack: text("stack"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("app_errors_created_idx").on(t.createdAt)],
);

/**
 * Problems learners report from inside the app: wrong feedback on an answer, bugs, ideas. Learner
 * data (exported, moved on sign-up, deleted with the account). `attemptId` links a "wrong feedback"
 * report to the graded answer, so a reviewer can see exactly what the model said.
 */
export const feedbackReports = pgTable(
  "feedback_reports",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull(),
    /** wrong_feedback | bug | idea | other */
    kind: text("kind").notNull(),
    message: text("message").notNull(),
    /** Path the report was sent from, without query string. */
    pagePath: text("page_path"),
    attemptId: text("attempt_id").references(() => attempts.id, { onDelete: "set null" }),
    /** open | resolved */
    status: text("status").notNull().default("open"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("feedback_reports_user_idx").on(t.userId, t.createdAt), index("feedback_reports_created_idx").on(t.createdAt)],
);
