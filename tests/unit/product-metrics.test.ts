import { describe, expect, it } from "vitest";

import { computeProductMetrics, startOf, type LearnerActivity } from "@/lib/domain/product-metrics";

const NOW = new Date("2026-12-20T12:00:00Z"); // a Sunday
const at = (day: string, hour = 10) => new Date(`${day}T${String(hour).padStart(2, "0")}:00:00Z`);

function learner(id: string, start: string, over: Partial<LearnerActivity> = {}): LearnerActivity {
  return {
    userId: id,
    accountCreatedAt: at(start),
    isGuest: true,
    profileCreatedAt: at(start),
    firstAnswerAt: null,
    completedSessions: 0,
    activeDays: [],
    ...over,
  };
}

describe("computeProductMetrics", () => {
  it("counts the funnel for learners who started in the window", () => {
    const m = computeProductMetrics(
      [
        learner("bounced", "2026-12-18", { profileCreatedAt: null }),
        learner("onboarded", "2026-12-18"),
        learner("answered", "2026-12-18", { firstAnswerAt: at("2026-12-18", 11), activeDays: ["2026-12-18"] }),
        learner("finished", "2026-12-18", { firstAnswerAt: at("2026-12-18", 11), completedSessions: 1, activeDays: ["2026-12-18"], isGuest: false }),
        learner("old", "2026-10-01", { firstAnswerAt: at("2026-10-01"), activeDays: ["2026-10-01"] }),
      ],
      NOW,
      28,
    );
    expect(m.funnel).toEqual({ started: 4, onboarded: 3, answered: 2, completedSession: 1, signedUp: 1 });
  });

  it("starts a signed-up guest at their profile date, not the later account date", () => {
    const converted = learner("c", "2026-12-10", { accountCreatedAt: at("2026-12-15"), isGuest: false, firstAnswerAt: at("2026-12-10", 11) });
    expect(startOf(converted)).toEqual(at("2026-12-10"));
    expect(computeProductMetrics([converted], NOW).activated).toEqual({ eligible: 1, count: 1, rate: 1 });
  });

  it("only counts a rate once its window is over", () => {
    const m = computeProductMetrics(
      [
        // Started today: no rate counts it yet.
        learner("today", "2026-12-20", { firstAnswerAt: at("2026-12-20", 11) }),
        // Started yesterday: activation is final, D1 (today) is not.
        learner("yesterday", "2026-12-19", { firstAnswerAt: at("2026-12-19", 11), activeDays: ["2026-12-19", "2026-12-20"] }),
        // Started 2 days ago and came back the next day.
        learner("returned", "2026-12-18", { firstAnswerAt: at("2026-12-18", 11), activeDays: ["2026-12-18", "2026-12-19"] }),
        // Started 10 days ago, answered only on day 3: not D1, but W1.
        learner("w1", "2026-12-10", { firstAnswerAt: at("2026-12-13"), activeDays: ["2026-12-13"] }),
      ],
      NOW,
    );
    expect(m.activated).toEqual({ eligible: 3, count: 2, rate: 2 / 3 });
    expect(m.d1).toEqual({ eligible: 2, count: 1, rate: 0.5 });
    expect(m.w1).toEqual({ eligible: 1, count: 1, rate: 1 });
  });

  it("reports null rates instead of 0% when nobody is eligible", () => {
    const m = computeProductMetrics([learner("new", "2026-12-20")], NOW);
    expect(m.d1).toEqual({ eligible: 0, count: 0, rate: null });
    expect(computeProductMetrics([], NOW).activated.rate).toBeNull();
  });

  it("groups cohorts by UTC week starting Monday, and counts daily and weekly active learners", () => {
    const m = computeProductMetrics(
      [
        learner("mon", "2026-12-14", { activeDays: ["2026-12-14", "2026-12-20", "2026-12-20"] }),
        learner("sun", "2026-12-13", { activeDays: ["2026-12-13", "2026-12-16"] }),
        learner("old", "2026-09-01", { activeDays: ["2026-12-19"] }),
      ],
      NOW,
    );
    expect(m.cohorts.map((c) => [c.weekStart, c.started])).toEqual([
      ["2026-12-07", 1],
      ["2026-12-14", 1],
    ]);
    expect(m.dailyActive.map((d) => d.day)).toEqual(["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-19", "2026-12-20"]);
    expect(m.dailyActive.map((d) => d.learners)).toEqual([1, 0, 1, 0, 0, 1, 1]);
    expect(m.weeklyActive).toBe(3);
  });
});
