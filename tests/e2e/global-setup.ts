import { request, type FullConfig } from "@playwright/test";

export const GUEST_STATE = "playwright/.auth/guest.json";

/** Create one guest session that the serial learning-loop tests share (they build on each other's data). */
export default async function globalSetup(config: FullConfig) {
  const baseURL = config.projects[0].use.baseURL!;
  const ctx = await request.newContext({ baseURL, extraHTTPHeaders: { origin: baseURL } });
  const res = await ctx.post("/api/auth/sign-in/anonymous", { data: {} });
  if (!res.ok()) throw new Error(`guest sign-in failed: ${res.status()} ${await res.text()}`);
  await ctx.storageState({ path: GUEST_STATE });
  await ctx.dispose();
}
