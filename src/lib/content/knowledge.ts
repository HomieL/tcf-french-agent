import { CURRICULUM_PROVENANCE, PATH } from "@/lib/content/curriculum";
import { KNOWLEDGE_POINT_PROVENANCE, KNOWLEDGE_POINTS } from "@/lib/content/knowledge-points";
import type { Skill } from "@/lib/domain/types";

export interface SeededKnowledgePoint {
  key: string;
  title: string;
  category: string;
  skill: Skill;
  cefrLevel: string;
  ruleSummary: string;
  examples: string[];
  provenance: string;
}

/**
 * Every knowledge point, as seeded into `knowledge_points`: the original curated points (their level now
 * taken from where the learning path teaches them) plus one point per new path lesson.
 */
export const ALL_KNOWLEDGE_POINTS: SeededKnowledgePoint[] = [
  ...KNOWLEDGE_POINTS.map((k) => ({
    ...k,
    cefrLevel: PATH.find((l) => l.key === k.key)?.level ?? k.cefrLevel,
    provenance: KNOWLEDGE_POINT_PROVENANCE,
  })),
  ...PATH.filter((l) => !KNOWLEDGE_POINTS.some((k) => k.key === l.key)).map((l) => ({
    key: l.key,
    title: l.title,
    category: l.category,
    skill: (l.category === "comprehension" ? "reading" : "writing") as Skill,
    cefrLevel: l.level,
    ruleSummary: l.summary ?? l.goal,
    examples: l.examples.slice(0, 3).map((e) => e.fr),
    provenance: CURRICULUM_PROVENANCE,
  })),
];

export const ALL_KNOWLEDGE_POINT_KEYS = new Set(ALL_KNOWLEDGE_POINTS.map((k) => k.key));
