/**
 * Offline grader for closed text items (docs/grading.md, "Offline analyzer"). Pure: no I/O, no model.
 *
 * Aligns the learner's answer with the closest accepted answer word by word, groups the differences into
 * edits and classifies each edit with the Lexique form table. It explains an edit only when the lexicon
 * proves what is wrong (same lemma in another form, accents, a known pattern such as the auxiliary);
 * anything else is "other", and an answer with an "other" edit is not `confident`, because the learner may
 * have written a correct alternative the key does not list.
 */
import { stripAccents } from "@/lib/domain/text";
import type { ERROR_CATEGORIES, RawEvaluation } from "@/lib/llm/schemas";

import { senseOf } from "./homophones";
import { analyses, isKnownForm, soundAlike, type Analysis } from "./morphology";

export const OFFLINE_GRADER = "offline:v1";

export type EditClass =
  | "auxiliary"
  | "person"
  | "participle"
  | "infinitive"
  | "agreement"
  | "determiner"
  | "contraction"
  | "elision"
  | "negation"
  | "homophone"
  | "hyphen"
  | "accent"
  | "misspelling"
  | "other";

/** Most specific first: an edit gets the class of its most specific word pair. */
const PRIORITY: EditClass[] = [
  "auxiliary",
  "person",
  "participle",
  "infinitive",
  "agreement",
  "determiner",
  "contraction",
  "elision",
  "negation",
  "homophone",
  "hyphen",
  "accent",
  "misspelling",
  "other",
];

export interface OfflineEdit {
  cls: EditClass;
  /** Verbatim from the learner's answer (empty only if the answer has no word to anchor to). */
  original: string;
  /** The replacement taken from the accepted answer. */
  correction: string;
  category: (typeof ERROR_CATEGORIES)[number];
  concept: string;
  explanation: string;
  hint: string;
}

export interface OfflineResult {
  /** The accepted answer the learner came closest to. */
  target: string;
  /** Share of words in common with it, 0..1. */
  similarity: number;
  /** True when the answer has the same words as the key (only punctuation or case differ). */
  isCorrect: boolean;
  /** Every difference was explained by the lexicon, and the answer is close to the key. */
  confident: boolean;
  edits: OfflineEdit[];
}

export const CONFIDENT_MAX_EDITS = 3;
export const CONFIDENT_MIN_SIMILARITY = 0.6;

interface Token {
  key: string;
  start: number;
  end: number;
}

/** Words with their offsets. Elided forms (l', qu', j') are their own token; hyphenated words stay whole. */
function tokenize(s: string): Token[] {
  const out: Token[] = [];
  const re = /[\p{L}]+['’](?=[\p{L}])|[\p{L}\p{N}]+(?:[-‑][\p{L}\p{N}]+)*/gu;
  for (const m of s.normalize("NFC").matchAll(re)) {
    out.push({ key: m[0].toLowerCase().replace(/’/g, "'"), start: m.index, end: m.index + m[0].length });
  }
  return out;
}

type Op = { kind: "same"; a: Token; b: Token } | { kind: "del"; a: Token } | { kind: "ins"; b: Token };

function align(a: Token[], b: Token[]): { ops: Op[]; common: number } {
  const t = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--) t[i][j] = a[i].key === b[j].key ? t[i + 1][j + 1] + 1 : Math.max(t[i + 1][j], t[i][j + 1]);
  const ops: Op[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i].key === b[j].key) ops.push({ kind: "same", a: a[i++], b: b[j++] });
    else if (t[i + 1][j] >= t[i][j + 1]) ops.push({ kind: "del", a: a[i++] });
    else ops.push({ kind: "ins", b: b[j++] });
  }
  while (i < a.length) ops.push({ kind: "del", a: a[i++] });
  while (j < b.length) ops.push({ kind: "ins", b: b[j++] });
  return { ops, common: t[0][0] };
}

interface RawEdit {
  a: Token[];
  b: Token[];
  /** Aligned word pairs right before and after the edit, used as anchors and context. */
  before: { a: Token; b: Token } | null;
  after: { a: Token; b: Token } | null;
}

