import { mkdirSync } from "node:fs";
import path from "node:path";

import { PGlite } from "@electric-sql/pglite";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { drizzle as drizzlePg } from "drizzle-orm/node-postgres";
import { migrate as migratePg } from "drizzle-orm/node-postgres/migrator";
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";
import { migrate as migratePglite } from "drizzle-orm/pglite/migrator";
import { Pool } from "pg";

import * as schema from "./schema";
import { seedReferenceData } from "./seed";

/** Driver-agnostic handle: PGlite (local dev, tests) and node-postgres (hosted) share one type. */
export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;
/** A db handle or an open transaction: services accept either. */
export type Tx = Db | Parameters<Parameters<Db["transaction"]>[0]>[0];

const MIGRATIONS = path.join(process.cwd(), "drizzle");

/**
 * Create an embedded PGlite database. `dataDir` undefined → in-memory (tests). Migrations and
 * reference data are applied on open, so a fresh local checkout needs no setup.
 */
export async function createDb(dataDir?: string): Promise<Db> {
  if (dataDir) mkdirSync(dataDir, { recursive: true });
  const client = dataDir ? new PGlite(dataDir) : new PGlite();
  const db = drizzlePglite({ client, schema });
  await migratePglite(db, { migrationsFolder: MIGRATIONS });
  await seedReferenceData(db);
  return db as unknown as Db;
}

/**
 * Connect to a hosted Postgres (Neon in production). Migrations are not run here: they run once per
 * deploy via `npm run db:migrate`, so cold starts never race on schema changes.
 */
export function createPgDb(url: string): Db {
  const pool = new Pool({ connectionString: url, max: Number(process.env.PG_POOL_MAX || 5) });
  return drizzlePg({ client: pool, schema }) as unknown as Db;
}

/** Apply migrations and reference data to a hosted Postgres (deploy step). */
export async function migrateHosted(url: string): Promise<void> {
  const pool = new Pool({ connectionString: url, max: 1 });
  try {
    const db = drizzlePg({ client: pool, schema });
    await migratePg(db, { migrationsFolder: MIGRATIONS });
    await seedReferenceData(db as unknown as Db);
  } finally {
    await pool.end();
  }
}

const globalForDb = globalThis as unknown as { __tcfDb?: Promise<Db> };

/** Process-wide singleton (survives Next.js dev hot reloads). */
export function getDb(): Promise<Db> {
  if (!globalForDb.__tcfDb) {
    const url = process.env.DATABASE_URL;
    // Serverless file systems are read-only and per-instance: an embedded database there would
    // fail or silently lose data, so a missing DATABASE_URL on Vercel is a configuration error.
    if (!url && process.env.VERCEL) return Promise.reject(new Error("DATABASE_URL must be set on Vercel"));
    const dir = process.env.PGLITE_DIR || path.join(process.cwd(), "data", "pglite");
    globalForDb.__tcfDb = (url ? Promise.resolve(createPgDb(url)) : createDb(dir)).catch((err) => {
      globalForDb.__tcfDb = undefined;
      throw err;
    });
  }
  return globalForDb.__tcfDb;
}
