import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";

import { PATH, lessonItemCount } from "@/lib/content/curriculum";
import type { Db } from "@/lib/db/client";
import { exercises, lessonProgress, masteryStates } from "@/lib/db/schema";
import type { ExerciseContent } from "@/lib/domain/exercise";
import { deleteLearnerData, exportLearnerData, transferLearnerData } from "@/lib/services/accounts";
import { submitExerciseAttempt } from "@/lib/services/attempts";
import { loadPathState, pathOverview } from "@/lib/services/curriculum";
import { upsertProfile } from "@/lib/services/profile";
import { latestSessionNote } from "@/lib/services/activity";
import { finishSession, getSessionView, planSession, saveSessionNote, type SessionView } from "@/lib/services/sessions";
import { PROFILE, ScriptedProvider, T0, USER, days, freshDb } from "./helpers";

let db: Db;
let provider: ScriptedProvider;

beforeEach(async () => {
  db = await freshDb();
  provider = new ScriptedProvider();
});

const beginner = (userId = USER, startingLevel: string = "none") => upsertProfile(db, userId, { ...PROFILE, startingLevel }, T0);

function rightAnswer(c: ExerciseContent): string {
  if ("options" in c) return String(c.correctOption);
  if ("acceptedAnswers" in c) return c.acceptedAnswers[0];
  return "Je pense que c'est une bonne idée.";
}
function wrongAnswer(c: ExerciseContent): string {
  if ("options" in c) return String((c.correctOption + 1) % c.options.length);
  return "zzz";
}

async function answerBlock(view: SessionView, type: string, pick: (c: ExerciseContent) => string, now = T0, limit = Infinity) {
  const block = view.blocks.find((b) => b.type === type)!;
  let n = 0;
  for (const it of block.items) {
    if (it.kind !== "exercise" || n++ >= limit) continue;
    const [ex] = await db.select().from(exercises).where(eq(exercises.id, it.id));
    await submitExerciseAttempt(db, provider, USER, { exerciseId: it.id, response: pick(ex.content) }, now);
  }
}

async function progressOf(key: string, userId = USER) {
  const [row] = await db.select().from(lessonProgress).where(and(eq(lessonProgress.userId, userId), eq(lessonProgress.lessonKey, key)));
  return row ?? null;
}

