import { closestAnswerDiff, type DiffToken } from "@/lib/domain/answer-diff";
import type { AttemptFeedback } from "@/lib/services/feedback";

import { CheckIcon, CloseIcon } from "./icons";
import { ReportProblem } from "./report-problem";
import { SpeakButton } from "./speak-button";

/** Exercise types whose expected answer is French (worth hearing). */
const FRENCH_ANSWER = new Set(["fill_blank", "translation", "sentence_correction", "dictation"]);
/** Choice items show the right option marked in the list itself. */
const CHOICE = new Set(["multiple_choice", "listen_choice", "reading_mcq"]);

/** Exercise types whose answer is written text: a wrong one is shown word by word against the closest right answer. */
const TEXT_ANSWER = new Set(["fill_blank", "translation", "sentence_correction", "dictation"]);

function Tokens({ tokens, mark }: { tokens: DiffToken[]; mark: "extra" | "missing" }) {
  return (
    <span lang="fr" className="text-lg">
      {tokens.map((t, i) => (
        <span key={i}>
          {i > 0 && " "}
          {t.kind === mark ? (
            <span className={mark === "extra" ? "rounded bg-bad-soft px-0.5 text-bad line-through decoration-2" : "rounded bg-good-soft px-0.5 font-semibold text-good underline decoration-2 underline-offset-4"}>
              {t.text}
            </span>
          ) : (
            t.text
          )}
        </span>
      ))}
    </span>
  );
}

/** What to change, word by word: the learner's answer against the closest accepted answer. */
function AnswerComparison({ response, expected, exerciseType }: { response: string; expected: string[]; exerciseType?: string }) {
  const d = closestAnswerDiff(response, expected);
  if (!d) return null;
  const others = expected.filter((e) => e !== d.target);
  return (
    <div className="space-y-2 rounded-xl bg-surface p-3" data-testid="answer-diff">
      <p>
        <span className="mr-2 text-sm font-semibold text-muted">You wrote:</span>
        <Tokens tokens={d.yours} mark="extra" />
      </p>
      <p>
        <span className="mr-2 text-sm font-semibold text-muted">Expected:</span>
        <Tokens tokens={d.correct} mark="missing" />
        <span className="ml-1 inline-block align-middle">
          <SpeakButton text={d.target} />
        </span>
      </p>
      {exerciseType === "translation" && d.similarity < 0.3 && (
        <p className="text-sm text-muted" data-testid="far-off-tip">
          Tip: translate the English sentence itself into French; don&apos;t answer it.
        </p>
      )}
      {others.length > 0 && <p className="text-sm text-muted">Also correct: {others.join(" / ")}</p>}
    </div>
  );
}

const GRADER_LABEL = {
  ai: "AI feedback",
  "stand-in": "No AI: compared with the answer key",
  "answer-key": "Checked with the answer key",
  dictionary: "No AI: answer key + French dictionary",
} as const;

