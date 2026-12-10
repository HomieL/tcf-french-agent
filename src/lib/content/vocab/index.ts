import { createHash } from "node:crypto";

import { PATH, type PathLevel } from "@/lib/content/curriculum";
import examplesJson from "./examples.json";
import levelsJson from "./levels.json";
import wordsJson from "./words.json";

/**
 * Vocabulary (Layer 2). Two sources:
 * - core words built by scripts/vocab/build_vocab.py from open datasets (see docs/vocabulary.md), and
 * - the curated vocabulary of each learning-path lesson.
 * Server-only (uses node:crypto); the browser receives card views.
 */

export interface WordExample {
  fr: string;
  en: string;
  /** Tatoeba sentence id and author (CC BY 2.0 FR), for attribution. */
  source: { id: number; author: string } | null;
}

export interface VocabWord {
  key: string;
  /** Head word used to avoid duplicate cards across sources. */
  lemma: string;
  display: string;
  pos: string | null;
  gender: string | null;
  gloss: string[];
  note: string | null;
  level: PathLevel;
  /** Order within the level (1 = most useful first). */
  rank: number;
  source: "core" | "lesson";
  /** "canada": from the life-in-Canada supplement (words of public-service texts that textbooks lack). */
  topic: string | null;
  lessonKey: string | null;
  examples: WordExample[];
  /** Native speaker recording on Wikimedia Commons (Lingua Libre, CC BY-SA 4.0). */
  audio: { url: string; speaker: string; page: string } | null;
}

interface RawWord {
  key: string;
  lemma: string;
  pos: string;
  gender: string | null;
  display: string;
  gloss: string[];
  audio: { file: string; speaker: string } | null;
  topic?: string;
}

/** Commons serves an mp3 transcode of each recording at a path derived from the md5 of the file name. */
export function commonsAudio(file: string): { url: string; page: string } {
  const name = file.replace(/ /g, "_");
  const h = createHash("md5").update(name).digest("hex");
  // Same encoding as Commons links (parentheses and quotes escaped too).
  const q = encodeURIComponent(name).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return {
    url: `https://upload.wikimedia.org/wikipedia/commons/transcoded/${h[0]}/${h.slice(0, 2)}/${q}/${q}.mp3`,
    page: `https://commons.wikimedia.org/wiki/File:${q}`,
  };
}

const raw = wordsJson as RawWord[];
const levels = levelsJson as Record<string, { level: PathLevel; rank: number }>;
const examples = examplesJson as unknown as Record<string, { id: number; fr: string; en: string; author: string }[]>;

const audioOf = (a: RawWord["audio"]) => (a ? { ...commonsAudio(a.file), speaker: a.speaker } : null);

export const CORE_WORDS: VocabWord[] = raw
  .filter((w) => levels[w.key])
  .map((w) => ({
    key: `c:${w.key}`,
    lemma: w.lemma,
    display: w.display,
    pos: w.pos,
    gender: w.gender,
    gloss: w.gloss,
    note: null,
    level: levels[w.key].level,
    rank: levels[w.key].rank,
    source: "core" as const,
    topic: w.topic ?? null,
    lessonKey: null,
    examples: (examples[w.key] ?? []).map((e) => ({ fr: e.fr, en: e.en, source: { id: e.id, author: e.author } })),
    audio: audioOf(w.audio),
  }))
  .sort((a, b) => a.level.localeCompare(b.level) || a.rank - b.rank);

const coreByLemma = new Map(CORE_WORDS.map((w) => [w.lemma, w]));

/** "le café" → "café", "l'eau (f.)" → "eau", "oui / non" → "oui", "s'il vous plaît" stays a phrase. */
export function headWord(fr: string): string {
  return fr
    .toLowerCase()
    .split(" / ")[0]
    .replace(/\(.*?\)/g, "")
    .replace(/^(le|la|les|un|une|des)\s+/, "")
    .replace(/^l['’]/, "")
    .trim();
}

const slug = (s: string) => s.toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export const LESSON_WORDS: VocabWord[] = PATH.flatMap((l) => {
  const used = new Map<string, number>();
  return l.vocabulary.map((v, i) => {
    const head = headWord(v.fr);
    const core = coreByLemma.get(head);
    // où and ou share a slug: number the repeats so keys stay unique and stable.
    const base = slug(v.fr);
    const n = (used.get(base) ?? 0) + 1;
    used.set(base, n);
    return {
      key: `l:${l.key}:${base}${n > 1 ? `-${n}` : ""}`,
      lemma: head,
      display: v.fr,
      pos: null,
      gender: null,
      gloss: [v.en],
      note: v.note ?? null,
      level: l.level,
      rank: l.order * 100 + i,
      source: "lesson" as const,
      topic: null,
      lessonKey: l.key,
      // A lesson word that is also a core word borrows its examples and its native recording.
      examples: core?.examples ?? [],
      audio: core?.audio ?? null,
    };
  });
});

const BY_KEY = new Map([...CORE_WORDS, ...LESSON_WORDS].map((w) => [w.key, w]));
export function vocabWord(key: string): VocabWord | null {
  return BY_KEY.get(key) ?? null;
}

export function lessonWords(lessonKey: string): VocabWord[] {
  return LESSON_WORDS.filter((w) => w.lessonKey === lessonKey);
}

export const VOCAB_PROVENANCE = {
  core: "Core vocabulary built from FLELex (CEFR levels, CC BY-NC-SA 4.0), Lexique 3.83 (CC BY-SA 4.0), WikDict/Wiktionary glosses (CC BY-SA 4.0), Tatoeba examples (CC BY 2.0 FR) and Lingua Libre recordings (CC BY-SA 4.0); reviewed and corrected in scripts/vocab/.",
  lesson: "Vocabulary written for the learning-path lessons (curated layer).",
};