describe("learning path: complete beginner", () => {
  it("the first session teaches lesson 1 with its curated practice, and no answers reach the browser", async () => {
    await beginner();
    const view = await planSession(db, provider, USER, { minutes: 30 }, T0);
    expect(view.blocks.map((b) => b.type)).toEqual(["lesson"]);
    const lesson = view.blocks[0];
    expect(lesson.lesson).toMatchObject({ key: PATH[0].key, level: "A1", practiceCount: lessonItemCount(PATH[0].key) });
    expect(lesson.lesson).not.toHaveProperty("practice");
    expect(lesson.items).toHaveLength(lessonItemCount(PATH[0].key));
    for (const it of lesson.items) {
      expect(it.kind).toBe("exercise");
      if (it.kind === "exercise") {
        expect(it.sourceType).toBe("bank");
        expect(it.content).not.toHaveProperty("acceptedAnswers");
        expect(it.content).not.toHaveProperty("correctOption");
        expect(it.content).not.toHaveProperty("explanation");
      }
    }
    expect(await progressOf(PATH[0].key)).toMatchObject({ status: "introduced", sessionId: view.id });
    expect(provider.analyzeCalls).toBe(0);
  });

  it("completing the lesson's practice completes the lesson; mastery then unlocks the next one", async () => {
    await beginner();
    const first = await planSession(db, provider, USER, { minutes: 30 }, T0);
    await answerBlock(first, "lesson", rightAnswer);
    expect(await progressOf(PATH[0].key)).toMatchObject({ status: "completed" });
    const [m] = await db.select().from(masteryStates).where(and(eq(masteryStates.userId, USER), eq(masteryStates.conceptKey, PATH[0].key)));
    expect(m.evidenceCount).toBe(lessonItemCount(PATH[0].key));

    const second = await planSession(db, provider, USER, { minutes: 30 }, days(1));
    expect(second.blocks.map((b) => b.type)).toEqual(["lesson", "targeted_drill"]);
    expect(second.blocks[0].lesson?.key).toBe(PATH[1].key);
    // Drills only use what has been taught.
    expect(second.blocks[1].concepts.map((c) => c.key)).toEqual([PATH[0].key]);

    const overview = pathOverview(await loadPathState(db, USER, "none"));
    expect(overview.totals.done).toBe(1);
    expect(overview.next).toMatchObject({ key: PATH[1].key, status: "in_progress" });
  });

  it("a lesson answered badly is consolidated before anything new is taught", async () => {
    await beginner();
    const first = await planSession(db, provider, USER, { minutes: 30 }, T0);
    await answerBlock(first, "lesson", wrongAnswer);
    expect(await progressOf(PATH[0].key)).toMatchObject({ status: "completed" });

    const second = await planSession(db, provider, USER, { minutes: 15 }, days(1));
    expect(second.blocks.some((b) => b.type === "lesson")).toBe(false);
    const drill = second.blocks.find((b) => b.type === "targeted_drill")!;
    expect(drill.concepts[0].key).toBe(PATH[0].key);
    expect(drill.rationale).toMatch(/Before the next lesson/);
    expect(await progressOf(PATH[1].key)).toBeNull();
  });

  it("an unfinished lesson is taught again in the next session", async () => {
    await beginner();
    const first = await planSession(db, provider, USER, { minutes: 30 }, T0);
    await answerBlock(first, "lesson", rightAnswer, T0, 2);
    await finishSession(db, USER, first.id, T0);
    expect(await progressOf(PATH[0].key)).toMatchObject({ status: "introduced" });

    const second = await planSession(db, provider, USER, { minutes: 30 }, days(1));
    expect(second.blocks[0]).toMatchObject({ type: "lesson", rationale: expect.stringMatching(/started/) });
    expect(second.blocks[0].lesson?.key).toBe(PATH[0].key);
    expect(second.blocks[0].items).toHaveLength(lessonItemCount(PATH[0].key));
  });

  it("an open session picks up rewritten practice without touching answered items", async () => {
    await beginner();
    const view = await planSession(db, provider, USER, { minutes: 30 }, T0);
    // Simulate a session planned before the content changed: an outdated item, and an answered item whose
    // stored content must stay what was graded.
    const lessonItems = view.blocks[0].items;
    const [stale, answered] = [lessonItems[1].id, lessonItems[0].id];
    const [staleRow] = await db.select().from(exercises).where(eq(exercises.id, stale));
    await db.update(exercises).set({ content: { ...staleRow.content, prompt: "Old prompt?" } as ExerciseContent }).where(eq(exercises.id, stale));
    const [answeredRow] = await db.select().from(exercises).where(eq(exercises.id, answered));
    await submitExerciseAttempt(db, provider, USER, { exerciseId: answered, response: rightAnswer(answeredRow.content) }, T0);
    await db.update(exercises).set({ content: { ...answeredRow.content, prompt: "Shown when answered" } as ExerciseContent }).where(eq(exercises.id, answered));

    const reopened = await getSessionView(db, USER, view.id);
    const find = (id: string) => reopened.blocks.flatMap((b) => b.items).find((i) => i.id === id)!;
    const s = find(stale);
    expect(s.kind === "exercise" && s.content.prompt).not.toBe("Old prompt?");
    const a = find(answered);
    expect(a.kind === "exercise" && a.content.prompt).toBe("Shown when answered");
  });

  it("an old session's reflection is optional: it never holds the session open, and a note can be saved", async () => {
    await beginner();
    const view = await planSession(db, provider, USER, { minutes: 30 }, T0);
    // A reflection planned by planner-v3, left unanswered.
    await db.insert(exercises).values({
      id: "old-reflection", userId: USER, sessionId: view.id, blockIndex: 1, position: 0, type: "reflection", skill: "writing",
      conceptKey: null, cefrLevel: "A1", difficulty: 0, sourceType: "fixed", createdAt: T0,
      content: { type: "reflection", instructions: "Réflexion", prompt: "Qu'avez-vous appris ?", hint: null },
    });
    await answerBlock(view, "lesson", rightAnswer);
    const done = await getSessionView(db, USER, view.id);
    expect(done.status).toBe("completed");
    expect(done.progress.done).toBe(done.progress.total);

    const noted = await saveSessionNote(db, USER, view.id, { note: "  nasal vowels  " });
    expect(noted.note).toBe("nasal vowels");
    expect(await latestSessionNote(db, USER)).toMatchObject({ note: "nasal vowels" });
    await expect(saveSessionNote(db, USER, view.id, { note: "x".repeat(501) })).rejects.toThrow(/Invalid note/);
    await expect(saveSessionNote(db, "someone-else", view.id, { note: "hi" })).rejects.toThrow(/not found/i);
  });

  it("multiple-choice items are graded exactly, with the curated explanation", async () => {
    await beginner();
    const view = await planSession(db, provider, USER, { minutes: 30 }, T0);
    const choice = view.blocks[0].items.find((i) => i.kind === "exercise" && i.type === "multiple_choice")!;
    const [ex] = await db.select().from(exercises).where(eq(exercises.id, choice.id));
    const fb = await submitExerciseAttempt(db, provider, USER, { exerciseId: choice.id, response: wrongAnswer(ex.content) }, T0);
    expect(fb).toMatchObject({ status: "applied", isCorrect: false, evaluationSource: "deterministic" });
    expect(fb.explanation).toBe(ex.content.explanation);
    expect(fb.expectedAnswers).toHaveLength(1);
    expect(provider.analyzeCalls).toBe(0);
  });
});

