/** Writes the words a learner meets (core + lesson vocabulary) with their level, for scripts/quality/coverage.py. */
import { writeFileSync } from "node:fs";

import { CORE_WORDS, LESSON_WORDS } from "../../src/lib/content/vocab";

const out = process.argv[2];
writeFileSync(out, JSON.stringify([...CORE_WORDS, ...LESSON_WORDS].map((w) => ({ lemma: w.lemma, text: w.display, level: w.level, source: w.source, topic: w.topic }))));
console.log("words", CORE_WORDS.length + LESSON_WORDS.length);
