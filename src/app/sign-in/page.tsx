import { redirect } from "next/navigation";
import { connection } from "next/server";

import { AuthForm } from "@/components/auth-controls";
import { enabledSocialProviders } from "@/lib/auth";
import { currentUser } from "@/lib/session";

export default async function SignInPage() {
  await connection();
  const user = await currentUser();
  if (user && !user.isGuest) redirect("/");
  return (
    <div className="mx-auto max-w-sm space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{user?.isGuest ? "Save your progress" : "Welcome back"}</h1>
        <p className="text-sm text-muted">
          {user?.isGuest ? "Create an account to keep your learner model, error library and reviews." : "Sign in to continue your TCF Canada practice."}
        </p>
      </div>
      <AuthForm socialProviders={enabledSocialProviders()} isGuest={Boolean(user?.isGuest)} />
    </div>
  );
}
