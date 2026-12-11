import { parseExerciseContent } from "@/lib/domain/exercise";
import { normalizeAnswer } from "@/lib/domain/text";
import { KNOWLEDGE_POINT_KEYS } from "@/lib/content/knowledge-points";
import { richProblems } from "@/lib/content/rich-text";
import { practiceToContent } from "./practice";
import type { Unit } from "./types";

const KEY = /^[a-z][a-z0-9_]*$/;

/** A blank right after je/te/me/se/le/la/de/ne/que with an answer starting with a vowel forces a non-elided form. */
export function forcesWrongElision(prompt: string, answers: string[]): boolean {
  return /(?:^|[\s'’(])(je|te|me|se|le|la|de|ne|que)\s+___/i.test(prompt) && answers.some((a) => /^[aeiouyéèêâîôûh]/i.test(a.trim()));
}

/**
 * Structural checks on the curriculum. They cannot judge the French; they catch the mistakes that
 * would break an exercise or mislead a learner (an answer that is not among the options, a "wrong"
 * sentence that is already correct, a blank that is missing).
 */
export function checkCurriculum(units: Unit[]): string[] {
  const problems: string[] = [];
  const unitKeys = new Set<string>();
  const lessonKeys = new Set<string>();

  for (const u of units) {
    const at = `unit ${u.key}`;
    if (unitKeys.has(u.key)) problems.push(`${at}: duplicate unit key`);
    unitKeys.add(u.key);
    if (!u.title || !u.titleEn || !u.situation) problems.push(`${at}: title, titleEn and situation are required`);
    if (u.canDo.length < 2) problems.push(`${at}: at least 2 can-do statements`);
    if (u.lessons.length === 0) problems.push(`${at}: no lessons`);

    for (const l of u.lessons) {
      const lat = `lesson ${l.key}`;
      if (!KEY.test(l.key)) problems.push(`${lat}: key must be snake_case`);
      if (lessonKeys.has(l.key)) problems.push(`${lat}: duplicate lesson key`);
      lessonKeys.add(l.key);
      const reused = KNOWLEDGE_POINT_KEYS.has(l.key);
      if (!reused && !l.summary) problems.push(`${lat}: new knowledge point needs a summary`);
      if (!l.goal.startsWith("You can")) problems.push(`${lat}: goal must start with "You can"`);
      if (l.explanation.length === 0) problems.push(`${lat}: explanation is empty`);
      if (l.examples.length < 4) problems.push(`${lat}: at least 4 examples`);
      for (const e of l.examples) if (!e.fr.trim() || !e.en.trim()) problems.push(`${lat}: example with empty side`);
      const minVocab = u.level === "A1" || u.level === "A2" ? 6 : 4;
      if (l.vocabulary.length < minVocab) problems.push(`${lat}: at least ${minVocab} vocabulary items at ${u.level}`);
      if (l.tips.length === 0) problems.push(`${lat}: at least one tip`);
      l.explanation.forEach((p, i) => richProblems(p, { heading: true }).forEach((m) => problems.push(`${lat} explanation[${i}]: ${m}`)));
      l.tips.forEach((t, i) => richProblems(t, { heading: false }).forEach((m) => problems.push(`${lat} tips[${i}]: ${m}`)));
      if (l.table) {
        const w = l.table.head.length;
        if (l.table.rows.some((r) => r.length !== w)) problems.push(`${lat}: table rows must have ${w} cells`);
      }

      if (l.practice.length < 5) problems.push(`${lat}: at least 5 practice items`);
      const checks = l.practice.filter((p) => p.check);
      const maxChecks = l.explanation.length >= 6 ? 3 : 2;
      if (checks.length > maxChecks) problems.push(`${lat}: at most ${maxChecks} quick checks`);
      if (new Set(checks.map((p) => p.rule)).size !== checks.length) problems.push(`${lat}: one quick check per rule`);
      if (new Set(l.practice.map((p) => p.kind)).size < 2) problems.push(`${lat}: practice needs at least 2 kinds of item`);
      const prompts = new Set<string>();
      l.practice.forEach((p, i) => {
        const pat = `${lat} practice #${i + 1}`;
        if (prompts.has(normalizeAnswer(p.prompt))) problems.push(`${pat}: duplicate prompt`);
        prompts.add(normalizeAnswer(p.prompt));
        if (!p.explanation.trim()) problems.push(`${pat}: explanation is empty`);
        if (p.rule !== undefined && !(Number.isInteger(p.rule) && p.rule >= 0 && p.rule < l.explanation.length)) problems.push(`${pat}: rule must index an explanation paragraph`);
        if (p.difficulty !== undefined && (p.difficulty < 0 || p.difficulty > 1)) problems.push(`${pat}: difficulty must be 0..1`);
        try {
          parseExerciseContent(practiceToContent(p));
        } catch (e) {
          problems.push(`${pat}: ${(e as Error).message}`);
        }
        if (p.check && p.rule === undefined) problems.push(`${pat}: a quick check must name its rule`);
        if (p.kind === "choice") {
          if (p.options.length < 2 || p.options.length > 4) problems.push(`${pat}: 2-4 options`);
          if (new Set(p.options.map(normalizeAnswer)).size !== p.options.length) problems.push(`${pat}: duplicate options`);
        } else {
          const answers = p.answers.map(normalizeAnswer);
          if (answers.some((a) => a === "")) problems.push(`${pat}: empty answer`);
          if (new Set(answers).size !== answers.length) problems.push(`${pat}: duplicate answers`);
          // The checker ignores punctuation, so these add nothing and show weaker punctuation under "Also accepted".
          const bare = answers.map((a) => a.replace(/[,;:!?.«»"()…]/g, " ").replace(/\s+/g, " ").trim());
          if (new Set(bare).size !== bare.length) problems.push(`${pat}: answers that differ only in punctuation: ${p.answers.join(" | ")}`);
          if (p.answers.some((a) => /\S'\s/.test(a))) problems.push(`${pat}: space after an apostrophe`);
          if (p.kind === "fill" && (p.prompt.match(/___/g) ?? []).length !== 1) problems.push(`${pat}: fill prompt needs exactly one ___`);
          if (p.kind === "correct" && answers.includes(normalizeAnswer(p.prompt))) problems.push(`${pat}: the sentence to correct is already an accepted answer`);
          if (p.kind === "fill" && p.answers.some((a) => a.includes("___"))) problems.push(`${pat}: answer contains ___`);
          if (p.kind === "fill" && forcesWrongElision(p.prompt, p.answers)) problems.push(`${pat}: the blank follows a word that must elide before the answer (« te enverrai »)`);
        }
      });
    }
  }
  return problems;
}
