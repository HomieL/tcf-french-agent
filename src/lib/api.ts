import { getCurrentUser, type CurrentUser } from "@/lib/auth";
import { getDb, type Db } from "@/lib/db/client";
import { BadRequestError, ConflictError, NotFoundError, TooManyRequestsError, UnauthorizedError } from "@/lib/errors";
import { getProvider, type LlmProvider } from "@/lib/llm";
import { MockProvider } from "@/lib/llm/mock";
import { checkBudget } from "@/lib/services/budget";
import { recordAppError } from "@/lib/services/error-log";

export async function readJson(req: Request): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    throw new BadRequestError("Request body must be valid JSON");
  }
}

const fallbackProvider = new MockProvider();

/**
 * The model provider for this request. Real model calls are gated by the daily spend budget; once a
 * cap is hit the request transparently falls back to the mock provider (seed bank + rule-based
 * feedback) instead of failing, and the response is flagged so the UI can say so.
 */
export async function budgetedProvider(db: Db, user: CurrentUser): Promise<{ provider: LlmProvider; limited: boolean }> {
  const provider = getProvider();
  if (provider.name === "mock") return { provider, limited: false };
  const decision = await checkBudget(db, { userId: user.id, isGuest: user.isGuest });
  return decision.allowed ? { provider, limited: false } : { provider: fallbackProvider, limited: true };
}

export interface HandlerContext {
  db: Db;
  user: CurrentUser;
  userId: string;
  /** Resolve the model provider (budget-checked). Only routes that call the model should ask for it. */
  aiProvider: () => Promise<LlmProvider>;
}

/**
 * Run an authenticated handler, mapping domain errors to HTTP status codes. Every API route goes
 * through here, so no learner data is reachable without a session (guest sessions count).
 */
export async function handle(req: Request, fn: (ctx: HandlerContext) => Promise<unknown>, status = 200) {
  try {
    const user = await getCurrentUser(req.headers);
    if (!user) throw new UnauthorizedError("Sign in or start as a guest first");
    const db = await getDb();
    let limited = false;
    const aiProvider = async () => {
      const r = await budgetedProvider(db, user);
      limited = r.limited;
      return r.provider;
    };
    const body = await fn({ db, user, userId: user.id, aiProvider });
    return Response.json(body, { status, headers: limited ? { "x-ai-budget": "limited" } : undefined });
  } catch (err) {
    if (err instanceof BadRequestError) return Response.json({ error: err.message, details: err.details ?? null }, { status: 400 });
    if (err instanceof NotFoundError || err instanceof ConflictError || err instanceof UnauthorizedError || err instanceof TooManyRequestsError) {
      return Response.json({ error: err.message }, { status: err.status });
    }
    console.error(err);
    const db = await getDb().catch(() => null);
    if (db) await recordAppError(db, { source: "api", route: new URL(req.url).pathname, method: req.method, error: err });
    return Response.json({ error: "Internal error" }, { status: 500 });
  }
}
