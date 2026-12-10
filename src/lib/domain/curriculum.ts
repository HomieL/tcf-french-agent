/**
 * Learning-path decisions. Pure: the caller supplies the path, the learner's lesson progress and the
 * concept mastery; these functions decide which lessons are unlocked and which lesson comes next.
 */

export const STARTING_LEVELS = ["none", "A1", "A2", "B1"] as const;
export type StartingLevel = (typeof STARTING_LEVELS)[number];

const LEVEL_ORDER = ["A1", "A2", "B1", "B2"] as const;

/** Levels a learner is placed past: "A2" means A1 and A2 count as already known. */
export function placedLevels(start: StartingLevel): string[] {
  if (start === "none") return [];
  return LEVEL_ORDER.slice(0, LEVEL_ORDER.indexOf(start) + 1);
}

/**
 * Starting confidence for a concept the learner was placed past: higher the further below the starting
 * level it sits (A1 for a B1 learner: 0.8; B1 itself: 0.6). Null when the level is not placed.
 */
export function placedConfidence(start: StartingLevel, level: string): number | null {
  const placed = placedLevels(start);
  const i = placed.indexOf(level);
  if (i < 0) return null;
  return Math.min(0.85, 0.6 + 0.1 * (placed.length - 1 - i));
}

export interface PathEntry {
  key: string;
  level: string;
  order: number;
}

export interface LessonProgressEntry {
  key: string;
  status: "introduced" | "completed";
  completedAt: Date | null;
}

export interface ConceptEvidence {
  key: string;
  mean: number;
  evidence: number;
}

export type LessonStatus = "placed" | "completed" | "in_progress" | "next" | "locked";

/**
 * A lesson is mastered enough to move on at mean ≥ 0.6 over ≥ 3 answers, or after 14 answers regardless: more
 * than a lesson block holds (up to 10 items), so a lesson answered badly always gets at least one round of drills.
 */
export const GATE = { minMean: 0.6, minEvidence: 3, moveOnEvidence: 14 } as const;

export function isReadyToMoveOn(c: ConceptEvidence | undefined): boolean {
  if (!c) return false;
  return (c.evidence >= GATE.minEvidence && c.mean >= GATE.minMean) || c.evidence >= GATE.moveOnEvidence;
}

export type LessonDecision =
  | { kind: "resume"; key: string }
  | { kind: "new"; key: string }
  | { kind: "consolidate"; key: string }
  | { kind: "complete" };

/**
 * What the next session should do with the path:
 * - resume: a lesson was started but its practice is unfinished, so it is taught again;
 * - new: the latest completed lesson is ready, so the next lesson in order is introduced;
 * - consolidate: the latest completed lesson needs more practice first (no new lesson);
 * - complete: every lesson is placed or completed.
 */
export function decideLesson(
  path: PathEntry[],
  start: StartingLevel,
  progress: LessonProgressEntry[],
  concepts: ConceptEvidence[],
): LessonDecision {
  const placed = new Set(placedLevels(start));
  const byKey = new Map(progress.map((p) => [p.key, p]));
  const ordered = [...path].sort((a, b) => a.order - b.order);

  const resume = ordered.find((l) => byKey.get(l.key)?.status === "introduced");
  if (resume) return { kind: "resume", key: resume.key };

  const next = ordered.find((l) => !placed.has(l.level) && !byKey.has(l.key));
  if (!next) return { kind: "complete" };

  const latest = progress
    .filter((p) => p.status === "completed" && p.completedAt)
    .sort((a, b) => b.completedAt!.getTime() - a.completedAt!.getTime())[0];
  if (latest && !isReadyToMoveOn(concepts.find((c) => c.key === latest.key))) {
    return { kind: "consolidate", key: latest.key };
  }
  return { kind: "new", key: next.key };
}

/** Status of every lesson for display. The "next" lesson is the one decideLesson would introduce or resume. */
export function lessonStatuses(
  path: PathEntry[],
  start: StartingLevel,
  progress: LessonProgressEntry[],
): Map<string, LessonStatus> {
  const placed = new Set(placedLevels(start));
  const byKey = new Map(progress.map((p) => [p.key, p]));
  const out = new Map<string, LessonStatus>();
  let nextAssigned = false;
  for (const l of [...path].sort((a, b) => a.order - b.order)) {
    const p = byKey.get(l.key);
    if (p?.status === "completed") out.set(l.key, "completed");
    else if (p?.status === "introduced") {
      out.set(l.key, "in_progress");
      nextAssigned = true;
    } else if (placed.has(l.level)) out.set(l.key, "placed");
    else if (!nextAssigned) {
      out.set(l.key, "next");
      nextAssigned = true;
    } else out.set(l.key, "locked");
  }
  return out;
}

/** Concepts the planner may practise: lessons placed, started or completed. */
export function unlockedConcepts(statuses: Map<string, LessonStatus>): Set<string> {
  return new Set([...statuses].filter(([, s]) => s === "placed" || s === "completed" || s === "in_progress").map(([k]) => k));
}
