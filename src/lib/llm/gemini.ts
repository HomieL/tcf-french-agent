import { ApiError, FinishReason, GoogleGenAI } from "@google/genai";
import { z } from "zod";

import { GENERATE_SYSTEM, buildGeneratePrompt } from "./prompts";
import { LlmInvalidOutputError, LlmRefusalError, type ExerciseGenerator, type GenerateRequest, type LlmCallResult } from "./provider";
import { GenerationOutputSchema, type GenerationOutput } from "./schemas";

/**
 * Exercise generation on the Gemini API. Used only for generation, never for learner text: the free
 * tier lets Google use submitted content to improve its products, so nothing a learner wrote is
 * sent here. Generation prompts contain only concept summaries and the app's own past prompts.
 *
 * Output is constrained with a JSON schema and then validated with the same Zod schema as the Claude
 * path; generated items still go through parseExerciseContent before anyone sees them.
 */
export class GeminiGenerator implements ExerciseGenerator {
  readonly name = "gemini" as const;
  readonly model: string;
  private readonly client: GoogleGenAI;

  constructor(opts: { apiKey: string; model?: string; client?: GoogleGenAI }) {
    this.client = opts.client ?? new GoogleGenAI({ apiKey: opts.apiKey });
    this.model = opts.model ?? "gemini-3.8-flash";
  }

  async generateExercises(req: GenerateRequest): Promise<LlmCallResult<GenerationOutput>> {
    let response;
    try {
      response = await this.client.models.generateContent({
        model: this.model,
        contents: buildGeneratePrompt(req),
        config: {
          systemInstruction: GENERATE_SYSTEM,
          responseMimeType: "application/json",
          responseJsonSchema: z.toJSONSchema(GenerationOutputSchema),
        },
      });
    } catch (err) {
      if (err instanceof ApiError) throw new Error(`Gemini API error ${err.status}: ${err.message}`);
      throw err;
    }

    const usage = {
      inputTokens: response.usageMetadata?.promptTokenCount ?? 0,
      outputTokens: (response.usageMetadata?.candidatesTokenCount ?? 0) + (response.usageMetadata?.thoughtsTokenCount ?? 0),
    };
    const finish = response.candidates?.[0]?.finishReason;
    if (response.promptFeedback?.blockReason || finish === FinishReason.SAFETY || finish === FinishReason.PROHIBITED_CONTENT) {
      throw new LlmRefusalError("Gemini declined this request.");
    }
    if (finish === FinishReason.MAX_TOKENS) throw new LlmInvalidOutputError("Gemini output was truncated (MAX_TOKENS).", usage);

    let json: unknown;
    try {
      json = JSON.parse(response.text ?? "");
    } catch {
      throw new LlmInvalidOutputError("Gemini output was not valid JSON.", usage);
    }
    const parsed = GenerationOutputSchema.safeParse(json);
    if (!parsed.success) throw new LlmInvalidOutputError("Gemini output did not match the schema.", usage);
    return { output: parsed.data, model: response.modelVersion ?? this.model, usage, toolCalls: [], provider: "gemini" };
  }
}
