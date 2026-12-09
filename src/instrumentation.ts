import type { Instrumentation } from "next";

/** Record uncaught server errors (page renders, route handlers, actions) in app_errors. */
export const onRequestError: Instrumentation.onRequestError = async (err, request, context) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const [{ getDb }, { recordAppError }] = await Promise.all([import("@/lib/db/client"), import("@/lib/services/error-log")]);
  const db = await getDb().catch(() => null);
  if (!db) return;
  await recordAppError(db, { source: context.routeType, route: request.path, method: request.method, error: err });
};
