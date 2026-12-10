"use client";

import { usePathname } from "next/navigation";
import { useState } from "react";

type Kind = "wrong_feedback" | "bug" | "idea" | "other";

const KIND_LABELS: Record<Kind, string> = {
  wrong_feedback: "The feedback on my answer is wrong",
  bug: "Something is broken",
  idea: "Idea or request",
  other: "Something else",
};

/**
 * "Report a problem" link that opens a small inline form. With `attemptId`, the report is tied to
 * that graded answer (the kind is fixed to wrong feedback), so the reviewer sees what the model said.
 */
export function ReportProblem({ attemptId, label = "Report a problem" }: { attemptId?: string; label?: string }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<Kind>(attemptId ? "wrong_feedback" : "bug");
  const [message, setMessage] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState<string | null>(null);

  if (state === "sent") {
    return (
      <p className="text-xs text-good" role="status">
        Thanks, your report was sent.
      </p>
    );
  }

  if (!open) {
    return (
      <button type="button" className="text-xs text-muted underline hover:text-text" onClick={() => setOpen(true)}>
        {label}
      </button>
    );
  }

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setState("sending");
    setError(null);
    const res = await fetch("/api/feedback", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ kind, message, pagePath: pathname, ...(attemptId ? { attemptId } : {}) }),
    }).catch(() => null);
    if (res?.ok) {
      setState("sent");
      return;
    }
    const body = res ? await res.json().catch(() => null) : null;
    const fieldError = body?.details?.fieldErrors?.message?.[0];
    setError(fieldError ?? body?.error ?? "Could not send the report. Check your connection and try again.");
    setState("idle");
  }

  return (
    <form onSubmit={send} className="space-y-2 rounded-lg border border-line bg-surface-2 p-3 text-sm" data-testid="report-form">
      {!attemptId && (
        <label className="block space-y-1">
          <span className="label">What kind of problem?</span>
          <select className="input" value={kind} onChange={(e) => setKind(e.target.value as Kind)}>
            {(Object.keys(KIND_LABELS) as Kind[]).map((k) => (
              <option key={k} value={k}>
                {KIND_LABELS[k]}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className="block space-y-1">
        <span className="label">{attemptId ? "What is wrong with this feedback?" : "What happened?"}</span>
        <textarea
          className="input min-h-20"
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          maxLength={2000}
          placeholder={attemptId ? "e.g. « sommes allés » was marked wrong but it is correct" : "What you did, and what you expected"}
          required
        />
      </label>
      <p className="text-xs text-muted">
        {attemptId ? "Your answer and the feedback on it are attached to the report." : "Only this page's address is attached."}
      </p>
      {error && (
        <p className="text-xs text-bad" role="alert">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button type="submit" className="btn btn-primary" disabled={state === "sending" || message.trim().length < 3}>
          {state === "sending" ? "Sending…" : "Send report"}
        </button>
        <button type="button" className="btn btn-ghost" onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
    </form>
  );
}
