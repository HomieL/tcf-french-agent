"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { PublicLesson } from "@/lib/services/curriculum";
import type { SessionExerciseView, SessionReviewView, SessionView } from "@/lib/services/sessions";
import { ExerciseCard } from "./exercise-card";
import { ArrowRightIcon, BookIcon, CardsIcon, CheckIcon, CloseIcon } from "./icons";
import { LessonContent, LessonExamples, LessonIntro, LessonTable, LessonTips, LessonVocabulary } from "./lesson-content";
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

const OUTLINE_LABEL: Record<string, string> = {
  fill_blank: "Fill in the blank",
  translation: "Translate",
  sentence_correction: "Correct the sentence",
  reading_mcq: "Reading",
  multiple_choice: "Choose the answer",
  listen_choice: "Listening",
  dictation: "Dictation",
  short_writing: "Writing",
  reflection: "Reflection",
};

type LearnPart = { part: "intro" } | { part: "explain"; index: number } | { part: "table" } | { part: "examples" } | { part: "vocab" } | { part: "tips" };
type Step =
  | ({ kind: "learn"; blockIndex: number; lesson: PublicLesson } & LearnPart)
  | { kind: "item"; blockIndex: number; id: string }
  | { kind: "summary" };

function lessonSteps(blockIndex: number, lesson: PublicLesson): Step[] {
  const out: Step[] = [{ kind: "learn", blockIndex, lesson, part: "intro" }];
  lesson.explanation.forEach((_, index) => out.push({ kind: "learn", blockIndex, lesson, part: "explain", index }));
  if (lesson.table) out.push({ kind: "learn", blockIndex, lesson, part: "table" });
  out.push({ kind: "learn", blockIndex, lesson, part: "examples" });
  if (lesson.vocabulary.length) out.push({ kind: "learn", blockIndex, lesson, part: "vocab" });
  if (lesson.tips.length) out.push({ kind: "learn", blockIndex, lesson, part: "tips" });
  return out;
}

const itemDone = (it: SessionExerciseView | SessionReviewView) => (it.kind === "review" ? it.done : it.status === "completed");

/** Steps are fixed when the session opens, so refreshing the view after each answer never reshuffles them. */
function buildSteps(view: SessionView): Step[] {
  const steps: Step[] = [];
  for (const b of view.blocks) {
    // Teach the lesson only before its practice has started; afterwards it stays available as notes.
    if (b.lesson && !b.items.some(itemDone)) steps.push(...lessonSteps(b.index, b.lesson));
    for (const it of b.items) steps.push({ kind: "item", blockIndex: b.index, id: it.id });
  }
  steps.push({ kind: "summary" });
  return steps;
}

function LearnStep({ step, onContinue, total, position }: { step: Extract<Step, { kind: "learn" }>; onContinue: () => void; total: number; position: number }) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => ref.current?.focus({ preventScroll: true }), [step]);
  const { lesson } = step;
  return (
    <section className="space-y-8 animate-rise" data-testid="lesson-step" data-part={step.part}>
      {step.part !== "intro" && (
        <p className="text-sm font-semibold text-accent">
          {lesson.title} · {position}/{total}
        </p>
      )}
      {step.part === "intro" && (
        <div className="space-y-4">
          <LessonIntro lesson={lesson} />
          <p className="text-muted">
            A short lesson in {total} cards, then {lesson.practiceCount} questions. Each answer is explained.
          </p>
        </div>
      )}
      {step.part === "explain" && <p className="text-xl leading-relaxed sm:text-2xl sm:leading-relaxed">{lesson.explanation[step.index]}</p>}
      {step.part === "table" && <LessonTable lesson={lesson} />}
      {step.part === "examples" && <LessonExamples lesson={lesson} />}
      {step.part === "vocab" && <LessonVocabulary lesson={lesson} />}
      {step.part === "tips" && <LessonTips lesson={lesson} />}
      <button ref={ref} className="btn-primary btn-lg w-full sm:w-auto" onClick={onContinue} data-testid="continue">
        {step.part === "tips" || position === total ? "Start practice" : "Continue"} <ArrowRightIcon className="h-5 w-5" />
      </button>
    </section>
  );
}

