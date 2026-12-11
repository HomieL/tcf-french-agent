"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { PublicLesson } from "@/lib/services/curriculum";
import type { SessionExerciseView, SessionReviewView, SessionView } from "@/lib/services/sessions";
import { ExerciseCard, TYPE_LABEL } from "./exercise-card";
import { ArrowRightIcon, BookIcon, CardsIcon, CheckIcon, ChevronIcon, CloseIcon, PencilIcon, RepeatIcon } from "./icons";
import {
  LessonContent,
  LessonExamples,
  LessonIntro,
  LessonOverview,
  LessonTable,
  LessonTips,
  LessonVocabulary,
  RuleCard,
  learnPartTitle,
  learnParts,
  type LearnPart,
} from "./lesson-content";
import { ReportProblem } from "./report-problem";
import { ReviewCard } from "./review-card";

const BLOCK_LABEL: Record<string, string> = {
  retrieval_review: "Review",
  lesson: "Lesson",
  targeted_drill: "Practice",
  reading: "Reading",
  listening: "Listening",
  writing: "Writing",
  reflection: "Reflection",
};

type Step =
  | ({ kind: "learn"; blockIndex: number; lesson: PublicLesson } & LearnPart)
  | { kind: "item"; blockIndex: number; id: string }
  | { kind: "summary" };
type LearnStepT = Extract<Step, { kind: "learn" }>;
type Item = SessionExerciseView | SessionReviewView;

const itemDone = (it: Item) => (it.kind === "review" ? it.done : it.status === "completed");

/** The final quiz always keeps at least this many of a lesson's questions. */
const MIN_QUIZ = 4;
const checkKey = (blockIndex: number, rule: number) => `${blockIndex}:${rule}`;

/**
 * The quick checks, chosen when the session opens: the items the lesson marks as checks (a few key rules,
 * not every card). At most one per rule and (items − MIN_QUIZ) in all, so the final quiz still tests the lesson.
 */
function chooseChecks(view: SessionView): Map<string, string> {
  const checks = new Map<string, string>();
  for (const b of view.blocks) {
    if (!b.lesson) continue;
    const budget = Math.max(0, b.items.length - MIN_QUIZ);
    const tagged = b.items.filter((it): it is SessionExerciseView => it.kind === "exercise" && it.isCheck && it.ruleIndex !== null).sort((a, c) => a.ruleIndex! - c.ruleIndex!);
    for (const it of tagged) {
      const k = checkKey(b.index, it.ruleIndex!);
      if (checks.size >= budget) break;
      if (!checks.has(k)) checks.set(k, it.id);
    }
  }
  return checks;
}

/** The final quiz of a block has started once a question other than a quick check is answered. */
const quizStarted = (b: SessionView["blocks"][number], checkIds: Set<string>) => b.items.some((it) => itemDone(it) && !checkIds.has(it.id));

/**
 * Steps are fixed when the session opens, so refreshing the view after each answer never reshuffles them.
 * The lesson's cards always stay in the session (to look back at); resuming skips past them once the quiz has started.
 */
function buildSteps(view: SessionView, checkIds: Set<string>): Step[] {
  const steps: Step[] = [];
  for (const b of view.blocks) {
    // Sessions planned before planner-v4 have a reflection block: it is optional now, offered on the summary.
    if (b.type === "reflection") continue;
    if (b.lesson) {
      const lesson = b.lesson;
      steps.push(...learnParts(lesson).map((p): Step => ({ kind: "learn", blockIndex: b.index, lesson, ...p })));
    }
    // The quiz: the lesson's other questions, then any quick check that was skipped.
    const ordered = [...b.items.filter((it) => !checkIds.has(it.id)), ...b.items.filter((it) => checkIds.has(it.id))];
    for (const it of ordered) steps.push({ kind: "item", blockIndex: b.index, id: it.id });
  }
  steps.push({ kind: "summary" });
  return steps;
}

