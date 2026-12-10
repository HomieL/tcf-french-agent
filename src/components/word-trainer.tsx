"use client";

import { useState } from "react";

import type { WordCardView, WordsOverview } from "@/lib/services/vocab";
import { SpeakButton } from "./speak-button";

const GENDER: Record<string, string> = { m: "masculine", f: "feminine", "m/f": "masculine or feminine" };
const RATINGS = [
  { id: "again", label: "Again", hint: "I didn't know it", className: "border-bad text-bad" },
  { id: "hard", label: "Hard", hint: "Barely", className: "" },
  { id: "good", label: "Good", hint: "I knew it", className: "border-good text-good" },
  { id: "easy", label: "Easy", hint: "Too easy", className: "" },
] as const;

async function json<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error ?? `Request failed (${res.status})`);
  return data as T;
}

function WordCard({ card, onRate, busy }: { card: WordCardView; onRate: (rating: string) => void; busy: boolean }) {
  const [shown, setShown] = useState(false);
  return (
    <article className="card space-y-4" data-testid="word-card">
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
        <span className="chip">{card.level}</span>
        {card.pos && <span className="chip">{card.pos}</span>}
        {card.gender && <span className="chip">{GENDER[card.gender] ?? card.gender}</span>}
        {card.isNew && <span className="chip border-accent text-accent">new</span>}
        {card.source === "lesson" && <span className="chip">from a lesson</span>}
        {card.topic === "canada" && (
          <span className="chip" title="Frequent in public-service texts (health, housing, work, government) but rare in textbooks">
            life in Canada
          </span>
        )}
      </div>
      <div className="flex items-center gap-3">
        <p lang="fr" className="text-3xl font-semibold tracking-tight" data-testid="word">
          {card.display}
        </p>
        <SpeakButton text={card.display} audioUrl={card.audio?.url} />
      </div>

      {!shown ? (
        <button className="btn-primary" onClick={() => setShown(true)}>
          Show meaning
        </button>
      ) : (
        <div className="space-y-4">
          <p className="text-lg" data-testid="gloss">
            {card.gloss.join("; ")}
          </p>
          {card.note && <p className="text-sm text-muted">{card.note}</p>}
          {card.examples.slice(0, 2).map((e) => (
            <div key={e.fr} className="flex items-start gap-2 rounded-lg bg-surface-2 p-3 text-sm">
              <SpeakButton text={e.fr} />
              <div>
                <p lang="fr" className="font-medium">
                  {e.fr}
                </p>
                <p className="text-muted">{e.en}</p>
              </div>
            </div>
          ))}
          <div className="space-y-1">
            <p className="text-sm text-muted">How well did you know it?</p>
            <div className="flex flex-wrap gap-2">
              {RATINGS.map((r) => (
                <button key={r.id} className={`btn-ghost ${r.className}`} disabled={busy} onClick={() => onRate(r.id)} title={r.hint}>
                  {r.label}
                </button>
              ))}
            </div>
          </div>
          <p className="text-xs text-muted">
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
  const [due, setDue] = useState(initialDue);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(0);
  const [requeued, setRequeued] = useState<Set<string>>(new Set());

  async function refresh() {
    const data = await json<{ overview: WordsOverview; due: WordCardView[] }>(await fetch("/api/words"));
    setOverview(data.overview);
    setDue(data.due);
  }

  async function learnNew() {
    setBusy(true);
    setError(null);
    try {
      const { added } = await json<{ added: WordCardView[] }>(await fetch("/api/words/new", { method: "POST" }));
      setQueue((q) => [...q, ...added]);
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function rate(card: WordCardView, rating: string) {
    setBusy(true);
    setError(null);
    try {
      await json(await fetch("/api/words/review", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ key: card.key, rating }) }));
      setDone((n) => n + 1);
      setQueue((q) => {
        const rest = q.slice(1);
        // A forgotten word comes back once more at the end of this round.
        if (rating === "again" && !requeued.has(card.key)) {
          setRequeued((s) => new Set(s).add(card.key));
          return [...rest, { ...card, isNew: false }];
        }
        return rest;
      });
      if (queue.length <= 1) await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const current = queue[0];
  const room = overview.dailyLimit - overview.addedToday;

  return (
    <div className="space-y-6">
      <section className="grid gap-4 sm:grid-cols-3">
        <div className="card">
          <p className="text-sm text-muted">Due now</p>
          <p className="text-3xl font-semibold tabular-nums" data-testid="words-due">
            {overview.due}
          </p>
        </div>
        <div className="card">
          <p className="text-sm text-muted">Words you are learning</p>
          <p className="text-3xl font-semibold tabular-nums" data-testid="words-total">
            {overview.total}
          </p>
        </div>
        <div className="card">
          <p className="text-sm text-muted">New today</p>
          <p className="text-3xl font-semibold tabular-nums">
            {overview.addedToday}
            <span className="text-base font-normal text-muted">/{overview.dailyLimit}</span>
          </p>
        </div>
      </section>

      {current ? (
        <div className="space-y-2">
          <p className="text-sm text-muted">
            {queue.length} card{queue.length > 1 ? "s" : ""} left in this round · {done} reviewed
          </p>
          <WordCard key={`${current.key}-${done}`} card={current} busy={busy} onRate={(r) => void rate(current, r)} />
        </div>
      ) : (
        <section className="card flex flex-wrap items-center gap-3">
          {done > 0 && <p className="w-full text-sm text-good">Round finished: {done} reviewed.</p>}
          <button className="btn-primary" disabled={busy || due.length === 0} onClick={() => setQueue(due)} data-testid="review-words">
            {due.length > 0 ? `Review ${due.length} word${due.length > 1 ? "s" : ""}` : "Nothing due"}
          </button>
          <button className="btn-ghost" disabled={busy || room <= 0 || overview.available === 0} onClick={() => void learnNew()} data-testid="learn-words">
            Learn {Math.min(10, Math.max(room, 0))} new words
          </button>
          <p className="text-sm text-muted">
            {overview.available === 0
              ? "No more new words at your current level: they open as you progress on the learning path."
              : room <= 0
                ? "Daily limit reached: reviewing is what makes words stick."
                : `${overview.available} words available at ${overview.openLevels.join(", ")}.`}
          </p>
        </section>
      )}

      {error && (
        <p className="text-sm text-bad" role="alert">
          {error}
        </p>
      )}

      <section className="card space-y-3">
        <h2 className="font-semibold">Core vocabulary</h2>
        {overview.levels.map((l) => (
          <div key={l.level} className="grid grid-cols-[3rem_1fr_6rem] items-center gap-3 text-sm" data-testid="words-level">
            <span className="font-medium">{l.level}</span>
            <div className="h-1.5 rounded-full bg-surface-2">
              <div className="h-full rounded-full bg-accent" style={{ width: `${l.total ? Math.round((l.carded / l.total) * 100) : 0}%` }} />
            </div>
            <span className="text-right tabular-nums text-muted">
              {l.carded}/{l.total}
              {!l.open && " · later"}
            </span>
          </div>
        ))}
        <p className="text-xs text-muted">
          Words open level by level as you reach them on the learning path. Lesson words are added automatically when a lesson is taught.
          Levels and glosses come from open datasets and an automated review, not a teacher. Sources and licences:{" "}
          <a className="underline" href="/credits">
            credits
          </a>
          .
        </p>
      </section>
    </div>
  );
}
