import { handle } from "@/lib/api";
import { listWritingHistory } from "@/lib/services/tcf-writing";

export async function GET(req: Request) {
  return handle(req, async ({ db, userId }) => ({ items: await listWritingHistory(db, userId) }));
}