describe("learning path: placement", () => {
  it("a learner placed at A2 starts at B1 and can be drilled on A1–A2", async () => {
    await beginner(USER, "A2");
    const view = await planSession(db, provider, USER, { minutes: 30 }, T0);
    const firstB1 = PATH.find((l) => l.level === "B1")!;
    expect(view.blocks[0].lesson?.key).toBe(firstB1.key);
    const drill = view.blocks.find((b) => b.type === "targeted_drill")!;
    for (const c of drill.concepts) expect(["A1", "A2"]).toContain(PATH.find((l) => l.key === c.key)?.level);

    const overview = pathOverview(await loadPathState(db, USER, "A2"));
    expect(overview.levels.find((l) => l.level === "A1")).toMatchObject({ done: PATH.filter((l) => l.level === "A1").length });
  });

  it("an update without startingLevel keeps the placement", async () => {
    const created = await beginner(USER, "A1");
    expect(created.startingLevel).toBe("A1");
    const withoutLevel: Partial<typeof PROFILE> = { ...PROFILE };
    delete withoutLevel.startingLevel;
    const updated = await upsertProfile(db, USER, { ...withoutLevel, displayName: "Renamed" }, T0);
    expect(updated.startingLevel).toBe("A1");
  });
});

describe("answer-key fallback", () => {
  it("a closed item is graded from its answer key when the model is unavailable", async () => {
    await beginner();
    provider.analyze = async () => {
      throw new Error("model down");
    };
    const view = await planSession(db, provider, USER, { minutes: 30 }, T0);
    const fill = view.blocks[0].items.find((i) => i.kind === "exercise" && (i.type === "fill_blank" || i.type === "translation"))!;
    const fb = await submitExerciseAttempt(db, provider, USER, { exerciseId: fill.id, response: "zzz" }, T0);
    expect(fb).toMatchObject({ status: "applied", isCorrect: false, evaluationSource: "deterministic", confidence: 0.5 });
    expect(fb.expectedAnswers?.length).toBeGreaterThan(0);
    expect(fb.message).toMatch(/may still be correct/);
    expect(provider.analyzeCalls).toBe(1);
  });
});

describe("learning path: learner data", () => {
  it("is exported, moved with a guest's data, and deleted", async () => {
    await beginner("guest");
    await planSession(db, provider, "guest", { minutes: 15 }, T0);
    expect((await exportLearnerData(db, "guest")).lessonProgress).toHaveLength(1);

    expect(await transferLearnerData(db, "guest", "account")).toBe("moved");
    expect(await progressOf(PATH[0].key, "account")).not.toBeNull();
    expect(await progressOf(PATH[0].key, "guest")).toBeNull();

    await db.transaction((tx) => deleteLearnerData(tx, "account"));
    expect((await exportLearnerData(db, "account")).lessonProgress).toHaveLength(0);
  });
});
