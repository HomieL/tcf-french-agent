import { sql } from "drizzle-orm";
import type { Db } from "./client";

import { KNOWLEDGE_POINTS, KNOWLEDGE_POINT_PROVENANCE } from "@/lib/content/knowledge-points";
import { OFFICIAL_RULE_LIST } from "@/lib/content/official-rules";
import { knowledgePoints, officialRules } from "./schema";

/** Idempotent upsert of reference content (curated knowledge points). */
export async function seedReferenceData(db: Db): Promise<void> {
  await seedOfficialRules(db);
  await db
    .insert(knowledgePoints)
    .values(
      KNOWLEDGE_POINTS.map((k) => ({
        key: k.key,
        title: k.title,
        category: k.category,
        skill: k.skill,
        cefrLevel: k.cefrLevel,
        ruleSummary: k.ruleSummary,
        examples: k.examples,
        sourceType: "curated",
        provenance: KNOWLEDGE_POINT_PROVENANCE,
        version: 1,
      })),
    )
    .onConflictDoUpdate({
      target: knowledgePoints.key,
      set: {
        title: sql`excluded.title`,
        category: sql`excluded.category`,
        skill: sql`excluded.skill`,
        cefrLevel: sql`excluded.cefr_level`,
        ruleSummary: sql`excluded.rule_summary`,
        examples: sql`excluded.examples`,
        provenance: sql`excluded.provenance`,
      },
    });
}

/** Idempotent upsert of Layer 1 official rules: the code file is the reviewed source of truth. */
export async function seedOfficialRules(db: Db): Promise<void> {
  await db
    .insert(officialRules)
    .values(OFFICIAL_RULE_LIST.map((r) => ({ ...r, value: r.value as unknown })))
    .onConflictDoUpdate({
      target: officialRules.key,
      set: {
        summary: sql`excluded.summary`,
        value: sql`excluded.value`,
        publisher: sql`excluded.publisher`,
        sourceUrl: sql`excluded.source_url`,
        sourceDate: sql`excluded.source_date`,
        lastVerifiedAt: sql`excluded.last_verified_at`,
        version: sql`excluded.version`,
      },
    });
}
