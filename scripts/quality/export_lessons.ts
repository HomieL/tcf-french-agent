/** Writes each lesson's French (examples and practice answers) with its level and order, for scripts/quality/level_fit.py. */
import { writeFileSync } from "node:fs";

import { CURRICULUM_BANK, PATH } from "../../src/lib/content/curriculum";

const out = PATH.map((l) => ({
  key: l.key,
  level: l.level,
  order: l.order,
  vocabulary: l.vocabulary.map((v) => v.fr),
  french: [
    ...l.examples.map((e) => e.fr),
    ...CURRICULUM_BANK.filter((b) => b.concept === l.key).flatMap((b) => ("acceptedAnswers" in b.content ? b.content.acceptedAnswers.slice(0, 1) : [])),
  ],
}));
writeFileSync(process.argv[2], JSON.stringify(out));
console.log("lessons", out.length);
