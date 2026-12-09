"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

import { FeedbackPanel } from "@/components/feedback-panel";
import { countWords } from "@/lib/domain/text";
import type { AttemptFeedback } from "@/lib/services/feedback";
import type { WritingResult, WritingTaskView } from "@/lib/services/tcf-writing";

const fmt = (sec: number) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
const nclcLabel = (n: number | null) => (n === null ? "below 4" : n === 10 ? "10+" : String(n));

async function json<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error ?? "Request failed");
  return data as T;
}

export function WritingRunner({ view }: { view: WritingTaskView }) {
  const draftKey = `tcf-draft:${view.exerciseId}`;
  const [text, setText] = useState("");
  const [result, setResult] = useState<WritingResult | null>(view.result);
  const [elapsed, setElapsed] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (result) return;
    const saved = localStorage.getItem(draftKey);
    // Restoring a saved draft from storage after mount is intended here.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (saved) setText(saved);
    const started = Date.now();
    const t = setInterval(() => setElapsed(Math.floor((Date.now() - started) / 1000)), 1000);
    return () => clearInterval(t);
  }, [draftKey, result]);

  const words = useMemo(() => countWords(text), [text]);
  const { minWords, maxWords } = view.task;
  const tone = words < minWords ? "text-warn" : words > maxWords ? "text-warn" : "text-good";

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      const r = await json<WritingResult>(
        await fetch("/api/writing/submit", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ exerciseId: view.exerciseId, text, durationSec: elapsed }),
        }),
      );
      localStorage.removeItem(draftKey);
      setResult(r);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <p className="text-sm text-muted">
          <Link href="/writing" className="underline">
            Writing
          </Link>{" "}
          · Task {view.task.task}
        </p>
        <h1 className="text-2xl font-semibold tracking-tight">{view.task.title}</h1>
      </div>

      <section className="card space-y-3" lang="fr">
        <p className="text-sm font-medium">{view.task.instructions}</p>
        <p>{view.task.prompt}</p>
        {view.task.documents.map((d, i) => (
          <blockquote key={i} className="rounded-lg bg-surface-2 p-3 text-sm">
            <p className="mb-1 text-xs font-medium text-muted">
              Document {i + 1} · {d.author}
            </p>
            {d.text}
          </blockquote>
        ))}
        <p className="text-xs text-muted" lang="en">
          Expected length: {minWords}–{maxWords} words (
          <a href={view.citation.sourceUrl} className="underline" target="_blank" rel="noreferrer">
            {view.citation.publisher}
          </a>
          ). {view.provenance}
        </p>
      </section>

      {result ? (
        <WritingResultView result={result} exerciseId={view.exerciseId} />
      ) : (
        <section className="space-y-3">
          <label className="block space-y-1">
            <span className="sr-only">Your text</span>
            <textarea
              className="input min-h-72 font-serif leading-relaxed"
              lang="fr"
              spellCheck={false}
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                localStorage.setItem(draftKey, e.target.value);
              }}
              placeholder="Rédigez votre texte ici…"
              aria-label="Your text"
            />
          </label>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
            <span className={`tabular-nums ${tone}`} data-testid="word-count">
              {words} / {minWords}–{maxWords} words
            </span>
            <span className="tabular-nums text-muted" title="The official section is 60 minutes for all three tasks; there is no official per-task limit.">
              {fmt(elapsed)} elapsed · 60:00 for the full section
            </span>
            <button type="button" className="btn-primary ml-auto" onClick={submit} disabled={busy || words === 0}>
              {busy ? "Assessing…" : "Submit for assessment"}
            </button>
          </div>
          {words > 0 && words < minWords && (
            <p className="text-sm text-warn">Below {minWords} words, the exam may rate this task « A1 non atteint ».</p>
          )}
          {error && (
            <p className="text-sm text-bad" role="alert">
              {error}
            </p>
          )}
          <p className="text-xs text-muted">Word count is this app&apos;s own count; the official page does not say how the exam counts words.</p>
        </section>
      )}
    </div>
  );
}

