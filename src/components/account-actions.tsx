"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { authClient } from "@/lib/auth-client";

export function DeleteAccount({ isGuest, hasPassword }: { isGuest: boolean; hasPassword: boolean }) {
  const needsPassword = !isGuest && hasPassword;
  const router = useRouter();
  const [confirmed, setConfirmed] = useState(false);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    setBusy(true);
    setError(null);
    const { error: err } = await authClient.deleteUser(needsPassword ? { password } : {});
    if (err) {
      setError(
        err.code === "SESSION_EXPIRED"
          ? "For safety, sign out and back in, then delete again."
          : err.code === "INVALID_PASSWORD"
            ? "That password is not correct."
            : (err.message ?? "Could not delete the account"),
      );
      setBusy(false);
      return;
    }
    router.push("/");
    router.refresh();
  }

  return (
    <div className="space-y-3">
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" className="mt-1" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
        <span>I understand this permanently deletes my profile, practice history, error library and reviews. It cannot be undone.</span>
      </label>
      {needsPassword && (
        <label className="block space-y-1 text-sm">
          <span>Password</span>
          <input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
        </label>
      )}
      {error && (
        <p className="text-sm text-bad" role="alert">
          {error}
        </p>
      )}
      <button
        type="button"
        className="btn border border-bad bg-bad-soft text-bad hover:opacity-90"
        onClick={remove}
        disabled={busy || !confirmed || (needsPassword && password.length === 0)}
        data-testid="delete-account"
      >
        {busy ? "Deleting…" : isGuest ? "Delete my guest data" : "Delete my account"}
      </button>
    </div>
  );
}
