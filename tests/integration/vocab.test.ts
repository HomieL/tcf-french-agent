import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";

import { PATH } from "@/lib/content/curriculum";
import { CORE_WORDS, lessonWords } from "@/lib/content/vocab";
import type { Db } from "@/lib/db/client";
import { exercises, modelRuns, vocabCards, vocabReviews } from "@/lib/db/schema";
import { NEW_WORDS_PER_DAY } from "@/lib/domain/vocab";
import { BadRequestError, NotFoundError, TooManyRequestsError } from "@/lib/errors";
import { deleteLearnerData, exportLearnerData } from "@/lib/services/accounts";
import { submitExerciseAttempt } from "@/lib/services/attempts";
import { upsertProfile } from "@/lib/services/profile";
import { planSession } from "@/lib/services/sessions";
import { dueWords, getWordsOverview, learnNewWords, reviewWord } from "@/lib/services/vocab";
import { PROFILE, ScriptedProvider, T0, USER, days, freshDb, insertExercises } from "./helpers";

let db: Db;
let provider: ScriptedProvider;

beforeEach(async () => {
  db = await freshDb();
  provider = new ScriptedProvider();
});

const beginner = () => upsertProfile(db, USER, { ...PROFILE, startingLevel: "none" }, T0);
const cards = () => db.select().from(vocabCards).where(eq(vocabCards.userId, USER));

describe("words", () => {
  it("a lesson's words become cards when the lesson is taught, due right away", async () => {
    await beginner();
    await planSession(db, provider, USER, { minutes: 30 }, T0);
    const rows = await cards();
    const expected = new Set(lessonWords(PATH[0].key).map((w) => w.lemma));
    expect(rows.length).toBe(expected.size);
    expect(rows.every((r) => r.source === "lesson" && r.due <= T0)).toBe(true);
    expect((await dueWords(db, USER, T0)).length).toBe(rows.length);
  });

  it("new core words follow the path order, open level by level, never repeat a head word, and have a daily limit", async () => {
    await beginner();
    await planSession(db, provider, USER, { minutes: 30 }, T0);
    const lessonLemmas = new Set((await cards()).map((r) => r.lemma));

    const first = await learnNewWords(db, USER, "none", "A1", T0);
    expect(first).toHaveLength(10);
    expect(first.every((w) => w.level === "A1" && w.isNew && w.source === "core")).toBe(true);
    expect(first[0].key).toBe(CORE_WORDS.find((w) => !lessonLemmas.has(w.lemma))!.key);
    const lemmas = (await cards()).map((r) => r.lemma);
    expect(new Set(lemmas).size).toBe(lemmas.length);

    await learnNewWords(db, USER, "none", "A1", T0);
    await expect(learnNewWords(db, USER, "none", "A1", T0)).rejects.toBeInstanceOf(TooManyRequestsError);
    const overview = await getWordsOverview(db, USER, "none", "A1", T0);
    expect(overview).toMatchObject({ addedToday: NEW_WORDS_PER_DAY, dailyLimit: NEW_WORDS_PER_DAY, openLevels: ["A1"] });
    expect(overview.levels.find((l) => l.level === "A2")).toMatchObject({ open: false, carded: 0 });

    // The next day opens a new allowance.
    expect(await learnNewWords(db, USER, "none", "A1", days(1))).toHaveLength(10);
  });

  it("a learner placed at A2 gets B1 words, not words they already know", async () => {
    await upsertProfile(db, USER, { ...PROFILE, startingLevel: "A2" }, T0);
    const added = await learnNewWords(db, USER, "A2", "B1", T0);
    expect(added.every((w) => w.level === "B1")).toBe(true);
  });

  it("reviews reschedule a card with the learner's rating and are logged", async () => {
    await beginner();
    const [w] = await learnNewWords(db, USER, "none", "A1", T0, 1);
    const good = await reviewWord(db, USER, w.key, { rating: "good" }, T0);
    expect(new Date(good.due).getTime()).toBeGreaterThan(T0.getTime());
    const [card] = await db.select().from(vocabCards).where(and(eq(vocabCards.userId, USER), eq(vocabCards.wordKey, w.key)));
    expect(card.reps).toBe(1);
    expect(await dueWords(db, USER, T0)).toHaveLength(0);
    expect(await db.select().from(vocabReviews)).toHaveLength(1);

    await expect(reviewWord(db, USER, w.key, { rating: "perfect" }, T0)).rejects.toBeInstanceOf(BadRequestError);
    await expect(reviewWord(db, USER, "c:nope:noun", { rating: "good" }, T0)).rejects.toBeInstanceOf(NotFoundError);
    await expect(reviewWord(db, "someone-else", w.key, { rating: "good" }, T0)).rejects.toBeInstanceOf(NotFoundError);
  });

  it("cards and reviews are learner data: exported and deleted with the account", async () => {
    await beginner();
    const [w] = await learnNewWords(db, USER, "none", "A1", T0, 1);
    await reviewWord(db, USER, w.key, { rating: "easy" }, T0);
    const data = await exportLearnerData(db, USER);
    expect(data.vocabCards).toHaveLength(1);
    expect(data.vocabReviews).toHaveLength(1);
    await db.transaction((tx) => deleteLearnerData(tx, USER));
    expect(await cards()).toHaveLength(0);
    expect(await db.select().from(vocabReviews)).toHaveLength(0);
  });
});

