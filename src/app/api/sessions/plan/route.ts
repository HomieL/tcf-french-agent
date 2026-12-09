import { handle, readJson } from "@/lib/api";
import { planSession } from "@/lib/services/sessions";

export async function POST(req: Request) {
  const body = await readJson(req).catch(() => undefined);
  return handle(req, async ({ db, userId, aiProvider }) => planSession(db, await aiProvider(), userId, body));
}
