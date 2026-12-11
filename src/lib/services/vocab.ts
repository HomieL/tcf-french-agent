import { and, asc, eq, gte, lte, sql } from "drizzle-orm";
import { z } from "zod";

import type { Db, Tx } from "@/lib/db/client";
import { vocabCards, vocabReviews } from "@/lib/db/schema";
import { CORE_WORDS, lessonWords, vocabWord, type VocabWord } from "@/lib/content/vocab";
import { NEW_WORDS_PER_BATCH, NEW_WORDS_PER_DAY, RATINGS, openLevels, pickNewWords } from "@/lib/domain/vocab";
import type { StartingLevel } from "@/lib/domain/curriculum";
import { newWordCard, rateCard } from "@/lib/domain/scheduling";
import { BadRequestError, NotFoundError, TooManyRequestsError } from "@/lib/errors";
import { localDate } from "@/lib/dates";

/** What the browser gets for a card: the word, never anything about other learners. */
export type WordCardView = Pick<VocabWord, "key" | "display" | "pos" | "gender" | "gloss" | "note" | "level" | "examples" | "audio" | "source" | "topic"> & {
  isNew: boolean;
  /** When the card comes back for each rating, e.g. { again: "1 min", good: "1 d" }: shown on the buttons. */
  intervals: Record<"again" | "hard" | "good" | "easy", string>;
};

function humanize(ms: number): string {
  const min = Math.max(1, Math.round(ms / 60_000));
  if (min < 60) return `${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} h`;
  const d = Math.round(h / 24);
  if (d < 31) return `${d} d`;
  const mo = Math.round(d / 30);
  return mo < 12 ? `${mo} mo` : `${Math.round(d / 365)} y`;
}

function view(w: VocabWord, reps: number, card: Record<string, unknown>, now: Date): WordCardView {
  const intervals = Object.fromEntries(
    (Object.keys(RATINGS) as (keyof typeof RATINGS)[]).map((r) => [r, humanize(rateCard(card, RATINGS[r], now).due.getTime() - now.getTime())]),
  ) as WordCardView["intervals"];
  return { key: w.key, display: w.display, pos: w.pos, gender: w.gender, gloss: w.gloss, note: w.note, level: w.level, examples: w.examples, audio: w.audio, source: w.source, topic: w.topic, isNew: reps === 0, intervals };
}

const dayStart = (now: Date) => new Date(`${localDate(now)}T00:00:00`);

async function insertCards(db: Tx, userId: string, words: VocabWord[], source: "lesson" | "core", now: Date) {
  if (words.length === 0) return;
  await db
    .insert(vocabCards)
    .values(words.map((w) => ({ userId, wordKey: w.key, lemma: w.lemma, source, ...newWordCard(now), introducedAt: now })))
    .onConflictDoNothing();
}

/** A lesson's words become cards when the lesson is first taught. */
export async function introduceLessonWords(db: Tx, userId: string, lessonKey: string, now: Date): Promise<void> {
  const carded = await cardedLemmas(db, userId);
  await insertCards(db, userId, lessonWords(lessonKey).filter((w) => !carded.has(w.lemma)), "lesson", now);
}

async function cardedLemmas(db: Tx, userId: string): Promise<Set<string>> {
  const rows = await db.select({ lemma: vocabCards.lemma }).from(vocabCards).where(eq(vocabCards.userId, userId));
  return new Set(rows.map((r) => r.lemma));
}

async function coreAddedToday(db: Tx, userId: string, now: Date): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(vocabCards)
    .where(and(eq(vocabCards.userId, userId), eq(vocabCards.source, "core"), gte(vocabCards.introducedAt, dayStart(now))));
  return row?.n ?? 0;
}

export interface WordsOverview {
  due: number;
  total: number;
  addedToday: number;
  dailyLimit: number;
  /** Core words still available in the open levels. */
  available: number;
  openLevels: string[];
  levels: { level: string; total: number; carded: number; open: boolean }[];
}

