import { parseParagraph } from "@/lib/content/rich-text";
import type { PublicLesson } from "@/lib/services/curriculum";
import { AlertIcon, BookIcon, CardsIcon, ChatIcon, PencilIcon, TableIcon, TargetIcon } from "./icons";
import { RichBody, RichInline } from "./rich-text";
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

/** The lesson as a sequence of short cards: overview, one card per rule, then table, examples, words, pitfalls. */
export type LearnPart = { part: "intro" } | { part: "explain"; index: number } | { part: "table" } | { part: "examples" } | { part: "vocab" } | { part: "tips" };

export function learnParts(lesson: PublicLesson): LearnPart[] {
  const out: LearnPart[] = [{ part: "intro" }];
  lesson.explanation.forEach((_, index) => out.push({ part: "explain", index }));
  if (lesson.table) out.push({ part: "table" });
  out.push({ part: "examples" });
  if (lesson.vocabulary.length) out.push({ part: "vocab" });
  if (lesson.tips.length) out.push({ part: "tips" });
  return out;
}

export function ruleTitle(lesson: PublicLesson, index: number): string {
  return parseParagraph(lesson.explanation[index] ?? "").title ?? `Rule ${index + 1}`;
}

export function learnPartTitle(lesson: PublicLesson, p: LearnPart): string {
  switch (p.part) {
    case "intro":
      return "Overview";
    case "explain":
      return ruleTitle(lesson, p.index);
    case "table":
      return lesson.table?.caption ?? "Table";
    case "examples":
      return "Examples";
    case "vocab":
      return "Words and phrases";
    case "tips":
      return "Watch out";
  }
}

export function LessonIntro({ lesson, as = "h2", compact = false }: { lesson: PublicLesson; as?: "h1" | "h2"; compact?: boolean }) {
  const H = as;
  return (
    <header className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="chip bg-accent-soft text-accent">{lesson.level}</span>
        <span className="chip">{CATEGORY_LABEL[lesson.category] ?? lesson.category}</span>
        <span className="text-xs text-muted">
          Unit {lesson.unitNumber} · {lesson.unitTitle}
        </span>
      </div>
      <div className="space-y-1">
        <H lang="fr" className={`font-semibold tracking-tight text-balance ${compact ? "text-2xl" : "text-3xl sm:text-4xl"}`}>
          {lesson.title}
        </H>
        <p className={compact ? "text-muted" : "text-lg text-muted"}>{lesson.titleEn}</p>
      </div>
      <div className="flex gap-3 rounded-2xl bg-accent-soft p-4">
        <TargetIcon className="mt-0.5 h-5 w-5 shrink-0 text-accent" />
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-accent">Goal</p>
          <p className="font-medium text-text">{lesson.goal}</p>
        </div>
      </div>
    </header>
  );
}