function groupEdits(ops: Op[]): RawEdit[] {
  const edits: RawEdit[] = [];
  let cur: RawEdit | null = null;
  let last: { a: Token; b: Token } | null = null;
  for (const op of ops) {
    if (op.kind === "same") {
      if (cur) {
        cur.after = { a: op.a, b: op.b };
        edits.push(cur);
        cur = null;
      }
      last = { a: op.a, b: op.b };
      continue;
    }
    cur ??= { a: [], b: [], before: last, after: null };
    if (op.kind === "del") cur.a.push(op.a);
    else cur.b.push(op.b);
  }
  if (cur) edits.push(cur);
  return edits;
}

// ---- Word knowledge that is not in Lexique's lemma links --------------------------------------------

interface Det {
  group: string;
  gender: string;
  number: string;
}
const DETERMINERS: Record<string, Det> = {};
const addDet = (group: string, entries: [string, string, string][]) => {
  for (const [w, gender, number] of entries) DETERMINERS[w] = { group, gender, number };
};
addDet("definite", [["le", "m", "s"], ["la", "f", "s"], ["l'", "", "s"], ["les", "", "p"]]);
addDet("indefinite", [["un", "m", "s"], ["une", "f", "s"], ["des", "", "p"]]);
addDet("possessive1s", [["mon", "m", "s"], ["ma", "f", "s"], ["mes", "", "p"]]);
addDet("possessive2s", [["ton", "m", "s"], ["ta", "f", "s"], ["tes", "", "p"]]);
addDet("possessive3s", [["son", "m", "s"], ["sa", "f", "s"], ["ses", "", "p"]]);
addDet("possessive1p", [["notre", "", "s"], ["nos", "", "p"]]);
addDet("possessive2p", [["votre", "", "s"], ["vos", "", "p"]]);
addDet("possessive3p", [["leur", "", "s"], ["leurs", "", "p"]]);
addDet("demonstrative", [["ce", "m", "s"], ["cet", "m", "s"], ["cette", "f", "s"], ["ces", "", "p"]]);
addDet("contracted_a", [["au", "m", "s"], ["aux", "", "p"]]);
addDet("contracted_de", [["du", "m", "s"]]);

const CONTRACTIONS: Record<string, string> = { "à le": "au", "à les": "aux", "de le": "du", "de les": "des" };
const ELIDABLE: Record<string, string> = { le: "l'", la: "l'", de: "d'", je: "j'", ne: "n'", que: "qu'", se: "s'", me: "m'", te: "t'", ce: "c'" };

const VOWEL_START = /^[aeiouyhàâäéèêëîïôöùûü]/i;

/** Pronouns that follow a verb with a hyphen: inversion (allez-vous, est-ce) and imperatives (donne-moi, allons-y). */
const PRONOUNS = new Set(["je", "tu", "il", "elle", "on", "nous", "vous", "ils", "elles", "ce", "moi", "toi", "lui", "leur", "le", "la", "les", "y", "en"]);

const PERSON: Record<string, string> = {
  "1s": "je",
  "2s": "tu",
  "3s": "il / elle / on",
  "1p": "nous",
  "2p": "vous",
  "3p": "ils / elles",
};
const TENSE: Record<string, string> = {
  "ind:pre": "present",
  "ind:imp": "imperfect",
  "ind:fut": "future",
  "ind:pas": "simple past",
  "cnd:pre": "conditional",
  "sub:pre": "subjunctive",
  "sub:imp": "imperfect subjunctive",
  "imp:pre": "imperative",
};

const tenseRank = (t: string) => {
  const i = Object.keys(TENSE).indexOf(t);
  return i < 0 ? 99 : i;
};

const q = (w: string) => `“${w}”`;
const genderWord = (g: string) => (g === "f" ? "feminine" : g === "m" ? "masculine" : "");
const numberWord = (n: string) => (n === "p" ? "plural" : n === "s" ? "singular" : "");
const describe = (g: string, n: string) => [genderWord(g), numberWord(n)].filter(Boolean).join(" ");

/** Finite verb features: mood:tense -> persons. */
function finite(a: Analysis): Map<string, Set<string>> {
  const m = new Map<string, Set<string>>();
  for (const f of a.verb) {
    const parts = f.split(":");
    if (parts.length !== 3 || parts[0] === "par" || parts[0] === "inf") continue;
    const tense = `${parts[0]}:${parts[1]}`;
    if (!m.has(tense)) m.set(tense, new Set());
    m.get(tense)!.add(parts[2]);
  }
  return m;
}
const isVerb = (a: Analysis) => a.pos === "VER" || a.pos === "AUX";
const participle = (a: Analysis) => a.verb.find((f) => f.startsWith("par:pas"));
/** The infinitive is the lemma itself (Lexique also tags some other forms "inf"). */
const infinitive = (a: Analysis, form: string) => form === a.lemma && a.verb.includes("inf");

