/**
 * Layer 1: official rules. Every record is copied from a named official page, with the page's own
 * date (when it shows one) and the date we last checked it. Exact exam facts (timing, word counts,
 * NCLC tables) must come from these records via deterministic lookup, never from the model.
 *
 * To update: re-read the source page, change the value, bump `version`, set `lastVerifiedAt`.
 */

export const FEI_TCF_CANADA_URL = "https://www.france-education-international.fr/test/tcf-canada?langue=fr";
export const IRCC_LANGUAGE_TEST_URL =
  "https://www.canada.ca/en/immigration-refugees-citizenship/services/immigrate-canada/express-entry/documents/language-test.html";

export interface Provenance {
  publisher: string;
  sourceUrl: string;
  /** Date shown on the source page, if any (ISO). */
  sourceDate: string | null;
  /** When this record was last checked against the source (ISO). */
  lastVerifiedAt: string;
  version: number;
}

export interface WritingTaskRule {
  task: 1 | 2 | 3;
  kind: string;
  minWords: number;
  maxWords: number;
}

export interface NclcBand {
  nclc: number;
  /** `nclc` is "this level and above" for the top band. */
  orAbove?: boolean;
  min: number;
  max: number;
}

export interface OfficialRuleValues {
  "tcf_canada.sections": {
    totalDuration: string;
    sections: { key: "co" | "ce" | "ee" | "eo"; name: string; format: string; minutes: number; note?: string }[];
  };
  "tcf_canada.ee.tasks": { totalMinutes: number; tasks: WritingTaskRule[] };
  "tcf_canada.ee.a1_non_atteint": { conditions: string[] };
  "tcf_canada.eo.tasks": { totalMinutes: number; tasks: { task: 1 | 2 | 3; name: string; duration: string; preparation: boolean }[] };
  "ircc.nclc.tcf_canada": { writing: NclcBand[]; speaking: NclcBand[]; listening: NclcBand[]; reading: NclcBand[] };
}

export type OfficialRuleKey = keyof OfficialRuleValues;

export interface OfficialRule<K extends OfficialRuleKey = OfficialRuleKey> extends Provenance {
  key: K;
  summary: string;
  value: OfficialRuleValues[K];
}

const FEI: Omit<Provenance, "version"> = {
  publisher: "France Éducation international",
  sourceUrl: FEI_TCF_CANADA_URL,
  sourceDate: null,
  lastVerifiedAt: "2026-12-08",
};

const IRCC: Omit<Provenance, "version"> = {
  publisher: "IRCC",
  sourceUrl: IRCC_LANGUAGE_TEST_URL,
  // The page's "Page details" date; the page does not label it.
  sourceDate: "2026-10-16",
  lastVerifiedAt: "2026-12-08",
};

/** IRCC TCF Canada → NCLC table (Federal Skilled Trades / Canadian Experience Class, NCLC 4 to 10+). */
const EXPRESSION_BANDS: NclcBand[] = [
  { nclc: 10, orAbove: true, min: 16, max: 20 },
  { nclc: 9, min: 14, max: 15 },
  { nclc: 8, min: 12, max: 13 },
  { nclc: 7, min: 10, max: 11 },
  { nclc: 6, min: 7, max: 9 },
  { nclc: 5, min: 6, max: 6 },
  { nclc: 4, min: 4, max: 5 },
];

