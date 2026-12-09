/**
 * Recent server errors from app_errors, grouped by route and message.
 * Usage: DATABASE_URL=... npm run errors -- [hours=24]
 */
import { Pool } from "pg";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("Set DATABASE_URL to the database to inspect.");
  const hours = Number(process.argv[2] ?? 24);
  const pool = new Pool({ connectionString: url, max: 1 });
  try {
    const { rows } = await pool.query(
      `select source, route, message, count(*)::int as n, max(created_at) as last
         from app_errors where created_at > now() - make_interval(hours => $1)
        group by source, route, message order by last desc limit 50`,
      [hours],
    );
    if (rows.length === 0) console.log(`No server errors in the last ${hours} h.`);
    for (const r of rows) console.log(`${r.last.toISOString()}  x${r.n}  [${r.source}] ${r.route}  ${r.message}`);
  } finally {
    await pool.end();
  }
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
