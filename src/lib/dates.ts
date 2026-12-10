/** Calendar date in the server's local time zone (YYYY-MM-DD). */
export function localDate(now: Date): string {
  return now.toLocaleDateString("en-CA");
}
