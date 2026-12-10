import { and, eq } from "drizzle-orm";

import type { Tx } from "@/lib/db/client";
import { exercises, lessonProgress, lessonSessions } from "@/lib/db/schema";
import { CURRICULUM, PATH, lessonItemCount, pathLesson, type Lesson, type PathLesson } from "@/lib/content/curriculum";
import {
  decideLesson,
  lessonStatuses,
  unlockedConcepts,
  type ConceptEvidence,
  type LessonDecision,
  type LessonProgressEntry,
  type LessonStatus,
  type StartingLevel,
} from "@/lib/domain/curriculum";
import { introduceLessonWords } from "./vocab";

export async function loadLessonProgress(db: Tx, userId: string): Promise<LessonProgressEntry[]> {
  const rows = await db.select().from(lessonProgress).where(eq(lessonProgress.userId, userId));
  return rows.map((r) => ({ key: r.lessonKey, status: r.status as LessonProgressEntry["status"], completedAt: r.completedAt }));
}

export interface PathState {
  start: StartingLevel;
  progress: LessonProgressEntry[];
  statuses: Map<string, LessonStatus>;
  unlocked: Set<string>;
}

export async function loadPathState(db: Tx, userId: string, start: StartingLevel): Promise<PathState> {
  const progress = await loadLessonProgress(db, userId);
  // Ignore progress on lessons that are no longer in the path (content changes must never break planning).
  const known = progress.filter((p) => pathLesson(p.key));
  const statuses = lessonStatuses(PATH, start, known);
  return { start, progress: known, statuses, unlocked: unlockedConcepts(statuses) };
}

export function decideForState(state: PathState, concepts: ConceptEvidence[]): LessonDecision {
  return decideLesson(PATH, state.start, state.progress, concepts);
}

/** Record that a session teaches the lesson, and give the learner its words as cards. Idempotent. */
export async function introduceLesson(db: Tx, userId: string, key: string, sessionId: string, now: Date): Promise<void> {
  await db
    .insert(lessonProgress)
    .values({ userId, lessonKey: key, status: "introduced", sessionId, introducedAt: now })
    .onConflictDoNothing();
  await introduceLessonWords(db, userId, key, now);
}

/** The level the learner is studying now: the level of their next lesson (B2 once the path is done). */
export function currentPathLevel(state: PathState): string {
  const next = PATH.find((l) => {
    const s = state.statuses.get(l.key);
    return s === "in_progress" || s === "next";
  });
  return next?.level ?? "B2";
}

/** Mark the session's lessons completed once every practice item of their block is answered. */
export async function completeLessonsInSession(db: Tx, sessionId: string, now: Date): Promise<void> {
  const [s] = await db.select().from(lessonSessions).where(eq(lessonSessions.id, sessionId));
  if (!s) return;
  for (const [blockIndex, b] of s.plan.blocks.entries()) {
    if (b.type !== "lesson" || !b.lessonKey) continue;
    const items = await db
      .select({ status: exercises.status })
      .from(exercises)
      .where(and(eq(exercises.sessionId, sessionId), eq(exercises.blockIndex, blockIndex)));
    if (items.length === 0 || items.some((i) => i.status !== "completed")) continue;
    await db
      .update(lessonProgress)
      .set({ status: "completed", completedAt: now })
      .where(and(eq(lessonProgress.userId, s.userId), eq(lessonProgress.lessonKey, b.lessonKey), eq(lessonProgress.status, "introduced")));
  }
}

/** Lesson content safe to send to the browser: everything but the practice answers. */
export type PublicLesson = Omit<Lesson, "practice" | "summary"> & {
  level: string;
  unitTitle: string;
  unitNumber: number;
  order: number;
  practiceCount: number;
};

export function toPublicLesson(l: PathLesson): PublicLesson {
  const rest: Partial<PathLesson> = { ...l };
  delete rest.practice;
  delete rest.summary;
  return { ...(rest as Omit<PathLesson, "practice" | "summary">), practiceCount: lessonItemCount(l.key) };
}

export interface PathOverview {
  start: StartingLevel;
  totals: { lessons: number; done: number };
  next: { key: string; title: string; titleEn: string; unitTitle: string; level: string; status: LessonStatus } | null;
  levels: {
    level: string;
    lessons: number;
    done: number;
    units: {
      key: string;
      number: number;
      title: string;
      titleEn: string;
      situation: string;
      canDo: string[];
      lessons: { key: string; title: string; titleEn: string; category: string; status: LessonStatus }[];
    }[];
  }[];
}

/** Placed and completed lessons count as done for display. */
export function pathOverview(state: PathState): PathOverview {
  const status = (k: string) => state.statuses.get(k) ?? "locked";
  const isDone = (s: LessonStatus) => s === "completed" || s === "placed";
  const levels = [...new Set(CURRICULUM.map((u) => u.level))].map((level) => {
    const units = CURRICULUM.map((u, i) => ({ u, number: i + 1 }))
      .filter(({ u }) => u.level === level)
      .map(({ u, number }) => ({
        key: u.key,
        number,
        title: u.title,
        titleEn: u.titleEn,
        situation: u.situation,
        canDo: u.canDo,
        lessons: u.lessons.map((l) => ({ key: l.key, title: l.title, titleEn: l.titleEn, category: l.category, status: status(l.key) })),
      }));
    const all = units.flatMap((u) => u.lessons);
    return { level, lessons: all.length, done: all.filter((l) => isDone(l.status)).length, units };
  });
  const nextLesson = PATH.find((l) => status(l.key) === "in_progress" || status(l.key) === "next");
  return {
    start: state.start,
    totals: { lessons: PATH.length, done: PATH.filter((l) => isDone(status(l.key))).length },
    next: nextLesson
      ? { key: nextLesson.key, title: nextLesson.title, titleEn: nextLesson.titleEn, unitTitle: nextLesson.unitTitle, level: nextLesson.level, status: status(nextLesson.key) }
      : null,
    levels,
  };
}

/** A lesson the learner may open for reading: anything not locked. */
export function canOpenLesson(state: PathState, key: string): boolean {
  const s = state.statuses.get(key);
  return s !== undefined && s !== "locked";
}
