import { useEffect, useState } from 'react';
import { dedupeExpenses, toPaise } from '../domain/balances';
import { todayKey } from '../domain/dates';
import { monthOf } from '../domain/pool';
import type { Expense } from '../domain/types';

/** What was spent this month, in rupees. */
export const monthSpent = (expenses: Expense[]): number => {
  const month = todayKey().slice(0, 7);
  return dedupeExpenses(expenses).filter(e => monthOf(e.date) === month).reduce((sum, e) => sum + (toPaise(e.amount) || 0), 0) / 100;
};

// Reuse the active wallet's listener. Never subscribe to the other wallet's
// entire history just for its preview. Keep only the last observed monthly total.
export function useMonthSpent(ownerId: string | null | undefined, sessionId: string | null | undefined, active: Expense[] | null) {
  const [last, setLast] = useState<{ key: string; spent: number } | null>(null);
  const key = ownerId && sessionId ? JSON.stringify([ownerId, sessionId, todayKey().slice(0, 7)]) : null;
  useEffect(() => {
    if (!key) setLast(null);
    else if (active) setLast({ key, spent: monthSpent(active) });
  }, [key, active]);
  return last && last.key === key ? last.spent : null;
}