export async function getWordsOverview(db: Db, userId: string, start: StartingLevel, currentLevel: string, now: Date): Promise<WordsOverview> {
  const cards = await db.select({ key: vocabCards.wordKey, lemma: vocabCards.lemma, due: vocabCards.due }).from(vocabCards).where(eq(vocabCards.userId, userId));
  const lemmas = new Set(cards.map((c) => c.lemma));
  const open = openLevels(start, currentLevel);
  const levels = ["A1", "A2", "B1", "B2"].map((level) => {
    const words = CORE_WORDS.filter((w) => w.level === level);
    return { level, total: words.length, carded: words.filter((w) => lemmas.has(w.lemma)).length, open: open.includes(level) };
  });
  return {
    due: cards.filter((c) => c.due <= now).length,
    total: cards.length,
    addedToday: await coreAddedToday(db, userId, now),
    dailyLimit: NEW_WORDS_PER_DAY,
    available: levels.filter((l) => l.open).reduce((a, l) => a + l.total - l.carded, 0),
    openLevels: open,
    levels,
  };
}

/** Cards due now, oldest first. */
export async function dueWords(db: Db, userId: string, now: Date, limit = 30): Promise<WordCardView[]> {
  const rows = await db
    .select()
    .from(vocabCards)
    .where(and(eq(vocabCards.userId, userId), lte(vocabCards.due, now)))
    .orderBy(asc(vocabCards.due))
    .limit(limit);
  return rows.flatMap((r) => {
    const w = vocabWord(r.wordKey);
    return w ? [view(w, r.reps, r.card, now)] : [];
  });
}

/** Add the next core words in path order (within the daily limit). They are due immediately. */
export async function learnNewWords(db: Db, userId: string, start: StartingLevel, currentLevel: string, now: Date, n = NEW_WORDS_PER_BATCH) {
  return db.transaction(async (tx) => {
    const today = await coreAddedToday(tx, userId, now);
    const room = Math.min(n, NEW_WORDS_PER_DAY - today);
    if (room <= 0) throw new TooManyRequestsError(`You have added ${NEW_WORDS_PER_DAY} new words today. Review them and come back tomorrow.`);
    const rows = await tx.select({ key: vocabCards.wordKey, lemma: vocabCards.lemma }).from(vocabCards).where(eq(vocabCards.userId, userId));
    const picked = pickNewWords(CORE_WORDS, openLevels(start, currentLevel), { keys: new Set(rows.map((r) => r.key)), lemmas: new Set(rows.map((r) => r.lemma)) }, room);
    const words = picked.map((p) => vocabWord(p.key)!);
    await insertCards(tx, userId, words, "core", now);
    const fresh = newWordCard(now).card;
    return words.map((w) => view(w, 0, fresh, now));
  });
}

export const WordReviewSchema = z.object({ rating: z.enum(["again", "hard", "good", "easy"]) });

export async function reviewWord(db: Db, userId: string, wordKey: string, rawInput: unknown, now: Date) {
  const parsed = WordReviewSchema.safeParse(rawInput);
  if (!parsed.success) throw new BadRequestError("rating must be again, hard, good or easy");
  return db.transaction(async (tx) => {
    const [card] = await tx.select().from(vocabCards).where(and(eq(vocabCards.userId, userId), eq(vocabCards.wordKey, wordKey)));
    if (!card) throw new NotFoundError("Word card not found");
    const rating = RATINGS[parsed.data.rating];
    const next = rateCard(card.card, rating, now);
    await tx
      .update(vocabCards)
      .set({ card: next.card, due: next.due, reps: next.reps, lapses: next.lapses, lastReviewedAt: now })
      .where(and(eq(vocabCards.userId, userId), eq(vocabCards.wordKey, wordKey)));
    await tx.insert(vocabReviews).values({ id: crypto.randomUUID(), userId, wordKey, rating, previousDue: card.due, nextDue: next.due, reviewedAt: now });
    return { wordKey, due: next.due.toISOString() };
  });
}
