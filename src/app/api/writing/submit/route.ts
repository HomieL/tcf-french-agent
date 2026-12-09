import { handle, readJson } from "@/lib/api";
import { submitWritingTask } from "@/lib/services/tcf-writing";

export async function POST(req: Request) {
  const body = await readJson(req).catch(() => undefined);
  return handle(req, async ({ db, userId, aiProvider }) => submitWritingTask(db, await aiProvider(), userId, body));
}
