/**
 * Learning path (Layer 2: curated language knowledge). Original lessons written for this project.
 *
 * The sequence follows the level assignments of the Eaquals/CIEP "Inventaire linguistique des contenus
 * clés des niveaux du CECRL" (2015) and the situations of Québec's "Programme-cadre de français pour les
 * personnes immigrantes adultes" (MIFI, 2011). Only the ordering is taken from them: every explanation,
 * example and exercise here is written for this project. See docs/curriculum.md.
 */

export const PATH_LEVELS = ["A1", "A2", "B1", "B2"] as const;
export type PathLevel = (typeof PATH_LEVELS)[number];

export type LessonCategory =
  | "pronunciation"
  | "communication"
  | "vocabulary"
  | "grammar"
  | "spelling"
  | "discourse"
  | "comprehension";

export interface LessonExample {
  /** French sentence. */
  fr: string;
  /** Natural English translation. */
  en: string;
}

export interface VocabItem {
  /** French word or phrase. Nouns carry their article: "le travail", "une école", "l'eau (f.)". */
  fr: string;
  en: string;
  /** Optional short usage note, e.g. "Québec: le dîner = lunch". */
  note?: string;
}

export interface LessonTable {
  caption: string;
  head: string[];
  rows: string[][];
}

/**
 * Practice items are written in an authoring-friendly shape and converted to exercise content.
 * Every item carries an explanation that is shown after the learner answers.
 */
/**
 * Every practice item may name the rule it checks (`rule`: 0-based index of a paragraph in `explanation`).
 * `check: true` offers it as the optional quick check on that rule's card: only where checking right after
 * reading helps (a key point or a common confusion), at most 2 per lesson (3 when it has 6+ rules).
 */
export type PracticeItem = PracticeItemBody & { rule?: number; check?: boolean };

type PracticeItemBody =
  | {
      kind: "choice";
      /** Question in English or simple French. */
      prompt: string;
      options: string[];
      /** 0-based index of the correct option. */
      answer: number;
      explanation: string;
      instructions?: string;
      difficulty?: number;
    }
  | {
      kind: "fill";
      /** French sentence with exactly one ___ blank; a (verb) cue in parentheses when needed. */
      prompt: string;
      /** Every acceptable filling of the blank (only the missing words). */
      answers: string[];
      explanation: string;
      hint?: string;
      difficulty?: number;
    }
  | {
      kind: "translate";
      /** English sentence to translate into French. */
      prompt: string;
      /** Every acceptable full French translation. */
      answers: string[];
      explanation: string;
      hint?: string;
      difficulty?: number;
    }
  | {
      kind: "correct";
      /** French sentence containing exactly one error. */
      prompt: string;
      /** Every acceptable corrected sentence. */
      answers: string[];
      explanation: string;
      hint?: string;
      difficulty?: number;
    };

export interface Lesson {
  /** Knowledge-point key this lesson teaches (snake_case, unique across the path). */
  key: string;
  /** French title. */
  title: string;
  /** English title. */
  titleEn: string;
  category: LessonCategory;
  /** Can-do statement in English: "You can …". */
  goal: string;
  /**
   * 1–3 sentence rule summary (English) stored on the knowledge point and given to the model when it
   * generates exercises or explains errors. Omitted only for lessons that reuse an existing knowledge
   * point, whose summary lives in knowledge-points.ts.
   */
  summary?: string;
  /**
   * Short paragraphs in plain English, one rule each. Each starts with a `# Title` line (the rule card's
   * heading) and marks French with `{…}` (see `content/rich-text.ts`); `{fr} (meaning)` runs become a glossary.
   */
  explanation: string[];
  table?: LessonTable;
  examples: LessonExample[];
  vocabulary: VocabItem[];
  /** "Watch out" notes: frequent mistakes, false friends, Québec vs France usage. French marked with `{…}`. */
  tips: string[];
  practice: PracticeItem[];
}

export interface Unit {
  key: string;
  level: PathLevel;
  /** French title. */
  title: string;
  titleEn: string;
  /** Real-life situation the unit prepares for (English, one sentence). */
  situation: string;
  /** What the learner can do after the unit (English can-do statements). */
  canDo: string[];
  lessons: Lesson[];
}