function Summary({ view }: { view: SessionView }) {
  const exercises = view.blocks.flatMap((b) => b.items).filter((i): i is SessionExerciseView => i.kind === "exercise");
  const graded = exercises.filter((e) => e.lastAttempt?.isCorrect !== null && e.lastAttempt?.isCorrect !== undefined && e.type !== "reflection");
  const correct = graded.filter((e) => e.lastAttempt?.isCorrect).length;
  const lesson = view.blocks.find((b) => b.lesson)?.lesson ?? null;
  const pct = graded.length ? Math.round((correct / graded.length) * 100) : null;
  return (
    <section className="space-y-6 text-center animate-rise" data-testid="session-summary">
      <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-good-soft text-good">
        <CheckIcon className="h-9 w-9" />
      </span>
      <div className="space-y-1">
        <h1 className="text-3xl font-semibold">{view.status === "abandoned" ? "Session ended" : "Session complete"}</h1>
        <p className="text-muted" data-testid={view.status === "completed" ? "session-complete" : undefined}>
          {view.status === "abandoned" ? "This session was ended early." : "Bien joué ! Your mistakes are scheduled for review."}
        </p>
      </div>
      <dl className="mx-auto grid max-w-md grid-cols-2 gap-3 text-left">
        <div className="card p-4">
          <dt className="text-sm text-muted">Correct</dt>
          <dd className="text-2xl font-semibold tabular-nums">
            {correct}/{graded.length}
            {pct !== null && <span className="ml-1 text-base font-normal text-muted">({pct}%)</span>}
          </dd>
        </div>
        <div className="card p-4">
          <dt className="text-sm text-muted">{lesson ? "Lesson" : "Answered"}</dt>
          <dd className="truncate text-lg font-semibold">{lesson ? lesson.title : `${view.progress.done} items`}</dd>
        </div>
      </dl>
      <div className="flex flex-col items-center gap-3 sm:flex-row sm:justify-center">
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

export function SessionRunner({ initial }: { initial: SessionView }) {
  const [view, setView] = useState(initial);
  const steps = useMemo(() => buildSteps(initial), [initial]);
  const firstOpen = useMemo(() => {
    const items = new Map(initial.blocks.flatMap((b) => b.items).map((it) => [it.id, it]));
    const i = steps.findIndex((s) => s.kind === "learn" || (s.kind === "item" && !itemDone(items.get(s.id)!)));
    return i < 0 ? steps.length - 1 : i;
  }, [initial, steps]);
  const [index, setIndex] = useState(initial.status === "abandoned" ? steps.length - 1 : firstOpen);
  const [notesOpen, setNotesOpen] = useState(false);
  const [sideTab, setSideTab] = useState<"outline" | "notes">("outline");
  const [ending, setEnding] = useState(false);
  const [reviewed, setReviewed] = useState<Set<string>>(new Set());

  const refresh = useCallback(async () => {
    const res = await fetch(`/api/sessions/${view.id}`);
    if (res.ok) setView(await res.json());
  }, [view.id]);

  const items = new Map(view.blocks.flatMap((b) => b.items).map((it) => [it.id, it]));
  const step = steps[Math.min(index, steps.length - 1)];
  const lesson = view.blocks.find((b) => b.lesson)?.lesson ?? null;
  const pct = view.progress.total ? Math.round((view.progress.done / view.progress.total) * 100) : 0;
  const learnSteps = step.kind === "learn" ? steps.filter((s) => s.kind === "learn" && s.blockIndex === step.blockIndex) : [];
  const block = step.kind === "summary" ? null : view.blocks[step.blockIndex];
  const next = () => {
    setIndex((i) => Math.min(i + 1, steps.length - 1));
    window.scrollTo({ top: 0 });
  };

  async function finish() {
    setEnding(true);
    const res = await fetch(`/api/sessions/${view.id}/finish`, { method: "POST" });
    if (res.ok) setView(await res.json());
    setEnding(false);
    setIndex(steps.length - 1);
  }

  return (
    <div className="min-h-dvh">
      <div className="sticky top-0 z-20 border-b border-line bg-surface/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-7xl items-center gap-4 px-4 lg:px-8">
          <Link href="/" className="-ml-2 flex h-10 w-10 items-center justify-center rounded-lg text-muted hover:bg-surface-2 hover:text-text" aria-label="Save and exit">
            <CloseIcon className="h-6 w-6" />
          </Link>
          <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-surface-2" aria-hidden="true">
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

      <div className="mx-auto max-w-7xl px-4 lg:grid lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-10 lg:px-8">
      <div className="mx-auto w-full max-w-2xl py-8 sm:py-12">
        <h1 className="sr-only">{view.plannedMinutes}-minute session</h1>
        {block && step.kind !== "summary" && (
          <p className="mb-4 text-xs font-semibold uppercase tracking-wide text-muted" data-testid="block" data-block={block.type}>
            {block.type === "lesson" && step.kind === "item" ? "Lesson practice" : (BLOCK_LABEL[block.type] ?? block.type)}
          </p>
        )}

        {step.kind === "learn" && (
          <LearnStep key={index} step={step} onContinue={next} total={learnSteps.length} position={learnSteps.indexOf(step) + 1} />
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
            return <ExerciseCard key={it.id} item={it} index={0} onChanged={() => void refresh()} onContinue={next} />;
          })()}

        {step.kind === "summary" && (view.status === "completed" || view.status === "abandoned" || view.progress.done === view.progress.total) && (
          <Summary view={view} />
        )}
        {step.kind === "summary" && view.status !== "completed" && view.status !== "abandoned" && view.progress.done < view.progress.total && (
          <section className="space-y-4 text-center">
            <p>Some items are still open.</p>
            <button className="btn-primary" onClick={() => setIndex(firstOpen)}>
              Go back to them
            </button>
          </section>
        )}

        <div className="mt-12 space-y-3 border-t border-line pt-4 text-center text-sm text-muted">
          {step.kind !== "summary" && view.status !== "completed" && (
            <button className="underline-offset-2 hover:underline" onClick={() => void finish()} disabled={ending}>
              End session early
            </button>
          )}
          <div className="text-left">
            <ReportProblem />
          </div>
        </div>
      </div>

      {/* Desktop side panel: where you are in the session, and the lesson one click away. */}
      <aside className="hidden py-8 lg:block" aria-label="Session panel">
        <div className="card sticky top-24 max-h-[calc(100dvh-8rem)] space-y-4 overflow-y-auto p-5">
          <div className="flex rounded-xl bg-surface-2 p-1 text-sm font-semibold" role="tablist">
            {(["outline", ...(lesson ? (["notes"] as const) : [])] as const).map((t) => (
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
          {sideTab === "notes" && lesson ? (
            <div data-testid="lesson-notes" className="text-[0.95rem]">
              <LessonContent lesson={lesson} />
            </div>
          ) : (
            <ol className="space-y-4" data-testid="session-outline">
              {view.blocks.map((b) => {
                const firstLearn = steps.findIndex((s) => s.kind === "learn" && s.blockIndex === b.index);
                return (
                  <li key={b.index} className="space-y-1.5">
                    <p className="text-xs font-semibold uppercase tracking-wide text-muted">{BLOCK_LABEL[b.type] ?? b.type}</p>
                    <ul className="space-y-1">
                      {firstLearn >= 0 && (
                        <li>
                          <button
                            onClick={() => setIndex(firstLearn)}
                            className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm ${step.kind === "learn" && step.blockIndex === b.index ? "bg-accent-soft font-semibold text-accent" : "hover:bg-surface-2"}`}
                          >
                            <BookIcon className="h-4 w-4 shrink-0" /> Read: {b.lesson?.title}
                          </button>
                        </li>
                      )}
                      {b.items.map((it, n) => {
                        const at = steps.findIndex((s) => s.kind === "item" && s.id === it.id);
                        const current = step.kind === "item" && step.id === it.id;
                        const ok = itemDone(it);
                        const correct = it.kind === "exercise" ? it.lastAttempt?.isCorrect : null;
                        return (
                          <li key={it.id}>
                            <button
                              onClick={() => setIndex(at)}
                              className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm ${current ? "bg-accent-soft font-semibold text-accent" : "hover:bg-surface-2"}`}
                            >
                              <span
                                className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[0.65rem] font-bold ${
                                  ok ? (correct === false ? "bg-bad-soft text-bad" : "bg-good-soft text-good") : current ? "bg-accent text-on-accent" : "bg-surface-2 text-muted"
                                }`}
                              >
                                {ok ? (correct === false ? <CloseIcon className="h-3 w-3" /> : <CheckIcon className="h-3 w-3" />) : n + 1}
                              </span>
                              <span className="truncate">{it.kind === "review" ? "Past mistake" : (OUTLINE_LABEL[it.type] ?? it.type)}</span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </li>
                );
              })}
            </ol>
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
            <LessonContent lesson={lesson} />
          </div>
        </div>
      )}
    </div>
  );
}
