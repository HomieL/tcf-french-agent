import { handle, readJson } from "@/lib/api";
import { submitFeedbackReport } from "@/lib/services/feedback-reports";

export async function POST(req: Request) {
  const body = await readJson(req).catch(() => undefined);
  return handle(req, async ({ db, userId }) => submitFeedbackReport(db, userId, body), 201);
}
