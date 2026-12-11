/**
 * French word forms from Lexique 3.83 (CC BY-SA 4.0; see src/lib/content/morph/ and docs/grading.md).
 * Server-only: the table is ~2 MB and is loaded on first use.
 */
import data from "@/lib/content/morph/forms.json";

export interface Analysis {
  lemma: string;
  /** Lexique part of speech: NOM, ADJ, VER, AUX, ART:def, PRO:per, ... */
  pos: string;
  /** Nominal words: gender (m/f/"") and number (s/p/""). */
  gender: string;
  number: string;
  /** Verbs: Lexique infover entries, e.g. "ind:pre:1p", "par:pas:fs". */
  verb: string[];
}

let index: Map<string, Analysis[]> | null = null;

function build(): Map<string, Analysis[]> {
  const map = new Map<string, Analysis[]>();
  for (const line of (data as { entries: string[] }).entries) {
    const [lemma, pos, forms] = line.split("\t");
    const isVerb = pos === "VER" || pos === "AUX";
    for (const item of forms.split("|")) {
      const eq = item.indexOf("=");
      const form = item.slice(0, eq);
      const feats = item.slice(eq + 1);
      const a: Analysis = isVerb
        ? { lemma, pos, gender: "", number: "", verb: feats ? feats.split(",") : [] }
        : { lemma, pos, gender: feats.includes("m") ? "m" : feats.includes("f") ? "f" : "", number: feats.includes("p") ? "p" : feats.includes("s") ? "s" : "", verb: [] };
      const list = map.get(form);
      if (list) list.push(a);
      else map.set(form, [a]);
    }
  }
  return map;
}

/** Every analysis of a lower-case form; empty when the form is not in the table. */
export function analyses(form: string): Analysis[] {
  index ??= build();
  return index.get(form) ?? [];
}

export function isKnownForm(form: string): boolean {
  return analyses(form).length > 0;
}