/** What the lesson holds, in order: the learner sees the whole path before the first card. */
export function LessonOverview({ lesson, checkRules }: { lesson: PublicLesson; checkRules?: Set<number> }) {
  const rows: { icon: React.ReactNode; label: React.ReactNode }[] = [
    ...lesson.explanation.map((_, i) => ({
      icon: <span className="text-xs font-bold tabular-nums">{i + 1}</span>,
      label: (
        <span className="flex flex-wrap items-center gap-x-2">
          {ruleTitle(lesson, i)}
          {checkRules?.has(i) && (
            <span className="chip">
              <PencilIcon className="h-3 w-3" /> quick check
            </span>
          )}
        </span>
      ),
    })),
    ...(lesson.table ? [{ icon: <TableIcon className="h-4 w-4" />, label: lesson.table.caption }] : []),
    { icon: <ChatIcon className="h-4 w-4" />, label: `${lesson.examples.length} examples to listen to` },
    ...(lesson.vocabulary.length ? [{ icon: <CardsIcon className="h-4 w-4" />, label: `${lesson.vocabulary.length} words, added to your flashcards` }] : []),
    ...(lesson.tips.length ? [{ icon: <AlertIcon className="h-4 w-4" />, label: `${lesson.tips.length} common mistakes to avoid` }] : []),
    { icon: <PencilIcon className="h-4 w-4" />, label: `A final quiz: ${lesson.practiceCount - (checkRules?.size ?? 0)}+ questions, each one explained` },
  ];
  return (
    <section className="space-y-3" data-testid="lesson-overview">
      <h3 className="eyebrow">In this lesson</h3>
      <ol className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
        {rows.map((r, i) => (
          <li key={i} className="flex items-center gap-3 px-4 py-3">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-surface-2 text-muted">{r.icon}</span>
            <span>{r.label}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** One rule: its heading and its body, with French highlighted and lists shown as a glossary. */
export function RuleCard({ lesson, index, size = "md", as = "h3" }: { lesson: PublicLesson; index: number; size?: "md" | "lg"; as?: "h2" | "h3" }) {
  const { title, body } = parseParagraph(lesson.explanation[index] ?? "");
  const H = as;
  const total = lesson.explanation.length;
  return (
    <section className="space-y-3" data-testid="rule">
      <p className="eyebrow">
        Rule {index + 1} of {total}
      </p>
      <H className={`font-semibold tracking-tight text-balance ${size === "lg" ? "text-2xl sm:text-3xl" : "text-xl"}`}>{title ?? `Rule ${index + 1}`}</H>
      <div className={size === "lg" ? "card p-6 sm:p-7" : ""}>
        <RichBody text={body} className={size === "lg" ? "text-lg leading-relaxed" : "leading-relaxed"} />
      </div>
    </section>
  );
}

export function LessonTable({ lesson }: { lesson: PublicLesson }) {
  if (!lesson.table) return null;
  return (
    <section className="space-y-3">
      <h3 className="text-xl font-semibold">{lesson.table.caption}</h3>
      <div className="overflow-x-auto rounded-2xl border border-line bg-surface">
        <table className="w-full text-[0.95rem]">
          <thead className="bg-surface-2 text-left">
            <tr>
              {lesson.table.head.map((h) => (
                <th key={h} scope="col" className="px-4 py-2.5 text-xs font-semibold uppercase tracking-wider text-muted">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {lesson.table.rows.map((row, i) => (
              <tr key={i} className="border-t border-line">
                {row.map((cell, j) =>
                  j === 0 ? (
                    <th key={j} scope="row" className="px-4 py-2.5 text-left align-top font-semibold">
                      {cell}
                    </th>
                  ) : (
                    <td key={j} className="px-4 py-2.5 align-top">
                      {cell}
                    </td>
                  ),
                )}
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
    <section className="space-y-3">
      <h3 className="text-xl font-semibold">Examples</h3>
      <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
        {lesson.examples.map((e) => (
          <li key={e.fr} className="flex items-start gap-3 px-4 py-3">
            <SpeakButton text={e.fr} />
            <div className="min-w-0">
              <p lang="fr" className="text-lg font-semibold leading-snug">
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
    <section className="space-y-3">
      <div className="space-y-1">
        <h3 className="text-xl font-semibold">Words and phrases</h3>
        <p className="text-sm text-muted">These become flashcards on the Words page.</p>
      </div>
      <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {lesson.vocabulary.map((v) => (
          <li key={v.fr} className="flex items-start gap-2 rounded-xl border border-line bg-surface px-3 py-2.5">
            <SpeakButton text={v.fr} />
            <div className="min-w-0">
              <p lang="fr" className="font-semibold">
                {v.fr}
              </p>
              <p className="text-sm text-muted">{v.en}</p>
              {v.note && <p className="mt-0.5 text-xs text-muted">{v.note}</p>}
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
    <section className="space-y-3">
      <h3 className="flex items-center gap-2 text-xl font-semibold">
        <AlertIcon className="h-5 w-5 text-warn" /> Watch out
      </h3>
      <ul className="space-y-2.5">
        {lesson.tips.map((t) => (
          <li key={t} className="rounded-xl border-l-4 border-warn bg-warn-soft px-4 py-3 leading-relaxed">
            <RichInline text={t} />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The whole lesson on one page: /learn/[key] and the "Lesson notes" panel in a session. */
export function LessonContent({ lesson, headingLevel = 2, compact = false }: { lesson: PublicLesson; headingLevel?: 1 | 2; compact?: boolean }) {
  return (
    <div className={compact ? "space-y-8 text-[0.95rem]" : "space-y-10"} data-testid="lesson-content">
      <LessonIntro lesson={lesson} as={headingLevel === 1 ? "h1" : "h2"} compact={compact} />
      <section className="space-y-3">
        <h3 className="flex items-center gap-2 text-xl font-semibold">
          <BookIcon className="h-5 w-5 text-accent" /> The rules
        </h3>
        <ol className={compact ? "space-y-6" : "space-y-4"}>
          {lesson.explanation.map((p, i) => {
            const { title, body } = parseParagraph(p);
            return (
              <li key={i} id={compact ? undefined : `rule-${i + 1}`} className={compact ? "space-y-2" : "scroll-mt-24 space-y-3 rounded-2xl border border-line bg-surface p-5"}>
                <h4 className="flex items-start gap-3 text-lg font-semibold">
                  <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-bold text-on-accent">{i + 1}</span>
                  {title ?? `Rule ${i + 1}`}
                </h4>
                <RichBody text={body} className={`leading-relaxed ${compact ? "" : "pl-9"}`} />
              </li>
            );
          })}
        </ol>
      </section>
      {lesson.table && (
        <div id="table" className="scroll-mt-24">
          <LessonTable lesson={lesson} />
        </div>
      )}
      <div id="examples" className="scroll-mt-24">
        <LessonExamples lesson={lesson} />
      </div>
      {lesson.vocabulary.length > 0 && (
        <div id="words" className="scroll-mt-24">
          <LessonVocabulary lesson={lesson} />
        </div>
      )}
      {lesson.tips.length > 0 && (
        <div id="watch-out" className="scroll-mt-24">
          <LessonTips lesson={lesson} />
        </div>
      )}
    </div>
  );
}

/** "On this page" links for the full lesson page. */
export function LessonToc({ lesson }: { lesson: PublicLesson }) {
  const links: [string, string][] = [
    ...lesson.explanation.map((_, i): [string, string] => [`#rule-${i + 1}`, `${i + 1}. ${ruleTitle(lesson, i)}`]),
    ...(lesson.table ? [["#table", lesson.table.caption] as [string, string]] : []),
    ["#examples", "Examples"],
    ...(lesson.vocabulary.length ? [["#words", "Words and phrases"] as [string, string]] : []),
    ...(lesson.tips.length ? [["#watch-out", "Watch out"] as [string, string]] : []),
  ];
  return (
    <nav aria-label="On this page" className="space-y-2">
      <p className="eyebrow">On this page</p>
      <ul className="space-y-0.5 border-l border-line text-sm">
        {links.map(([href, label]) => (
          <li key={href}>
            <a href={href} className="-ml-px block border-l-2 border-transparent py-1 pl-3 text-muted hover:border-accent hover:text-text">
              {label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
