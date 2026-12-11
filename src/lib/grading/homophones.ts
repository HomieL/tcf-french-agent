/**
 * Short meanings for telling homophones apart in feedback (« et » and « est » sound the same). Curated
 * language knowledge (Layer 2): the grammar words that learners most often confuse in dictation, written
 * for this project. Other words fall back to the English gloss of their lemma in the app's word list.
 */
import wordsJson from "@/lib/content/vocab/words.json";

import { analyses } from "./morphology";

const SENSE: Record<string, string> = {
  a: "has, from avoir",
  à: "to, at",
  as: "have, from avoir (tu)",
  et: "and",
  est: "is, from être",
  es: "are, from être (tu)",
  son: "his, her",
  sont: "are, from être",
  on: "one, we",
  ont: "have, from avoir",
  ou: "or",
  où: "where",
  ces: "these, those",
  ses: "his, her (plural)",
  mes: "my (plural)",
  mais: "but",
  ce: "this, it",
  se: "himself, herself, themselves",
  la: "the (feminine), her",
  là: "there",
  sa: "his, her",
  ça: "that",
  peu: "little",
  peut: "can, from pouvoir (il, elle)",
  peux: "can, from pouvoir (je, tu)",
  leur: "their; to them",
  leurs: "their (plural)",
  quel: "which",
  quelle: "which (feminine)",
  quels: "which (plural)",
  quelles: "which (feminine plural)",
  sans: "without",
  cent: "a hundred",
  dans: "in",
  si: "if; so",
  ni: "nor",
  du: "some, of the",
  dû: "had to, from devoir",
  sur: "on",
  sûr: "sure",
  vers: "towards",
  vert: "green",
  verre: "glass",
  mer: "sea",
  mère: "mother",
  foi: "faith",
  fois: "time (once, twice)",
  voix: "voice",
  voie: "way, lane",
};

const GLOSS = new Map<string, string>();
for (const w of wordsJson as { lemma: string; gloss: string[] }[]) if (!GLOSS.has(w.lemma) && w.gloss[0]) GLOSS.set(w.lemma, w.gloss[0]);

/** A short English meaning for a form, or null when none is known. */
export function senseOf(form: string): string | null {
  if (SENSE[form]) return SENSE[form];
  for (const a of analyses(form)) {
    const g = GLOSS.get(a.lemma);
    if (g) return a.lemma === form ? g : `${g}, from ${a.lemma}`;
  }
  return null;
}