/** A rule's quick check: one question under the rule, opened and closed on demand. */
function QuickCheck({ item, onAnswered }: { item: SessionExerciseView; onAnswered: () => void }) {
  const [open, setOpen] = useState(false);
  // Mounted once opened, so closing and reopening keeps an unfinished answer.
  const [mounted, setMounted] = useState(false);
  const result = item.status !== "completed" ? null : item.lastAttempt?.isCorrect === false ? "wrong" : "right";
  return (
    <div className="space-y-3" data-testid="quick-check">
      <button
        className={`btn min-h-10 border px-3.5 text-sm ${open ? "border-accent bg-accent-soft text-accent" : "border-line bg-surface text-text hover:bg-surface-2"}`}
        onClick={() => {
          setOpen((o) => !o);
          setMounted(true);
        }}
        aria-expanded={open}
        data-testid="open-check"
      >
        {result === "right" ? <CheckIcon className="h-4 w-4 text-good" /> : result === "wrong" ? <CloseIcon className="h-4 w-4 text-bad" /> : <PencilIcon className="h-4 w-4" />}
        Check yourself
        <ChevronIcon className={`h-4 w-4 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {mounted && (
        <div className={open ? "rounded-2xl border border-line bg-surface p-5 animate-rise" : "hidden"}>
          <ExerciseCard item={item} index={0} onChanged={onAnswered} showConcept={false} inline />
        </div>
      )}
    </div>
  );
}

/** What a question is about, for the outline: its own prompt, not just its type. */
function itemTitle(it: Item): string {
  if (it.kind === "review") return it.prompt;
  return it.content.prompt;
}

function itemKind(it: Item): string {
  if (it.kind === "review") return `Past mistake${it.conceptTitle ? ` · ${it.conceptTitle}` : ""}`;
  return TYPE_LABEL[it.type] ?? it.type;
}

function useArrowKeys(onNext: () => void, onBack: (() => void) | null) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.altKey || e.metaKey || e.ctrlKey) return;
      if (e.key === "ArrowRight") onNext();
      if (e.key === "ArrowLeft" && onBack) onBack();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onNext, onBack]);
}

/** Segmented bar: one segment per lesson card, so the learner sees how much of the lesson is left. */
function LessonStepper({ steps, position }: { steps: LearnStepT[]; position: number }) {
  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between gap-4 text-sm">
        <p className="truncate font-semibold text-accent" lang="fr">
          {steps[0]?.lesson.title}
        </p>
        <p className="shrink-0 tabular-nums text-muted">
          Card {position} of {steps.length}
        </p>
      </div>
      <ol className="flex gap-1" aria-label="Lesson cards">
        {steps.map((s, i) => (
          <li
            key={i}
            className={`h-1.5 flex-1 rounded-full ${i < position ? "bg-accent" : "bg-line"}`}
            title={learnPartTitle(s.lesson, s)}
            aria-current={i === position - 1 ? "step" : undefined}
          >
            <span className="sr-only">{learnPartTitle(s.lesson, s)}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

function LearnStep({
  step,
  steps,
  position,
  onContinue,
  onBack,
  check,
  checkRules,
  onCheckAnswered,
}: {
  step: LearnStepT;
  steps: LearnStepT[];
  position: number;
  onContinue: () => void;
  onBack: (() => void) | null;
  check: SessionExerciseView | null;
  checkRules: Set<number>;
  onCheckAnswered: (id: string) => void;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => ref.current?.focus({ preventScroll: true }), [step]);
  useArrowKeys(onContinue, onBack);
  const { lesson } = step;
  const last = position === steps.length;
  return (
    <section className="space-y-8 animate-rise" data-testid="lesson-step" data-part={step.part}>
      {step.part !== "intro" && <LessonStepper steps={steps} position={position} />}
      {step.part === "intro" && (
        <div className="space-y-8">
          <LessonIntro lesson={lesson} as="h2" />
          <LessonOverview lesson={lesson} checkRules={checkRules} />
        </div>
      )}
      {step.part === "explain" && (
        <div className="space-y-4">
          <RuleCard lesson={lesson} index={step.index} size="lg" as="h2" />
          {check && <QuickCheck key={check.id} item={check} onAnswered={() => onCheckAnswered(check.id)} />}
        </div>
      )}
      {step.part === "table" && <LessonTable lesson={lesson} />}
      {step.part === "examples" && <LessonExamples lesson={lesson} />}
      {step.part === "vocab" && <LessonVocabulary lesson={lesson} />}
      {step.part === "tips" && <LessonTips lesson={lesson} />}
      <div className="flex flex-wrap items-center gap-3">
        {onBack && (
          <button className="btn-ghost btn-lg" onClick={onBack}>
            Back
          </button>
        )}
        <button ref={ref} className="btn-primary btn-lg flex-1 sm:flex-none" onClick={onContinue} data-testid="continue">
          {step.part === "intro" ? "Start the lesson" : last ? "Start the final quiz" : "Continue"} <ArrowRightIcon className="h-5 w-5" />
        </button>
        <p className="hidden text-sm text-muted sm:block">
          <span className="kbd">Enter</span> or <span className="kbd">→</span>
        </p>
      </div>
    </section>
  );
}

/** Missed items that can be tried again (closed items with a known answer). */
const retryable = (e: SessionExerciseView) =>
  e.lastAttempt?.status === "applied" && e.lastAttempt.isCorrect === false && Boolean(e.lastAttempt.expectedAnswers?.length) && e.type !== "short_writing" && e.type !== "reflection";

/** Optional, one line: a note to self that shows on Today next time. Never required to finish. */
function SessionNote({ sessionId, initial }: { sessionId: string; initial: string | null }) {
  const [note, setNote] = useState(initial ?? "");
  const [saved, setSaved] = useState(initial ?? "");
  const [busy, setBusy] = useState(false);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const res = await fetch(`/api/sessions/${sessionId}/note`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ note }) });
    if (res.ok) setSaved(note.trim());
    setBusy(false);
  }
  return (
    <form className="space-y-2" onSubmit={save} data-testid="session-note">
      <label htmlFor="session-note" className="text-sm font-semibold">
        Anything to remember for next time? <span className="font-normal text-muted">Optional</span>
      </label>
      <div className="flex gap-2">
        <input id="session-note" className="input" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. nasal vowels are still hard" />
        <button className="btn-ghost shrink-0" disabled={busy || note.trim() === saved}>
          Save
        </button>
      </div>
      {saved && note.trim() === saved && <p className="text-xs text-muted">Saved. It will show on Today next time.</p>}
    </form>
  );
}

function Summary({ view, onRetry }: { view: SessionView; onRetry: (ids: string[]) => void }) {
  const exercises = view.blocks.flatMap((b) => b.items).filter((i): i is SessionExerciseView => i.kind === "exercise");
  const graded = exercises.filter((e) => e.lastAttempt?.isCorrect !== null && e.lastAttempt?.isCorrect !== undefined && e.type !== "reflection");
  const correct = graded.filter((e) => e.lastAttempt?.isCorrect).length;
  const missed = graded.filter((e) => !e.lastAttempt?.isCorrect);
  const lesson = view.blocks.find((b) => b.lesson)?.lesson ?? null;
  const pct = graded.length ? Math.round((correct / graded.length) * 100) : null;
  return (
    <section className="space-y-8 animate-rise" data-testid="session-summary">
      <div className="space-y-3 text-center">
        <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-good-soft text-good">
          <CheckIcon className="h-9 w-9" />
        </span>
        <h2 className="text-3xl font-semibold">{view.status === "abandoned" ? "Session ended" : "Session complete"}</h2>
        <p className="text-muted" data-testid={view.status === "completed" ? "session-complete" : undefined}>
          {view.status === "abandoned" ? "This session was ended early." : "Bien joué ! Your mistakes are scheduled for review."}
        </p>
      </div>
      <dl className="grid grid-cols-2 gap-3">
        <div className="card p-4">
          <dt className="text-sm text-muted">Correct</dt>
          <dd className="text-2xl font-semibold tabular-nums">
            {correct}/{graded.length}
            {pct !== null && <span className="ml-1 text-base font-normal text-muted">({pct}%)</span>}
          </dd>
        </div>
        <div className="card p-4">
          <dt className="text-sm text-muted">{lesson ? "Lesson" : "Answered"}</dt>
          <dd lang={lesson ? "fr" : undefined} className="truncate text-lg font-semibold">
            {lesson ? lesson.title : `${view.progress.done} items`}
          </dd>
        </div>
      </dl>
      {missed.length > 0 && (
        <section className="card space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="flex items-center gap-2 font-semibold">
              <RepeatIcon className="h-5 w-5 text-accent" /> Coming back for review
            </h3>
            {missed.some(retryable) && (
              <button className="btn-secondary" onClick={() => onRetry(missed.filter(retryable).map((e) => e.id))} data-testid="retry-missed">
                Try {missed.filter(retryable).length === 1 ? "it" : `these ${missed.filter(retryable).length}`} again now
              </button>
            )}
          </div>
          <ul className="space-y-2 text-sm">
            {missed.map((e) => (
              <li key={e.id} className="rounded-xl bg-surface-2 px-3 py-2">
                <span className="text-muted">{TYPE_LABEL[e.type] ?? e.type} · </span>
                {e.content.prompt}
              </li>
            ))}
          </ul>
        </section>
      )}
      <SessionNote sessionId={view.id} initial={view.note} />
      <div className="flex flex-col items-stretch gap-3 sm:flex-row sm:justify-center">
        {lesson && lesson.vocabulary.length > 0 && (
          <Link href="/words" className="btn-primary btn-lg">
            <CardsIcon className="h-5 w-5" /> Review this lesson&apos;s {lesson.vocabulary.length} words
          </Link>
        )}
        <Link href="/" className={lesson ? "btn-ghost btn-lg" : "btn-primary btn-lg"}>
          Back to Today
        </Link>
      </div>
    </section>
  );
}

function StatusDot({ state, n }: { state: "done" | "wrong" | "current" | "todo"; n: number | null }) {
  const cls = {
    done: "bg-good-soft text-good",
    wrong: "bg-bad-soft text-bad",
    current: "bg-accent text-on-accent",
    todo: "bg-surface-2 text-muted",
  }[state];
  return (
    <span className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[0.65rem] font-bold ${cls}`}>
      {state === "done" ? <CheckIcon className="h-3 w-3" /> : state === "wrong" ? <CloseIcon className="h-3 w-3" /> : n}
    </span>
  );
}

