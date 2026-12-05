// Date helpers that use the device's LOCAL calendar day.
// `new Date().toISOString().split('T')[0]` gives the UTC date, which is the previous day in India
// between 00:00 and 05:30 IST, so expenses logged late at night got yesterday's date.

const pad = (n: number) => String(n).padStart(2, '0');

/** YYYY-MM-DD for the given moment in the device's local time zone. */
export const toLocalDateKey = (d: Date = new Date()): string =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Today's local date as YYYY-MM-DD. */
export const todayKey = (): string => toLocalDateKey(new Date());

/** Local date `days` days before today, as YYYY-MM-DD. */
export const daysAgoKey = (days: number, from: Date = new Date()): string => {
  const d = new Date(from.getFullYear(), from.getMonth(), from.getDate() - days);
  return toLocalDateKey(d);
};

/**
 * Local date `months` months before `from`, clamped to the last day of the target month
 * (e.g. 31 March minus 1 month -> 28/29 February, not 3 March).
 */
export const monthsAgoKey = (months: number, from: Date = new Date()): string => {
  const target = new Date(from.getFullYear(), from.getMonth() - months, 1);
  const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  target.setDate(Math.min(from.getDate(), lastDay));
  return toLocalDateKey(target);
};

const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;

/** Normalizes a stored date (YYYY-MM-DD, other parseable string, or Date) to a local YYYY-MM-DD key. */
export const normalizeDateKey = (value: unknown): string | null => {
  if (typeof value === 'string') {
    if (DATE_KEY.test(value)) return value;
    const parsed = new Date(value);
    return isNaN(parsed.getTime()) ? null : toLocalDateKey(parsed);
  }
  if (value instanceof Date) return isNaN(value.getTime()) ? null : toLocalDateKey(value);
  return null;
};

/** True when `date` falls within [start, end] inclusive, compared as calendar days. */
export const isDateInRange = (date: unknown, start: string, end: string): boolean => {
  const key = normalizeDateKey(date);
  if (!key) return false;
  return key >= start && key <= end;
};
