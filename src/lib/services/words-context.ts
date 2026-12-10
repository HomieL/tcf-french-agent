import type { Db } from "@/lib/db/client";
import type { StartingLevel } from "@/lib/domain/curriculum";
import { BadRequestError } from "@/lib/errors";
import { currentPathLevel, loadPathState } from "./curriculum";
import { getProfile } from "./profile";

/** Where the learner is, for choosing which core words open up. */
export async function wordsContext(db: Db, userId: string) {
  const profile = await getProfile(db, userId);
  if (!profile) throw new BadRequestError("Complete onboarding first");
  const start = profile.startingLevel as StartingLevel;
  const state = await loadPathState(db, userId, start);
  return { start, currentLevel: currentPathLevel(state) };
}
