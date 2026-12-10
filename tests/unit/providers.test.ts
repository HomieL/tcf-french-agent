import type Anthropic from "@anthropic-ai/sdk";
import { ApiError, FinishReason, type GoogleGenAI } from "@google/genai";
import { describe, expect, it } from "vitest";

import { AnthropicProvider } from "@/lib/llm/anthropic";
import { GeminiGenerator } from "@/lib/llm/gemini";
import { estimateCostUsd, generatorOf, RoutedProvider } from "@/lib/llm";
import { MockProvider } from "@/lib/llm/mock";
import { LlmInvalidOutputError, LlmRefusalError, type ExerciseGenerator, type GenerateRequest } from "@/lib/llm/provider";

const genReq: GenerateRequest = {
  concept: { key: "pc_auxiliary", title: "Passé composé : être ou avoir", cefrLevel: "A2", ruleSummary: "rule", examples: [] },
  count: 1,
  types: ["fill_blank"],
  learnerMastery: 0.4,
  recentErrors: [],
  avoidPrompts: [],
};

const ITEM = {
  type: "fill_blank",
  cefr_level: "A2",
  difficulty: 0.4,
  instructions: "Complétez la phrase.",
  prompt: "Hier, elle ___ (partir) tôt.",
  passage: null,
  accepted_answers: ["est partie"],
  options: [],
  correct_option: null,
  min_words: null,
  max_words: null,
  required_elements: [],
  hint: null,
  explanation: null,
};

function fakeGemini(response: unknown) {
  const calls: Record<string, unknown>[] = [];
  const client = {
    models: {
      generateContent: async (params: Record<string, unknown>) => {
        calls.push(params);
        if (response instanceof Error) throw response;
        return response;
      },
    },
  };
  return { client: client as unknown as GoogleGenAI, calls };
}

const ok = (text: string, finishReason = FinishReason.STOP) => ({
  text,
  modelVersion: "gemini-test-001",
  candidates: [{ finishReason }],
  usageMetadata: { promptTokenCount: 120, candidatesTokenCount: 80, thoughtsTokenCount: 20 },
});

describe("GeminiGenerator", () => {
  it("sends a JSON schema, validates the output, and reports usage including thinking tokens", async () => {
    const { client, calls } = fakeGemini(ok(JSON.stringify({ exercises: [ITEM] })));
    const r = await new GeminiGenerator({ apiKey: "k", client, model: "gemini-x" }).generateExercises(genReq);
    expect(r.output.exercises).toHaveLength(1);
    expect(r).toMatchObject({ provider: "gemini", model: "gemini-test-001", usage: { inputTokens: 120, outputTokens: 100 } });
    const config = calls[0].config as Record<string, unknown>;
    expect(calls[0].model).toBe("gemini-x");
    expect(config.responseMimeType).toBe("application/json");
    expect(config.responseJsonSchema).toMatchObject({ type: "object" });
    expect(config.thinkingConfig).toEqual({ thinkingLevel: "LOW" });
    expect(config.abortSignal).toBeInstanceOf(AbortSignal);
  });

  it("rejects invalid JSON, schema mismatches and truncated output", async () => {
    const run = (resp: unknown) => new GeminiGenerator({ apiKey: "k", client: fakeGemini(resp).client }).generateExercises(genReq);
    await expect(run(ok("not json"))).rejects.toBeInstanceOf(LlmInvalidOutputError);
    await expect(run(ok(JSON.stringify({ exercises: [{ type: "essay" }] })))).rejects.toBeInstanceOf(LlmInvalidOutputError);
    await expect(run(ok("{", FinishReason.MAX_TOKENS))).rejects.toBeInstanceOf(LlmInvalidOutputError);
  });

  it("maps safety blocks to a refusal and wraps API errors (e.g. free-tier rate limits)", async () => {
    const run = (resp: unknown) => new GeminiGenerator({ apiKey: "k", client: fakeGemini(resp).client }).generateExercises(genReq);
    await expect(run(ok("", FinishReason.SAFETY))).rejects.toBeInstanceOf(LlmRefusalError);
    await expect(run({ ...ok(""), promptFeedback: { blockReason: "SAFETY" } })).rejects.toBeInstanceOf(LlmRefusalError);
    await expect(run(new ApiError({ message: "quota", status: 429 }))).rejects.toThrow(/Gemini API error 429/);
  });
});

