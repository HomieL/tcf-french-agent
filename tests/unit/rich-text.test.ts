import { describe, expect, it } from "vitest";

import { frenchSpans, parseBlocks, parseParagraph, parseRich, richProblems, stripRich } from "@/lib/content/rich-text";

describe("lesson rich text", () => {
  it("splits French spans from English prose", () => {
    expect(parseRich("Say {bonjour} to the clerk.")).toEqual([
      { kind: "text", text: "Say " },
      { kind: "fr", text: "bonjour" },
      { kind: "text", text: " to the clerk." },
    ]);
    expect(stripRich("Say {bonjour} to {madame}.")).toBe("Say bonjour to madame.");
  });

  it("reads the heading line of a paragraph", () => {
    expect(parseParagraph("# Silent endings\nA final consonant is silent.")).toEqual({ title: "Silent endings", body: "A final consonant is silent." });
    expect(parseParagraph("No heading here.")).toEqual({ title: null, body: "No heading here." });
  });

  it("turns a run of three or more French–meaning pairs into a glossary, keeping the text around it", () => {
    const blocks = parseBlocks("Question words: {où} (where), {quand} (when), and {comment} (how). Put them first.");
    expect(blocks).toEqual([
      { kind: "inline", segments: [{ kind: "text", text: "Question words:" }] },
      { kind: "glossary", entries: [{ fr: "où", en: "where" }, { fr: "quand", en: "when" }, { fr: "comment", en: "how" }] },
      { kind: "inline", segments: [{ kind: "text", text: "Put them first." }] },
    ]);
  });

  it("keeps French marked inside a glossary meaning", () => {
    const [g] = parseBlocks("{être} ({que je sois}), {avoir} ({que j'aie}), {aller} ({que j'aille}).");
    expect(g).toEqual({ kind: "glossary", entries: [{ fr: "être", en: "{que je sois}" }, { fr: "avoir", en: "{que j'aie}" }, { fr: "aller", en: "{que j'aille}" }] });
  });

  it("does not start a grid halfway through a list", () => {
    const blocks = parseBlocks("Use {pourtant} (and yet), {cependant} and {toutefois} (however), {néanmoins} (nevertheless), {en revanche} (on the other hand).");
    expect(blocks.map((b) => b.kind)).toEqual(["inline"]);
  });

  it("leaves two pairs inline: a glossary needs three", () => {
    const blocks = parseBlocks("Use {merci} (thank you) and {pardon} (sorry).");
    expect(blocks).toHaveLength(1);
    expect(blocks[0].kind).toBe("inline");
  });

  it("does not swallow pairs separated by other words", () => {
    const blocks = parseBlocks("{j'ai faim} (I am hungry), {j'ai soif} (I am thirsty), but also {j'ai froid} (I am cold).");
    expect(blocks.some((b) => b.kind === "glossary")).toBe(false);
  });

  it("flags broken markup", () => {
    expect(richProblems("# Title\nA {b} c.", { heading: true })).toEqual([]);
    expect(richProblems("A {b c.", { heading: false })).toContain("unbalanced braces");
    expect(richProblems("A {b {c}}.", { heading: false })).toContain("unbalanced or nested braces");
    expect(richProblems("A { } c.", { heading: false })).toContain("empty French span");
    expect(richProblems("No heading.", { heading: true })).toContain('missing "# Title" heading line');
    expect(richProblems("# Title\nA tip.", { heading: false })).toContain("heading only allowed in explanation paragraphs");
  });
});

describe("wrong forms", () => {
  it("marks {!…} as a wrong form, folds a leading * into it, and strips the markup", () => {
    expect(parseRich("Never say *{!je vais à le parc}.")).toEqual([
      { kind: "text", text: "Never say " },
      { kind: "wrong", text: "je vais à le parc" },
      { kind: "text", text: "." },
    ]);
    expect(stripRich("Never say *{!je vais à le parc}, say {au parc}.")).toBe("Never say *je vais à le parc, say au parc.");
  });
});

describe("rule bodies with lines and bullets", () => {
  it("groups bullet lines into a list and keeps other lines as paragraphs", () => {
    const blocks = parseBlocks("Some letter pairs make one sound:\n- {ou} as in {vous}\n- {oi} as in {moi}\n- {au} as in {beau}\nThe pairs never change.");
    expect(blocks.map((b) => b.kind)).toEqual(["inline", "list", "inline"]);
    const list = blocks[1];
    expect(list.kind === "list" && list.items).toHaveLength(3);
  });

  it("flags malformed bullets and French that crosses a line", () => {
    expect(richProblems("# T\nLead:\n-no space", { heading: true })).toContain('bullet must start with "- ": -no space');
    expect(richProblems("# T\nA {b\nc}", { heading: true }).some((p) => p.startsWith("French span crosses a line"))).toBe(true);
    expect(richProblems("A tip\non two lines", { heading: false })).toContain("tips are one line");
  });

  it("lists the French spans of a text, wrong forms included", () => {
    expect(frenchSpans("Say {au parc}, never {!à le parc}.")).toEqual(["au parc", "!à le parc"]);
  });
});
