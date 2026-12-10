import { z } from "zod";

import { handle, readJson } from "@/lib/api";
import { BadRequestError } from "@/lib/errors";
import { reviewWord } from "@/lib/services/vocab";

const Body = z.object({ key: z.string().min(1).max(200), rating: z.string() });

export async function POST(req: Request) {
  return handle(req, async ({ db, userId }) => {
    const parsed = Body.safeParse(await readJson(req));
    if (!parsed.success) throw new BadRequestError("key and rating are required");
    return reviewWord(db, userId, parsed.data.key, { rating: parsed.data.rating }, new Date());
  });
}
