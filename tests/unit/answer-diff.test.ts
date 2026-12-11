import { describe, expect, it } from "vitest";

import { closestAnswerDiff } from "@/lib/domain/answer-diff";

const marked = (tokens: { text: string; kind: string }[]) => tokens.filter((t) => t.kind !== "same").map((t) => t.text);

describe("closest answer diff", () => {
  it("points at the words that differ, against the closest accepted answer", () => {
    const d = closestAnswerDiff("Bonsoir madame, comment vas-tu ?", ["Bonsoir, madame. Comment allez-vous ?", "Bonsoir, madame. Vous allez bien ?"])!;
    expect(d.target).toBe("Bonsoir, madame. Comment allez-vous ?");
    expect(marked(d.yours)).toEqual(["vas-tu"]);
    expect(marked(d.correct)).toEqual(["allez-vous"]);
    expect(d.similarity).toBeGreaterThan(0.6);
  });

  it("keeps accents significant and ignores case and punctuation", () => {
    const d = closestAnswerDiff("ou est la gare", ["Où est la gare ?"])!;
    expect(marked(d.yours)).toEqual(["ou"]);
    expect(marked(d.correct)).toEqual(["Où"]);
  });

  it("reports a low similarity when the answer is not an attempt at the target", () => {
    const d = closestAnswerDiff("Bien, et toi ?", ["Bonsoir, madame. Comment allez-vous ?"])!;
    expect(d.similarity).toBeLessThan(0.3);
    expect(marked(d.correct)).toEqual(["Bonsoir,", "madame.", "Comment", "allez-vous"]);
  });

  it("returns null without accepted answers", () => {
    expect(closestAnswerDiff("x", [])).toBeNull();
  });
});
