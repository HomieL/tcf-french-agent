"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { authClient } from "@/lib/auth-client";

/** Start an anonymous session and go straight to onboarding: no form, no email. */
export function GuestStartButton({ label = "Try it now — no sign-up" }: { label?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function start() {
    setBusy(true);
    setError(null);
    const { error: err } = await authClient.signIn.anonymous();
    if (err) {
      setError(err.status === 429 ? "Too many guest sessions from this network. Try again later or sign up." : (err.message ?? "Could not start a guest session"));
      setBusy(false);
      return;
    }
    router.push("/onboarding");
    router.refresh();
  }

  return (
    <div className="space-y-2">
      <button type="button" className="btn-primary px-5 py-2.5 text-base" onClick={start} disabled={busy} data-testid="guest-start">
        {busy ? "Starting…" : label}
      </button>
      {error && (
        <p className="text-sm text-bad" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

const PROVIDER_LABEL = { google: "Google", github: "GitHub" } as const;

/**
 * Email/password sign-in and sign-up, plus any configured social providers. When the visitor is a
 * guest, signing up links the guest's practice history to the new account (server-side hook).
 */
export function AuthForm({ socialProviders, isGuest }: { socialProviders: ("google" | "github")[]; isGuest: boolean }) {
  const router = useRouter();
  const [mode, setMode] = useState<"sign-in" | "sign-up">(isGuest ? "sign-up" : "sign-in");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error: err } =
      mode === "sign-up"
        ? await authClient.signUp.email({ name: name.trim() || email.split("@")[0], email, password })
        : await authClient.signIn.email({ email, password });
    if (err) {
      setError(err.message ?? "Something went wrong");
      setBusy(false);
      return;
    }
    router.push("/");
    router.refresh();
  }

  async function social(provider: "google" | "github") {
    setBusy(true);
    await authClient.signIn.social({ provider, callbackURL: "/" });
  }

  return (
    <div className="card space-y-5">
      <div className="inline-flex rounded-lg border border-line p-0.5" role="tablist">
        {(["sign-in", "sign-up"] as const).map((m) => (
          <button
            key={m}
            type="button"
            role="tab"
            aria-selected={mode === m}
            onClick={() => setMode(m)}
            className={`rounded-md px-3 py-1 text-sm ${mode === m ? "bg-accent-soft text-accent" : "text-muted"}`}
          >
            {m === "sign-in" ? "Sign in" : "Create account"}
          </button>
        ))}
      </div>

      {isGuest && mode === "sign-up" && (
        <p className="rounded-lg bg-good-soft px-3 py-2 text-sm text-good">Your guest progress will be saved to your new account.</p>
      )}

      {socialProviders.length > 0 && (
        <div className="space-y-2">
          {socialProviders.map((p) => (
            <button key={p} type="button" className="btn-ghost w-full" onClick={() => social(p)} disabled={busy}>
              Continue with {PROVIDER_LABEL[p]}
            </button>
          ))}
          <p className="text-center text-xs text-muted">or with email</p>
        </div>
      )}

      <form onSubmit={submit} className="space-y-3">
        {mode === "sign-up" && (
          <label className="block space-y-1 text-sm">
            <span>Name</span>
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
          </label>
        )}
        <label className="block space-y-1 text-sm">
          <span>Email</span>
          <input className="input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
        </label>
        <label className="block space-y-1 text-sm">
          <span>Password</span>
          <input
            className="input"
            type="password"
            required
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete={mode === "sign-up" ? "new-password" : "current-password"}
          />
        </label>
        {error && (
          <p className="text-sm text-bad" role="alert">
            {error}
          </p>
        )}
        <button type="submit" className="btn-primary w-full" disabled={busy}>
          {busy ? "…" : mode === "sign-up" ? "Create account" : "Sign in"}
        </button>
      </form>

      {!isGuest && (
        <p className="text-center text-xs text-muted">
          Just looking? <Link href="/" className="underline">Try it as a guest</Link> from the home page.
        </p>
      )}
    </div>
  );
}

export function SignOutButton() {
  const router = useRouter();
  return (
    <button
      type="button"
      className="text-muted hover:text-text"
      onClick={async () => {
        await authClient.signOut();
        router.push("/");
        router.refresh();
      }}
    >
      Sign out
    </button>
  );
}
