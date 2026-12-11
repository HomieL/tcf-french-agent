import { describe, expect, it } from "vitest";

import { gradeOffline } from "@/lib/grading";
import { analyzeOffline, offlineProposal } from "@/lib/grading/offline";
import { analyses } from "@/lib/grading/morphology";

const one = (response: string, key: string | string[]) => analyzeOffline(response, Array.isArray(key) ? key : [key])!;
const classes = (response: string, key: string | string[]) => one(response, key).edits.map((e) => e.cls);

describe("morphology table", () => {
  it("knows lemmas and features from Lexique", () => {
    expect(analyses("froide")).toContainEqual(expect.objectContaining({ lemma: "froid", pos: "ADJ", gender: "f", number: "s" }));
    expect(analyses("sommes").some((a) => a.lemma === "être" && a.verb.includes("ind:pre:1p"))).toBe(true);
    expect(analyses("allés")[0].verb).toContain("par:pas:mp");
    expect(analyses("xqzt")).toEqual([]);
  });
});

describe("offline grader: provable mistakes", () => {
  it("names the auxiliary and keeps the learner's own words as the fragment", () => {
    const r = one("Hier, nous avons allé au parc.", "Hier, nous sommes allés au parc.");
    expect(r.confident).toBe(true);
    expect(r.edits).toEqual([
      expect.objectContaining({ cls: "auxiliary", original: "avons allé", correction: "sommes allés", concept: "pc_auxiliary" }),
    ]);
    expect(r.edits[0].explanation).toBe("“aller” forms the passé composé with “être”, not “avoir”: “sommes allés”.");
  });

  it("handles an elided subject inside the same edit", () => {
    const r = one("Je suis travaillé tout le week-end.", "J'ai travaillé tout le week-end.");
    expect(r.confident).toBe(true);
    expect(r.edits[0]).toMatchObject({ cls: "auxiliary", original: "Je suis", correction: "J'ai" });
  });

  it("explains adjective and participle agreement", () => {
    expect(one("Ma sœur est très grand.", "Ma sœur est très grande.").edits[0]).toMatchObject({
      cls: "agreement",
      concept: "accord_adjectifs",
      explanation: "The adjective agrees with the noun: “grande” (feminine singular).",
    });
    expect(one("Mes sœurs sont sorti hier soir.", "Mes sœurs sont sorties hier soir.").edits[0]).toMatchObject({
      cls: "agreement",
      concept: "pp_agreement",
    });
  });

  it("explains the person of a verb", () => {
    const e = one("Nous va au marché.", "Nous allons au marché.").edits[0];
    expect(e).toMatchObject({ cls: "person", original: "va", correction: "allons" });
    expect(e.explanation).toBe("“allons” is the form of “aller” that goes with nous (present).");
  });

  it("explains determiners from the noun's gender, and the vowel rule", () => {
    expect(one("Je vois le maison.", "Je vois la maison.").edits[0].explanation).toBe("“maison” is feminine, so it takes “la”.");
    expect(one("C'est ma amie.", "C'est mon amie.").edits[0].explanation).toBe("Before a vowel sound, “ma” becomes “mon”: “mon amie”.");
    expect(classes("Je vais à le marché.", "Je vais au marché.")).toEqual(["contraction"]);
    expect(classes("Je aime le café.", "J'aime le café.")).toEqual(["elision"]);
  });

  it("explains a missing ne, accents, misspellings and the infinitive/participle confusion", () => {
    expect(classes("Je mange pas de viande.", "Je ne mange pas de viande.")).toEqual(["negation"]);
    expect(one("Je mange pas de viande.", "Je ne mange pas de viande.").edits[0]).toMatchObject({ original: "mange", correction: "ne mange" });
    expect(classes("Je vais à l'hopital.", "Je vais à l'hôpital.")).toEqual(["accent"]);
    expect(one("Il va a Paris.", "Il va à Paris.").edits[0].explanation).toContain("sound the same");
    expect(classes("Demain, je pourai venir.", "Demain, je pourrai venir.")).toEqual(["misspelling"]);
    expect(classes("J'ai manger une pomme.", "J'ai mangé une pomme.")).toEqual(["participle"]);
    expect(classes("Je vais mangé.", "Je vais manger.")).toEqual(["infinitive"]);
  });
});

