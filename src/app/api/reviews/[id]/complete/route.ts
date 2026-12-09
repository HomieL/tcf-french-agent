import { handle, readJson } from "@/lib/api";
import { completeReview } from "@/lib/services/reviews";

export async function POST(req: Request, ctx: RouteContext<"/api/reviews/[id]/complete">) {
  const { id } = await ctx.params;
  const body = await readJson(req).catch(() => undefined);
  return handle(req, async ({ db, userId, aiProvider }) => completeReview(db, await aiProvider(), userId, id, body));
}
