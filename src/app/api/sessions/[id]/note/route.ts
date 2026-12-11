import { handle, readJson } from "@/lib/api";
import { saveSessionNote } from "@/lib/services/sessions";

export async function PUT(req: Request, ctx: RouteContext<"/api/sessions/[id]/note">) {
  const { id } = await ctx.params;
  const body = await readJson(req).catch(() => undefined);
  return handle(req, ({ db, userId }) => saveSessionNote(db, userId, id, body));
}
