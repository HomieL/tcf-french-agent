import { handle, readJson } from "@/lib/api";
import { getProfile, upsertProfile } from "@/lib/services/profile";

export async function GET(req: Request) {
  return handle(req, async ({ db, userId }) => ({ profile: await getProfile(db, userId) }));
}

export async function PUT(req: Request) {
  const body = await readJson(req).catch(() => undefined);
  return handle(req, async ({ db, userId }) => ({ profile: await upsertProfile(db, userId, body) }));
}
