"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { speakFrench } from "@/lib/speech";
import type { WordCardView, WordsOverview } from "@/lib/services/vocab";
import { ArrowRightIcon, CardsIcon, CheckIcon, CloseIcon, SpeakerIcon } from "./icons";
import { SpeakButton } from "./speak-button";

const GENDER: Record<string, string> = { m: "masculine", f: "feminine", "m/f": "masculine or feminine" };
const RATINGS = [
  { id: "again", label: "Again", hint: "I didn't know it", className: "border-bad/40 text-bad hover:bg-bad-soft" },
  { id: "hard", label: "Hard", hint: "Barely", className: "hover:bg-surface-2" },
  { id: "good", label: "Good", hint: "I knew it", className: "border-good/40 text-good hover:bg-good-soft" },
  { id: "easy", label: "Easy", hint: "Too easy", className: "hover:bg-surface-2" },
] as const;

async function json<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error ?? `Request failed (${res.status})`);
  return data as T;
}

/** Native recording when there is one, else the browser's French voice. */
function usePlayer() {
  const audio = useRef<HTMLAudioElement | null>(null);
  return useCallback((card: WordCardView) => {
    audio.current?.pause();
    if (card.audio) {
      audio.current = new Audio(card.audio.url);
      audio.current.play().catch(() => speakFrench(card.display));
    } else speakFrench(card.display);
  }, []);
}

function WordCard({ card, onRate, busy }: { card: WordCardView; onRate: (rating: string) => void; busy: boolean }) {
  const [shown, setShown] = useState(false);
  const play = usePlayer();
  const revealRef = useRef<HTMLButtonElement>(null);

  // Hear the word as it appears, and keep the keyboard on this card.
  useEffect(() => {
    play(card);
    revealRef.current?.focus({ preventScroll: true });
  }, [card, play]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!shown && (e.key === " " || e.key === "Enter")) {
        e.preventDefault();
        setShown(true);
      } else if (shown && !busy && ["1", "2", "3", "4"].includes(e.key)) {
        onRate(RATINGS[Number(e.key) - 1].id);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [shown, busy, onRate]);

  return (
    <article className="card space-y-6 p-6 animate-rise sm:p-8" data-testid="word-card">
      <div className="flex flex-wrap items-center gap-2">
        <span className="chip bg-accent-soft text-accent">{card.level}</span>
        {card.pos && <span className="chip">{card.pos}</span>}
        {card.gender && <span className="chip">{GENDER[card.gender] ?? card.gender}</span>}
        {card.isNew && <span className="chip bg-good-soft text-good">new</span>}
        {card.source === "lesson" && <span className="chip">from a lesson</span>}
        {card.topic === "canada" && (
          <span className="chip" title="Frequent in public-service texts (health, housing, work, government) but rare in textbooks">
            life in Canada
          </span>
        )}
      </div>

      <div className="flex flex-col items-center gap-4 py-4 text-center">
        <p lang="fr" className="font-display text-4xl font-semibold tracking-tight sm:text-5xl" data-testid="word">
          {card.display}
        </p>
        <button
          type="button"
          onClick={() => play(card)}
          className="flex h-12 w-12 items-center justify-center rounded-full bg-accent-soft text-accent transition-transform hover:scale-105"
          aria-label={`Listen: ${card.display}`}
          title={card.audio ? "Listen (native speaker recording)" : "Listen (synthetic voice)"}
        >
          <SpeakerIcon className="h-6 w-6" />
        </button>
      </div>

      {!shown ? (
        <div className="space-y-2 text-center">
          <button ref={revealRef} className="btn-primary btn-lg w-full" onClick={() => setShown(true)}>
            Show meaning
          </button>
          <p className="hidden text-xs text-muted sm:block">
            Say it, recall the meaning, then press <span className="kbd">Space</span>
          </p>
        </div>
      ) : (
        <div className="space-y-5 animate-rise">
          <p className="text-center text-2xl font-semibold" data-testid="gloss">
            {card.gloss.join("; ")}
          </p>
          {card.note && <p className="text-center text-sm text-muted">{card.note}</p>}
          {card.examples.slice(0, 2).map((e) => (
            <div key={e.fr} className="flex items-start gap-3 rounded-xl bg-surface-2 p-3">
              <SpeakButton text={e.fr} />
              <div>
                <p lang="fr" className="font-semibold">
                  {e.fr}
                </p>
                <p className="text-sm text-muted">{e.en}</p>
              </div>
            </div>
          ))}
          <div className="space-y-2">
            <p className="text-center text-sm text-muted">How well did you know it?</p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {RATINGS.map((r, i) => (
                <button
                  key={r.id}
                  className={`btn flex-col gap-0 border-2 border-line bg-surface py-2 ${r.className}`}
                  disabled={busy}
                  onClick={() => onRate(r.id)}
                  title={r.hint}
                >
                  <span>{r.label}</span>
                  <span className="text-xs font-medium text-muted">
                    <span className="hidden sm:inline">{i + 1} · </span>
                    {card.intervals[r.id]}
                  </span>
                </button>
              ))}
            </div>
          </div>
          <p className="text-center text-xs text-muted">
            {card.audio && (
              <>
                Recording:{" "}
                <a className="underline" href={card.audio.page} target="_blank" rel="noreferrer">
                  {card.audio.speaker}
                </a>{" "}
                (Lingua Libre, CC BY-SA 4.0).{" "}
              </>
            )}
            {card.examples.some((e) => e.source) && (
              <>
                Examples:{" "}
                {card.examples
                  .filter((e) => e.source)
                  .slice(0, 2)
                  .map((e, i) => (
                    <span key={e.source!.id}>
                      {i > 0 && ", "}
                      <a className="underline" href={`https://tatoeba.org/en/sentences/show/${e.source!.id}`} target="_blank" rel="noreferrer">
                        Tatoeba #{e.source!.id}
                      </a>{" "}
                      by {e.source!.author}
                    </span>
                  ))}{" "}
                (CC BY 2.0 FR).
              </>
            )}
          </p>
        </div>
      )}
    </article>
  );
}

