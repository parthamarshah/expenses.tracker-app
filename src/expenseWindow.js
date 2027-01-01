// Loads expenses a window at a time instead of the whole history. The app opens with
// roughly the last 180 days; older months are fetched on demand. This also avoids
// Supabase's per-request row cap, which silently drops the oldest rows once an account
// outgrows it.

import { dbToExp } from "./supabase";

const MONTHS_PER_STEP = 6; // 181-184 days, always whole months

// Windows start on the 1st of a month so no month is ever half loaded. Six whole months
// is also exactly how far back Mindful Insights looks (see learnEssentialSigs).
export const defaultWindowStart = (now = new Date()) =>
  new Date(now.getFullYear(), now.getMonth() - MONTHS_PER_STEP, 1).getTime();

export const previousWindowStart = (startMs) => {
  const d = new Date(startMs);
  return new Date(d.getFullYear(), d.getMonth() - MONTHS_PER_STEP, 1).getTime();
};

// Window start meaning "nothing is loaded": every period then counts as incomplete.
// Used when the first load fails, so an empty list is never taken for a full one.
export const NOTHING_LOADED = new Date(9999, 0, 1).getTime();

// [start, end) of a history/insights period, in ms. Same period shape as inPeriodFor.
export const periodBounds = (period) => {
  if (period.scope === "year") {
    return { start: new Date(period.year, 0, 1).getTime(), end: new Date(period.year + 1, 0, 1).getTime() };
  }
  if (period.scope === "week") {
    const [y, m, d] = period.weekStart.split("-").map(Number);
    return { start: new Date(y, m - 1, d).getTime(), end: new Date(y, m - 1, d + 7).getTime() };
  }
  return { start: new Date(period.year, period.month, 1).getTime(), end: new Date(period.year, period.month + 1, 1).getTime() };
};

const byNewest = (a, b) => new Date(b.date) - new Date(a.date);

// Adds fetched rows to the list. Rows already on screen win, so an optimistic edit isn't
// overwritten by an older copy of the same row.
export const mergeExpenses = (current, fetched) => {
  const seen = new Set(current.map(e => e.id));
  return [...current, ...fetched.filter(e => !seen.has(e.id))].sort(byNewest);
};

// Replaces everything a refetch from startMs covers, and keeps older plain rows that an
// overlapping "load older" brought in. Trip and uncategorized rows are always refetched
// in full (see fetchExpenses), so they are never carried over.
export const replaceWindow = (current, fetched, startMs) => {
  const older = current.filter(e =>
    new Date(e.date).getTime() < startMs && !e.tripId && e.category !== "uncategorized");
  return mergeExpenses(fetched, older);
};

const PAGE = 500;

// Fetches the user's expenses dated in [fromMs, beforeMs), newest first, in pages.
// With includeAlways, trip and uncategorized rows come back whatever their date:
// trip totals and the "can this trip be deleted" check need every trip row, and the
// "N expenses need a category" count must not shrink just because rows are old.
// Returns { data, error }; any failed page fails the whole fetch so a partial list is
// never mistaken for a complete one.
export async function fetchExpenses(supabase, userId, { fromMs, beforeMs = null, includeAlways = false }) {
  const fromISO = new Date(fromMs).toISOString();
  const rows = new Map(); // by id: an insert between pages can repeat a row
  for (let offset = 0; ; offset += PAGE) {
    let q = supabase.from("expenses").select("*").eq("user_id", userId);
    q = includeAlways
      ? q.or(`date.gte."${fromISO}",trip_id.not.is.null,category.eq.uncategorized`)
      : q.gte("date", fromISO);
    if (beforeMs !== null) q = q.lt("date", new Date(beforeMs).toISOString());
    const { data, error } = await q
      .order("date", { ascending: false })
      .order("id", { ascending: false })
      .range(offset, offset + PAGE - 1);
    if (error) return { data: null, error };
    data.forEach(r => rows.set(r.id, dbToExp(r)));
    if (data.length < PAGE) return { data: [...rows.values()], error: null };
  }
}