describe("listening", () => {
  it("a lesson block ends with a dictation and a listen-and-choose item, marked as listening", async () => {
    await beginner();
    const view = await planSession(db, provider, USER, { minutes: 30 }, T0);
    const types = view.blocks[0].items.map((i) => (i.kind === "exercise" ? i.type : i.kind));
    expect(types).toContain("dictation");
    expect(types).toContain("listen_choice");
    const rows = await db.select().from(exercises).where(eq(exercises.sessionId, view.id));
    expect(rows.filter((r) => r.type === "dictation" || r.type === "listen_choice").every((r) => r.skill === "listening")).toBe(true);
  });

  it("dictation is graded from the answer key, never by the model; accents are reported", async () => {
    await beginner();
    const view = await planSession(db, provider, USER, { minutes: 30 }, T0);
    const item = view.blocks[0].items.find((i) => i.kind === "exercise" && i.type === "dictation")!;
    const [ex] = await db.select().from(exercises).where(eq(exercises.id, item.id));
    if (ex.content.type !== "dictation") throw new Error("not a dictation");
    const text = ex.content.audioText;
    const noAccents = text.normalize("NFD").replace(/\p{Diacritic}/gu, "");
    const fb = await submitExerciseAttempt(db, provider, USER, { exerciseId: item.id, response: noAccents === text ? "zzz" : noAccents }, T0);
    expect(fb).toMatchObject({ status: "applied", isCorrect: false, evaluationSource: "deterministic" });
    expect(fb.message).toBeTruthy();
    expect(provider.analyzeCalls).toBe(0);
  });

  it("dictation: the same words count as correct whatever the punctuation; a missing hyphen is explained", async () => {
    await beginner();
    const view = await planSession(db, provider, USER, { minutes: 30 }, T0);
    const items = view.blocks.flatMap((b) => b.items).filter((i) => i.kind === "exercise");
    const [first] = items.filter((i) => i.type === "dictation");
    const [ex] = await db.select().from(exercises).where(eq(exercises.id, first.id));
    if (ex.content.type !== "dictation") throw new Error("not a dictation");
    const loose = ex.content.audioText.replace(/[.,!?;:«»]/g, " ").toLowerCase();
    const fb = await submitExerciseAttempt(db, provider, USER, { exerciseId: first.id, response: loose }, T0);
    expect(fb).toMatchObject({ isCorrect: true, errors: [] });

    const { ids } = await insertExercises(db, [
      { content: { type: "dictation", instructions: "", prompt: "Write the sentence you hear.", audioText: "Comment allez-vous ?", acceptedAnswers: ["Comment allez-vous ?"], hint: null } },
    ]);
    const hyphen = await submitExerciseAttempt(db, provider, USER, { exerciseId: ids[0], response: "comment allez vous" }, T0);
    expect(hyphen).toMatchObject({ isCorrect: false, grader: "dictionary" });
    expect(hyphen.errors[0].explanation).toContain("joined with a hyphen");
    expect(provider.analyzeCalls).toBe(0);
  });

  it("a placed learner's session has a listening block served from lessons, without a model call", async () => {
    await upsertProfile(db, USER, { ...PROFILE, startingLevel: "A2" }, T0);
    const view = await planSession(db, provider, USER, { minutes: 45 }, T0);
    const block = view.blocks.find((b) => b.type === "listening")!;
    expect(block.items.length).toBeGreaterThan(0);
    for (const it of block.items) expect(it.kind === "exercise" && ["dictation", "listen_choice"].includes(it.type)).toBe(true);
    const runs = await db.select().from(modelRuns).where(eq(modelRuns.purpose, "generate_exercises"));
    // One generation run per drill/reading/writing concept; none for listening.
    const generatedBlocks = view.blocks.filter((b) => ["targeted_drill", "reading", "writing"].includes(b.type));
    expect(runs.length).toBe(generatedBlocks.reduce((a, b) => a + b.concepts.length, 0));
  });
});
