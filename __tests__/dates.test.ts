import { daysAgoKey, isDateInRange, monthsAgoKey, toLocalDateKey } from '../src/domain/dates';

describe('local date helpers', () => {
  it('uses the local calendar day, not the UTC day', () => {
    // 00:30 local time on 5 Jan: toISOString() would give 4 Jan in UTC+ zones (e.g. IST).
    const lateNight = new Date(2026, 0, 5, 0, 30);
    expect(toLocalDateKey(lateNight)).toBe('2026-01-05');
  });

  it('"last 7 days" includes today and the 6 days before it', () => {
    const now = new Date(2026, 0, 10, 0, 15);
    expect(daysAgoKey(0, now)).toBe('2026-01-10');
    expect(daysAgoKey(6, now)).toBe('2026-01-04');
  });

  it('subtracting a month clamps to the end of the shorter month', () => {
    expect(monthsAgoKey(1, new Date(2026, 2, 31))).toBe('2026-02-28');
    expect(monthsAgoKey(1, new Date(2028, 2, 31))).toBe('2028-02-29');
    expect(monthsAgoKey(12, new Date(2026, 5, 15))).toBe('2025-06-15');
  });

  it('range check is inclusive on both ends', () => {
    expect(isDateInRange('2026-01-01', '2026-01-01', '2026-01-31')).toBe(true);
    expect(isDateInRange('2026-01-31', '2026-01-01', '2026-01-31')).toBe(true);
    expect(isDateInRange('2026-02-01', '2026-01-01', '2026-01-31')).toBe(false);
    expect(isDateInRange(undefined, '2026-01-01', '2026-01-31')).toBe(false);
  });
});
