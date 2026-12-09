import { appErrors } from "@/lib/db/schema";
import type { Tx } from "@/lib/db/client";

export interface AppErrorInput {
  source: "api" | "render" | "route" | "action" | "proxy";
  route: string;
  method?: string | null;
  error: unknown;
}

const clip = (s: string | undefined | null, n: number) => (s ? s.slice(0, n) : null);

/**
 * Record a server error. Logging must never break the request that failed, so this swallows its own
 * failures. Only the route path (no query string), method, message and stack are kept.
 */
export async function recordAppError(db: Tx, input: AppErrorInput): Promise<void> {
  try {
    const err = input.error;
    const message = err instanceof Error ? err.message : String(err);
    const digest = typeof err === "object" && err !== null && "digest" in err ? String((err as { digest: unknown }).digest) : null;
    await db.insert(appErrors).values({
      id: crypto.randomUUID(),
      source: input.source,
      route: input.route.split("?")[0].slice(0, 300),
      method: input.method ?? null,
      message: clip(message, 500) ?? "(no message)",
      digest,
      stack: err instanceof Error ? clip(err.stack, 2000) : null,
    });
  } catch (logErr) {
    console.error("recordAppError failed", logErr);
  }
}
