import { redirect } from "next/navigation";
import { connection } from "next/server";

import { WordTrainer } from "@/components/word-trainer";
import { getDb } from "@/lib/db/client";
import { getProfile } from "@/lib/services/profile";
import { dueWords, getWordsOverview } from "@/lib/services/vocab";
import { wordsContext } from "@/lib/services/words-context";
import { requireUser } from "@/lib/session";

export default async function WordsPage() {
  await connection();
  const user = await requireUser();
  const db = await getDb();
  if (!(await getProfile(db, user.id))) redirect("/onboarding");
  const now = new Date();
  const ctx = await wordsContext(db, user.id);
  const overview = await getWordsOverview(db, user.id, ctx.start, ctx.currentLevel, now);
  const due = await dueWords(db, user.id, now);
  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Words</h1>
        <p className="text-sm text-muted">
          Flashcards with spaced repetition: each word comes back just before you would forget it. Listen, try to recall the meaning, then say
          how well you knew it.
        </p>
      </div>
      <WordTrainer initialOverview={overview} initialDue={due} />
    </div>
  );
}
