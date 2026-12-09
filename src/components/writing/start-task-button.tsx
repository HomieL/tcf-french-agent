"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function StartTaskButton({ taskKey, label = "Start" }: { taskKey: string; label?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function start() {
    setBusy(true);
    setError(null);
    const res = await fetch("/api/writing/start", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ taskKey }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(data.error ?? "Could not start the task");
      setBusy(false);
      return;
    }
    router.push(`/writing/${data.exerciseId}`);
  }

  return (
    <span className="inline-flex flex-col items-end gap-1">
      <button type="button" className="btn-ghost" onClick={start} disabled={busy} data-testid={`start-${taskKey}`}>
        {busy ? "Starting…" : label}
      </button>
      {error && <span className="text-xs text-bad">{error}</span>}
    </span>
  );
}
