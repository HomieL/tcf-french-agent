import { placedLevels, type StartingLevel } from "./curriculum";

/**
 * Which new core words a learner meets next. Pure: the caller supplies the ordered word list, the learner's
 * existing cards and where they are on the learning path.
 */

export const NEW_WORDS_PER_BATCH = 10;
/** Core words introduced per local day, on top of the words each lesson brings. */
export const NEW_WORDS_PER_DAY = 20;

const ORDER = ["A1", "A2", "B1", "B2"];

/**
 * Levels whose core words are open: from the first level the learner was not placed past, up to the level they
 * are studying now. Placed levels count as known (the learner can still add them with includePlaced).
 */
export function openLevels(start: StartingLevel, currentLevel: string, includePlaced = false): string[] {
  const placed = new Set(placedLevels(start));
  const upTo = Math.max(0, ORDER.indexOf(currentLevel));
  return ORDER.slice(0, upTo + 1).filter((lv) => includePlaced || !placed.has(lv));
}

export interface CandidateWord {
  key: string;
  lemma: string;
  level: string;
}

/** Next words in path order, skipping any word (or same head word) the learner already has a card for. */
export function pickNewWords(ordered: CandidateWord[], levels: string[], carded: { keys: Set<string>; lemmas: Set<string> }, n: number): CandidateWord[] {
  const open = new Set(levels);
  const out: CandidateWord[] = [];
  const lemmas = new Set(carded.lemmas);
  for (const w of ordered) {
    if (out.length >= n) break;
    if (!open.has(w.level) || carded.keys.has(w.key) || lemmas.has(w.lemma)) continue;
    lemmas.add(w.lemma);
    out.push(w);
  }
  return out;
}

export const RATINGS = { again: 1, hard: 2, good: 3, easy: 4 } as const;
export type RatingName = keyof typeof RATINGS;
