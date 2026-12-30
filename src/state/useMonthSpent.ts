import { useEffect, useState } from 'react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '../services/firebase';
import { cleanExpense } from '../data/clean';
import { dedupeExpenses, toPaise } from '../domain/balances';
import { todayKey } from '../domain/dates';
import { monthOf } from '../domain/pool';
import type { Expense } from '../domain/types';

/** What was spent this month, in rupees. */
export const monthSpent = (expenses: Expense[]): number => {
  const month = todayKey().slice(0, 7);
  return dedupeExpenses(expenses).filter(e => monthOf(e.date) === month).reduce((sum, e) => sum + (toPaise(e.amount) || 0), 0) / 100;
};

/**
 * This month's spending of one group, also while another one is open. Null until known.
 * Uses the same query as the open group, so Firestore shares the data and switching is instant.
 */
export function useMonthSpent(ownerId?: string | null, sessionId?: string | null): number | null {
  const [result, setResult] = useState<{ of: string; spent: number } | null>(null);
  const key = ownerId && sessionId ? `${ownerId}/${sessionId}` : null;
  useEffect(() => {
    if (!key) return;
    return onSnapshot(
      query(collection(db!, 'expenses'), where('userId', '==', ownerId), where('sessionId', '==', sessionId)),
      snap => {
        if (snap.metadata.fromCache && !snap.docs.length) return; // offline, not "nothing spent"
        setResult({ of: key, spent: monthSpent(snap.docs.map(d => cleanExpense(d.id, d.data()))) });
      },
      err => console.warn('[Firestore] Month total listener error:', err),
    );
  }, [key, ownerId, sessionId]);
  return result && result.of === key ? result.spent : null;
}
