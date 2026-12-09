import type { WritingTaskRule } from "@/lib/content/official-rules";
import { countWords } from "./text";

/**
 * Deterministic checks for a TCF Canada writing task, against the official expected word range.
 * "a1_non_atteint" mirrors the official rule that a task not meeting the expected word count may be
 * rated « A1 non atteint »; it is decided here, never by the model.
 */
export interface WritingCheck {
  name: "non_empty" | "word_count_min" | "word_count_max";
  passed: boolean;
  severity: "a1_non_atteint" | "warn";
  detail: string;
  ruleKey: string;
}

export interface WritingCheckResult {
  wordCount: number;
  checks: WritingCheck[];
  /** True when an official condition for « A1 non atteint » is met. */
  a1NonAtteint: boolean;
}

export function checkWritingTask(rule: WritingTaskRule, text: string): WritingCheckResult {
  const wordCount = countWords(text);
  const ruleKey = "tcf_canada.ee.tasks";
  const checks: WritingCheck[] = [
    { name: "non_empty", passed: wordCount > 0, severity: "a1_non_atteint", detail: "The task was not done.", ruleKey },
    {
      name: "word_count_min",
      passed: wordCount >= rule.minWords,
      severity: "a1_non_atteint",
      detail: `Task ${rule.task} expects at least ${rule.minWords} words (you wrote ${wordCount}).`,
      ruleKey,
    },
    {
      name: "word_count_max",
      passed: wordCount <= rule.maxWords,
      severity: "warn",
      detail: `Task ${rule.task} expects at most ${rule.maxWords} words (you wrote ${wordCount}).`,
      ruleKey,
    },
  ];
  return { wordCount, checks, a1NonAtteint: checks.some((c) => !c.passed && c.severity === "a1_non_atteint") };
}