export function WordTrainer({ initialOverview, initialDue }: { initialOverview: WordsOverview; initialDue: WordCardView[] }) {
  const [overview, setOverview] = useState(initialOverview);
  const [queue, setQueue] = useState<WordCardView[]>([]);
  const [roundSize, setRoundSize] = useState(0);
  const [due, setDue] = useState(initialDue);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(0);
  const [inRound, setInRound] = useState(false);
  const requeued = useRef(new Set<string>());
  // Ratings are saved one after another, in order.
  const pending = useRef<Promise<unknown>>(Promise.resolve());

  const refresh = useCallback(async () => {
    const data = await json<{ overview: WordsOverview; due: WordCardView[] }>(await fetch("/api/words"));
    setOverview(data.overview);
    setDue(data.due);
  }, []);

  function startRound(cards: WordCardView[]) {
    requeued.current = new Set();
    setDone(0);
    setQueue(cards);
    setRoundSize(cards.length);
    setInRound(true);
  }

  async function learnNew() {
    setBusy(true);
    setError(null);
    try {
      const { added } = await json<{ added: WordCardView[] }>(await fetch("/api/words/new", { method: "POST" }));
      startRound(added);
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  /** Optimistic: the next card shows at once and the rating is saved in the background, so fast keyboard use never stalls. */
  async function rate(card: WordCardView, rating: string) {
    setError(null);
    const again = rating === "again" && !requeued.current.has(card.key);
    if (again) requeued.current.add(card.key);
    const finishing = queue.length === 1 && !again;
    setDone((n) => n + 1);
    // A forgotten word comes back once more at the end of this round.
    setQueue((q) => (again ? [...q.slice(1), { ...card, isNew: false }] : q.slice(1)));
    pending.current = pending.current
      .then(() => fetch("/api/words/review", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ key: card.key, rating }) }))
      .then((res) => json(res))
      .catch((e: Error) => setError(`Could not save the rating for « ${card.display} »: ${e.message}`));
    // The round is over: bring the counts on the page up to date once every rating is saved.
    if (finishing) {
      await pending.current;
      await refresh();
    }
  }

  const current = queue[0];
  const room = overview.dailyLimit - overview.addedToday;
  const canLearn = room > 0 && overview.available > 0;

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      <div className="space-y-6 lg:col-span-7">
      <section className="card space-y-5 p-6 sm:p-8">
        <div className="grid grid-cols-3 gap-3 text-center">
          <div>
            <p className="text-3xl font-semibold tabular-nums" data-testid="words-due">
              {overview.due}
            </p>
            <p className="text-sm text-muted">due now</p>
          </div>
          <div>
            <p className="text-3xl font-semibold tabular-nums" data-testid="words-total">
              {overview.total}
            </p>
            <p className="text-sm text-muted">learning</p>
          </div>
          <div>
            <p className="text-3xl font-semibold tabular-nums">
              {overview.addedToday}
              <span className="text-base font-normal text-muted">/{overview.dailyLimit}</span>
            </p>
            <p className="text-sm text-muted">new today</p>
          </div>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <button
            className={due.length > 0 ? "btn-primary btn-lg flex-1" : "btn-ghost btn-lg flex-1"}
            disabled={busy || due.length === 0}
            onClick={() => startRound(due)}
            data-testid="review-words"
          >
            {due.length > 0 ? `Review ${due.length} word${due.length > 1 ? "s" : ""}` : "Nothing due"}
          </button>
          <button
            className={due.length === 0 && canLearn ? "btn-primary btn-lg flex-1" : "btn-secondary btn-lg flex-1"}
            disabled={busy || !canLearn}
            onClick={() => void learnNew()}
            data-testid="learn-words"
          >
            Learn {Math.min(10, Math.max(room, 0))} new words
          </button>
        </div>
        <p className="text-center text-sm text-muted">
          {overview.available === 0
            ? "No more new words at your level for now: more open as you move along the path."
            : room <= 0
              ? "Daily limit reached: reviewing is what makes words stick."
              : `${overview.available} words waiting at ${overview.openLevels.join(", ")}.`}
        </p>
        {error && (
          <p className="text-center text-sm text-bad" role="alert">
            {error}
          </p>
        )}
      </section>

      {due.length > 0 && (
        <section className="card space-y-3">
          <div className="flex items-baseline justify-between">
            <h2 className="text-lg font-semibold">Due now</h2>
            <span className="text-sm text-muted">meanings stay hidden until you review</span>
          </div>
          <ul className="flex flex-wrap gap-2">
            {due.slice(0, 24).map((w) => (
              <li key={w.key} lang="fr" className="rounded-full border border-line bg-surface-2 px-3 py-1 text-sm font-semibold">
                {w.display}
              </li>
            ))}
            {due.length > 24 && <li className="px-2 py-1 text-sm text-muted">+{due.length - 24} more</li>}
          </ul>
        </section>
      )}
      </div>

      <div className="space-y-6 lg:col-span-5">
      <section className="card space-y-3">
        <h2 className="text-lg font-semibold">Core vocabulary</h2>
        {overview.levels.map((l) => (
          <div key={l.level} className="grid grid-cols-[3rem_1fr_7rem] items-center gap-3 text-sm" data-testid="words-level">
            <span className="font-semibold">{l.level}</span>
            <div className="h-2 rounded-full bg-surface-2">
              <div className="h-full rounded-full bg-accent" style={{ width: `${l.total ? Math.round((l.carded / l.total) * 100) : 0}%` }} />
            </div>
            <span className="text-right tabular-nums text-muted">
              {l.carded}/{l.total}
              {!l.open && " · later"}
            </span>
          </div>
        ))}
        <p className="text-xs text-muted">
          Words open level by level as you reach them on the path; a lesson&apos;s words are added when it is taught. Levels and glosses come from
          open datasets and automated review, not a teacher.{" "}
          <a className="underline" href="/credits">
            Sources and licences
          </a>
          .
        </p>
      </section>

      <section className="card space-y-2 text-sm">
        <h2 className="text-lg font-semibold">How it works</h2>
        <ul className="space-y-1.5 text-muted">
          <li>Listen first, say the word, then recall its meaning before you reveal it.</li>
          <li>
            Rate honestly: <span className="font-semibold text-text">Again</span> brings it back in a minute,{" "}
            <span className="font-semibold text-text">Easy</span> in days.
          </li>
          <li>
            Keyboard: <span className="kbd">Space</span> reveals, <span className="kbd">1</span>–<span className="kbd">4</span> rate.
          </li>
        </ul>
      </section>
      </div>

      {inRound && (
        <div className="fixed inset-0 z-40 overflow-y-auto bg-bg" role="dialog" aria-modal="true" aria-label="Word review">
          <div className="sticky top-0 z-10 border-b border-line bg-bg/95 backdrop-blur">
            <div className="mx-auto flex h-14 max-w-xl items-center gap-3 px-4">
              <button
                className="-ml-2 flex h-10 w-10 items-center justify-center rounded-lg text-muted hover:bg-surface-2 hover:text-text"
                onClick={() => setInRound(false)}
                aria-label="Close review"
              >
                <CloseIcon className="h-6 w-6" />
              </button>
              <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-surface-2" aria-hidden="true">
                <div className="h-full rounded-full bg-good transition-[width] duration-500" style={{ width: `${roundSize ? Math.round((Math.min(done, roundSize) / roundSize) * 100) : 0}%` }} />
              </div>
              <span className="text-sm font-semibold tabular-nums text-muted">{queue.length} left</span>
            </div>
          </div>
          <div className="mx-auto max-w-xl px-4 py-8">
            {current ? (
              <WordCard key={`${current.key}-${done}`} card={current} busy={busy} onRate={(r) => void rate(current, r)} />
            ) : (
              <section className="space-y-6 py-10 text-center animate-rise">
                <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-good-soft text-good">
                  <CheckIcon className="h-9 w-9" />
                </span>
                <div>
                  <h2 className="text-2xl font-semibold">Round finished: {done} reviewed.</h2>
                  <p className="text-muted">Each word is scheduled to come back just before you would forget it.</p>
                </div>
                <div className="flex flex-col items-center gap-2 sm:flex-row sm:justify-center">
                  {canLearn && (
                    <button className="btn-primary btn-lg" onClick={() => void learnNew()} disabled={busy}>
                      <CardsIcon className="h-5 w-5" /> Learn {Math.min(10, room)} more
                    </button>
                  )}
                  <button className={canLearn ? "btn-ghost btn-lg" : "btn-primary btn-lg"} onClick={() => setInRound(false)}>
                    Done <ArrowRightIcon className="h-5 w-5" />
                  </button>
                </div>
              </section>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
