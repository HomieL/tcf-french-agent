import type { PublicLesson } from "@/lib/services/curriculum";
import { SpeakButton } from "./speak-button";

export const CATEGORY_LABEL: Record<string, string> = {
  pronunciation: "Pronunciation",
  communication: "Communication",
  vocabulary: "Vocabulary",
  grammar: "Grammar",
  spelling: "Spelling",
  discourse: "Linking ideas",
  comprehension: "Reading",
};

export function LessonIntro({ lesson, as = "h2" }: { lesson: PublicLesson; as?: "h1" | "h2" }) {
  const H = as;
  return (
    <header className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="chip bg-accent-soft text-accent">{lesson.level}</span>
        <span className="chip">{CATEGORY_LABEL[lesson.category] ?? lesson.category}</span>
        <span className="text-xs text-muted">
          Unit {lesson.unitNumber} · {lesson.unitTitle}
        </span>
      </div>
      <H className="text-3xl font-semibold tracking-tight">{lesson.title}</H>
      <p className="text-muted">{lesson.titleEn}</p>
      <p className="rounded-xl bg-accent-soft p-4 font-medium text-accent">{lesson.goal}</p>
    </header>
  );
}

export function LessonTable({ lesson }: { lesson: PublicLesson }) {
  if (!lesson.table) return null;
  return (
    <section className="space-y-2">
      <h3 className="text-lg font-semibold">{lesson.table.caption}</h3>
      <div className="overflow-x-auto rounded-xl border border-line">
        <table className="w-full text-[0.95rem]">
          <thead className="bg-surface-2 text-left">
            <tr>
              {lesson.table.head.map((h) => (
                <th key={h} className="px-3 py-2 font-semibold">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {lesson.table.rows.map((row, i) => (
              <tr key={i} className="border-t border-line">
                {row.map((cell, j) => (
                  <td key={j} className={`px-3 py-2 align-top ${j === 0 ? "font-semibold" : ""}`}>
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function LessonExamples({ lesson }: { lesson: PublicLesson }) {
  return (
    <section className="space-y-2">
      <h3 className="text-lg font-semibold">Examples</h3>
      <ul className="space-y-2">
        {lesson.examples.map((e) => (
          <li key={e.fr} className="flex items-start gap-3 rounded-xl bg-surface-2 p-3">
            <SpeakButton text={e.fr} />
            <div>
              <p lang="fr" className="text-lg font-semibold">
                {e.fr}
              </p>
              <p className="text-muted">{e.en}</p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function LessonVocabulary({ lesson }: { lesson: PublicLesson }) {
  if (lesson.vocabulary.length === 0) return null;
  return (
    <section className="space-y-2">
      <h3 className="text-lg font-semibold">Words and phrases</h3>
      <p className="text-sm text-muted">These become flashcards on the Words page.</p>
      <ul className="grid gap-2 sm:grid-cols-2">
        {lesson.vocabulary.map((v) => (
          <li key={v.fr} className="flex items-start gap-2 rounded-xl border border-line p-2.5">
            <SpeakButton text={v.fr} />
            <div className="min-w-0">
              <span lang="fr" className="font-semibold">
                {v.fr}
              </span>
              <span className="text-muted"> · {v.en}</span>
              {v.note && <p className="text-xs text-muted">{v.note}</p>}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function LessonTips({ lesson }: { lesson: PublicLesson }) {
  if (lesson.tips.length === 0) return null;
  return (
    <section className="space-y-2 rounded-xl border border-warn/40 bg-warn-soft p-4">
      <h3 className="font-semibold text-warn">Watch out</h3>
      <ul className="ml-5 list-disc space-y-1.5">
        {lesson.tips.map((t) => (
          <li key={t}>{t}</li>
        ))}
      </ul>
    </section>
  );
}

/** The whole lesson on one page: /learn/[key] and the "Lesson notes" drawer in a session. */
export function LessonContent({ lesson, headingLevel = 2 }: { lesson: PublicLesson; headingLevel?: 1 | 2 }) {
  return (
    <div className="space-y-6" data-testid="lesson-content">
      <LessonIntro lesson={lesson} as={headingLevel === 1 ? "h1" : "h2"} />
      <section className="space-y-3 text-[1.05rem] leading-relaxed">
        {lesson.explanation.map((p, i) => (
          <p key={i}>{p}</p>
        ))}
      </section>
      <LessonTable lesson={lesson} />
      <LessonExamples lesson={lesson} />
      <LessonVocabulary lesson={lesson} />
      <LessonTips lesson={lesson} />
    </div>
  );
}
