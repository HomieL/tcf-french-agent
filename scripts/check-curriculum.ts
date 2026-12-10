/**
 * Structural check of the learning path. Usage:
 *   npx tsx scripts/check-curriculum.ts                       (whole path)
 *   npx tsx scripts/check-curriculum.ts src/lib/content/curriculum/a2.ts   (one level file)
 */
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";

import { checkCurriculum } from "../src/lib/content/curriculum/check";
import type { Unit } from "../src/lib/content/curriculum/types";

async function main() {
  const file = process.argv[2];
  let units: Unit[];
  if (file) {
    const mod = (await import(pathToFileURL(resolve(file)).href)) as Record<string, unknown>;
    units = Object.values(mod).filter(Array.isArray).flat() as Unit[];
  } else {
    units = (await import("../src/lib/content/curriculum/index")).CURRICULUM;
  }
  for (const u of units) {
    const items = u.lessons.reduce((a, l) => a + l.practice.length, 0);
    console.log(`${u.level} ${u.key}  ${u.title}: ${u.lessons.length} lessons, ${items} practice items`);
  }
  const problems = checkCurriculum(units);
  if (problems.length) {
    console.log(`\n${problems.length} problem(s):`);
    for (const p of problems) console.log(`  - ${p}`);
    process.exit(1);
  }
  console.log("\nOK");
}

void main();