describe("offline grader: dictation-style mistakes", () => {
  it("explains a missing hyphen, and ignores capitals and punctuation", () => {
    const r = one("bonjour madame, comment allez vous", "Bonjour, madame. Comment allez-vous ?");
    expect(r).toMatchObject({ confident: true, isCorrect: false });
    expect(r.edits).toEqual([
      expect.objectContaining({
        cls: "hyphen",
        original: "allez vous",
        correction: "allez-vous",
        explanation: "The verb and the pronoun after it are joined with a hyphen: “allez-vous”.",
      }),
    ]);
    expect(one("Donne moi le pain.", "Donne-moi le pain.").confident).toBe(true);
    expect(one("C'est peut être vrai.", "C'est peut-être vrai.").edits[0].explanation).toBe("This is written with a hyphen: “peut-être”.");
    expect(one("Vous êtes bien-venu.", "Vous êtes bienvenu.").edits).toHaveLength(1);
  });

  it("tells homophones apart with their meanings", () => {
    expect(one("Il et grand.", "Il est grand.").edits[0]).toMatchObject({
      cls: "homophone",
      explanation: "“est” (is, from être) and “et” (and) sound the same. Here it is “est”.",
    });
    expect(classes("Ils son partis.", "Ils sont partis.")).toEqual(["homophone"]);
    expect(classes("Il va a Paris.", "Il va à Paris.")).toEqual(["homophone"]);
    expect(one("Ils ont un verre.", "Ils ont un vert.").edits[0].explanation).toBe("“vert” (green) and “verre” (glass) sound the same. Here it is “vert”.");
  });

  it("says when two forms of the same verb sound the same", () => {
    expect(one("Tu as manger ?", "Tu as mangé ?").edits[0].explanation).toBe(
      "After “as”, use the past participle “mangé”, not the infinitive “manger”. “manger” and “mangé” sound the same.",
    );
    expect(one("Vous manger ici.", "Vous mangez ici.").edits[0]).toMatchObject({
      cls: "person",
      explanation: "Here the verb is conjugated: “mangez” is the form of “manger” that goes with vous (present). “manger” and “mangez” sound the same.",
    });
  });

  it("leaves a tense that sounds alike to the model", () => {
    expect(one("Je mangerais demain.", "Je mangerai demain.").confident).toBe(false);
  });
});

describe("offline grader: what it does not claim", () => {
  it("is unsure about another tense or mood, a different word, word order or a missing word", () => {
    for (const [response, key] of [
      ["Je veux que tu viens.", "Je veux que tu viennes."],
      ["Ce film est plus bon que le livre.", "Ce film est meilleur que le livre."],
      ["Je vois la tous les jours.", "Je la vois tous les jours."],
      ["J'ai assisté la réunion.", "J'ai assisté à la réunion."],
      ["Je vais dans le parc.", "Je vais au parc."],
    ]) {
      const r = one(response, key);
      expect(r.confident, response).toBe(false);
      expect(r.edits.some((e) => e.cls === "other"), response).toBe(true);
    }
  });

  it("is unsure when the answer is far from every key", () => {
    const r = one("Sorry, I don't know.", "Nous allons au cinéma ce soir.");
    expect(r.confident).toBe(false);
    expect(offlineProposal(r).errors).toEqual([]);
  });

  it("is unsure with more than three edits even if each is explained", () => {
    const r = one("Le fille est petit et le maison est grand.", "La fille est petite et la maison est grande.");
    expect(r.edits.length).toBeGreaterThan(3);
    expect(r.confident).toBe(false);
  });

  it("treats same words with other punctuation or case as correct, and picks the closest key", () => {
    expect(one("hier nous sommes allés au parc", "Hier, nous sommes allés au parc.")).toMatchObject({ isCorrect: true, confident: true });
    expect(one("Nous sommes allé au parc.", ["On est allés au parc.", "Nous sommes allés au parc."]).target).toBe("Nous sommes allés au parc.");
  });
});

describe("gradeOffline", () => {
  it("fills the blank so explanations can use the sentence, and quotes only the learner's words", () => {
    const g = gradeOffline({ type: "fill_blank", instructions: "", prompt: "Hier, nous ___ au cinéma.", acceptedAnswers: ["sommes allés"], hint: null }, "avons allé")!;
    expect(g.confident).toBe(true);
    expect(g.evaluation).toMatchObject({ source: "deterministic", provider: "offline:v1", isCorrect: false, score: 0, droppedClaims: [] });
    expect(g.evaluation.errors[0]).toMatchObject({ original: "avons allé", correction: "sommes allés", conceptKey: "pc_auxiliary" });
  });

  it("accepts a learner who typed the whole sentence in a fill-in", () => {
    const g = gradeOffline({ type: "fill_blank", instructions: "", prompt: "Elle est ___ .", acceptedAnswers: ["grande"], hint: null }, "Elle est grand.")!;
    expect(g.evaluation.errors[0]).toMatchObject({ original: "grand", correction: "grande" });
  });
});