describe("GeminiGenerator timeout", () => {
  it("aborts a hung free-tier call at the timeout instead of blocking the session", async () => {
    const client = {
      models: {
        generateContent: (p: { config: { abortSignal: AbortSignal } }) =>
          new Promise((_, reject) => p.config.abortSignal.addEventListener("abort", () => reject(p.config.abortSignal.reason))),
      },
    } as unknown as GoogleGenAI;
    const t0 = Date.now();
    await expect(new GeminiGenerator({ apiKey: "k", client, timeoutMs: 50 }).generateExercises(genReq)).rejects.toThrow(/timed out after 50 ms/);
    expect(Date.now() - t0).toBeLessThan(2000);
  });
});

describe("RoutedProvider", () => {
  it("sends only generation to the generator; learner text stays on the primary provider", async () => {
    const generatorSaw: unknown[] = [];
    const gen: ExerciseGenerator = {
      name: "gemini",
      model: "gemini-fake",
      async generateExercises(req) {
        generatorSaw.push(req);
        return { output: { exercises: [] }, model: "gemini-fake", usage: { inputTokens: 0, outputTokens: 0 }, toolCalls: [], provider: "gemini" };
      },
    };
    const routed = new RoutedProvider(new MockProvider(), gen);
    expect(routed.name).toBe("mock");
    expect(generatorOf(routed)).toEqual({ name: "gemini", model: "gemini-fake" });
    expect(generatorOf(new MockProvider())).toEqual({ name: "mock", model: "mock-v1" });

    const secret = "Je m'appelle Lin, j'habite au 305 rue Saint-Denis.";
    // Past errors quote the learner's own text: they must not reach the generator either.
    await routed.generateExercises({ ...genReq, recentErrors: [{ original: secret, correction: "fixed" }] });
    await routed.analyzeResponse(
      { exercise: { type: "short_writing", instructions: "", prompt: "p", conceptKey: null, cefrLevel: "B1" }, response: secret, nativeLanguages: [], knownConcepts: [] },
      { getLearnerErrors: async () => [], lookupGrammarRule: async () => ({ found: false }) },
    );
    await routed.assessWriting({ task: { number: 1, kind: "Message", instructions: "", prompt: "p", documents: [], minWords: 60, maxWords: 120 }, text: secret, wordCount: 12, nativeLanguages: [] });

    expect(generatorSaw).toHaveLength(1);
    expect(JSON.stringify(generatorSaw)).not.toContain("Saint-Denis");
  });
});

describe("AnthropicProvider fallbacks and pricing", () => {
  function capture() {
    const calls: Record<string, unknown>[] = [];
    const client = {
      beta: {
        messages: {
          parse: async (p: Record<string, unknown>) => {
            calls.push(p);
            return { model: p.model, stop_reason: "end_turn", parsed_output: { exercises: [] }, usage: { input_tokens: 1, output_tokens: 1 } };
          },
        },
      },
    };
    return { client: client as unknown as Anthropic, calls };
  }

  it("defaults to Claude Haiku 5.5 and sends no server-side fallback to it", async () => {
    const { client, calls } = capture();
    const p = new AnthropicProvider({ client });
    expect(p.model).toBe("claude-haiku-5-5");
    await p.generateExercises(genReq);
    expect(calls[0]).not.toHaveProperty("fallbacks");
    expect(calls[0]).not.toHaveProperty("betas");
  });

  it("keeps server-side fallbacks for models that support them", async () => {
    const { client, calls } = capture();
    await new AnthropicProvider({ client, model: "claude-opus-5-5" }).generateExercises(genReq);
    expect(calls[0]).toMatchObject({ fallbacks: "default", betas: ["server-side-fallback-2026-07-01"] });
  });

  it("prices current models and treats free-tier Gemini as zero cost", () => {
    expect(estimateCostUsd("claude-haiku-5-5", 1_000_000, 1_000_000)).toBeCloseTo(0.6);
    expect(estimateCostUsd("claude-opus-5-5", 1_000_000, 0)).toBeCloseTo(4);
    expect(estimateCostUsd("gemini-3.8-flash", 1_000_000, 1_000_000)).toBe(0);
    expect(estimateCostUsd("unknown-model", 1_000_000, 1_000_000)).toBe(0);
  });
});
