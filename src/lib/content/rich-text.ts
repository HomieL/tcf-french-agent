/**
 * Light markup for lesson prose (explanation paragraphs and tips), so the UI can show structure
 * instead of a wall of text:
 *
 * - `{…}` marks French inside English prose: `use {j'habite à} + the city`. Rendered highlighted, in
 *   lang="fr", and playable.
 * - `{!…}` marks a WRONG French form (a mistake being warned about): shown struck through, never played.
 *   A `*` written just before it (the linguists' mark for an ungrammatical form) is folded into that style.
 * - An explanation paragraph starts with `# Title\n`: a short English heading for its rule card.
 * - After the heading, the body is one or more lines. A line starting with `- ` is a bullet; consecutive
 *   bullets form a list. Other lines are short paragraphs.
 *
 * Pure functions, no I/O: used by the renderer and by the curriculum checker.
 */

export type RichSegment = { kind: "text"; text: string } | { kind: "fr"; text: string } | { kind: "wrong"; text: string };

/** A run of three or more `{fr} (meaning)` pairs, shown as a small glossary grid. */
export interface GlossaryEntry {
  fr: string;
  en: string;
}

export type RichBlock =
  | { kind: "inline"; segments: RichSegment[] }
  | { kind: "glossary"; entries: GlossaryEntry[] }
  | { kind: "list"; items: RichSegment[][] };

export function parseRich(text: string): RichSegment[] {
  const out: RichSegment[] = [];
  const re = /\{([^{}]+)\}/g;
  let last = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    const wrong = m[1].startsWith("!");
    let before = text.slice(last, m.index);
    if (wrong && before.endsWith("*")) before = before.slice(0, -1);
    if (before) out.push({ kind: "text", text: before });
    out.push(wrong ? { kind: "wrong", text: m[1].slice(1) } : { kind: "fr", text: m[1] });
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push({ kind: "text", text: text.slice(last) });
  return out;
}

/** The plain text a learner reads: markup removed. */
export function stripRich(text: string): string {
  return text.replace(/\{!?([^{}]+)\}/g, "$1");
}

export function parseParagraph(p: string): { title: string | null; body: string } {
  const m = /^# ([^\n]+)\n/.exec(p);
  return m ? { title: m[1].trim(), body: p.slice(m[0].length) } : { title: null, body: p };
}

/** `{fr} (meaning)` followed by a separator, repeated. The separator is what sits between entries. */
const PAIR = /\{([^{}]+)\}\s*\(([^()]+)\)/y;
const SEP = /(?:,\s*(?:and\s+)?|;\s*|\s+and\s+)/y;
const MIN_GLOSSARY = 3;

/**
 * Splits one line into inline text and glossary grids. A glossary is a run of at least three
 * `{fr} (meaning)` pairs separated only by commas, semicolons or "and", starting the line, a sentence
 * or right after a colon (so a grid never starts halfway through a list). Anything else stays inline,
 * so the text a learner sees is never reordered or lost.
 */
function parseLine(body: string): RichBlock[] {
  const blocks: RichBlock[] = [];
  let inlineStart = 0;
  let i = 0;
  while (i < body.length) {
    const open = body.indexOf("{", i);
    if (open < 0) break;
    const entries: GlossaryEntry[] = [];
    let pos = open;
    let end = open;
    for (;;) {
      PAIR.lastIndex = pos;
      const m = PAIR.exec(body);
      if (!m) break;
      entries.push({ fr: m[1], en: m[2].trim() });
      end = PAIR.lastIndex;
      SEP.lastIndex = end;
      const s = SEP.exec(body);
      if (!s) break;
      pos = SEP.lastIndex;
    }
    // Only a whole list becomes a grid: it must start the line, a sentence, or follow a colon.
    const lead = body.slice(inlineStart, open).trimEnd();
    const startsList = lead === "" || /[:.!?]$/.test(lead);
    if (entries.length >= MIN_GLOSSARY && startsList) {
      const before = body.slice(inlineStart, open).replace(/[\s:,;]+$/, (t) => (t.includes(":") ? ":" : ""));
      if (before.trim()) blocks.push({ kind: "inline", segments: parseRich(before) });
      blocks.push({ kind: "glossary", entries });
      // Trailing punctuation after the run belongs to the run.
      const rest = /^[\s.,;]*/.exec(body.slice(end))![0];
      inlineStart = end + rest.length;
      i = inlineStart;
    } else {
      i = open + 1;
    }
  }
  const tail = body.slice(inlineStart);
  if (tail.trim()) blocks.push({ kind: "inline", segments: parseRich(tail) });
  return blocks;
}

const BULLET = /^- /;

/** A rule body: short paragraphs (each may hold a glossary run) and bullet lists, in order. */
export function parseBlocks(body: string): RichBlock[] {
  const blocks: RichBlock[] = [];
  for (const raw of body.split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    if (BULLET.test(line)) {
      const item = parseRich(line.slice(2).trim());
      const last = blocks.at(-1);
      if (last?.kind === "list") last.items.push(item);
      else blocks.push({ kind: "list", items: [item] });
    } else {
      blocks.push(...parseLine(line));
    }
  }
  return blocks;
}

/** The French spans of a text (correct and wrong), in order: used to check that a rewrite kept every example. */
export function frenchSpans(text: string): string[] {
  return [...text.matchAll(/\{(!?[^{}]+)\}/g)].map((m) => m[1]);
}

/** Problems with the markup of one string (unbalanced or nested braces, empty spans, bad heading). */
export function richProblems(text: string, opts: { heading: boolean }): string[] {
  const problems: string[] = [];
  let depth = 0;
  for (const c of text) {
    if (c === "{") depth++;
    if (c === "}") depth--;
    if (depth < 0 || depth > 1) {
      problems.push("unbalanced or nested braces");
      break;
    }
  }
  if (depth !== 0 && !problems.length) problems.push("unbalanced braces");
  if (/\{!?\s*\}/.test(text)) problems.push("empty French span");
  const { title, body } = parseParagraph(text);
  if (opts.heading) {
    if (!title) problems.push('missing "# Title" heading line');
    else {
      if (title.length > 48) problems.push(`heading too long: ${title}`);
      if (/[{}]/.test(title)) problems.push("heading must be plain text");
    }
    if (!body.trim()) problems.push("empty paragraph body");
    for (const line of body.split("\n")) {
      if (/^\s*[-*•]/.test(line) && !/^- \S/.test(line)) problems.push(`bullet must start with "- ": ${line.slice(0, 40)}`);
      if ((line.match(/\{/g) ?? []).length !== (line.match(/\}/g) ?? []).length) problems.push(`French span crosses a line: ${line.slice(0, 40)}`);
    }
  } else {
    if (title) problems.push("heading only allowed in explanation paragraphs");
    if (text.includes("\n")) problems.push("tips are one line");
  }
  return problems;
}