function levenshtein(a: string, b: string): number {
  const d = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let prev = d[0];
    d[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = d[j];
      d[j] = Math.min(d[j] + 1, d[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return d[b.length];
}

interface PairResult {
  cls: EditClass;
  explanation: string;
  concept: string;
}

/** Context for one word pair: the key's words after it (to find a noun or a participle). */
interface PairContext {
  nextKey: string[];
  prevKey: string | null;
}

function nounGender(words: string[]): { noun: string; gender: string } | null {
  for (const w of words.slice(0, 3)) {
    const n = analyses(w).find((a) => a.pos === "NOM" && a.gender);
    if (n) return { noun: w, gender: n.gender };
    if (!analyses(w).some((a) => a.pos === "ADJ")) break;
  }
  return null;
}

function homophone(x: string, y: string): PairResult {
  const sx = senseOf(x);
  const sy = senseOf(y);
  return {
    cls: "homophone",
    concept: "other",
    explanation: `${q(y)}${sy ? ` (${sy})` : ""} and ${q(x)}${sx ? ` (${sx})` : ""} sound the same. Here it is ${q(y)}.`,
  };
}

/** Same-word mistakes that cannot be heard get a note: in dictation they are the whole difficulty. */
const HEARD_THE_SAME: EditClass[] = ["person", "participle", "infinitive", "agreement"];

function classifyPair(x: string, y: string, ctx: PairContext): PairResult {
  const r = classifyPairInner(x, y, ctx);
  return HEARD_THE_SAME.includes(r.cls) && soundAlike(x, y) ? { ...r, explanation: `${r.explanation} ${q(x)} and ${q(y)} sound the same.` } : r;
}

function classifyPairInner(x: string, y: string, ctx: PairContext): PairResult {
  // Elision (je → j'), which a longer edit can contain: « Je suis allé » for « J'ai allé ».
  if (ELIDABLE[x] === y) return { cls: "elision", concept: "other", explanation: `Before a vowel sound, ${q(x)} becomes ${q(y)}.` };
  if (ELIDABLE[y] === x) return { cls: "elision", concept: "other", explanation: `${q(y)} only shortens to ${q(x)} before a vowel sound.` };

  // Accents only.
  if (x !== y && stripAccents(x) === stripAccents(y)) {
    const xa = analyses(x);
    const ya = analyses(y);
    const different = xa.length > 0 && ya.length > 0 && !xa.some((a) => ya.some((b) => a.lemma === b.lemma));
    if (different && soundAlike(x, y)) return homophone(x, y);
    return {
      cls: "accent",
      concept: "orthographe_accents",
      explanation: different
        ? `${q(x)} and ${q(y)} are different words; the accent tells them apart. Here it is ${q(y)}.`
        : `Watch the accents: ${q(y)}.`,
    };
  }

  // Determiners: same kind, another gender or number (or the form before a vowel).
  const dx = DETERMINERS[x];
  const dy = DETERMINERS[y];
  if (dx && dy && dx.group === dy.group) {
    const next = ctx.nextKey[0] ?? "";
    if (["mon", "ton", "son", "cet"].includes(y) && ["ma", "ta", "sa", "ce"].includes(x) && VOWEL_START.test(next)) {
      return {
        cls: "determiner",
        concept: "other",
        explanation: `Before a vowel sound, ${q(x)} becomes ${q(y)}: ${q(`${y} ${next}`)}.`,
      };
    }
    const noun = nounGender(ctx.nextKey);
    if (dx.number !== dy.number && dy.number) {
      return { cls: "determiner", concept: "other", explanation: `The noun is ${numberWord(dy.number)} here, so use ${q(y)}.` };
    }
    if (noun && dx.gender !== noun.gender && dy.gender === noun.gender) {
      return {
        cls: "determiner",
        concept: "other",
        explanation: `${q(noun.noun)} is ${genderWord(noun.gender)}, so it takes ${q(y)}.`,
      };
    }
    return { cls: "determiner", concept: "other", explanation: `Use ${q(y)} here${dy.gender || dy.number ? ` (${describe(dy.gender, dy.number)})` : ""}.` };
  }

  const xa = analyses(x);
  const ya = analyses(y);

  // Auxiliary: a form of avoir where the key has the same form of être, or the reverse.
  const aux = (as: Analysis[], lemma: string) => as.filter((a) => a.lemma === lemma && isVerb(a));
  for (const [from, to] of [
    ["avoir", "être"],
    ["être", "avoir"],
  ]) {
    const ax = aux(xa, from);
    const ay = aux(ya, to);
    if (ax.length && ay.length) {
      // The participle is at most two words after the auxiliary (« sommes déjà allés »).
      const pp = ctx.nextKey.slice(0, 3).find((w) => analyses(w).some((a) => isVerb(a) && participle(a)));
      if (!pp) {
        return { cls: "auxiliary", concept: "other", explanation: `French uses ${q(to)} here: ${q(y)}.` };
      }
      const ppLemma = analyses(pp).find((a) => isVerb(a) && participle(a))!.lemma;
      return {
        cls: "auxiliary",
        concept: "pc_auxiliary",
        explanation: `${q(ppLemma)} forms the passé composé with ${q(to)}, not ${q(from)}: ${q(`${y} ${pp}`)}.`,
      };
    }
  }

  // Same lemma, another form.
  for (const a of xa) {
    for (const b of ya) {
      if (a.lemma !== b.lemma) continue;
      if (isVerb(a) && isVerb(b)) {
        const pa = participle(a);
        const pb = participle(b);
        if (pa && pb) {
          const feats = pb.split(":")[2] ?? "";
          const what = describe(feats.match(/[mf]/)?.[0] ?? "", feats.match(/[sp]/)?.[0] ?? "");
          return {
            cls: "agreement",
            concept: "pp_agreement",
            explanation: `The past participle agrees here: ${q(y)}${what ? ` (${what})` : ""}.`,
          };
        }
        if (pb && infinitive(a, x)) {
          return {
            cls: "participle",
            concept: "other",
            explanation: `After ${q(ctx.prevKey ?? "the auxiliary")}, use the past participle ${q(y)}, not the infinitive ${q(x)}.`,
          };
        }
        if (infinitive(a, x) && !pb && finite(b).size > 0) {
          const [tense, persons] = [...finite(b)].sort(([s], [t]) => tenseRank(s) - tenseRank(t))[0];
          const who = [...persons].map((p) => PERSON[p]).filter(Boolean).join(" / ");
          return {
            cls: "person",
            concept: "other",
            explanation: `Here the verb is conjugated: ${q(y)} is the form of ${q(b.lemma)} that goes with ${who}${TENSE[tense] ? ` (${TENSE[tense]})` : ""}.`,
          };
        }
        if (infinitive(b, y) && (pa || finite(a).size > 0)) {
          return {
            cls: "infinitive",
            concept: "other",
            explanation: `Here the verb stays in the infinitive: ${q(y)}.`,
          };
        }
        const fa = finite(a);
        // Prefer the indicative reading when a form is ambiguous (« allons »: present or imperative).
        const fb = [...finite(b)].sort(([s], [t]) => tenseRank(s) - tenseRank(t));
        for (const [tense, persons] of fb) {
          const mine = fa.get(tense);
          if (mine && ![...persons].some((p) => mine.has(p))) {
            const who = [...persons].map((p) => PERSON[p]).filter(Boolean).join(" / ");
            return {
              cls: "person",
              concept: "other",
              explanation: `${q(y)} is the form of ${q(b.lemma)} that goes with ${who}${TENSE[tense] ? ` (${TENSE[tense]})` : ""}.`,
            };
          }
        }
        continue;
      }
      if (!isVerb(a) && !isVerb(b) && a.pos === b.pos && (a.gender !== b.gender || a.number !== b.number)) {
        if (a.pos === "ADJ") {
          return {
            cls: "agreement",
            concept: "accord_adjectifs",
            explanation: `The adjective agrees with the noun: ${q(y)}${describe(b.gender, b.number) ? ` (${describe(b.gender, b.number)})` : ""}.`,
          };
        }
        if (a.pos === "NOM" && a.number !== b.number && b.number) {
          return { cls: "agreement", concept: "other", explanation: `Use the ${numberWord(b.number)} ${q(y)} here.` };
        }
      }
    }
  }

  // Two different words that sound the same (et / est, son / sont, ces / ses).
  // Forms of the same word (mangerai / mangerais) are a tense or mood choice, left to the model.
  if (xa.length > 0 && ya.length > 0 && !xa.some((a) => ya.some((b) => a.lemma === b.lemma)) && soundAlike(x, y)) return homophone(x, y);

  // A word that is not French, close to the key's word.
  if (!isKnownForm(x) && y.length >= 4 && levenshtein(stripAccents(x), stripAccents(y)) <= 2) {
    return { cls: "misspelling", concept: "other", explanation: `Check the spelling: ${q(y)}.` };
  }
  return { cls: "other", concept: "other", explanation: "" };
}

const HINT: Record<EditClass, string> = {
  auxiliary: "Check which auxiliary this verb takes.",
  person: "Check the verb ending for this subject.",
  participle: "Check the verb form after the auxiliary.",
  infinitive: "Check the verb form.",
  agreement: "Check the ending: does it agree?",
  determiner: "Check the little word before the noun.",
  contraction: "Some words merge in French.",
  elision: "Look at the words before a vowel.",
  negation: "Check the negation.",
  homophone: "Two words sound alike here: which one is it?",
  hyphen: "Check the hyphens.",
  accent: "Look at the accents.",
  misspelling: "Check the spelling.",
  other: "Compare with the expected answer.",
};

const CATEGORY: Record<EditClass, OfflineEdit["category"]> = {
  auxiliary: "grammar",
  person: "grammar",
  participle: "grammar",
  infinitive: "grammar",
  agreement: "grammar",
  determiner: "grammar",
  contraction: "grammar",
  elision: "spelling",
  negation: "grammar",
  homophone: "spelling",
  hyphen: "spelling",
  accent: "spelling",
  misspelling: "spelling",
  other: "grammar",
};

function classifyEdit(e: RawEdit, keyTokens: Token[]): PairResult {
  const ak = e.a.map((t) => t.key);
  const bk = e.b.map((t) => t.key);
  const after = (tok: Token | undefined) => (tok ? keyTokens.slice(keyTokens.indexOf(tok) + 1).map((t) => t.key) : []);
  const nextKey = after(e.b.at(-1) ?? e.before?.b);

  if (ak.length === 0 && bk.length > 0 && bk.every((w) => w === "ne" || w === "n'")) {
    return { cls: "negation", concept: "other", explanation: `French negation has two parts: ${q("ne … pas")}. Add ${q(bk[0])} before the verb.` };
  }
  if (ak.length === 0 || bk.length === 0) return { cls: "other", concept: "other", explanation: "" };

  const flat = (ws: string[]) => ws.join(" ").replace(/[-‑]/g, " ");
  if (flat(ak) === flat(bk)) {
    const hyphenated = bk.find((w) => /[-‑]/.test(w));
    if (!hyphenated) return { cls: "hyphen", concept: "other", explanation: `No hyphen here: ${q(bk.join(" "))}.` };
    const last = hyphenated.split(/[-‑]/).at(-1)!;
    return {
      cls: "hyphen",
      concept: "other",
      explanation: PRONOUNS.has(last)
        ? `The verb and the pronoun after it are joined with a hyphen: ${q(hyphenated)}.`
        : `This is written with a hyphen: ${q(hyphenated)}.`,
    };
  }

  const joined = ak.join(" ");
  if (bk.length === 1 && CONTRACTIONS[joined] === bk[0]) {
    return { cls: "contraction", concept: "other", explanation: `${q(joined)} always merges into ${q(bk[0])}.` };
  }
  if (ak.length === 1 && bk.length === 1) {
    const [x, y] = [ak[0], bk[0]];
    const next = nextKey[0] ?? "";
    if (ELIDABLE[x] === y) return { cls: "elision", concept: "other", explanation: `Before a vowel sound, ${q(x)} becomes ${q(y)}: ${q(`${y}${next}`)}.` };
    if (ELIDABLE[y] === x) return { cls: "elision", concept: "other", explanation: `${q(y)} only shortens to ${q(x)} before a vowel sound.` };
  }
  if (ak.length !== bk.length) return { cls: "other", concept: "other", explanation: "" };

  let best: PairResult | null = null;
  for (let i = 0; i < ak.length; i++) {
    if (ak[i] === bk[i]) continue;
    const r = classifyPair(ak[i], bk[i], { nextKey: [...bk.slice(i + 1), ...nextKey], prevKey: i > 0 ? bk[i - 1] : (e.before?.b.key ?? null) });
    if (r.cls === "other") return r;
    if (!best || PRIORITY.indexOf(r.cls) < PRIORITY.indexOf(best.cls)) best = r;
  }
  return best ?? { cls: "other", concept: "other", explanation: "" };
}

/** Share of words in common, counting the parts of hyphenated words (« donne moi » and « donne-moi » are close). */
function similarityOf(a: Token[], b: Token[]): number {
  const parts = (ts: Token[]) => ts.flatMap((t) => t.key.split(/[-‑]/)).map((key) => ({ key, start: 0, end: 0 }));
  const pa = parts(a);
  const pb = parts(b);
  return pa.length + pb.length === 0 ? 1 : (2 * align(pa, pb).common) / (pa.length + pb.length);
}

function analyzeOne(response: string, target: string): OfflineResult {
  const a = tokenize(response);
  const b = tokenize(target);
  const { ops } = align(a, b);
  const similarity = similarityOf(a, b);
  const edits: OfflineEdit[] = groupEdits(ops).map((e) => {
    const r = classifyEdit(e, b);
    // Anchor an insertion to the next (or previous) shared word so the quoted fragment is the learner's own.
    let original: string;
    let correction: string;
    if (e.a.length > 0) {
      original = response.slice(e.a[0].start, e.a.at(-1)!.end);
      correction = e.b.length > 0 ? target.slice(e.b[0].start, e.b.at(-1)!.end) : "";
      if (!correction && e.after) {
        original = response.slice(e.a[0].start, e.after.a.end);
        correction = target.slice(e.after.b.start, e.after.b.end);
      }
    } else if (e.after) {
      original = response.slice(e.after.a.start, e.after.a.end);
      correction = target.slice(e.b[0].start, e.after.b.end);
    } else if (e.before) {
      original = response.slice(e.before.a.start, e.before.a.end);
      correction = target.slice(e.before.b.start, e.b.at(-1)!.end);
    } else {
      original = "";
      correction = target.slice(e.b[0].start, e.b.at(-1)!.end);
    }
    return {
      cls: r.cls,
      original,
      correction,
      category: CATEGORY[r.cls],
      concept: r.concept,
      explanation: r.explanation,
      hint: HINT[r.cls],
    };
  });
  const isCorrect = edits.length === 0;
  const confident =
    isCorrect ||
    (edits.length <= CONFIDENT_MAX_EDITS && similarity >= CONFIDENT_MIN_SIMILARITY && edits.every((e) => e.cls !== "other" && e.original));
  return { target, similarity, isCorrect, confident, edits };
}

/** Compare with every accepted answer and keep the closest (then the one with fewest edits). */
export function analyzeOffline(response: string, accepted: string[]): OfflineResult | null {
  let best: OfflineResult | null = null;
  for (const target of accepted) {
    const r = analyzeOne(response, target);
    if (!best || r.similarity > best.similarity || (r.similarity === best.similarity && r.edits.length < best.edits.length)) best = r;
  }
  return best;
}

/** The classified edits as a proposal in the model's shape, for the same validation (validateEvaluation). */
export function offlineProposal(r: OfflineResult): RawEvaluation {
  const errors = r.edits
    .filter((e) => e.cls !== "other" && e.original)
    .map((e) => ({
      category: e.category,
      concept: e.concept,
      original: e.original,
      correction: e.correction,
      explanation: e.explanation,
      hint: e.hint,
      existing_error_id: null,
    }));
  return {
    is_correct: r.isCorrect,
    score: r.isCorrect ? 1 : r.similarity * 0.5,
    confidence: r.confident ? 0.9 : 0.5,
    task_completed: true,
    feedback_summary: r.isCorrect ? "Correct." : r.confident ? "Checked with the answer key and a French dictionary." : "Your answer differs from the expected answers.",
    errors,
    improved_version: null,
  };
}
