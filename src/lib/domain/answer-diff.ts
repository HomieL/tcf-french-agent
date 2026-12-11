/**
 * Word-level comparison of a learner's answer with the closest accepted answer, so feedback can point at
 * exactly what differs instead of only printing the expected sentence. Pure, no I/O.
 */

export interface DiffToken {
  text: string;
  /** same: in both; extra: only in the learner's answer; missing: only in the accepted answer. */
  kind: "same" | "extra" | "missing";
}

export interface AnswerDiff {
  /** The accepted answer the learner came closest to. */
  target: string;
  /** The learner's answer, word by word. */
  yours: DiffToken[];
  /** The accepted answer, word by word. */
  correct: DiffToken[];
  /** Share of words in common, 0..1 (1 = same words). */
  similarity: number;
}

/** Words with their attached punctuation, split on spaces (French « ? » and « : » stand alone and are dropped). */
function words(s: string): string[] {
  return s
    .replace(/[«»"]/g, " ")
    .split(/\s+/)
    .map((w) => w.trim())
    .filter((w) => w && !/^[?!:;.,…]+$/.test(w));
}

/** Comparison key: case and surrounding punctuation ignored, accents kept (they matter in French). */
const key = (w: string) => w.toLowerCase().replace(/^[^\p{L}\p{N}']+|[^\p{L}\p{N}']+$/gu, "").replace(/’/g, "'");

function lcsTable(a: string[], b: string[]): number[][] {
  const t = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--) t[i][j] = a[i] === b[j] ? t[i + 1][j + 1] + 1 : Math.max(t[i + 1][j], t[i][j + 1]);
  return t;
}

function diffOne(response: string, target: string): AnswerDiff {
  const a = words(response);
  const b = words(target);
  const ka = a.map(key);
  const kb = b.map(key);
  const t = lcsTable(ka, kb);
  const yours: DiffToken[] = [];
  const correct: DiffToken[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (ka[i] === kb[j]) {
      yours.push({ text: a[i++], kind: "same" });
      correct.push({ text: b[j++], kind: "same" });
    } else if (t[i + 1][j] >= t[i][j + 1]) yours.push({ text: a[i++], kind: "extra" });
    else correct.push({ text: b[j++], kind: "missing" });
  }
  while (i < a.length) yours.push({ text: a[i++], kind: "extra" });
  while (j < b.length) correct.push({ text: b[j++], kind: "missing" });
  const similarity = a.length + b.length === 0 ? 1 : (2 * t[0][0]) / (a.length + b.length);
  return { target, yours, correct, similarity };
}

/** Compare with every accepted answer and keep the closest one. */
export function closestAnswerDiff(response: string, accepted: string[]): AnswerDiff | null {
  let best: AnswerDiff | null = null;
  for (const target of accepted) {
    const d = diffOne(response, target);
    if (!best || d.similarity > best.similarity) best = d;
  }
  return best;
}
