import Link from "next/link";
import { connection } from "next/server";

import { StartTaskButton } from "@/components/writing/start-task-button";
import { TCF_WRITING_TASKS, WRITING_TASK_PROVENANCE } from "@/lib/content/tcf-writing-tasks";
import { getDb } from "@/lib/db/client";
import { getOfficialRule } from "@/lib/services/official-rules";
import { listWritingHistory } from "@/lib/services/tcf-writing";
import { requireUser } from "@/lib/session";

const nclcText = (r: { low: number | null; high: number | null }) => {
  const f = (n: number | null) => (n === null ? "<4" : n === 10 ? "10+" : String(n));
  return r.low === r.high ? `NCLC ${f(r.low)}` : `NCLC ${f(r.low)}–${f(r.high)}`;
};

export default async function WritingPage() {
  await connection();
  const user = await requireUser();
  const db = await getDb();
  const rule = await getOfficialRule(db, "tcf_canada.ee.tasks");
  const history = await listWritingHistory(db, user.id, 10);

  return (
    <div className="space-y-8">
      <div className="space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight">TCF writing practice</h1>
        <p className="text-sm text-muted">
          The TCF Canada <em>expression écrite</em> has {rule.value.tasks.length} tasks in {rule.value.totalMinutes} minutes. Each try is checked
          against the official word range, then given a rubric estimate and line-by-line corrections.
        </p>
        <p className="text-xs text-muted">
          Format and word ranges:{" "}
          <a href={rule.sourceUrl} className="underline" target="_blank" rel="noreferrer">
            {rule.publisher}
          </a>
          , checked {rule.lastVerifiedAt}. {WRITING_TASK_PROVENANCE}
        </p>
      </div>

      {rule.value.tasks.map((t) => (
        <section key={t.task} className="space-y-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-semibold">
              Task {t.task} · {t.kind}
            </h2>
            <span className="text-sm text-muted tabular-nums">
              {t.minWords}–{t.maxWords} words
            </span>
          </div>
          <ul className="space-y-2">
            {TCF_WRITING_TASKS.filter((x) => x.task === t.task).map((x) => (
              <li key={x.key} className="card flex items-start justify-between gap-4 py-4">
                <div className="space-y-1">
                  <p className="font-medium">{x.title}</p>
                  <p className="line-clamp-2 text-sm text-muted">{x.prompt}</p>
                </div>
                <StartTaskButton taskKey={x.key} />
              </li>
            ))}
          </ul>
        </section>
      ))}

      <section className="space-y-3">
        <h2 className="font-semibold">Your recent tries</h2>
        {history.length === 0 ? (
          <p className="text-sm text-muted">No submissions yet.</p>
        ) : (
          <ul className="divide-y divide-line rounded-xl border border-line bg-surface text-sm" data-testid="writing-history">
            {history.map((h) => (
              <li key={h.exerciseId}>
                <Link href={`/writing/${h.exerciseId}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 hover:bg-surface-2">
                  <span className="font-medium">
                    Task {h.taskNumber} · {h.title}
                  </span>
                  <span className="text-muted tabular-nums">{h.wordCount} words</span>
                  <span className="ml-auto tabular-nums">
                    {h.verdict === "a1_non_atteint"
                      ? "A1 non atteint"
                      : h.verdict === "assessment_failed"
                        ? "Estimate unavailable"
                        : h.scoreRange && h.nclcRange
                          ? `${h.scoreRange.low}–${h.scoreRange.high}/20 · ${nclcText(h.nclcRange)}`
                          : ""}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
