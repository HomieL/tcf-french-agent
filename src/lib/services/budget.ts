import { and, eq, gte, sql } from "drizzle-orm";

import type { Tx } from "@/lib/db/client";
import { modelRuns } from "@/lib/db/schema";

/** Daily USD caps on real model spend. Guests are cheap to create, so the global cap is the real guard. */
export interface BudgetLimits {
  guestDailyUsd: number;
  userDailyUsd: number;
  globalDailyUsd: number;
}

const num = (v: string | undefined, fallback: number) => {
  const n = Number(v);
  return v !== undefined && v !== "" && Number.isFinite(n) && n >= 0 ? n : fallback;
};

export function budgetLimitsFromEnv(env: Record<string, string | undefined> = process.env): BudgetLimits {
  return {
    guestDailyUsd: num(env.GUEST_DAILY_USD, 0.25),
    userDailyUsd: num(env.USER_DAILY_USD, 1),
    globalDailyUsd: num(env.GLOBAL_DAILY_USD, 5),
  };
}

export type BudgetDecision =
  | { allowed: true; userSpentUsd: number; globalSpentUsd: number }
  | { allowed: false; reason: "user_limit" | "global_limit"; userSpentUsd: number; globalSpentUsd: number };

/** Start of the current UTC day: budgets reset at 00:00 UTC. */
export function startOfUtcDay(now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

/** Decide whether this user may make a real (paid) model call right now. Mock runs cost nothing and are ignored. */
export async function checkBudget(
  db: Tx,
  opts: { userId: string; isGuest: boolean; now?: Date; limits?: BudgetLimits },
): Promise<BudgetDecision> {
  const limits = opts.limits ?? budgetLimitsFromEnv();
  const since = startOfUtcDay(opts.now ?? new Date());
  const paidToday = and(eq(modelRuns.provider, "anthropic"), gte(modelRuns.createdAt, since));

  const [row] = await db
    .select({
      global: sql<number>`coalesce(sum(${modelRuns.costUsd}), 0)`.mapWith(Number),
      user: sql<number>`coalesce(sum(case when ${modelRuns.userId} = ${opts.userId} then ${modelRuns.costUsd} else 0 end), 0)`.mapWith(Number),
    })
    .from(modelRuns)
    .where(paidToday);

  const spent = { userSpentUsd: row?.user ?? 0, globalSpentUsd: row?.global ?? 0 };
  if (spent.globalSpentUsd >= limits.globalDailyUsd) return { allowed: false, reason: "global_limit", ...spent };
  const userLimit = opts.isGuest ? limits.guestDailyUsd : limits.userDailyUsd;
  if (spent.userSpentUsd >= userLimit) return { allowed: false, reason: "user_limit", ...spent };
  return { allowed: true, ...spent };
}
