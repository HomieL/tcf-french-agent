/**
 * Activation and retention from the learner tables (definitions in src/lib/domain/product-metrics.ts).
 * Usage: DATABASE_URL=... npm run metrics -- [windowDays=28] [--json]
 */
import { createPgDb } from "../src/lib/db/client";
import type { Rate } from "../src/lib/domain/product-metrics";
import { getProductMetrics } from "../src/lib/services/product-metrics";

const fmt = (r: Rate) => (r.rate === null ? "n/a (nobody eligible yet)" : `${Math.round(r.rate * 100)}%  (${r.count}/${r.eligible})`);

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("Set DATABASE_URL to the database to inspect.");
  const args = process.argv.slice(2);
  const windowDays = Number(args.find((a) => /^\d+$/.test(a)) ?? 28);
  const m = await getProductMetrics(createPgDb(url), new Date(), windowDays);
  if (args.includes("--json")) {
    console.log(JSON.stringify(m, null, 2));
    return;
  }
  const f = m.funnel;
  console.log(`Learners who started in the last ${m.windowDays} days (as of ${m.asOf})\n`);
  console.log(`  started            ${f.started}`);
  console.log(`  created a profile  ${f.onboarded}`);
  console.log(`  answered once      ${f.answered}`);
  console.log(`  finished a session ${f.completedSession}`);
  console.log(`  signed up          ${f.signedUp}\n`);
  console.log(`  activated (answered on day 0)  ${fmt(m.activated)}`);
  console.log(`  D1 retention                   ${fmt(m.d1)}`);
  console.log(`  W1 retention (days 1-7)        ${fmt(m.w1)}\n`);
  console.log(`Active learners, last 7 days: ${m.weeklyActive}`);
  console.log(`  ${m.dailyActive.map((d) => `${d.day.slice(5)}: ${d.learners}`).join("  ")}\n`);
  if (m.cohorts.length) {
    console.log("Weekly cohorts (week starting Monday)");
    for (const c of m.cohorts) console.log(`  ${c.weekStart}  started ${c.started}  activated ${fmt(c.activated)}  D1 ${fmt(c.d1)}  W1 ${fmt(c.w1)}`);
  }
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
