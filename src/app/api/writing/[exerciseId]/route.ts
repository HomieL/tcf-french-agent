import { handle } from "@/lib/api";
import { getWritingTaskView } from "@/lib/services/tcf-writing";

export async function GET(req: Request, ctx: RouteContext<"/api/writing/[exerciseId]">) {
  const { exerciseId } = await ctx.params;
  return handle(req, ({ db, userId }) => getWritingTaskView(db, userId, exerciseId));
}
