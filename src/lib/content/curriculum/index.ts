import type { BankExercise } from "@/lib/content/exercise-bank";
import { A1_PART1 } from "./a1-part1";
import { A1_PART2 } from "./a1-part2";
import { A2_UNITS } from "./a2";
import { B1_UNITS } from "./b1";
import { B2_UNITS } from "./b2";
import { listeningItems, practiceToContent } from "./practice";
import type { Lesson, PathLevel, Unit } from "./types";

export * from "./types";
export { practiceToContent } from "./practice";

/** The whole path, in teaching order. */
export const CURRICULUM: Unit[] = [...A1_PART1, ...A1_PART2, ...A2_UNITS, ...B1_UNITS, ...B2_UNITS];

export const CURRICULUM_VERSION = 1;
export const CURRICULUM_PROVENANCE =
  "Original lesson written for this project (curated layer, curriculum v1). Ordering follows the Eaquals/CIEP inventory of CEFR key content and the MIFI programme-cadre; not reviewed by a teacher yet.";

export interface PathLesson extends Lesson {
  level: PathLevel;
  unitKey: string;
  unitTitle: string;
  /** 0-based position in the whole path. */
  order: number;
  /** 1-based number of the unit across the path. */
  unitNumber: number;
}

export const PATH: PathLesson[] = CURRICULUM.flatMap((u, ui) =>
  u.lessons.map((l) => ({ ...l, level: u.level, unitKey: u.key, unitTitle: u.title, unitNumber: ui + 1, order: 0 })),
).map((l, order) => ({ ...l, order }));

const BY_KEY = new Map(PATH.map((l) => [l.key, l]));
export function pathLesson(key: string): PathLesson | null {
  return BY_KEY.get(key) ?? null;
}

const DEFAULT_DIFFICULTY: Record<PathLevel, number> = { A1: 0.25, A2: 0.35, B1: 0.45, B2: 0.55 };

/**
 * Lesson practice as bank items: served in the lesson block (curated items, then listening items derived
 * from the lesson's examples), and as fallback for later drills and listening blocks.
 */
export const CURRICULUM_BANK: BankExercise[] = PATH.flatMap((l) => [
  ...l.practice.map((p, i) => ({
    id: `${l.key}-p${i + 1}`,
    concept: l.key,
    cefrLevel: l.level,
    difficulty: p.difficulty ?? DEFAULT_DIFFICULTY[l.level],
    content: practiceToContent(p),
  })),
  ...listeningItems(l.examples, l.level, l.order).map((content, i) => ({
    id: `${l.key}-l${i + 1}`,
    concept: l.key,
    cefrLevel: l.level,
    difficulty: DEFAULT_DIFFICULTY[l.level],
    content,
  })),
]);

/** The rule a curated lesson item checks, and whether it is that rule's quick check, from its bank id (`<lesson>-p<n>`). */
export function practiceMeta(bankId: string | null | undefined): { rule: number | null; check: boolean } {
  const m = bankId ? /^(.+)-p(\d+)$/.exec(bankId) : null;
  const p = m ? pathLesson(m[1])?.practice[Number(m[2]) - 1] : undefined;
  return { rule: p?.rule ?? null, check: Boolean(p?.check && p.rule !== undefined) };
}

/** Number of items a lesson block serves (curated practice plus derived listening). */
export function lessonItemCount(key: string): number {
  return CURRICULUM_BANK.filter((b) => b.concept === key).length;
}
