import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Privacy · TCF Coach" };

const UPDATED = "2026-12-10";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <h2 className="font-semibold">{title}</h2>
      <div className="space-y-2 text-sm leading-relaxed text-muted">{children}</div>
    </section>
  );
}

/** Public privacy page. Every statement here must match what the code does; update both together. */
export default function PrivacyPage() {
  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Privacy</h1>
        <p className="text-sm text-muted">Last updated {UPDATED}</p>
      </div>

      <Section title="What we store">
        <p>
          <strong className="text-text">Account:</strong> your name, email address, and a hashed password (or the identity returned by Google or
          GitHub if you sign in with them). Guests get an anonymous account tied to a cookie in their browser; no email is collected.
        </p>
        <p>
          <strong className="text-text">Learning data:</strong> your profile answers (exam date, study time, languages, self-ratings), the
          exercises you were given, everything you write or answer, the errors found in your answers, your mastery estimates, review schedule,
          your place on the learning path (which lessons you started and finished), your word flashcards and how you rated them,
          writing assessments, and any note you leave yourself at the end of a session.
        </p>
        <p>
          <strong className="text-text">AI usage records:</strong> for each AI request, its purpose, model, token counts, latency, cost, and
          whether it failed. These records do not contain your writing.
        </p>
        <p>
          <strong className="text-text">Problem reports:</strong> when you use &quot;Report a problem&quot; or &quot;Report wrong feedback&quot;, we
          store your message and the page address (without any query string). A wrong-feedback report is linked to that answer, so we can see
          what you wrote and what feedback you got. Reports are read only by the developer and are never sent to an AI service.
        </p>
        <p>
          There is no advertising, no third-party analytics, and no tracking script. Usage statistics, such as how many learners come back the
          next day, are counted from the learning data above; nothing extra is recorded for them.
        </p>
      </Section>

      <Section title="Which services see what">
        <p>
          <strong className="text-text">Anthropic (Claude)</strong> evaluates your writing, and the answers the app cannot check by itself, so that
          text is sent to Anthropic&apos;s API for that purpose. Answers that match the answer key, or whose mistakes the built-in French
          dictionary can explain, are checked on our server and sent nowhere.
        </p>
        <p>
          <strong className="text-text">Google (Gemini)</strong> may be used to generate practice exercises. Those requests contain only grammar
          topics, difficulty, and the app&apos;s own earlier prompts. <strong className="text-text">Nothing you write is ever sent to Gemini.</strong>{" "}
          Google may use exercise-generation requests to improve its products.
        </p>
        <p>
          <strong className="text-text">Your browser&apos;s speech synthesis</strong> reads lesson examples aloud when you press a listen button.
          Only the lesson&apos;s own text is spoken, never what you write. Some browsers use an online voice service for this (for example,
          Chrome&apos;s Google voices), so that lesson text may leave your device through your browser.
        </p>
        <p>
          <strong className="text-text">Wikimedia Commons</strong> serves the native-speaker word recordings (from Lingua Libre). When you play
          one, your browser downloads it from upload.wikimedia.org, so Wikimedia sees your IP address, as with any website. Nothing about your
          account is sent.
        </p>
        <p>
          <strong className="text-text">Vercel</strong> hosts the website and <strong className="text-text">Neon</strong> hosts the database (United
          States, Oregon).
        </p>
      </Section>

      <Section title="How long it is kept, and how to delete it">
        <p>
          Your data is kept until you delete it. On your{" "}
          <Link href="/account" className="underline">
            account page
          </Link>{" "}
          you can download everything stored about you as one file, or delete your account. Deletion removes your profile and all learning data
          immediately; AI usage records are kept without your identity so spending limits keep working.
        </p>
        <p>Sign-in sessions expire after 30 days.</p>
      </Section>

      <Section title="Questions">
        <p>
          TCF Coach is an independent student project, not affiliated with France Éducation international. For questions or requests, open an
          issue on{" "}
          <a href="https://github.com/HomieL/tcf-french-agent/issues" className="underline" target="_blank" rel="noreferrer">
            GitHub
          </a>
          .
        </p>
      </Section>
    </div>
  );
}
