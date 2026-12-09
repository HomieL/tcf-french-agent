import { notFound } from "next/navigation";
import { connection } from "next/server";

import { WritingRunner } from "@/components/writing/writing-runner";
import { getDb } from "@/lib/db/client";
import { NotFoundError } from "@/lib/errors";
import { getWritingTaskView } from "@/lib/services/tcf-writing";
import { requireUser } from "@/lib/session";

export default async function WritingTaskPage({ params }: PageProps<"/writing/[exerciseId]">) {
  await connection();
  const user = await requireUser();
  const { exerciseId } = await params;
  const view = await getWritingTaskView(await getDb(), user.id, exerciseId).catch((err) => {
    if (err instanceof NotFoundError) return null;
    throw err;
  });
  if (!view) notFound();
  return <WritingRunner view={view} />;
}
