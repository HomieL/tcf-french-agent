/**
 * Product metrics (activation, retention) computed from what the app already stores: no event
 * tracking, no client script. Pure: the service layer loads one `LearnerActivity` per user.
 *
 * Definitions (all days are UTC calendar days):
 * - start: the earlier of account creation and profile creation. A guest who signs up keeps their
 *   profile (it moves to the new account), so the profile date is when they really started.
 * - active day: a day with at least one learning action: an answer submitted, a review done, or a
 *   TCF writing task submitted. Planning a session or editing the profile does not count.
 * - activated: answered an exercise or submitted a writing task on their start day.
 * - D1 retained: active on the day after the start day. W1 retained: active on any of days 1–7.
 *   A learner counts toward a rate only once its whole window is in the past (eligible), so a
 *   learner who started yesterday never drags D1 down before today is over.
 */

export interface LearnerActivity {
  userId: string;
  accountCreatedAt: Date;
  /** Still a guest (never signed up). */
  isGuest: boolean;
  profileCreatedAt: Date | null;
  /** First answer or writing-task submission. */
  firstAnswerAt: Date | null;
  completedSessions: number;
  /** UTC days (YYYY-MM-DD) with a learning action, any order, duplicates allowed. */
  activeDays: string[];
}

export interface Rate {
  /** Learners whose measurement window has fully passed. */
  eligible: number;
  /** Of those, how many met the condition. */
  count: number;
  /** count / eligible, or null when nobody is eligible yet. */
  rate: number | null;
}

export interface CohortRow {
  /** Monday (UTC) of the week the learners started. */
  weekStart: string;
  started: number;
  activated: Rate;
  d1: Rate;
  w1: Rate;
}

export interface ProductMetrics {
  asOf: string;
  windowDays: number;
  funnel: {
    started: number;
    onboarded: number;
    answered: number;
    completedSession: number;
    signedUp: number;
  };
  activated: Rate;
  d1: Rate;
  w1: Rate;
  /** Distinct active learners on each of the last 7 days, oldest first. */
  dailyActive: { day: string; learners: number }[];
  /** Distinct learners active in the last 7 days (including today). */
  weeklyActive: number;
  cohorts: CohortRow[];
}

const DAY_MS = 86_400_000;

export function utcDay(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function addDays(day: string, n: number): string {
  return utcDay(new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY_MS));
}

function weekStart(day: string): string {
  const dow = new Date(`${day}T00:00:00Z`).getUTCDay(); // 0 = Sunday
  return addDays(day, -((dow + 6) % 7));
}

export function startOf(a: LearnerActivity): Date {
  return a.profileCreatedAt && a.profileCreatedAt < a.accountCreatedAt ? a.profileCreatedAt : a.accountCreatedAt;
}

function rate(count: number, eligible: number): Rate {
  return { eligible, count, rate: eligible === 0 ? null : count / eligible };
}

interface Outcome {
  startDay: string;
  activated: boolean;
  d1Eligible: boolean;
  d1: boolean;
  w1Eligible: boolean;
  w1: boolean;
}

function outcome(a: LearnerActivity, today: string): Outcome {
  const startDay = utcDay(startOf(a));
  const active = new Set(a.activeDays);
  const w1Days = Array.from({ length: 7 }, (_, i) => addDays(startDay, i + 1));
  return {
    startDay,
    // The start day is over once today is later; until then activation can still happen.
    activated: a.firstAnswerAt !== null && utcDay(a.firstAnswerAt) === startDay,
    d1Eligible: addDays(startDay, 1) < today,
    d1: active.has(addDays(startDay, 1)),
    w1Eligible: addDays(startDay, 7) < today,
    w1: w1Days.some((d) => active.has(d)),
  };
}

function rates(outcomes: Outcome[], today: string) {
  const activatedEligible = outcomes.filter((o) => o.startDay < today);
  const d1 = outcomes.filter((o) => o.d1Eligible);
  const w1 = outcomes.filter((o) => o.w1Eligible);
  return {
    activated: rate(activatedEligible.filter((o) => o.activated).length, activatedEligible.length),
    d1: rate(d1.filter((o) => o.d1).length, d1.length),
    w1: rate(w1.filter((o) => o.w1).length, w1.length),
  };
}

/**
 * Metrics for learners who started within the last `windowDays` days (funnel, rates, cohorts), plus
 * daily/weekly active counts over everyone in `all`.
 */
export function computeProductMetrics(all: LearnerActivity[], now: Date, windowDays = 28): ProductMetrics {
  const today = utcDay(now);
  const firstDay = addDays(today, -(windowDays - 1));
  const learners = all.filter((a) => utcDay(startOf(a)) >= firstDay && startOf(a) <= now);
  const outcomes = learners.map((a) => outcome(a, today));

  const byWeek = new Map<string, Outcome[]>();
  for (const o of outcomes) {
    const w = weekStart(o.startDay);
    byWeek.set(w, [...(byWeek.get(w) ?? []), o]);
  }
  const cohorts = [...byWeek.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([w, os]) => ({ weekStart: w, started: os.length, ...rates(os, today) }));

  const last7 = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));
  const activeSets = all.map((a) => new Set(a.activeDays));
  const dailyActive = last7.map((day) => ({ day, learners: activeSets.filter((s) => s.has(day)).length }));
  const weeklyActive = activeSets.filter((s) => last7.some((d) => s.has(d))).length;

  return {
    asOf: now.toISOString(),
    windowDays,
    funnel: {
      started: learners.length,
      onboarded: learners.filter((a) => a.profileCreatedAt !== null).length,
      answered: learners.filter((a) => a.firstAnswerAt !== null).length,
      completedSession: learners.filter((a) => a.completedSessions > 0).length,
      signedUp: learners.filter((a) => !a.isGuest).length,
    },
    ...rates(outcomes, today),
    dailyActive,
    weeklyActive,
    cohorts,
  };
}
