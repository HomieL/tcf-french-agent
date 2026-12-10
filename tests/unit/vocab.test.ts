import { describe, expect, it } from "vitest";

import { CURRICULUM_BANK, PATH } from "@/lib/content/curriculum";
import { CORE_WORDS, LESSON_WORDS, commonsAudio, headWord, vocabWord } from "@/lib/content/vocab";
import { newWordCard, rateCard } from "@/lib/domain/scheduling";
import { openLevels, pickNewWords } from "@/lib/domain/vocab";
import { planLesson, type ConceptState } from "@/lib/domain/planner";

describe("core vocabulary data", () => {
  it("has a few thousand words across A1–B2, most frequent first", () => {
    expect(CORE_WORDS.length).toBeGreaterThan(3000);
    for (const lv of ["A1", "A2", "B1", "B2"]) expect(CORE_WORDS.filter((w) => w.level === lv).length, lv).toBeGreaterThan(300);
    const a1 = CORE_WORDS.filter((w) => w.level === "A1").slice(0, 30).map((w) => w.lemma);
    for (const w of ["être", "avoir", "aller", "faire"]) expect(a1).toContain(w);
  });

  it("every word is complete and consistent", () => {
    const keys = new Set<string>();
    for (const w of CORE_WORDS) {
      expect(keys.has(w.key), w.key).toBe(false);
      keys.add(w.key);
      expect(w.gloss.length, w.key).toBeGreaterThan(0);
      expect(w.gloss.length, w.key).toBeLessThanOrEqual(3);
      if (w.pos === "noun") expect(["m", "f", "m/f"], w.key).toContain(w.gender);
      if (w.pos === "verb") expect(w.gloss[0], w.key).toMatch(/^to /);
      for (const e of w.examples) {
        expect(e.fr.trim(), w.key).not.toBe("");
        expect(e.en.trim(), w.key).not.toBe("");
      }
      if (w.audio) expect(w.audio.url).toMatch(/^https:\/\/upload\.wikimedia\.org\/wikipedia\/commons\/transcoded\/[0-9a-f]\/[0-9a-f]{2}\/.+\.mp3$/);
    }
  });

  it("contains no offensive words or glosses", () => {
    const bad = /\b(fuck|shit|cunt|bitch|whore|slut|asshole)/i;
    for (const w of CORE_WORDS) {
      expect(["merde", "putain", "connard", "salope", "foutre"]).not.toContain(w.lemma);
      for (const g of w.gloss) expect(g, w.key).not.toMatch(bad);
    }
  });

  it("includes the life-in-Canada supplement and the -s nouns FLELex's TreeTagger version loses", () => {
    const lemmas = new Set(CORE_WORDS.map((w) => w.lemma));
    for (const w of ["mois", "fois", "cours", "fils", "renseignement", "admissible", "prestation", "délai"]) expect(lemmas, w).toContain(w);
    expect(CORE_WORDS.filter((w) => w.topic === "canada").length).toBeGreaterThan(300);
    expect(lemmas.has("cégep")).toBe(false);
  });

  it("most words have a native recording and an example", () => {
    const withAudio = CORE_WORDS.filter((w) => w.audio).length / CORE_WORDS.length;
    const withExample = CORE_WORDS.filter((w) => w.examples.length > 0).length / CORE_WORDS.length;
    expect(withAudio).toBeGreaterThan(0.85);
    expect(withExample).toBeGreaterThan(0.75);
  });

  it("builds Commons mp3 URLs from the file name's md5", () => {
    expect(commonsAudio("LL-Q150 (fra)-Sartus85-aller.wav").url).toBe(
      "https://upload.wikimedia.org/wikipedia/commons/transcoded/8/87/LL-Q150_%28fra%29-Sartus85-aller.wav/LL-Q150_%28fra%29-Sartus85-aller.wav.mp3",
    );
  });
});

