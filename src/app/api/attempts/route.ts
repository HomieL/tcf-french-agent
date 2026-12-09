import { handle, readJson } from "@/lib/api";
import { submitExerciseAttempt } from "@/lib/services/attempts";

export async function POST(req: Request) {
  const body = await readJson(req).catch(() => undefined);
  return handle(req, async ({ db, userId, aiProvider }) => submitExerciseAttempt(db, await aiProvider(), userId, body));
}
