import { describe, expect, it } from "vitest";

import { CURRICULUM, CURRICULUM_BANK, PATH, PATH_LEVELS } from "@/lib/content/curriculum";
import { checkCurriculum } from "@/lib/content/curriculum/check";
import { ALL_KNOWLEDGE_POINTS } from "@/lib/content/knowledge";
import { KNOWLEDGE_POINTS } from "@/lib/content/knowledge-points";
import { WRITING_BANK, reflectionContent } from "@/lib/content/exercise-bank";
import { toPublicContent } from "@/lib/domain/exercise";
import {
  GATE,
  decideLesson,
  isReadyToMoveOn,
  lessonStatuses,
  placedConfidence,
  placedLevels,
  unlockedConcepts,
  type LessonProgressEntry,
  type PathEntry,
} from "@/lib/domain/curriculum";
import { hasAcceptedAnswers } from "@/lib/domain/exercise";
import { matchAcceptedAnswer } from "@/lib/domain/validation";
import { planLesson, type ConceptState } from "@/lib/domain/planner";

describe("curriculum content", () => {
  it("passes every structural check", () => {
    expect(checkCurriculum(CURRICULUM)).toEqual([]);
  });

  it("goes A1 → B2 in order, each level non-empty", () => {
    const levels = PATH.map((l) => l.level);
    for (const lv of PATH_LEVELS) expect(levels, lv).toContain(lv);
    const rank = (lv: string) => PATH_LEVELS.indexOf(lv as (typeof PATH_LEVELS)[number]);
    for (let i = 1; i < levels.length; i++) expect(rank(levels[i]), PATH[i].key).toBeGreaterThanOrEqual(rank(levels[i - 1]));
  });

  it("teaches every original knowledge point exactly once", () => {
    for (const k of KNOWLEDGE_POINTS) expect(PATH.filter((l) => l.key === k.key).length, k.key).toBe(1);
  });

  it("seeds one knowledge point per lesson, with unique keys", () => {
    const keys = ALL_KNOWLEDGE_POINTS.map((k) => k.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(new Set(keys)).toEqual(new Set(PATH.map((l) => l.key)));
    for (const k of ALL_KNOWLEDGE_POINTS) expect(k.ruleSummary.length, k.key).toBeGreaterThan(20);
  });

  it("starts from zero: the first lesson is A1 pronunciation", () => {
    expect(PATH[0].key).toBe("a1_sons_ecrits");
    expect(PATH[0].level).toBe("A1");
  });

  it("every accepted answer of lesson practice matches itself", () => {
    for (const b of CURRICULUM_BANK) {
      if (!hasAcceptedAnswers(b.content)) continue;
      for (const a of b.content.acceptedAnswers) expect(matchAcceptedAnswer(b.content, a), `${b.id}: ${a}`).toBe("exact");
    }
  });

  it("writing tasks only target concepts that exist on the path", () => {
    for (const w of WRITING_BANK) expect(PATH.some((l) => l.key === w.concept), w.id).toBe(true);
  });
});

const path: PathEntry[] = [
  { key: "a", level: "A1", order: 0 },
  { key: "b", level: "A1", order: 1 },
  { key: "c", level: "A2", order: 2 },
  { key: "d", level: "B1", order: 3 },
];
const done = (key: string, at: number): LessonProgressEntry => ({ key, status: "completed", completedAt: new Date(at) });

describe("learning-path decisions", () => {
  it("places learners past the levels they already know", () => {
    expect(placedLevels("none")).toEqual([]);
    expect(placedLevels("A1")).toEqual(["A1"]);
    expect(placedLevels("B1")).toEqual(["A1", "A2", "B1"]);
  });

  it("counts placed levels as known, more so the further below the starting level", () => {
    expect(placedConfidence("B1", "A1")).toBeCloseTo(0.8);
    expect(placedConfidence("B1", "B1")).toBeCloseTo(0.6);
    expect(placedConfidence("A1", "A2")).toBeNull();
    expect(placedConfidence("none", "A1")).toBeNull();
  });

  it("a beginner starts with the first lesson", () => {
    expect(decideLesson(path, "none", [], [])).toEqual({ kind: "new", key: "a" });
  });

  it("a placed learner starts after the placed levels, with no gate", () => {
    expect(decideLesson(path, "A1", [], [])).toEqual({ kind: "new", key: "c" });
  });

  it("an unfinished lesson is taught again before anything new", () => {
    const progress: LessonProgressEntry[] = [done("a", 1), { key: "b", status: "introduced", completedAt: null }];
    expect(decideLesson(path, "none", progress, [{ key: "a", mean: 0.9, evidence: 6 }])).toEqual({ kind: "resume", key: "b" });
  });

  it("moves on only when the latest lesson is mastered, or after enough practice", () => {
    const progress = [done("a", 1)];
    expect(decideLesson(path, "none", progress, [{ key: "a", mean: 0.4, evidence: 5 }])).toEqual({ kind: "consolidate", key: "a" });
    // A whole lesson block answered wrong is not enough practice to move on.
    expect(decideLesson(path, "none", progress, [{ key: "a", mean: 0.1, evidence: 10 }])).toEqual({ kind: "consolidate", key: "a" });
    expect(decideLesson(path, "none", progress, [{ key: "a", mean: GATE.minMean, evidence: GATE.minEvidence }])).toEqual({ kind: "new", key: "b" });
    expect(decideLesson(path, "none", progress, [{ key: "a", mean: 0.2, evidence: GATE.moveOnEvidence }])).toEqual({ kind: "new", key: "b" });
    expect(isReadyToMoveOn(undefined)).toBe(false);
  });

  it("gates on the most recently completed lesson", () => {
    const progress = [done("a", 2), done("b", 1)];
    const concepts = [
      { key: "a", mean: 0.9, evidence: 6 },
      { key: "b", mean: 0.1, evidence: 4 },
    ];
    expect(decideLesson(path, "none", progress, concepts)).toEqual({ kind: "new", key: "c" });
  });

  it("reports completion when nothing is left", () => {
    expect(decideLesson(path, "B1", [done("d", 1)], [{ key: "d", mean: 0.9, evidence: 9 }])).toEqual({ kind: "complete" });
  });

  it("derives statuses and the unlocked concepts", () => {
    const st = lessonStatuses(path, "A1", [{ key: "c", status: "introduced", completedAt: null }]);
    expect(Object.fromEntries(st)).toEqual({ a: "placed", b: "placed", c: "in_progress", d: "locked" });
    expect(unlockedConcepts(st)).toEqual(new Set(["a", "b", "c"]));
    const fresh = lessonStatuses(path, "none", []);
    expect(Object.fromEntries(fresh)).toEqual({ a: "next", b: "locked", c: "locked", d: "locked" });
    expect(unlockedConcepts(fresh).size).toBe(0);
  });
});

function concept(key: string, mean: number, extra: Partial<ConceptState> = {}): ConceptState {
  return { key, title: key, category: "grammar", cefrLevel: "A1", mean, evidence: 3, recurringErrors: 0, ...extra };
}

describe("planner with a lesson", () => {
  const lesson = { key: "new_one", title: "New one", itemCount: 6, kind: "new" as const };
  const base = { dueReviewIds: [], writingConcepts: ["old_weak"], daysToExam: null };

  it("a beginner's first session is the lesson (plus reflection at 30 minutes)", () => {
    const plan = planLesson({ ...base, minutes: 30, concepts: [], lesson });
    expect(plan.blocks.map((b) => b.type)).toEqual(["lesson", "reflection"]);
    expect(plan.blocks[0]).toMatchObject({ lessonKey: "new_one", itemCount: 6, concepts: ["new_one"] });
    expect(plan.blocks.reduce((a, b) => a + b.minutes, 0)).toBe(30);
  });

  it("15 minutes with a lesson: reviews and the lesson, no extra drill", () => {
    const plan = planLesson({ ...base, minutes: 15, dueReviewIds: ["r1"], concepts: [concept("old_weak", 0.2)], lesson });
    expect(plan.blocks.map((b) => b.type)).toEqual(["retrieval_review", "lesson"]);
  });

  it("never drills the lesson's own concept, and drills earlier ones", () => {
    const plan = planLesson({ ...base, minutes: 30, concepts: [concept("new_one", 0.1), concept("old_weak", 0.2)], lesson });
    const drill = plan.blocks.find((b) => b.type === "targeted_drill");
    expect(drill?.concepts).toEqual(["old_weak"]);
  });

  it("keeps writing for 45-minute sessions only when a lesson is taught", () => {
    const concepts = [concept("old_weak", 0.2)];
    expect(planLesson({ ...base, minutes: 30, concepts, lesson }).blocks.some((b) => b.type === "writing")).toBe(false);
    expect(planLesson({ ...base, minutes: 45, concepts, lesson }).blocks.some((b) => b.type === "writing")).toBe(true);
  });

  it("drills the concept to consolidate first, and says why", () => {
    const concepts = [concept("weakest", 0.1), concept("latest", 0.5)];
    const plan = planLesson({ ...base, minutes: 15, concepts, consolidateKey: "latest" });
    const drill = plan.blocks.find((b) => b.type === "targeted_drill")!;
    expect(drill.concepts[0]).toBe("latest");
    expect(drill.rationale).toMatch(/Before the next lesson/);
  });
});

describe("source hygiene", () => {
  it("no source, script or doc contains stray control characters (a backspace once replaced a regex \b)", async () => {
    const { readdirSync, readFileSync, statSync } = await import("node:fs");
    const { join } = await import("node:path");
    const bad: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        if (name === "node_modules" || name.startsWith(".") || name === "__pycache__") continue;
        const p = join(dir, name);
        if (statSync(p).isDirectory()) walk(p);
        else if (/\.(ts|tsx|py|md|json|sql)$/.test(name) && /[\x07\x08\x0b\x0c]/.test(readFileSync(p, "utf8"))) bad.push(p);
      }
    };
    for (const d of ["src", "scripts", "docs", "tests"]) walk(d);
    expect(bad).toEqual([]);
  });
});

describe("text a beginner has to read", () => {
  it("asks the reflection in English below B1, and in French with an English line from B1", () => {
    const a1 = reflectionContent("A1");
    expect(a1.prompt).toMatch(/what did you learn today/);
    expect(a1.instructions).toBe("Reflection");
    const b1 = reflectionContent("B1");
    expect(b1.prompt).toMatch(/qu'avez-vous appris/);
    expect(toPublicContent(b1)).toMatchObject({ promptEn: expect.stringMatching(/what did you learn/) });
  });

  it("gives every A1–A2 writing task an English statement and an English checklist", () => {
    const early = WRITING_BANK.filter((w) => w.cefrLevel === "A1" || w.cefrLevel === "A2");
    expect(early.length).toBeGreaterThan(0);
    for (const w of early) {
      const c = toPublicContent(w.content);
      expect(c.instructions).toBe("Write a short text in French.");
      expect("promptEn" in c && c.promptEn).toBeTruthy();
      // The checklist is English: no French-only words such as "votre", "au moins", "des".
      expect(c.type === "short_writing" && c.requiredElements.join(" ")).not.toMatch(/\b(votre|au moins|une formule|des heures)\b/);
    }
  });
});
