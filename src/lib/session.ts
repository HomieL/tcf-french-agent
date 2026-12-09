import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { getCurrentUser, type CurrentUser } from "@/lib/auth";

/** Current user for a server component, or null. */
export async function currentUser(): Promise<CurrentUser | null> {
  return getCurrentUser(await headers());
}

/** Current user for a page that needs one; visitors without a session go to the landing page. */
export async function requireUser(): Promise<CurrentUser> {
  const user = await currentUser();
  if (!user) redirect("/");
  return user;
}
