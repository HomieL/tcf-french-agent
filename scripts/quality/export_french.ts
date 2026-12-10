/**
 * Every French sentence the app shows as correct French, with where it lives, for scripts/quality/languagetool.py.
 * Deliberately wrong sentences (the prompts of "correct the error" items) are left out.
 */
import { writeFileSync } from "node:fs";

import { PATH } from "../../src/lib/content/curriculum";
import { DRILL_BANK, READING_BANK, WRITING_BANK } from "../../src/lib/content/exercise-bank";
import { CORE_WORDS } from "../../src/lib/content/vocab";

const out: { id: string; where: string; text: string }[] = [];
/** The sentence a learner sees as correct: blank filled (no space after an elided n', j', l'), cue removed. */
const fillIn = (prompt: string, answer: string) =>
  prompt.replace(/___\s*/, (m) => (answer.endsWith("'") ? answer : answer + (m.length > 3 ? " " : ""))).replace(/\s*\([^)]*\)/g, "");
const add = (id: string, where: string, text: string) => {
  const t = text.trim();
  if (t) out.push({ id, where, text: t });
};

for (const l of PATH) {
  l.examples.forEach((e, i) => add(`${l.key}:example:${i + 1}`, "lesson example", e.fr));
  l.practice.forEach((p, i) => {
    const id = `${l.key}:practice:${i + 1}`;
    if (p.kind === "fill") add(id, "lesson answer (blank filled)", fillIn(p.prompt, p.answers[0]));
    if (p.kind === "translate" || p.kind === "correct") p.answers.forEach((a, j) => add(`${id}:${j + 1}`, "lesson answer", a));
  });
}
for (const b of DRILL_BANK) {
  if (!("acceptedAnswers" in b.content)) continue;
  const c = b.content;
  if (c.type === "fill_blank") add(`bank:${b.id}`, "bank answer (blank filled)", fillIn(c.prompt, c.acceptedAnswers[0]));
  else c.acceptedAnswers.forEach((a, j) => add(`bank:${b.id}:${j + 1}`, "bank answer", a));
}
for (const b of READING_BANK) if (b.content.type === "reading_mcq") add(`bank:${b.id}`, "reading passage", b.content.passage);
for (const b of WRITING_BANK) add(`bank:${b.id}`, "writing prompt", b.content.prompt);
for (const w of CORE_WORDS) w.examples.forEach((e, i) => add(`${w.key}:example:${i + 1}`, "word example (Tatoeba)", e.fr));

writeFileSync(process.argv[2], JSON.stringify(out));
const by: Record<string, number> = {};
for (const o of out) by[o.where] = (by[o.where] ?? 0) + 1;
console.log(out.length, by);