function WritingResultView({ result, exerciseId }: { result: WritingResult; exerciseId: string }) {
  const a = result.assessment;
  return (
    <div className="space-y-6" data-testid="writing-result">
      <section className="card space-y-4">
        {result.verdict === "a1_non_atteint" ? (
          <div className="space-y-2">
            <p className="text-lg font-semibold text-bad">« A1 non atteint »</p>
            {result.checks
              .filter((c) => !c.passed && c.severity === "a1_non_atteint")
              .map((c) => (
                <p key={c.name} className="text-sm">
                  {c.detail}
                </p>
              ))}
            <p className="text-sm text-muted">
              The official rules say a task that does not meet the expected word count may be rated « A1 non atteint ». No AI assessment was run.
            </p>
          </div>
        ) : result.verdict === "assessment_failed" || !a || !result.scoreRange || !result.nclcRange ? (
          <p className="text-sm text-warn">The rubric estimate could not be produced this time. Your language corrections are below.</p>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-end gap-x-8 gap-y-3">
              <div>
                <p className="text-xs text-muted">Estimated score</p>
                <p className="text-3xl font-semibold tabular-nums" data-testid="score-range">
                  {result.scoreRange.low}–{result.scoreRange.high}
                  <span className="text-base font-normal text-muted">/20</span>
                </p>
              </div>
              <div>
                <p className="text-xs text-muted">Which corresponds to</p>
                <p className="text-3xl font-semibold tabular-nums" data-testid="nclc-range">
                  NCLC {nclcLabel(result.nclcRange.low)}
                  {result.nclcRange.low !== result.nclcRange.high && `–${nclcLabel(result.nclcRange.high)}`}
                </p>
              </div>
              <div className="flex flex-wrap gap-2 pb-1">
                <span className="chip">Confidence {Math.round(a.confidence * 100)}%</span>
                {a.humanReviewRecommended && <span className="chip border-warn text-warn">Have a teacher check this one</span>}
              </div>
            </div>
            <ScoreScale low={result.scoreRange.low} high={result.scoreRange.high} />
            <p className="text-xs text-muted">
              A practice estimate from the app&apos;s own rubric, not an official score. Score-to-NCLC conversion from the{" "}
              {result.nclcCitation && (
                <a href={result.nclcCitation.sourceUrl} className="underline" target="_blank" rel="noreferrer">
                  {result.nclcCitation.publisher} table
                </a>
              )}
              , checked {result.nclcCitation?.lastVerifiedAt}.
              {a.reasons.length > 0 && ` Why it's uncertain: ${a.reasons.map((r) => r.replace(/[.\s]+$/, "")).join("; ")}.`}
            </p>
          </div>
        )}
        <p className="text-sm text-muted tabular-nums">
          {result.wordCount} words
          {result.durationSec !== null && ` · ${fmt(result.durationSec)}`}
          {result.checks
            .filter((c) => !c.passed && c.severity === "warn")
            .map((c) => ` · ${c.detail}`)
            .join("")}
        </p>
      </section>

      {a && (
        <section className="space-y-3">
          <h2 className="font-semibold">Rubric</h2>
          <ul className="grid gap-3 sm:grid-cols-2">
            {a.dimensions.map((d) => (
              <li key={d.key} className="card space-y-2 py-4">
                <div className="flex items-baseline justify-between gap-2">
                  <p className="font-medium">{d.label}</p>
                  <span className="tabular-nums text-sm" aria-label={`${d.level} out of 5`}>
                    {"●".repeat(d.level)}
                    <span className="text-line">{"●".repeat(5 - d.level)}</span>
                  </span>
                </div>
                <p className="text-sm text-muted">{d.comment}</p>
                {d.evidence.length > 0 && (
                  <ul className="space-y-1 text-xs" lang="fr">
                    {d.evidence.map((e, i) => (
                      <li key={i} className="rounded bg-surface-2 px-2 py-1">
                        « {e} »
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
          {(a.strengths.length > 0 || a.nextSteps.length > 0) && (
            <div className="grid gap-4 sm:grid-cols-2 text-sm">
              {a.strengths.length > 0 && (
                <div>
                  <p className="mb-1 font-medium text-good">What works</p>
                  <ul className="list-disc space-y-1 pl-5">{a.strengths.map((s, i) => <li key={i}>{s}</li>)}</ul>
                </div>
              )}
              {a.nextSteps.length > 0 && (
                <div>
                  <p className="mb-1 font-medium">Next time</p>
                  <ul className="list-disc space-y-1 pl-5">{a.nextSteps.map((s, i) => <li key={i}>{s}</li>)}</ul>
                </div>
              )}
            </div>
          )}
          {a.droppedClaims.length > 0 && (
            <p className="text-xs text-muted">
              {a.droppedClaims.length} AI claim{a.droppedClaims.length > 1 ? "s were" : " was"} adjusted or discarded by validation.
            </p>
          )}
        </section>
      )}

      {result.feedback && <LanguageCorrections initial={result.feedback} exerciseId={exerciseId} />}

      <Link href="/writing" className="btn-ghost">
        Back to writing tasks
      </Link>
    </div>
  );
}

/** 0–20 scale with the estimated range shaded, so the uncertainty is visible at a glance. */
function ScoreScale({ low, high }: { low: number; high: number }) {
  const pct = (x: number) => `${(x / 20) * 100}%`;
  return (
    <div aria-hidden className="space-y-1">
      <div className="relative h-2 rounded-full bg-surface-2">
        <div className="absolute inset-y-0 rounded-full bg-accent" style={{ left: pct(low), width: pct(Math.max(0.3, high - low)) }} />
        <div className="absolute inset-y-[-3px] w-px bg-muted" style={{ left: pct(10) }} title="NCLC 7 starts at 10/20" />
      </div>
      <div className="relative h-3 text-[10px] tabular-nums text-muted">
        <span className="absolute left-0">0</span>
        <span className="absolute -translate-x-1/2" style={{ left: pct(10) }}>
          10 = NCLC 7
        </span>
        <span className="absolute right-0">20</span>
      </div>
    </div>
  );
}

/** Self-correction first (corrections withheld), then the revision or the revealed corrections. */
function LanguageCorrections({ initial, exerciseId }: { initial: AttemptFeedback; exerciseId: string }) {
  const [fb, setFb] = useState(initial);
  const [revision, setRevision] = useState<AttemptFeedback | null>(null);
  const [draft, setDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function reveal() {
    setBusy(true);
    try {
      setFb(await json<AttemptFeedback>(await fetch(`/api/attempts/${fb.attemptId}?reveal=1`)));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function sendRevision() {
    if (draft === null) return;
    setBusy(true);
    setError(null);
    try {
      const r = await json<AttemptFeedback>(
        await fetch("/api/attempts", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ exerciseId, response: draft, parentAttemptId: fb.attemptId }),
        }),
      );
      setRevision(r);
      setDraft(null);
      setFb(await json<AttemptFeedback>(await fetch(`/api/attempts/${fb.attemptId}?reveal=1`)));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card space-y-4">
      <h2 className="font-semibold">Language corrections</h2>
      <FeedbackPanel fb={fb} exerciseType="short_writing" />
      {fb.canRevise && !fb.revealed && draft === null && !revision && (
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-primary" onClick={() => setDraft(fb.response)} disabled={busy}>
            Correct it myself
          </button>
          <button type="button" className="btn-ghost" onClick={reveal} disabled={busy}>
            Show corrections
          </button>
        </div>
      )}
      {draft !== null && (
        <div className="space-y-2">
          <textarea className="input min-h-56 font-serif leading-relaxed" lang="fr" value={draft} onChange={(e) => setDraft(e.target.value)} aria-label="Revised text" />
          <div className="flex gap-2">
            <button type="button" className="btn-primary" onClick={sendRevision} disabled={busy}>
              {busy ? "Checking…" : "Check my revision"}
            </button>
            <button type="button" className="btn-ghost" onClick={() => setDraft(null)} disabled={busy}>
              Cancel
            </button>
          </div>
        </div>
      )}
      {revision && (
        <div className="space-y-2 border-t border-line pt-4">
          <p className="font-medium">Your revision</p>
          <FeedbackPanel fb={revision} exerciseType="short_writing" />
        </div>
      )}
      {error && (
        <p className="text-sm text-bad" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
