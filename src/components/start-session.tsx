"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { ArrowRightIcon } from "./icons";

const LENGTHS = [15, 30, 45] as const;

/**
 * Starts (or re-plans) today's session. The length is a secondary choice under one primary button, so the
 * default path is a single tap.
 */
export function StartSession({ defaultMinutes, replace = false, compact = false }: { defaultMinutes: number; replace?: boolean; compact?: boolean }) {
  const router = useRouter();
  const [minutes, setMinutes] = useState(defaultMinutes);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [elapsed, setElapsed] = useState(0);

  // Planning can take ~20 s when fresh exercises are generated, so show what is happening and for how long.
  useEffect(() => {
    if (!busy) return;
    const started = Date.now();
    const t = setInterval(() => setElapsed(Math.floor((Date.now() - started) / 1000)), 1000);
    return () => {
      clearInterval(t);
      setElapsed(0);
    };
  }, [busy]);

  async function start() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/sessions/plan", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ minutes, replace }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Could not plan a session");
      router.push(`/session/${data.id}`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <button
        className={compact ? "btn-ghost" : "btn-primary btn-lg w-full sm:w-auto"}
        onClick={() => void start()}
        disabled={busy}
        data-testid="start-session"
      >
        {busy ? "Preparing your session…" : replace ? "Plan a new session" : `Start · ${minutes} min`}
        {!busy && !compact && <ArrowRightIcon className="h-5 w-5" />}
      </button>
      <div className="flex flex-wrap items-center gap-2 text-sm text-muted">
        <span id="length-label">Length</span>
        <div className="inline-flex rounded-xl bg-surface-2 p-1" role="radiogroup" aria-labelledby="length-label">
          {LENGTHS.map((m) => (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={minutes === m}
              onClick={() => setMinutes(m)}
              className={`min-h-9 rounded-lg px-3 text-sm font-semibold transition-colors ${minutes === m ? "bg-surface text-accent shadow-sm" : "text-muted hover:text-text"}`}
            >
              {m} min
            </button>
          ))}
        </div>
      </div>
      {busy && (
        <div className="space-y-1" role="status" aria-live="polite" data-testid="planning-status">
          <p className="text-sm">
            {elapsed < 3 ? "Choosing what to practice from your reviews and weakest concepts…" : "Writing fresh exercises for you…"}
            <span className="ml-2 tabular-nums text-muted">{elapsed}s</span>
          </p>
          <p className="text-xs text-muted">This can take up to about 20 seconds. If new exercises take too long, you get ones from the built-in bank.</p>
        </div>
      )}
      {error && (
        <p className="text-sm text-bad" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
