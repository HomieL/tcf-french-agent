import Link from "next/link";

import { GuestStartButton } from "@/components/auth-controls";

const LOOP = [
  { title: "Tell it where you are", body: "Exam date, weekly hours, and how confident you feel in each skill. Two minutes, and practice takes over from your self-ratings." },
  { title: "Get today's session", body: "A 15–45 minute plan built from your due reviews, your recurring errors, and your weakest concepts — not a fixed syllabus." },
  { title: "Write, get corrected", body: "Drills, reading and short writing tasks. Each error is explained, linked to the sentence where you made it, and added to your library." },
  { title: "It comes back when you'd forget", body: "Spaced reviews bring every correction back on schedule until you get it right three times in a row." },
];

const TRUST = [
  {
    title: "Errors you can trace",
    body: "Every correction points to the attempt it came from. Repeat mistakes are merged, counted, and reviewed — not re-explained from scratch each time.",
  },
  {
    title: "Ranges, not fake scores",
    body: "Skill estimates are shown as ranges that narrow as you practice. No made-up NCLC number, no pronunciation score it can't back up.",
  },
  {
    title: "AI that is checked",
    body: "The model proposes feedback; the app validates it against a schema before anything is saved. A fixed flow decides what happens next, not the model.",
  },
];

export function Landing() {
  return (
    <div className="space-y-16 py-4">
      <section className="space-y-6">
        <p className="text-sm font-medium text-accent">TCF Canada · target NCLC 7</p>
        <h1 className="text-4xl font-semibold leading-tight tracking-tight sm:text-5xl">French practice that remembers what you got wrong.</h1>
        <p className="max-w-2xl text-lg text-muted">
          TCF Coach keeps a model of what you know, plans each session around your recurring mistakes and what you&apos;re about to forget, and shows its
          confidence honestly. Built for people preparing for Canadian immigration on a full-time schedule.
        </p>
        <div className="flex flex-wrap items-start gap-3">
          <GuestStartButton />
          <Link href="/sign-in" className="btn-ghost px-5 py-2.5 text-base">
            Sign in
          </Link>
        </div>
        <p className="text-xs text-muted">Guest progress is tied to this browser and moves to your account if you sign up later.</p>
      </section>

      <section className="space-y-5">
        <h2 className="text-xl font-semibold tracking-tight">How a day of practice works</h2>
        <ol className="grid gap-4 sm:grid-cols-2">
          {LOOP.map((s, i) => (
            <li key={s.title} className="card space-y-2">
              <p className="text-xs font-medium tabular-nums text-muted">Step {i + 1}</p>
              <h3 className="font-semibold">{s.title}</h3>
              <p className="text-sm text-muted">{s.body}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="space-y-5">
        <h2 className="text-xl font-semibold tracking-tight">Feedback you can trust</h2>
        <div className="grid gap-4 sm:grid-cols-3">
          {TRUST.map((t) => (
            <div key={t.title} className="space-y-2">
              <h3 className="font-semibold">{t.title}</h3>
              <p className="text-sm text-muted">{t.body}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="card space-y-3">
        <h2 className="font-semibold">What&apos;s here today</h2>
        <ul className="grid gap-2 text-sm sm:grid-cols-2">
          <li>
            <span className="text-good">●</span> Writing &amp; reading practice with AI feedback
          </li>
          <li>
            <span className="text-good">●</span> TCF-format writing tasks 1–3 with official word ranges and an NCLC range estimate
          </li>
          <li>
            <span className="text-good">●</span> Error library and spaced reviews
          </li>
          <li>
            <span className="text-good">●</span> Adaptive daily sessions (15 / 30 / 45 min)
          </li>
          <li>
            <span className="text-good">●</span> Skill estimates with confidence ranges
          </li>
          <li>
            <span className="text-muted">○</span> Listening and speaking practice — not built yet
          </li>
          <li>
            <span className="text-muted">○</span> Timed mock exams — not built yet
          </li>
        </ul>
      </section>

      <footer className="space-y-1 border-t border-line pt-6 text-xs text-muted">
        <p>
          Independent practice tool. Not affiliated with or endorsed by France Éducation international, the publisher of the TCF. Practice material is
          original or AI-generated and labeled as such; no real exam content is used. Practice exercises may be generated with Google
          Gemini; your own writing is evaluated with Anthropic&apos;s Claude and is never sent to Gemini.
        </p>
      </footer>
    </div>
  );
}
