import { handle, readJson } from "@/lib/api";
import { startWritingTask } from "@/lib/services/tcf-writing";

export async function POST(req: Request) {
  const body = (await readJson(req).catch(() => ({}))) as { taskKey?: unknown };
  return handle(req, ({ db, userId }) => startWritingTask(db, userId, body?.taskKey), 201);
}