export const OFFICIAL_RULES: { [K in OfficialRuleKey]: OfficialRule<K> } = {
  "tcf_canada.sections": {
    key: "tcf_canada.sections",
    ...FEI,
    version: 1,
    summary: "TCF Canada: four compulsory tests, 2 h 47 in total.",
    value: {
      totalDuration: "2 h 47",
      sections: [
        { key: "co", name: "Compréhension orale", format: "39 questions à choix multiple", minutes: 35 },
        { key: "ce", name: "Compréhension écrite", format: "39 questions à choix multiple", minutes: 60 },
        { key: "ee", name: "Expression écrite", format: "3 exercices", minutes: 60 },
        { key: "eo", name: "Expression orale", format: "3 exercices, face à face avec un examinateur", minutes: 12, note: "dont 2 minutes de préparation" },
      ],
    },
  },
  "tcf_canada.ee.tasks": {
    key: "tcf_canada.ee.tasks",
    ...FEI,
    version: 1,
    summary: "Expression écrite: 3 tasks in 60 minutes, with an expected word range per task.",
    value: {
      totalMinutes: 60,
      tasks: [
        { task: 1, kind: "Message", minWords: 60, maxWords: 120 },
        { task: 2, kind: "Article, courrier, note…", minWords: 120, maxWords: 150 },
        { task: 3, kind: "Comparer deux points de vue", minWords: 120, maxWords: 180 },
      ],
    },
  },
  "tcf_canada.ee.a1_non_atteint": {
    key: "tcf_canada.ee.a1_non_atteint",
    ...FEI,
    version: 1,
    summary: "Conditions under which a writing paper may be rated « A1 non atteint ».",
    value: {
      conditions: ["illegible handwriting", "a task does not meet the expected word count", "a task is off-topic", "a task was not done"],
    },
  },
  "tcf_canada.eo.tasks": {
    key: "tcf_canada.eo.tasks",
    ...FEI,
    version: 1,
    summary: "Expression orale: 3 tasks in 12 minutes, including 2 minutes of preparation for task 2.",
    value: {
      totalMinutes: 12,
      tasks: [
        { task: 1, name: "Entretien dirigé", duration: "2 min", preparation: false },
        { task: 2, name: "Exercice en interaction", duration: "5 min 30 (dont 2 min de préparation)", preparation: true },
        { task: 3, name: "Expression d'un point de vue", duration: "4 min 30", preparation: false },
      ],
    },
  },
  "ircc.nclc.tcf_canada": {
    key: "ircc.nclc.tcf_canada",
    ...IRCC,
    version: 1,
    summary: "IRCC equivalency between TCF Canada scores and NCLC levels 4 to 10+.",
    value: {
      writing: EXPRESSION_BANDS,
      speaking: EXPRESSION_BANDS,
      listening: [
        { nclc: 10, orAbove: true, min: 549, max: 699 },
        { nclc: 9, min: 523, max: 548 },
        { nclc: 8, min: 503, max: 522 },
        { nclc: 7, min: 458, max: 502 },
        { nclc: 6, min: 398, max: 457 },
        { nclc: 5, min: 369, max: 397 },
        { nclc: 4, min: 331, max: 368 },
      ],
      reading: [
        { nclc: 10, orAbove: true, min: 549, max: 699 },
        { nclc: 9, min: 524, max: 548 },
        { nclc: 8, min: 499, max: 523 },
        { nclc: 7, min: 453, max: 498 },
        { nclc: 6, min: 406, max: 452 },
        { nclc: 5, min: 375, max: 405 },
        { nclc: 4, min: 342, max: 374 },
      ],
    },
  },
};

export const OFFICIAL_RULE_LIST = Object.values(OFFICIAL_RULES) as OfficialRule[];

/**
 * Deterministic NCLC lookup for a single score. Scores below the lowest band return null
 * ("below NCLC 4"); non-integer scores are floored, since TCF expression scores are whole points.
 */
export function nclcForScore(bands: NclcBand[], score: number): number | null {
  const s = Math.floor(score);
  const band = bands.find((b) => s >= b.min && s <= b.max);
  return band ? band.nclc : null;
}

/** NCLC range for a score range: [nclc(low), nclc(high)], where null means below NCLC 4. */
export function nclcRangeForScores(bands: NclcBand[], low: number, high: number): { low: number | null; high: number | null } {
  return { low: nclcForScore(bands, low), high: nclcForScore(bands, high) };
}
