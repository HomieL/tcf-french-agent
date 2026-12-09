import { eq } from "drizzle-orm";

import type { OfficialRule, OfficialRuleKey, OfficialRuleValues } from "@/lib/content/official-rules";
import type { Tx } from "@/lib/db/client";
import { officialRules } from "@/lib/db/schema";

/**
 * Deterministic lookup of an official rule by exact key. Exam facts shown to learners or used in
 * scoring come only from here; a missing record is a deployment error, not something to guess.
 */
export async function getOfficialRule<K extends OfficialRuleKey>(db: Tx, key: K): Promise<OfficialRule<K>> {
  const [row] = await db.select().from(officialRules).where(eq(officialRules.key, key));
  if (!row) throw new Error(`Official rule missing: ${key}`);
  return { ...row, key, value: row.value as OfficialRuleValues[K] };
}

export interface RuleCitation {
  key: string;
  publisher: string;
  sourceUrl: string;
  lastVerifiedAt: string;
  version: number;
}

export const citationOf = (r: OfficialRule): RuleCitation => ({
  key: r.key,
  publisher: r.publisher,
  sourceUrl: r.sourceUrl,
  lastVerifiedAt: r.lastVerifiedAt,
  version: r.version,
});
