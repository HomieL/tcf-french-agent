import { AnthropicProvider } from "./anthropic";
import type { ThinkingLevel } from "@google/genai";

import { GeminiGenerator } from "./gemini";
import { MockProvider } from "./mock";
import type { AnalysisTools, AnalyzeRequest, ExerciseGenerator, GenerateRequest, LlmProvider } from "./provider";
import type { WritingAssessmentRequest } from "./writing-assessment";

type Effort = "low" | "medium" | "high" | "xhigh" | "max";

/** Default grading model: the cheapest current Claude model. Override with ANTHROPIC_MODEL. */
export const DEFAULT_ANTHROPIC_MODEL = "claude-haiku-5-5";

/**
 * Routes exercise generation to a separate generator (Gemini) while analysis and assessment, the
 * calls that carry learner-written text, stay on the primary provider.
 */
export class RoutedProvider implements LlmProvider {
  readonly name: LlmProvider["name"];
  readonly model: string;
  readonly generator: { name: ExerciseGenerator["name"]; model: string };

  constructor(
    private readonly primary: LlmProvider,
    private readonly gen: ExerciseGenerator,
  ) {
    this.name = primary.name;
    this.model = primary.model;
    this.generator = { name: gen.name, model: gen.model };
  }

  /**
   * recentErrors quote fragments of the learner's own writing, so they are stripped before the request
   * leaves for the generator: it still targets the weakest concepts, just not the exact past mistakes.
   */
  generateExercises(req: GenerateRequest) {
    return this.gen.generateExercises({ ...req, recentErrors: [] });
  }
  analyzeResponse(req: AnalyzeRequest, tools: AnalysisTools) {
    return this.primary.analyzeResponse(req, tools);
  }
  assessWriting(req: WritingAssessmentRequest) {
    return this.primary.assessWriting(req);
  }
}

/** Who handles exercise generation for this provider (itself unless generation is routed). */
export function generatorOf(provider: LlmProvider): { name: string; model: string } {
  return provider.generator ?? { name: provider.name, model: provider.model };
}

let cached: LlmProvider | undefined;

/**
 * LLM_PROVIDER=mock forces the mock. Otherwise the Anthropic provider is used when a key is
 * configured, falling back to the mock so the app still runs locally without credentials.
 * GEMINI_API_KEY additionally routes exercise generation to Gemini (never learner text).
 */
export function getProvider(): LlmProvider {
  if (cached) return cached;
  const forced = process.env.LLM_PROVIDER;
  const hasKey = Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
  const primary: LlmProvider =
    forced === "mock" || (!hasKey && forced !== "anthropic")
      ? new MockProvider()
      : new AnthropicProvider({
          model: process.env.ANTHROPIC_MODEL || DEFAULT_ANTHROPIC_MODEL,
          generateEffort: (process.env.GENERATE_EFFORT as Effort) || undefined,
          analyzeEffort: (process.env.ANALYZE_EFFORT as Effort) || undefined,
        });
  const geminiKey = process.env.GEMINI_API_KEY;
  cached =
    geminiKey && forced !== "mock"
      ? new RoutedProvider(primary, new GeminiGenerator({
          apiKey: geminiKey,
          model: process.env.GEMINI_MODEL || undefined,
          timeoutMs: Number(process.env.GEMINI_TIMEOUT_MS) || undefined,
          thinkingLevel: (process.env.GEMINI_THINKING_LEVEL as ThinkingLevel) || undefined,
        }))
      : primary;
  return cached;
}

/**
 * USD per million tokens (input, output), first-party list prices for prompts up to 100K tokens.
 * Unknown models are recorded at 0 and flagged in the UI. Cache reads are charged at the full input
 * rate here, so recorded cost errs high, which keeps spend caps conservative.
 * Gemini models are listed at 0 because this app uses them only on the free tier.
 */
const PRICING: Record<string, [number, number]> = {
  "claude-haiku-5-5": [0.1, 0.5],
  "claude-sonnet-5-5": [2, 10],
  "claude-opus-5-5": [4, 20],
  "claude-opus-5": [5, 25],
  "claude-opus-4-8": [5, 25],
  "claude-sonnet-5": [2, 10],
  "claude-haiku-4-5": [1, 5],
};

export function estimateCostUsd(model: string, inputTokens: number, outputTokens: number): number {
  if (model.startsWith("gemini-")) return 0;
  const price = PRICING[model];
  if (!price) return 0;
  return (inputTokens * price[0] + outputTokens * price[1]) / 1_000_000;
}

export type { LlmProvider } from "./provider";
