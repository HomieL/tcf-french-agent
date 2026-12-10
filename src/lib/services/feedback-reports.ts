import { and, count, eq, gte } from "drizzle-orm";
import { z } from "zod";

import type { Db } from "@/lib/db/client";
import { attempts, feedbackReports } from "@/lib/db/schema";
import { BadRequestError, NotFoundError, TooManyRequestsError } from "@/lib/errors";
import { startOfUtcDay } from "@/lib/services/budget";

export const FEEDBACK_KINDS = ["wrong_feedback", "bug", "idea", "other"] as const;
export type FeedbackKind = (typeof FEEDBACK_KINDS)[number];

/** Per learner per UTC day. Generous for real use, low enough that a script cannot flood the table. */
export const DAILY_REPORT_LIMIT = 20;

export const FeedbackReportInput = z.object({
  kind: z.enum(FEEDBACK_KINDS),
  message: z.string().trim().min(3, "Tell us a little more (at least 3 characters).").max(2000),
  pagePath: z.string().max(2000).optional(),
  attemptId: z.string().min(1).max(100).optional(),
});

/** Keep only the path: query strings can carry tokens, and fragments are client-only. */
function cleanPath(path: string | undefined): string | null {
  if (!path || !path.startsWith("/")) return null;
  return path.split(/[?#]/)[0].slice(0, 300);
}

export async function submitFeedbackReport(db: Db, userId: string, rawInput: unknown, now = new Date()) {
  const parsed = FeedbackReportInput.safeParse(rawInput);
  if (!parsed.success) throw new BadRequestError("Invalid report", z.flattenError(parsed.error));
  const input = parsed.data;

  if (input.attemptId) {
    // A report can only point at the reporter's own answer.
    const [owned] = await db
      .select({ id: attempts.id })
      .from(attempts)
      .where(and(eq(attempts.id, input.attemptId), eq(attempts.userId, userId)));
    if (!owned) throw new NotFoundError("Answer not found");
  }

  const [{ n }] = await db
    .select({ n: count() })
    .from(feedbackReports)
    .where(and(eq(feedbackReports.userId, userId), gte(feedbackReports.createdAt, startOfUtcDay(now))));
  if (n >= DAILY_REPORT_LIMIT) throw new TooManyRequestsError("You have sent a lot of reports today. Please try again tomorrow.");

  const id = crypto.randomUUID();
  await db.insert(feedbackReports).values({
    id,
    userId,
    kind: input.kind,
    message: input.message,
    pagePath: cleanPath(input.pagePath),
    attemptId: input.attemptId ?? null,
    createdAt: now,
  });
  return { id };
}

