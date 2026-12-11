/**
 * Run the fixed feedback set and write a report (docs/grading.md, "Evaluation").
 *
 *   npm run eval -- --grader offline
 *   npm run eval -- --grader routed --provider mock
 *   npm run eval -- --grader model --provider anthropic [--model claude-haiku-5-5] --allow-spend
 *
 * Reports go to evals/feedback/reports/<date>-<grader>-<provider/model>.{json,md}; pass --no-write to only
 * print the summary. Calls to a paid provider need --allow-spend. The run uses its own in-memory database,
 * so it never touches learner data.
 */
import { execSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { createDb } from "../src/lib/db/client";
import { loadFeedbackSet } from "../src/lib/eval/feedback-set";
import { GRADERS, reportMarkdown, runFeedbackEval, type GraderName } from "../src/lib/eval/runner";
import { AnthropicProvider } from "../src/lib/llm/anthropic";
import { DEFAULT_ANTHROPIC_MODEL, estimateCostUsd } from "../src/lib/llm/index";
import { MockProvider } from "../src/lib/llm/mock";
import type { LlmProvider } from "../src/lib/llm/provider";

const REPORT_DIR = "evals/feedback/reports";
/** Rough size of one analysis call, only for the estimate printed before a paid run. */
const EST_TOKENS = { input: 3000, output: 600 };

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}
const flag = (name: string) => process.argv.includes(`--${name}`);

async function main() {
  const grader = (arg("grader") ?? "offline") as GraderName;
  if (!GRADERS.includes(grader)) throw new Error(`--grader must be one of ${GRADERS.join(", ")}`);
  const providerName = arg("provider") ?? (grader === "offline" ? "none" : "anthropic");

  const set = await loadFeedbackSet();
  let provider: LlmProvider | null = null;
  if (grader !== "offline") {
    if (providerName === "mock") provider = new MockProvider();
    else if (providerName === "anthropic") {
      const model = arg("model") ?? process.env.ANTHROPIC_MODEL ?? DEFAULT_ANTHROPIC_MODEL;
      const maxCalls = set.cases.length;
      const estimate = maxCalls * estimateCostUsd(model, EST_TOKENS.input, EST_TOKENS.output);
      console.log(`Up to ${maxCalls} calls to ${model}, roughly $${estimate.toFixed(2)} (estimate).`);
      if (!flag("allow-spend")) throw new Error("This run calls a paid model: add --allow-spend to proceed.");
      provider = new AnthropicProvider({ model });
    } else throw new Error(`Unknown --provider ${providerName} (mock, anthropic)`);
  }

  let commit: string | null = null;
  try {
    commit = execSync("git rev-parse HEAD", { encoding: "utf8" }).trim();
    // A report from uncommitted code says so: it cannot be reproduced from the commit alone.
    if (execSync("git status --porcelain -- src scripts evals/feedback/cases.v1.json", { encoding: "utf8" }).trim()) commit += "+dirty";
  } catch {
    // Not a git checkout: the report says so by leaving commit null.
  }

  const db = await createDb();
  const report = await runFeedbackEval({ db, set, grader, provider, commit });
  const md = reportMarkdown(report);
  console.log(md);

  if (!flag("no-write")) {
    mkdirSync(REPORT_DIR, { recursive: true });
    const who = grader === "offline" ? "offline" : `${grader}-${provider!.name === "mock" ? "mock" : provider!.model}`;
    const base = join(REPORT_DIR, `${report.runAt.slice(0, 10)}-${who}`);
    writeFileSync(`${base}.json`, JSON.stringify(report, null, 2) + "\n");
    writeFileSync(`${base}.md`, md);
    console.log(`Wrote ${base}.json and ${base}.md`);
  }
}

main().then(
  () => process.exit(0),
  (e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  },
);