describe("lesson vocabulary", () => {
  it("every lesson word becomes a card with a unique key", () => {
    expect(LESSON_WORDS.length).toBe(PATH.reduce((a, l) => a + l.vocabulary.length, 0));
    expect(new Set(LESSON_WORDS.map((w) => w.key)).size).toBe(LESSON_WORDS.length);
  });

  it("strips articles to find the head word, and borrows native audio from the core list", () => {
    expect(headWord("le café")).toBe("café");
    expect(headWord("l'eau (f.)")).toBe("eau");
    expect(headWord("s'il vous plaît")).toBe("s'il vous plaît");
    const pain = LESSON_WORDS.find((w) => w.display === "le pain");
    expect(pain?.audio?.url).toBeTruthy();
    expect(vocabWord(pain!.key)).toBe(pain);
  });
});

describe("new words", () => {
  const ordered = [
    { key: "a", lemma: "a", level: "A1" },
    { key: "b", lemma: "b", level: "A1" },
    { key: "c", lemma: "c", level: "A2" },
    { key: "d", lemma: "d", level: "B1" },
  ];

  it("opens levels from the first unplaced level up to the current one", () => {
    expect(openLevels("none", "A1")).toEqual(["A1"]);
    expect(openLevels("none", "A2")).toEqual(["A1", "A2"]);
    expect(openLevels("A1", "A2")).toEqual(["A2"]);
    expect(openLevels("A1", "A2", true)).toEqual(["A1", "A2"]);
  });

  it("picks in order, skipping carded keys and head words, and respects the count", () => {
    expect(pickNewWords(ordered, ["A1", "A2"], { keys: new Set(["a"]), lemmas: new Set() }, 5).map((w) => w.key)).toEqual(["b", "c"]);
    expect(pickNewWords(ordered, ["A1", "A2"], { keys: new Set(), lemmas: new Set(["b"]) }, 5).map((w) => w.key)).toEqual(["a", "c"]);
    expect(pickNewWords(ordered, ["A1", "A2", "B1"], { keys: new Set(), lemmas: new Set() }, 2).map((w) => w.key)).toEqual(["a", "b"]);
  });

  it("schedules a forgotten word sooner than a known one", () => {
    const now = new Date("2026-12-10T10:00:00Z");
    const { card } = newWordCard(now);
    const again = rateCard(card, 1, now);
    const easy = rateCard(card, 4, now);
    expect(again.due.getTime()).toBeLessThan(easy.due.getTime());
    expect(easy.due.getTime() - now.getTime()).toBeGreaterThan(24 * 3600 * 1000);
  });
});

describe("listening items", () => {
  it("every lesson gets a dictation of one of its own examples", () => {
    for (const l of PATH) {
      const d = CURRICULUM_BANK.find((b) => b.concept === l.key && b.content.type === "dictation");
      expect(d, l.key).toBeTruthy();
      if (d?.content.type === "dictation") expect(l.examples.map((e) => e.fr)).toContain(d.content.audioText);
    }
  });

  it("listen-and-choose items offer the lesson's own translations, one of them right", () => {
    for (const b of CURRICULUM_BANK) {
      const c = b.content;
      if (c.type !== "listen_choice") continue;
      const l = PATH.find((p) => p.key === b.concept)!;
      const heard = l.examples.find((e) => e.fr === c.audioText)!;
      expect(c.options[c.correctOption], b.id).toBe(heard.en);
      expect(new Set(c.options).size, b.id).toBe(c.options.length);
    }
  });
});

describe("planner listening block", () => {
  const c = (key: string, mean: number): ConceptState => ({ key, title: key, category: "grammar", cefrLevel: "A1", mean, evidence: 3, recurringErrors: 0 });
  const base = { dueReviewIds: [], concepts: [c("x", 0.3), c("y", 0.5)], writingConcepts: [], daysToExam: null };
  const lesson = { key: "new", title: "New", itemCount: 8, kind: "new" as const };

  it("adds listening on learned concepts, but not on top of a lesson in 30 minutes", () => {
    expect(planLesson({ ...base, minutes: 30 }).blocks.find((b) => b.type === "listening")).toMatchObject({ itemCount: 2, concepts: ["x", "y"] });
    expect(planLesson({ ...base, minutes: 30, lesson }).blocks.some((b) => b.type === "listening")).toBe(false);
    expect(planLesson({ ...base, minutes: 45, lesson }).blocks.find((b) => b.type === "listening")?.itemCount).toBe(3);
    expect(planLesson({ ...base, minutes: 15 }).blocks.some((b) => b.type === "listening")).toBe(false);
  });
});
