"use client";

import { parseBlocks, parseRich, type RichSegment } from "@/lib/content/rich-text";
import { speakFrench, useFrenchVoice } from "@/lib/speech";

/** A French word or phrase inside English prose: highlighted, lang="fr", and played on click when a voice exists. */
export function FrenchTerm({ text }: { text: string }) {
  const voice = useFrenchVoice();
  if (!voice) {
    return (
      <span lang="fr" className="fr-term">
        {text}
      </span>
    );
  }
  return (
    <button type="button" lang="fr" className="fr-term fr-term-button" onClick={() => speakFrench(text)} title="Listen">
      {text}
    </button>
  );
}

/** A mistake being warned about: struck through, labelled for screen readers, and never read aloud. */
export function WrongTerm({ text }: { text: string }) {
  return (
    <span lang="fr" className="fr-wrong">
      <span className="sr-only">wrong form: </span>
      {text}
    </span>
  );
}

function Segment({ s }: { s: RichSegment }) {
  if (s.kind === "fr") return <FrenchTerm text={s.text} />;
  if (s.kind === "wrong") return <WrongTerm text={s.text} />;
  return <>{s.text}</>;
}

export function RichInline({ text }: { text: string }) {
  return (
    <>
      {parseRich(text).map((s, i) => (
        <Segment key={i} s={s} />
      ))}
    </>
  );
}

/** A rule body: paragraphs of prose with French highlighted, and runs of French–meaning pairs as a glossary grid. */
export function RichBody({ text, className = "" }: { text: string; className?: string }) {
  return (
    <div className={`space-y-3 ${className}`}>
      {parseBlocks(text).map((b, i) =>
        b.kind === "inline" ? (
          <p key={i}>
            {b.segments.map((s, j) => (
              <Segment key={j} s={s} />
            ))}
          </p>
        ) : b.kind === "list" ? (
          <ul key={i} className="space-y-2" data-testid="rule-list">
            {b.items.map((item, j) => (
              <li key={j} className="flex gap-3">
                <span className="mt-[0.7em] h-1.5 w-1.5 shrink-0 rounded-full bg-accent" aria-hidden="true" />
                <span>
                  {item.map((s, k) => (
                    <Segment key={k} s={s} />
                  ))}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <dl key={i} className="grid grid-cols-1 gap-2 sm:grid-cols-2" data-testid="glossary">
            {b.entries.map((e) => (
              <div key={e.fr} className="flex items-baseline justify-between gap-3 rounded-xl border border-line bg-surface px-3.5 py-2.5">
                <dt>
                  <FrenchTerm text={e.fr} />
                </dt>
                <dd className="text-right text-[0.95em] text-muted">
                  <RichInline text={e.en} />
                </dd>
              </div>
            ))}
          </dl>
        ),
      )}
    </div>
  );
}
