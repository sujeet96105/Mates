// Pure balance / settlement calculations. No React or Firebase imports, so they are unit-testable.
//
// All money maths is done in integer paise (1/100 of a rupee) so that:
//  - every split adds up exactly to the expense amount (no lost or invented paise),
//  - balances across the group always sum to exactly 0,
//  - settlements clear every balance exactly.
import { POOL_NAME } from './types';
import type { Balance, Expense, Payment, SettlementItem, SummaryData } from './types';

/** True for expenses paid from the common pool (nobody paid from their own pocket). */
export const isPoolExpense = (e: Pick<Expense, 'paidBy'>): boolean => e.paidBy?.trim() === POOL_NAME;

const expenseKey = (e: Expense): string =>
  e.firestoreId || (e.id ? `id-${e.id}` : `${e.date}-${e.time}-${e.description}-${e.amount}-${e.paidBy}`);

/** Converts a rupee amount (number or numeric string) to integer paise. NaN for invalid input. */
export const toPaise = (amount: unknown): number => {
  const n = Number(amount);
  return Number.isFinite(n) ? Math.round(n * 100) : NaN;
};

const fromPaise = (paise: number): number => paise / 100;

/** Removes duplicate expenses (same Firestore ID, local ID, or identical content), keeping the first. */
export function dedupeExpenses(expenses: Expense[]): Expense[] {
  const uniqueMap = new Map<string, Expense>();
  expenses.forEach((e) => {
    const key = expenseKey(e);
    if (!uniqueMap.has(key)) {
      uniqueMap.set(key, e);
    }
  });
  return Array.from(uniqueMap.values());
}

/**
 * Splits `totalPaise` into `count` integer shares that add up exactly to the total.
 * The leftover paise (total % count) go one each to the first shares.
 * e.g. 10000 paise / 3 -> [3334, 3333, 3333]
 */
export function splitPaise(totalPaise: number, count: number): number[] {
  if (count <= 0) return [];
  const base = Math.floor(totalPaise / count);
  const remainder = totalPaise - base * count;
  return Array.from({ length: count }, (_, i) => base + (i < remainder ? 1 : 0));
}

/**
 * The people an expense is split between: payer first, then splitWith (trimmed, de-duplicated).
 * For a pool expense the pool itself is not a person, so only splitWith counts.
 */
export function getParticipants(expense: Expense, friends: string[]): string[] {
  const payer = expense.paidBy?.trim();
  if (!payer) return [];
  const splitWith = Array.isArray(expense.splitWith) ? expense.splitWith : [];
  // Empty splitWith means "everyone except the payer" (legacy data; new expenses store it explicitly).
  const others = (splitWith.length > 0 ? splitWith : friends.filter((f) => f.trim() !== payer))
    .map((name) => (typeof name === 'string' ? name.trim() : ''))
    .filter(Boolean);
  if (payer === POOL_NAME) return Array.from(new Set(others.filter((name) => name !== POOL_NAME)));
  return Array.from(new Set([payer, ...others]));
}

function forEachSplit(expenses: Expense[], friends: string[], visit: (names: string[], amount: number, shares: number[], expense: Expense) => void) {
  dedupeExpenses(expenses).forEach((expense) => {
    if (isPoolExpense(expense)) return; // settled through the pool, not between people
    const amountPaise = toPaise(expense.amount);
    if (!Number.isFinite(amountPaise) || amountPaise <= 0) return;
    const participants = getParticipants(expense, friends);
    if (participants.length === 0) return;

    visit(participants, amountPaise, splitPaise(amountPaise, participants.length), expense);
  });
}

