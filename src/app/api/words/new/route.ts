import { handle } from "@/lib/api";
import { learnNewWords } from "@/lib/services/vocab";
import { wordsContext } from "@/lib/services/words-context";

export async function POST(req: Request) {
  return handle(req, async ({ db, userId }) => {
    const ctx = await wordsContext(db, userId);
    return { added: await learnNewWords(db, userId, ctx.start, ctx.currentLevel, new Date()) };
  }, 201);
}
