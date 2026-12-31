import { dedupeExpenses, getParticipants, isPoolExpense, splitPaise, toPaise } from './balances';
import { SOLO_ID, SOLO_NAME, type Expense } from './types';

export type CleanupPlan = { originals: Expense[]; summaries: Expense[] };
export const CLEANUP_LIMIT = 180;

// Each summary uses the existing expense format so older clients can still calculate
// every pair. Combine only identical month, category, payer and ordered participants.
function compact(items: Expense[]): Expense[] {
  const first = items[0];
  const names = getParticipants(first, []);
  const shares = names.map(() => 0);
  let total = 0;
  for (const item of items) {
    const amount = toPaise(item.amount);
    total += amount;
    splitPaise(amount, names.length).forEach((part, i) => { shares[i] += part; });
  }
  if (!Number.isSafeInteger(total) || total >= 1e15) return [];
  const summaries: Expense[] = [];
  const add = (amount: number, count: number) => {
    if (!amount) return;
    summaries.push({
      userId: first.userId, sessionId: first.sessionId, paidBy: names[0],
      splitWith: names.slice(0, count), amount: amount / 100, category: first.category,
      date: items[items.length - 1].date, time: '', id: 0, archived: true,
      description: 'Monthly summary',
    });
  };
  if (splitPaise(total, names.length).every((p, i) => p === shares[i])) {
    add(total, names.length);
  } else {
    // Each split assigns extra paise to a prefix. Rebuild those exact shares
    // as equal layers rather than rounding the combined bill a second time.
    for (let i = names.length - 1; i >= 0; i--) {
      add((shares[i] - (shares[i + 1] ?? 0)) * (i + 1), i + 1);
    }
  }
  const check = names.map(() => 0);
  for (const row of summaries) {
    splitPaise(toPaise(row.amount), row.splitWith.length).forEach((p, i) => { check[i] += p; });
  }
  return check.every((p, i) => p === shares[i]) ? summaries : [];
}

// One bounded, atomic transaction per confirmation. No group/loan/pool writes.
// Legacy empty split lists depend on current membership, so never freeze them.
export function planCleanup(expenses: Expense[], uid: string, session: string, before: string | null): CleanupPlan {
  const originals: Expense[] = [];
  const summaries: Expense[] = [];
  const groups = new Map<string, Expense[]>();
  const sorted = dedupeExpenses(expenses).sort((a, b) => a.date.localeCompare(b.date));
  for (const e of sorted) {
    if (!e.firestoreId || e.archived || e.userId !== uid || e.sessionId !== session ||
        (before && e.date >= before) || isPoolExpense(e) || !e.splitWith.length ||
        !e.paidBy.trim() || !Number.isSafeInteger(toPaise(e.amount)) || toPaise(e.amount) <= 0) continue;
    const names = getParticipants(e, []);
    if (names.length > 100 || names.some(n => n.length > 200)) continue;
    if (session === SOLO_ID) {
      if (names.length === 1 && names[0] === SOLO_NAME) originals.push(e);
      if (originals.length === CLEANUP_LIMIT) break;
      continue;
    }
    const key = JSON.stringify([e.date.slice(0, 7), e.category, names]);
    const group = groups.get(key) ?? [];
    group.push(e);
    groups.set(key, group);
  }
  for (const group of groups.values()) {
    if (originals.length >= CLEANUP_LIMIT - 1) break;
    const items = group.slice(0, CLEANUP_LIMIT - originals.length);
    if (items.length < 2) continue;
    const rows = compact(items);
    if (!rows.length || rows.length >= items.length) continue;
    originals.push(...items);
    summaries.push(...rows);
  }
  return { originals, summaries };
}
