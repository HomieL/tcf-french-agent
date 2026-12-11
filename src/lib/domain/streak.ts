/**
 * Study streak from the days a learner studied (YYYY-MM-DD, local). Pure.
 * The streak counts consecutive days ending today, or ending yesterday while today is still open.
 */
export function studyStreak(days: Iterable<string>, today: string): { current: number; studiedToday: boolean } {
  const set = new Set(days);
  const prev = (d: string) => {
    const t = new Date(`${d}T12:00:00Z`);
    t.setUTCDate(t.getUTCDate() - 1);
    return t.toISOString().slice(0, 10);
  };
  const studiedToday = set.has(today);
  let cursor = studiedToday ? today : prev(today);
  let current = 0;
  while (set.has(cursor)) {
    current++;
    cursor = prev(cursor);
  }
  return { current, studiedToday };
}
