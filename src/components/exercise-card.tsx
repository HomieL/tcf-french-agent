"use client";

import { useEffect, useRef, useState } from "react";

import { countWords } from "@/lib/domain/text";
import { matchAcceptedAnswer } from "@/lib/domain/validation";
import { speakFrench, useFrenchVoice } from "@/lib/speech";
import type { AttemptFeedback } from "@/lib/services/feedback";
import type { SessionExerciseView } from "@/lib/services/sessions";
import { FeedbackPanel } from "./feedback-panel";
import { ArrowRightIcon, CheckIcon, CloseIcon, RepeatIcon, SpeakerIcon } from "./icons";

export const TYPE_LABEL: Record<string, string> = {
  fill_blank: "Fill in the blank",
  translation: "Translate into French",
  sentence_correction: "Correct the sentence",
  reading_mcq: "Reading",
  multiple_choice: "Choose the answer",
  listen_choice: "Listening",
  dictation: "Dictation",
  short_writing: "Writing",
  reflection: "Reflection",
};

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? `Request failed (${res.status})`);
  return data as T;
}

/** Play controls for listening items. Plays once on arrival; the text appears after answering, or right away without a French voice. */
function ListenPanel({ text, reveal }: { text: string; reveal: boolean }) {
  const voice = useFrenchVoice();
  const played = useRef(false);
  useEffect(() => {
    if (voice && !played.current && !reveal) {
      played.current = true;
      const t = setTimeout(() => speakFrench(text, 0.9), 250);
      return () => clearTimeout(t);
    }
  }, [voice, reveal, text]);

  if (voice === false) {
    return (
      <div className="space-y-1 rounded-xl bg-warn-soft p-3 text-sm text-warn" data-testid="no-voice">
        <p>Your browser has no French voice, so this listening item is shown as text:</p>
        <p lang="fr" className="text-lg font-semibold text-text">
          {text}
        </p>
      </div>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-3" data-testid="listen-panel">
      <button
        type="button"
        className="flex h-16 w-16 items-center justify-center rounded-full bg-accent text-on-accent shadow-sm transition-transform hover:scale-105"
        onClick={() => speakFrench(text, 0.9)}
        aria-label="Play"
        data-testid="play"
      >
        <SpeakerIcon className="h-7 w-7" />
      </button>
      <button type="button" className="btn-ghost" onClick={() => speakFrench(text, 0.65)}>
        Slower
      </button>
      {reveal && (
        <p lang="fr" className="text-lg font-semibold" data-testid="heard-text">
          {text}
        </p>
      )}
    </div>
  );
}

/**
 * One exercise. In a session (onContinue set) it fills the focus view: big prompt, answer tiles with number keys,
 * Enter to check, then a coloured feedback area with a Continue button that takes the focus.
 */
export function ExerciseCard({
  item,
  index,
  onChanged,
  onContinue,
  showConcept = true,
  inline = false,
  startInRetry = false,
}: {
  item: SessionExerciseView;
  index: number;
  onChanged: () => void;
  onContinue?: () => void;
  /** Off inside a lesson's practice, where the concept is the lesson itself. */
  showConcept?: boolean;
  /** Inside a rule card (quick check): no numbering, a smaller prompt. */
  inline?: boolean;
  /** Open straight in "Try again" mode (the session's "retry what you missed" round). */
  startInRetry?: boolean;
}) {
  const c = item.content;
  const initial = item.lastAttempt?.canRevise ? item.lastAttempt.response : c.type === "sentence_correction" ? c.prompt : "";
  const [response, setResponse] = useState(initial);
  const [feedback, setFeedback] = useState<AttemptFeedback | null>(item.lastAttempt);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showHint, setShowHint] = useState(false);
  const startedAt = useRef<number>(0);
  const continueRef = useRef<HTMLButtonElement | null>(null);
  const inputRef = useRef<HTMLInputElement & HTMLTextAreaElement>(null);

  const done = item.status === "completed" || feedback?.status === "applied" || feedback?.status === "recorded";
  const awaitingRevision = Boolean(feedback?.canRevise);
  const locked = done && !awaitingRevision;
  const isChoice = c.type === "reading_mcq" || c.type === "multiple_choice" || c.type === "listen_choice";
  const options: string[] = "options" in c && c.options ? c.options : [];
  // Below B1 the learner cannot read the French instruction; the English type label says what to do.
  const beginner = item.cefrLevel === "A1" || item.cefrLevel === "A2";
  const prefill = c.type === "sentence_correction" ? c.prompt : "";

  // "Try again" on a missed item: graded here against the answers revealed after the first attempt, and not
  // recorded. The first answer is the evidence, and it already comes back in the learner's reviews.
  const missed = (fb: AttemptFeedback | null) =>
    Boolean(fb && fb.status === "applied" && fb.isCorrect === false && fb.expectedAnswers?.length && c.type !== "short_writing" && c.type !== "reflection");
  const [retry, setRetry] = useState<{ response: string; result: "right" | "almost" | "wrong" | null } | null>(
    startInRetry && missed(item.lastAttempt) ? { response: prefill, result: null } : null,
  );
  const retrying = retry !== null;
  const formOpen = retrying ? retry.result === null : !(item.status === "completed" || feedback?.status === "applied" || feedback?.status === "recorded") || Boolean(feedback?.canRevise);
  const value = retrying ? retry.response : response;
  function setValue(v: string) {
    if (retrying) setRetry((r) => (r ? { ...r, response: v } : r));
    else setResponse(v);
  }
  const startRetry = () => setRetry({ response: prefill, result: null });

  function checkRetry() {
    if (!retry || !feedback?.expectedAnswers) return;
    const expected = feedback.expectedAnswers;
    let result: "right" | "almost" | "wrong";
    if (isChoice) result = options[Number(retry.response)] === expected[0] ? "right" : "wrong";
    else {
      const m = matchAcceptedAnswer({ type: c.type, instructions: c.instructions, prompt: c.prompt, acceptedAnswers: expected } as Parameters<typeof matchAcceptedAnswer>[0], retry.response);
      result = m === "exact" ? "right" : m === "accent_only" ? "almost" : "wrong";
    }
    setRetry({ ...retry, result });
  }

  function touch() {
    if (!startedAt.current) startedAt.current = Date.now();
  }

  useEffect(() => {
    if (!formOpen) continueRef.current?.focus();
    else if (!isChoice) inputRef.current?.focus({ preventScroll: true });
  }, [formOpen, isChoice]);

  // Number keys pick an option.
  useEffect(() => {
    if (!isChoice || !formOpen || !onContinue) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const n = Number(e.key);
      if (Number.isInteger(n) && n >= 1 && n <= options.length) {
        touch();
        if (retrying) setRetry((r) => (r ? { ...r, response: String(n - 1) } : r));
        else setResponse(String(n - 1));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isChoice, formOpen, onContinue, options.length, retrying]);

  async function submit(opts: { parentAttemptId?: string } = {}) {
    setBusy(true);
    setError(null);
    try {
      const fb = await postJson<AttemptFeedback>("/api/attempts", {
        exerciseId: item.id,
        response,
        latencyMs: startedAt.current ? Date.now() - startedAt.current : null,
        hintsUsed: showHint ? 1 : 0,
        parentAttemptId: opts.parentAttemptId,
      });
      setFeedback(fb);
      onChanged();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function reveal() {
    if (!feedback) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/attempts/${feedback.attemptId}?reveal=1`);
      setFeedback(await res.json());
    } finally {
      setBusy(false);
    }
  }

  const words = countWords(response);
  const graded = feedback && (feedback.status === "applied" || feedback.status === "recorded");
  const tone = !graded ? "" : feedback.status === "recorded" || c.type === "short_writing" ? "border-accent/30 bg-accent-soft/50" : feedback.isCorrect ? "border-good/30 bg-good-soft" : "border-bad/30 bg-bad-soft";

  return (
    <article className="space-y-6" data-testid="exercise" data-id={item.id} data-type={c.type} data-status={locked ? "done" : "open"} data-retry={retrying ? "on" : undefined}>
      <div className="space-y-4">
        <div className={`flex flex-wrap items-center gap-x-2 gap-y-1 text-sm ${inline ? "hidden" : ""}`}>
          <span className="font-semibold text-accent">
            {onContinue || inline ? "" : `${index + 1}. `}
            {TYPE_LABEL[c.type] ?? c.type}
          </span>
          {!beginner && (
            <span lang="fr" className="text-muted">
              · {c.instructions}
            </span>
          )}
          {retrying && <span className="chip bg-accent-soft text-accent">Try again</span>}
          {showConcept && item.conceptTitle && <span className="chip">{item.conceptTitle}</span>}
          {item.sourceType === "generated" && (
            <span className="chip" title="Generated by the AI for this session">
              AI-generated
            </span>
          )}
        </div>
        {c.type === "reading_mcq" && <p className="whitespace-pre-wrap rounded-xl bg-surface-2 p-4 leading-relaxed">{c.passage}</p>}
        {(c.type === "listen_choice" || c.type === "dictation") && <ListenPanel text={c.audioText} reveal={locked && !formOpen} />}
        <p className={`font-semibold leading-snug text-balance ${inline ? "text-xl" : "text-2xl sm:text-[1.75rem]"}`} data-testid="prompt">
          {c.prompt}
        </p>
        {"promptEn" in c && c.promptEn && (
          <p className="text-muted" data-testid="prompt-en">
            <span className="font-semibold">In English: </span>
            {c.promptEn}
          </p>
        )}
        {c.type === "short_writing" && (
          <div className="text-sm text-muted">
            <p>
              {c.minWords}–{c.maxWords} words. Include:
            </p>
            <ul className="ml-5 list-disc">
              {c.requiredElements.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {formOpen && (
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (busy || !value.trim()) return;
            if (retrying) checkRetry();
            else void submit(awaitingRevision && feedback ? { parentAttemptId: feedback.attemptId } : {});
          }}
        >
          {isChoice ? (
            <fieldset className="space-y-2.5">
              <legend className="sr-only">Options</legend>
              {options.map((o, i) => (
                <label key={i} className={`tile ${value === String(i) ? "border-accent bg-accent-soft ring-2 ring-accent/40" : ""}`}>
                  <input
                    type="radio"
                    className="sr-only"
                    name={`mcq-${item.id}`}
                    value={i}
                    checked={value === String(i)}
                    onChange={() => {
                      touch();
                      setValue(String(i));
                    }}
                  />
                  {onContinue && <span className={`kbd ${value === String(i) ? "border-accent bg-accent text-on-accent" : ""}`}>{i + 1}</span>}
                  <span className="text-[1.05rem]">{o}</span>
                </label>
              ))}
            </fieldset>
          ) : c.type === "fill_blank" || c.type === "dictation" ? (
            <input
              ref={inputRef}
              className="input min-h-13 text-lg"
              aria-label="Your answer"
              value={value}
              onChange={(e) => {
                touch();
                setValue(e.target.value);
              }}
              placeholder={c.type === "dictation" ? "Type what you hear" : "Missing word(s)"}
              autoComplete="off"
              autoCapitalize="off"
              spellCheck={false}
              lang="fr"
            />
          ) : (
            <textarea
              ref={inputRef}
              className="input text-lg"
              aria-label="Your answer"
              rows={c.type === "short_writing" ? 8 : c.type === "reflection" ? 3 : 2}
              value={value}
              onChange={(e) => {
                touch();
                setValue(e.target.value);
              }}
              onKeyDown={(e) => {
                // Enter checks one-line answers; Shift+Enter (and long texts) keep newlines.
                if (e.key === "Enter" && !e.shiftKey && c.type !== "short_writing" && c.type !== "reflection") {
                  e.preventDefault();
                  e.currentTarget.form?.requestSubmit();
                }
              }}
              spellCheck={false}
              lang="fr"
              placeholder={c.type === "translation" ? "Your French translation" : awaitingRevision ? "Revise your text" : c.type === "short_writing" ? "Write in French" : "Your answer"}
            />
          )}

          <div className="flex flex-wrap items-center gap-2">
            <button className="btn-primary btn-lg w-full sm:w-auto" disabled={busy || value.trim() === ""} type="submit">
              {busy ? "Checking…" : awaitingRevision && !retrying ? "Submit revision" : "Check"}
            </button>
            {awaitingRevision && !retrying && (
              <button type="button" className="btn-ghost" onClick={() => void reveal()} disabled={busy}>
                Show corrections
              </button>
            )}
            {c.hint && !awaitingRevision && (
              <button type="button" className="btn-ghost" onClick={() => setShowHint(true)} disabled={showHint}>
                Hint
              </button>
            )}
            {(c.type === "short_writing" || c.type === "reflection") && (
              <span className="ml-auto text-sm tabular-nums text-muted" data-testid="word-count">
                {words} word{words === 1 ? "" : "s"}
              </span>
            )}
          </div>
          {showHint && c.hint && <p className="text-muted">Hint: {c.hint}</p>}
        </form>
      )}

      {locked && isChoice && !formOpen && (
        <ul className="space-y-2.5" aria-label="Options" data-testid="answered-options">
          {options.map((o, i) => {
            const right = feedback?.expectedAnswers?.[0] === o;
            const chosen = (retrying ? retry.response : (feedback?.response ?? response)) === String(i);
            const cls = right ? "border-good bg-good-soft" : chosen ? "border-bad bg-bad-soft" : "border-line opacity-60";
            return (
              <li key={i} className={`flex min-h-12 items-center gap-3 rounded-xl border-2 px-4 py-3 ${cls}`}>
                <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${right ? "bg-good text-on-accent" : chosen ? "bg-bad text-on-accent" : "bg-surface-2 text-muted"}`}>
                  {right ? <CheckIcon className="h-4 w-4" /> : chosen ? <CloseIcon className="h-4 w-4" /> : <span className="text-xs font-semibold">{i + 1}</span>}
                </span>
                <span className="text-[1.05rem]">{o}</span>
                {chosen && <span className="ml-auto text-xs font-semibold text-muted">Your answer</span>}
              </li>
            );
          })}
        </ul>
      )}

      {error && (
        <p className="text-bad" role="alert">
          {error}
        </p>
      )}
      {feedback && !retrying && (
        <div className={`space-y-4 rounded-2xl border p-4 sm:p-5 ${tone || "border-line"} animate-rise`}>
          <FeedbackPanel fb={feedback} exerciseType={c.type} compact={inline} />
          {locked && (onContinue || missed(feedback)) && (
            <div className="flex flex-wrap items-center gap-2">
              {onContinue && (
                <button ref={continueRef} className="btn-primary btn-lg w-full sm:w-auto" onClick={onContinue} data-testid="continue">
                  Continue <ArrowRightIcon className="h-5 w-5" />
                </button>
              )}
              {missed(feedback) && (
                <button className="btn-ghost btn-lg w-full sm:w-auto" onClick={startRetry} data-testid="try-again">
                  <RepeatIcon className="h-5 w-5" /> Try again
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {retrying && retry.result && feedback && (
        <div
          className={`space-y-3 rounded-2xl border p-4 sm:p-5 animate-rise ${retry.result === "right" ? "border-good/30 bg-good-soft" : retry.result === "almost" ? "border-warn/30 bg-warn-soft" : "border-bad/30 bg-bad-soft"}`}
          role="status"
          data-testid="retry-result"
        >
          <p className={`text-xl font-semibold ${retry.result === "right" ? "text-good" : retry.result === "almost" ? "text-warn" : "text-bad"}`}>
            {retry.result === "right" ? "Right this time" : retry.result === "almost" ? "Almost: only the accents differ" : "Not yet"}
          </p>
          {retry.result !== "right" && !isChoice && feedback.expectedAnswers && (
            <p className="text-lg">
              <span className="text-muted">Expected: </span>
              <span lang="fr" className="font-semibold">
                {feedback.expectedAnswers.join(" / ")}
              </span>
            </p>
          )}
          {feedback.explanation && (
            <p className="rounded-xl bg-surface p-3">
              <span className="font-semibold">Why: </span>
              {feedback.explanation}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-2">
            {onContinue && (
              <button ref={continueRef} className="btn-primary btn-lg w-full sm:w-auto" onClick={onContinue} data-testid="continue">
                Continue <ArrowRightIcon className="h-5 w-5" />
              </button>
            )}
            {retry.result !== "right" && (
              <button className="btn-ghost btn-lg w-full sm:w-auto" onClick={startRetry} data-testid="try-again">
                <RepeatIcon className="h-5 w-5" /> Try again
              </button>
            )}
          </div>
        </div>
      )}
    </article>
  );
}
