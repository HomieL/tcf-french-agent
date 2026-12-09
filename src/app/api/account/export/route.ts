import { getCurrentUser } from "@/lib/auth";
import { getDb } from "@/lib/db/client";
import { exportLearnerData } from "@/lib/services/accounts";

/** Download everything stored about the signed-in learner as one JSON file. */
export async function GET(req: Request) {
  const user = await getCurrentUser(req.headers);
  if (!user) return Response.json({ error: "Sign in or start as a guest first" }, { status: 401 });
  const data = await exportLearnerData(await getDb(), user.id);
  const date = new Date().toISOString().slice(0, 10);
  return new Response(JSON.stringify(data, null, 2), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="tcf-coach-export-${date}.json"`,
      "cache-control": "no-store",
    },
  });
}
