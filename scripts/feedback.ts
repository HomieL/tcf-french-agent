/**
 * Recent learner reports from the in-app "Report a problem" button, newest first.
 * Usage: DATABASE_URL=... npm run feedback -- [days=7]
 * A wrong-feedback report links to the graded answer, so its exercise, response and model verdict print too.
 */
import { Pool } from "pg";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("Set DATABASE_URL to the database to inspect.");
  const days = Number(process.argv[2] ?? 7);
  const pool = new Pool({ connectionString: url, max: 1 });
  try {
    const { rows } = await pool.query(
      `select f.created_at, f.kind, f.status, f.page_path, f.message, f.user_id,
              a.response, a.evaluation_source, a.is_correct, e.content->>'prompt' as prompt
         from feedback_reports f
         left join attempts a on a.id = f.attempt_id
         left join exercises e on e.id = a.exercise_id
        where f.created_at > now() - make_interval(days => $1)
        order by f.created_at desc limit 100`,
      [days],
    );
    if (rows.length === 0) console.log(`No reports in the last ${days} days.`);
    for (const r of rows) {
      console.log(`${r.created_at.toISOString()}  [${r.kind}/${r.status}] ${r.page_path ?? "-"}  user=${r.user_id}`);
      console.log(`  ${r.message.replace(/\s+/g, " ")}`);
      if (r.prompt) console.log(`  exercise: ${r.prompt}\n  answer:   ${r.response}\n  graded:   ${r.evaluation_source}, correct=${r.is_correct}`);
    }
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