function Outline({
  view,
  steps,
  index,
  go,
  quizItems,
  learnCheck,
}: {
  view: SessionView;
  steps: Step[];
  index: number;
  go: (i: number) => void;
  quizItems: (b: SessionView["blocks"][number]) => Item[];
  learnCheck: (s: LearnStepT) => SessionExerciseView | null;
}) {
  const current = steps[index];
  return (
    <nav aria-label="Session outline" className="space-y-6" data-testid="session-outline">
      {view.blocks.filter((b) => b.type !== "reflection").map((b) => {
        const learn = steps.map((s, i) => [s, i] as const).filter(([s]) => s.kind === "learn" && s.blockIndex === b.index) as [LearnStepT, number][];
        return (
          <section key={b.index} className="space-y-2">
            <h3 className="eyebrow">{BLOCK_LABEL[b.type] ?? b.type}</h3>
            {learn.length > 0 && (
              <div className="space-y-1">
                <p className="flex items-center gap-2 px-2 text-sm font-semibold">
                  <BookIcon className="h-4 w-4 text-accent" /> Learn
                </p>
                <ol className="ml-4 space-y-0.5 border-l border-line pl-2">
                  {learn.map(([s, at], n) => {
                    const here = at === index;
                    const check = learnCheck(s);
                    const checkState = !check ? null : check.status !== "completed" ? "open" : check.lastAttempt?.isCorrect === false ? "wrong" : "right";
                    return (
                      <li key={at}>
                        <button
                          onClick={() => go(at)}
                          aria-current={here ? "step" : undefined}
                          className={`flex w-full items-start gap-2 rounded-lg px-2 py-1.5 text-left text-sm ${here ? "bg-accent-soft font-semibold text-accent" : "text-text hover:bg-surface-2"}`}
                        >
                          <StatusDot state={at < index ? "done" : here ? "current" : "todo"} n={n + 1} />
                          <span className="line-clamp-2 flex-1">{learnPartTitle(s.lesson, s)}</span>
                          {checkState && (
                            <span
                              className={`mt-0.5 shrink-0 ${checkState === "right" ? "text-good" : checkState === "wrong" ? "text-bad" : "text-muted"}`}
                              title={checkState === "open" ? "Has a quick check" : checkState === "right" ? "Quick check: correct" : "Quick check: missed"}
                            >
                              {checkState === "right" ? <CheckIcon className="h-4 w-4" /> : checkState === "wrong" ? <CloseIcon className="h-4 w-4" /> : <PencilIcon className="h-4 w-4" />}
                              <span className="sr-only">{checkState === "open" ? "quick check" : checkState === "right" ? "quick check correct" : "quick check missed"}</span>
                            </span>
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ol>
              </div>
            )}
            <div className="space-y-1">
              {b.lesson && (
                <p className="flex items-center gap-2 px-2 text-sm font-semibold">
                  <CheckIcon className="h-4 w-4 text-accent" /> Final quiz
                </p>
              )}
              <ol className={b.lesson ? "ml-4 space-y-0.5 border-l border-line pl-2" : "space-y-0.5"}>
                {quizItems(b).map((it, n) => {
                  const at = steps.findIndex((s) => s.kind === "item" && s.id === it.id);
                  const here = current.kind === "item" && current.id === it.id;
                  const ok = itemDone(it);
                  const wrong = it.kind === "exercise" && it.lastAttempt?.isCorrect === false;
                  return (
                    <li key={it.id}>
                      <button
                        onClick={() => go(at)}
                        aria-current={here ? "step" : undefined}
                        className={`flex w-full items-start gap-2 rounded-lg px-2 py-1.5 text-left text-sm ${here ? "bg-accent-soft text-accent" : "hover:bg-surface-2"}`}
                      >
                        <StatusDot state={ok ? (wrong ? "wrong" : "done") : here ? "current" : "todo"} n={n + 1} />
                        <span className="min-w-0">
                          <span className={`line-clamp-1 ${here ? "font-semibold" : ""}`}>{itemTitle(it)}</span>
                          <span className="block text-xs text-muted">{itemKind(it)}</span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ol>
            </div>
          </section>
        );
      })}
    </nav>
  );
}

export function SessionRunner({ initial }: { initial: SessionView }) {
  const [view, setView] = useState(initial);
  const checks = useMemo(() => chooseChecks(initial), [initial]);
  const checkIds = useMemo(() => new Set(checks.values()), [checks]);
  const steps = useMemo(() => buildSteps(initial, checkIds), [initial, checkIds]);
  const firstOpen = useMemo(() => {
    const items = new Map(initial.blocks.flatMap((b) => b.items).map((it) => [it.id, it]));
    const started = new Set(initial.blocks.filter((b) => quizStarted(b, checkIds)).map((b) => b.index));
    // Still reading the lesson: resume on the card of the last quick check answered.
    let resume = -1;
    steps.forEach((s, i) => {
      if (s.kind !== "learn" || s.part !== "explain" || started.has(s.blockIndex)) return;
      const id = checks.get(checkKey(s.blockIndex, s.index));
      if (id && itemDone(items.get(id)!)) resume = i;
    });
    if (resume >= 0) return resume;
    // Otherwise the first card of a lesson not yet in its quiz, or the first open question.
    const i = steps.findIndex((s) => (s.kind === "learn" && !started.has(s.blockIndex)) || (s.kind === "item" && !itemDone(items.get(s.id)!)));
    return i < 0 ? steps.length - 1 : i;
  }, [initial, steps, checks, checkIds]);
  // Quick checks opened on a rule card. Once answered there, they leave the final quiz.
  // When the session reopens mid-lesson, checks already answered count as answered on their cards; once the
  // quiz has started they stay in the quiz, where they may have been answered.
  const [touched, setTouched] = useState<Set<string>>(
    () =>
      new Set(
        initial.blocks
          .filter((b) => !quizStarted(b, checkIds))
          .flatMap((b) => b.items)
          .filter((it) => checkIds.has(it.id) && itemDone(it))
          .map((it) => it.id),
      ),
  );
  const [index, setIndex] = useState(initial.status === "abandoned" ? steps.length - 1 : firstOpen);
  const [notesOpen, setNotesOpen] = useState(false);
  const [sideTab, setSideTab] = useState<"outline" | "notes">("outline");
  const [ending, setEnding] = useState(false);
  const [reviewed, setReviewed] = useState<Set<string>>(new Set());
  // "Try these again now" from the summary: the missed questions, one after another, in Try again mode.
  const [retryQueue, setRetryQueue] = useState<string[] | null>(null);

  const refresh = useCallback(async () => {
    const res = await fetch(`/api/sessions/${view.id}`);
    if (res.ok) setView(await res.json());
  }, [view.id]);

  const items = new Map(view.blocks.flatMap((b) => b.items).map((it) => [it.id, it]));
  const step = steps[Math.min(index, steps.length - 1)];
  const lesson = view.blocks.find((b) => b.lesson)?.lesson ?? null;
  const learnSteps = step.kind === "learn" ? (steps.filter((s) => s.kind === "learn" && s.blockIndex === step.blockIndex) as LearnStepT[]) : [];
  const block = step.kind === "summary" ? null : view.blocks[step.blockIndex];
  // The bar counts lesson cards read and questions answered, so reading moves it too.
  const cardsRead = steps.slice(0, index).filter((s) => s.kind === "learn").length;
  const cardsTotal = steps.filter((s) => s.kind === "learn").length;
  const pct = cardsTotal + view.progress.total ? Math.round(((cardsRead + view.progress.done) / (cardsTotal + view.progress.total)) * 100) : 0;

  const hasLearn = (blockIndex: number) => steps.some((s) => s.kind === "learn" && s.blockIndex === blockIndex);
  const answeredOnCard = (id: string) => touched.has(id) && Boolean(items.get(id) && itemDone(items.get(id)!));
  /** The final quiz of a block: every question not already answered on a rule card. */
  const quizItems = (b: SessionView["blocks"][number]) => (hasLearn(b.index) ? b.items.filter((it) => !answeredOnCard(it.id)) : b.items);

  const go = useCallback((i: number) => {
    setIndex(Math.max(0, Math.min(i, steps.length - 1)));
    window.scrollTo({ top: 0 });
  }, [steps.length]);
  const next = () => {
    if (retryQueue) {
      // The retry round: the next missed question, then back to the summary.
      const cur = step.kind === "item" ? retryQueue.indexOf(step.id) : -1;
      const nextId = retryQueue[cur + 1];
      if (nextId) return go(steps.findIndex((s) => s.kind === "item" && s.id === nextId));
      setRetryQueue(null);
      return go(steps.length - 1);
    }
    let i = index + 1;
    // A quick check answered on its rule card is not asked again in the quiz.
    for (let s = steps[i]; s?.kind === "item" && answeredOnCard(s.id); s = steps[i]) i++;
    go(i);
  };
  const back = step.kind === "learn" && index > 0 && steps[index - 1].kind === "learn" ? () => go(index - 1) : null;

  async function finish() {
    setEnding(true);
    const res = await fetch(`/api/sessions/${view.id}/finish`, { method: "POST" });
    if (res.ok) setView(await res.json());
    setEnding(false);
    setIndex(steps.length - 1);
  }

  function startRetryRound(ids: string[]) {
    setRetryQueue(ids);
    go(steps.findIndex((s) => s.kind === "item" && s.id === ids[0]));
  }

  let header: string | null = null;
  if (block && step.kind === "item" && retryQueue?.includes(step.id)) {
    header = `Try again · Question ${retryQueue.indexOf(step.id) + 1} of ${retryQueue.length}`;
  } else if (block && step.kind === "item") {
    const quiz = quizItems(block);
    const n = quiz.findIndex((it) => it.id === step.id) + 1;
    header = `${block.type === "lesson" ? "Final quiz" : (BLOCK_LABEL[block.type] ?? block.type)} · Question ${n} of ${quiz.length}`;
  }
  const learnCheck = (s: LearnStepT): SessionExerciseView | null => {
    if (s.part !== "explain") return null;
    const id = checks.get(checkKey(s.blockIndex, s.index));
    const it = id ? items.get(id) : undefined;
    return it?.kind === "exercise" ? it : null;
  };
  const checkRules = (blockIndex: number) =>
    new Set([...checks.keys()].filter((k) => k.startsWith(`${blockIndex}:`)).map((k) => Number(k.split(":")[1])));

  return (
    <div className="min-h-dvh">
      <div className="sticky top-0 z-20 border-b border-line bg-surface/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-[76rem] items-center gap-4 px-4 lg:px-8">
          <Link href="/" className="-ml-2 flex h-10 w-10 items-center justify-center rounded-lg text-muted hover:bg-surface-2 hover:text-text" aria-label="Save and exit">
            <CloseIcon className="h-6 w-6" />
          </Link>
          <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Session progress">
            <div className="h-full rounded-full bg-good transition-[width] duration-500" style={{ width: `${pct}%` }} />
          </div>
          <span className="text-sm font-semibold tabular-nums text-muted" data-testid="progress">
            {view.progress.done}/{view.progress.total} done
          </span>
          {lesson && step.kind !== "learn" && (
            <button className="btn-ghost min-h-9 px-2.5 text-sm lg:hidden" onClick={() => setNotesOpen(true)} data-testid="open-notes">
              <BookIcon className="h-4 w-4" /> <span className="hidden sm:inline">Lesson</span>
            </button>
          )}
        </div>
      </div>

      <div className="mx-auto max-w-[76rem] px-4 lg:grid lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-12 lg:px-8 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="mx-auto w-full max-w-[42rem] py-8 sm:py-12">
          <h1 className="sr-only">{view.plannedMinutes}-minute session</h1>
          {block && step.kind === "item" && (
            <p className="eyebrow mb-5" data-testid="block" data-block={block.type}>
              {header}
            </p>
          )}

          {step.kind === "learn" && (
            <LearnStep
              key={index}
              step={step}
              steps={learnSteps}
              position={learnSteps.indexOf(step) + 1}
              onContinue={next}
              onBack={back}
              check={learnCheck(step)}
              checkRules={checkRules(step.blockIndex)}
              onCheckAnswered={(id) => {
                setTouched((t) => new Set(t).add(id));
                void refresh();
              }}
            />
          )}

          {step.kind === "item" &&
            (() => {
              const it = items.get(step.id)!;
              if (it.kind === "review") {
                const finished = it.done || reviewed.has(it.id);
                return (
                  <div className="space-y-4">
                    <ReviewCard
                      key={it.id}
                      id={it.id}
                      exerciseType={it.exerciseType}
                      instructions={it.instructions}
                      prompt={it.prompt}
                      conceptTitle={it.conceptTitle}
                      sessionId={view.id}
                      done={it.done}
                      onDone={() => {
                        setReviewed((s) => new Set(s).add(it.id));
                        void refresh();
                      }}
                    />
                    {finished && (
                      <button className="btn-primary btn-lg w-full sm:w-auto" onClick={next} data-testid="continue" autoFocus>
                        Continue <ArrowRightIcon className="h-5 w-5" />
                      </button>
                    )}
                  </div>
                );
              }
              const inRetry = retryQueue?.includes(it.id) ?? false;
              return (
                <ExerciseCard
                  key={`${it.id}${inRetry ? ":retry" : ""}`}
                  item={it}
                  index={0}
                  onChanged={() => void refresh()}
                  onContinue={next}
                  showConcept={block?.type !== "lesson"}
                  startInRetry={inRetry}
                />
              );
            })()}

          {step.kind === "summary" && (view.status === "completed" || view.status === "abandoned" || view.progress.done === view.progress.total) && <Summary view={view} onRetry={startRetryRound} />}
          {step.kind === "summary" && view.status !== "completed" && view.status !== "abandoned" && view.progress.done < view.progress.total && (
            <section className="space-y-4 text-center">
              <p>Some items are still open.</p>
              <button className="btn-primary" onClick={() => setIndex(firstOpen)}>
                Go back to them
              </button>
            </section>
          )}

          <div className="mt-16 flex flex-wrap items-start justify-between gap-3 border-t border-line pt-4 text-sm text-muted">
            <ReportProblem />
            {step.kind !== "summary" && view.status !== "completed" && (
              <button className="text-xs underline-offset-2 hover:text-text hover:underline" onClick={() => void finish()} disabled={ending}>
                End session early
              </button>
            )}
          </div>
        </div>

        {/* Desktop side panel: where you are in the session, and the lesson one click away. */}
        <aside className="hidden py-8 sm:py-12 lg:block" aria-label="Session panel">
          <div className="card sticky top-24 max-h-[calc(100dvh-8rem)] space-y-5 overflow-y-auto p-4">
            {lesson && (
              <div className="flex rounded-xl bg-surface-2 p-1 text-sm font-semibold" role="tablist">
                {(["outline", "notes"] as const).map((t) => (
                  <button
                    key={t}
                    role="tab"
                    aria-selected={sideTab === t}
                    onClick={() => setSideTab(t)}
                    className={`flex-1 rounded-lg px-3 py-1.5 ${sideTab === t ? "bg-surface text-accent shadow-sm" : "text-muted hover:text-text"}`}
                    data-testid={t === "notes" ? "side-notes-tab" : "side-outline-tab"}
                  >
                    {t === "outline" ? "Outline" : "Lesson notes"}
                  </button>
                ))}
              </div>
            )}
            {sideTab === "notes" && lesson ? (
              <div data-testid="lesson-notes">
                <LessonContent lesson={lesson} compact />
              </div>
            ) : (
              <Outline
                view={view}
                steps={steps}
                index={index}
                go={(i) => {
                  setRetryQueue(null);
                  go(i);
                }}
                quizItems={quizItems}
                learnCheck={learnCheck}
              />
            )}
          </div>
        </aside>
      </div>

      {notesOpen && lesson && (
        <div className="fixed inset-0 z-40 flex justify-end bg-text/30" onClick={() => setNotesOpen(false)} role="presentation">
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Lesson notes"
            className="h-full w-full max-w-xl overflow-y-auto bg-surface p-6 shadow-xl animate-rise"
            onClick={(e) => e.stopPropagation()}
            data-testid="lesson-notes"
          >
            <div className="mb-4 flex justify-end">
              <button className="btn-ghost min-h-9" onClick={() => setNotesOpen(false)} autoFocus>
                <CloseIcon className="h-4 w-4" /> Close
              </button>
            </div>
            <LessonContent lesson={lesson} compact />
          </div>
        </div>
      )}
    </div>
  );
}
