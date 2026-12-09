import { handle } from "@/lib/api";
import { getProgress } from "@/lib/services/progress";

export async function GET(req: Request) {
  return handle(req, ({ db, userId }) => getProgress(db, userId));
}
