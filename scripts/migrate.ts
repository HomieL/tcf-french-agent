/**
 * Deploy step: apply migrations and reference data to the hosted Postgres in DATABASE_URL.
 * Local PGlite databases migrate themselves on open and do not need this.
 */
import { migrateHosted } from "../src/lib/db/client";

const url = process.env.DATABASE_URL;
if (!url) {
  console.log("DATABASE_URL not set: local PGlite migrates on open, nothing to do.");
  process.exit(0);
}

migrateHosted(url)
  .then(() => console.log("Migrations applied."))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
