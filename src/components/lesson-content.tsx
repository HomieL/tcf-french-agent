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

/** The teaching part of a lesson (no practice). Used on /learn/[key] and inside a session's lesson block. */
export function LessonContent({ lesson, headingLevel = 2 }: { lesson: PublicLesson; headingLevel?: 1 | 2 }) {
  const H = headingLevel === 1 ? "h1" : "h2";
  return (
    <div className="space-y-6" data-testid="lesson-content">
      <header className="space-y-2">
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
          <span className="chip">{lesson.level}</span>
          <span className="chip">{CATEGORY_LABEL[lesson.category] ?? lesson.category}</span>
          <span>
            Unit {lesson.unitNumber} · {lesson.unitTitle}
          </span>
        </div>
        <H className={headingLevel === 1 ? "text-2xl font-semibold tracking-tight" : "text-xl font-semibold"}>{lesson.title}</H>
        <p className="text-sm text-muted">{lesson.titleEn}</p>
        <p className="rounded-lg bg-accent-soft p-3 text-sm text-accent">{lesson.goal}</p>
      </header>

      <section className="space-y-3 leading-relaxed">
        {lesson.explanation.map((p, i) => (
          <p key={i}>{p}</p>
        ))}
      </section>

      {lesson.table && (
        <section className="space-y-2">
          <h3 className="font-semibold">{lesson.table.caption}</h3>
          <div className="overflow-x-auto rounded-lg border border-line">
            <table className="w-full text-sm">
              <thead className="bg-surface-2 text-left">
                <tr>
                  {lesson.table.head.map((h) => (
                    <th key={h} className="px-3 py-2 font-medium">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {lesson.table.rows.map((row, i) => (
                  <tr key={i} className="border-t border-line">
                    {row.map((cell, j) => (
                      <td key={j} className="px-3 py-2 align-top">
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section className="space-y-2">
        <h3 className="font-semibold">Examples</h3>
        <ul className="space-y-2">
          {lesson.examples.map((e) => (
            <li key={e.fr} className="flex items-start gap-2">
              <SpeakButton text={e.fr} />
              <div>
                <p lang="fr" className="font-medium">
                  {e.fr}
                </p>
                <p className="text-sm text-muted">{e.en}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>

      {lesson.vocabulary.length > 0 && (
        <section className="space-y-2">
          <h3 className="font-semibold">Words and phrases</h3>
          <ul className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
            {lesson.vocabulary.map((v) => (
              <li key={v.fr} className="flex items-start gap-2 text-sm">
                <SpeakButton text={v.fr} />
                <div>
                  <span lang="fr" className="font-medium">
                    {v.fr}
                  </span>
                  <span className="text-muted"> · {v.en}</span>
                  {v.note && <p className="text-xs text-muted">{v.note}</p>}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {lesson.tips.length > 0 && (
        <section className="space-y-2 rounded-lg border border-warn bg-warn-soft p-3 text-sm">
          <h3 className="font-semibold text-warn">Watch out</h3>
          <ul className="ml-5 list-disc space-y-1">
            {lesson.tips.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