// A repayment is a transfer, never a new expense. Subtract it only from
// the matching pair, even when either person also owes a third member.
export function directSettlements(expenses: Expense[], friends: string[], records: Payment[] = []): SettlementItem[] {
  const pairs = new Map<string, { first: string; second: string; net: number }>();
  const add = (debtor: string, payer: string, paise: number) => {
    const [first, second] = debtor < payer ? [debtor, payer] : [payer, debtor];
    const key = JSON.stringify([first, second]);
    const pair = pairs.get(key) ?? { first, second, net: 0 };
    pair.net += debtor === first ? paise : -paise;
    pairs.set(key, pair);
  };
  forEachSplit(expenses, friends, (names, _, shares) => {
    for (let i = 1; i < names.length; i++) add(names[i], names[0], shares[i]);
  });
  records.forEach(p => { if (!p.voidedAt) add(p.from, p.to, -p.paise); });
  const rows: SettlementItem[] = [];
  pairs.forEach(({ first, second, net }, key) => {
    if (net) rows.push({
      key, from: net > 0 ? first : second, to: net > 0 ? second : first,
      amount: fromPaise(Math.abs(net)),
    });
  });
  return rows.sort((a, b) => a.to.localeCompare(b.to) || a.from.localeCompare(b.from));
}

/**
 * Computes paid / owes / balance per person.
 * Each expense is split equally among the payer plus `splitWith`.
 *
 * Everyone in `friends` is included. People who appear in expenses but are no longer in
 * `friends` (e.g. a removed friend) are included too when their balance is not zero, so the
 * group total always balances instead of money silently disappearing.
 */
export function computeBalances(expenses: Expense[], friends: string[], records: Payment[] = []): SummaryData {
  const paid = new Map<string, number>();
  const owes = new Map<string, number>();
  const add = (map: Map<string, number>, name: string, paise: number) =>
    map.set(name, (map.get(name) ?? 0) + paise);

  forEachSplit(expenses, friends, (participants, amountPaise, shares) => {
    add(paid, participants[0], amountPaise);
    shares.forEach((share, i) => add(owes, participants[i], share));
  });

  const transfers = new Map<string, number>();
  records.forEach(p => {
    if (p.voidedAt) return;
    add(transfers, p.from, p.paise);
    add(transfers, p.to, -p.paise);
  });

  // No prototype: a person may be called "constructor" or "__proto__".
  const result: SummaryData = Object.create(null);
  const build = (name: string): Balance => {
    const p = paid.get(name) ?? 0;
    const o = owes.get(name) ?? 0;
    return { paid: fromPaise(p), owes: fromPaise(o), balance: fromPaise(p - o + (transfers.get(name) ?? 0)) };
  };

  friends.forEach((name) => {
    result[name] = build(name);
  });
  new Set([...paid.keys(), ...owes.keys(), ...transfers.keys()]).forEach((name) => {
    if (result[name] !== undefined) return;
    const b = build(name);
    if (b.balance !== 0) result[name] = b;
  });
  return result;
}

export function totalsFor(rows: SettlementItem[], name: string) {
  let incoming = 0, outgoing = 0;
  for (const row of rows) {
    if (row.from === name) outgoing += toPaise(row.amount);
    if (row.to === name) incoming += toPaise(row.amount);
  }
  return { incoming: incoming / 100, outgoing: outgoing / 100 };
}

export function breakdown(expenses: Expense[], friends: string[], records: Payment[], from: string, to: string) {
  const lines: { title: string; date: string; paise: number }[] = [];
  forEachSplit(expenses, friends, (names, _, shares, expense) => {
    const payer = names[0];
    if (payer !== from && payer !== to) return;
    const i = names.indexOf(payer === to ? from : to);
    if (i > 0 && shares[i]) lines.push({
      title: expense.description, date: expense.date, paise: payer === to ? shares[i] : -shares[i],
    });
  });
  for (const p of records) {
    if (p.voidedAt) continue;
    const sign = p.from === from && p.to === to ? -1 : p.from === to && p.to === from ? 1 : 0;
    if (sign) lines.push({ title: p.method + ' payment', date: p.date, paise: sign * p.paise });
  }
  return lines.sort((a, b) => b.date.localeCompare(a.date));
}
