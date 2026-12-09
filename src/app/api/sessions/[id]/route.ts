import { handle } from "@/lib/api";
import { getSessionView } from "@/lib/services/sessions";

export async function GET(req: Request, ctx: RouteContext<"/api/sessions/[id]">) {
  const { id } = await ctx.params;
  return handle(req, ({ db, userId }) => getSessionView(db, userId, id));
}
