import { generatorOf, getProvider } from "@/lib/llm";

/** Public liveness probe (no session required). */
export async function GET() {
  const provider = getProvider();
  return Response.json({ ok: true, provider: provider.name, model: provider.model, generator: generatorOf(provider) });
}
