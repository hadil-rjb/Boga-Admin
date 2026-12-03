/** Pure scheduling rules of the weekly strategy run (no Nest, no database) */

export const RUN_HOUR = 7; // Monday 07:00 workspace time

type Local = { date: string; weekday: number; hour: number };

/** The calendar date, ISO weekday (1 = Monday) and hour of an instant in a time zone */
function local(now: Date, tz: string): Local {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", weekday: "short" })
    .formatToParts(now).map((p) => [p.type, p.value]));
  const weekday = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(parts.weekday) + 1;
  return { date: `${parts.year}-${parts.month}-${parts.day}`, weekday, hour: Number(parts.hour) };
}

/** ISO 8601 week key of a YYYY-MM-DD date, e.g. '2026-W50' */
function weekKey(date: string, weekday: number): string {
  const thu = new Date(Date.parse(date + "T00:00:00Z") + (4 - weekday) * 86400000);
  const year = thu.getUTCFullYear();
  const week = Math.floor((thu.getTime() - Date.UTC(year, 0, 1)) / 86400000 / 7) + 1;
  return `${year}-W${String(week).padStart(2, "0")}`;
}

export const validTz = (tz: unknown): tz is string => {
  if (typeof tz !== "string" || !tz) return false;
  try { new Intl.DateTimeFormat("en-US", { timeZone: tz }); return true; } catch { return false; }
};

/** The ISO week to run for: this week once it is Monday 07:00 in `tz` (or any later day of it) and that week has not run yet; else null */
export function dueWeek(now: Date, tz: string, lastWeek?: string): string | null {
  const l = local(now, validTz(tz) ? tz : "Africa/Tunis");
  if (l.weekday === 1 && l.hour < RUN_HOUR) return null;
  const week = weekKey(l.date, l.weekday);
  return week === lastWeek ? null : week;
}