/** `compact`: inside a quick check, without the grading-source chip. */
export function FeedbackPanel({ fb, exerciseType, compact = false }: { fb: AttemptFeedback; exerciseType?: string; compact?: boolean }) {
  if (fb.status === "rejected") {
    return (
      <div className="rounded-xl bg-warn-soft p-3 text-warn" role="alert">
        {fb.failedChecks
          .filter((c) => c.severity === "block")
          .map((c) => (
            <p key={c.name}>{c.detail}</p>
          ))}
      </div>
    );
  }
  if (fb.status === "analysis_failed") {
    return (
      <div className="rounded-xl bg-warn-soft p-3 text-warn" role="alert">
        {fb.message}
      </div>
    );
  }
  if (fb.status === "recorded") {
    return <p className="font-semibold text-good">{fb.message ?? "Saved."}</p>;
  }

  const isWriting = exerciseType === "short_writing";
  const showComparison = Boolean(fb.expectedAnswers && !fb.isCorrect && TEXT_ANSWER.has(exerciseType ?? ""));
  const verdict = isWriting
    ? fb.errors.length === 0
      ? { text: "No language errors found", tone: "good" }
      : { text: `${fb.errors.length} thing${fb.errors.length > 1 ? "s" : ""} to fix`, tone: "warn" }
    : fb.isCorrect
      ? { text: "Correct", tone: "good" }
      : { text: "Not quite", tone: "bad" };
  const toneText = { good: "text-good", warn: "text-warn", bad: "text-bad" }[verdict.tone];
  const toneBg = { good: "bg-good", warn: "bg-warn", bad: "bg-bad" }[verdict.tone];

  return (
    <div className="space-y-3" data-testid="feedback" role="status" aria-live="polite">
      <div className="flex flex-wrap items-center gap-3">
        <span className={`flex h-8 w-8 items-center justify-center rounded-full text-on-accent ${toneBg}`}>
          {verdict.tone === "good" ? <CheckIcon className="h-5 w-5" /> : <CloseIcon className="h-5 w-5" />}
        </span>
        <span className={`text-xl font-semibold ${toneText}`} data-testid="verdict">
          {verdict.text}
        </span>
        <span
          className={`chip ml-auto ${compact ? "hidden" : ""}`}
          title={fb.grader === "stand-in" ? "The AI is off or today's AI limit is reached, so your answer was compared with the answer key." : undefined}
        >
          {GRADER_LABEL[fb.grader]}
        </span>
        {fb.isRevision && <span className="chip">Revision</span>}
        {fb.evaluationSource === "llm" && fb.confidence !== null && fb.confidence < 0.6 && (
          <span className="chip bg-warn-soft text-warn" title="The evaluator was unsure. Treat this feedback as a suggestion.">
            Low confidence ({Math.round(fb.confidence * 100)}%)
          </span>
        )}
      </div>

      {/* With a word-by-word comparison the generic message ("You heard: …", "Your answer does not match…") only repeats it. */}
      {fb.message && !showComparison && <p className="text-muted">{fb.message}</p>}
      {fb.feedbackSummary && fb.grader === "ai" && <p>{fb.feedbackSummary}</p>}

      {showComparison && fb.expectedAnswers && (
        <AnswerComparison response={fb.response} expected={fb.expectedAnswers} exerciseType={exerciseType} />
      )}
      {fb.expectedAnswers && !fb.isCorrect && !CHOICE.has(exerciseType ?? "") && !TEXT_ANSWER.has(exerciseType ?? "") && (
        <p className="text-lg">
          <span className="text-muted">Expected: </span>
          <span className="font-semibold">{fb.expectedAnswers.join(" / ")}</span>
          {exerciseType && FRENCH_ANSWER.has(exerciseType) && (
            <span className="ml-1 inline-block align-middle">
              <SpeakButton text={fb.expectedAnswers[0]} />
            </span>
          )}
        </p>
      )}
      {fb.expectedAnswers && fb.isCorrect && fb.expectedAnswers.length > 1 && (
        <p className="text-sm text-muted">Also accepted: {fb.expectedAnswers.join(" / ")}</p>
      )}

      {fb.explanation && (
        <p className="rounded-xl bg-surface p-3" data-testid="explanation">
          {/* Listening items explain what was heard or meant, not why: no "Why:" label there. */}
          {!(exerciseType === "dictation" || exerciseType === "listen_choice") && <span className="font-semibold">Why: </span>}
          {fb.explanation}
        </p>
      )}

      {/* On answer-key items the stand-in grader's comments are templates; the comparison above says more, honestly. */}
      {fb.errors.length > 0 && !(fb.grader === "stand-in" && TEXT_ANSWER.has(exerciseType ?? "")) && (
        <ul className="space-y-2">
          {fb.errors.map((e, i) => (
            <li key={i} className="rounded-xl border border-line bg-surface p-3">
              <div className="flex flex-wrap items-baseline gap-x-2">
                <span className="text-bad line-through decoration-1">{e.original}</span>
                {e.correction !== null && (
                  <>
                    <span className="text-muted">→</span>
                    <span className="font-semibold text-good">{e.correction}</span>
                  </>
                )}
                <span className="chip ml-auto">{e.category}</span>
              </div>
              <p className="mt-1 text-muted">{e.explanation ?? `Hint: ${e.hint}`}</p>
            </li>
          ))}
        </ul>
      )}

      {fb.improvedVersion && (
        <div>
          <p className="mb-1 font-semibold">Improved version</p>
          <p className="whitespace-pre-wrap rounded-xl bg-surface p-3">{fb.improvedVersion}</p>
        </div>
      )}

      {fb.unsupportedClaimsDropped > 0 && (
        <p className="text-xs text-muted">
          {fb.unsupportedClaimsDropped} AI claim{fb.unsupportedClaimsDropped > 1 ? "s" : ""} discarded because {fb.unsupportedClaimsDropped > 1 ? "they" : "it"} did not quote your text.
        </p>
      )}

      <ReportProblem attemptId={fb.attemptId} label="Report wrong feedback" />
    </div>
  );
}
