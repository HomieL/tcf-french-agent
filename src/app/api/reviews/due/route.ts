import { handle } from "@/lib/api";
import { listDueReviews } from "@/lib/services/reviews";

export async function GET(req: Request) {
  return handle(req, ({ db, userId }) => listDueReviews(db, userId));
}
