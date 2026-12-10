import { handle } from "@/lib/api";
import { dueWords, getWordsOverview } from "@/lib/services/vocab";
import { wordsContext } from "@/lib/services/words-context";

export async function GET(req: Request) {
  return handle(req, async ({ db, userId }) => {
    const now = new Date();
    const ctx = await wordsContext(db, userId);
    return { overview: await getWordsOverview(db, userId, ctx.start, ctx.currentLevel, now), due: await dueWords(db, userId, now) };
  });
}
