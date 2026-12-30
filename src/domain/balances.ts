// Pure balance / settlement calculations. No React or Firebase imports, so they are unit-testable.
//
// All money maths is done in integer paise (1/100 of a rupee) so that:
//  - every split adds up exactly to the expense amount (no lost or invented paise),
//  - balances across the group always sum to exactly 0,
//  - settlements clear every balance exactly.
import { POOL_NAME } from './types';
import type { Balance, Expense, SettlementItem, SummaryData } from './types';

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

function forEachSplit(expenses: Expense[], friends: string[], visit: (names: string[], amount: number, shares: number[]) => void) {
  dedupeExpenses(expenses).forEach((expense) => {
    if (isPoolExpense(expense)) return; // settled through the pool, not between people
    const amountPaise = toPaise(expense.amount);
    if (!Number.isFinite(amountPaise) || amountPaise <= 0) return;
    const participants = getParticipants(expense, friends);
    if (participants.length === 0) return;

    visit(participants, amountPaise, splitPaise(amountPaise, participants.length));
  });
}

// Offset only reciprocal shares between the same two people.
export function directSettlements(expenses: Expense[], friends: string[]): SettlementItem[] {
  const pairs = new Map<string, { first: string; second: string; net: number }>();
  forEachSplit(expenses, friends, (names, _, shares) => {
    const payer = names[0];
    for (let i = 1; i < names.length; i++) {
      const debtor = names[i];
      const [first, second] = debtor < payer ? [debtor, payer] : [payer, debtor];
      const key = JSON.stringify([first, second]);
      const pair = pairs.get(key) ?? { first, second, net: 0 };
      pair.net += debtor === first ? shares[i] : -shares[i];
      pairs.set(key, pair);
    }
  });
  const rows: { key: string; from: string; to: string; amount: number }[] = [];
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
export function computeBalances(expenses: Expense[], friends: string[]): SummaryData {
  const paid = new Map<string, number>();
  const owes = new Map<string, number>();
  const add = (map: Map<string, number>, name: string, paise: number) =>
    map.set(name, (map.get(name) ?? 0) + paise);

  forEachSplit(expenses, friends, (participants, amountPaise, shares) => {
    add(paid, participants[0], amountPaise);
    shares.forEach((share, i) => add(owes, participants[i], share));
  });

  // No prototype: a person may be called "constructor" or "__proto__".
  const result: SummaryData = Object.create(null);
  const build = (name: string): Balance => {
    const p = paid.get(name) ?? 0;
    const o = owes.get(name) ?? 0;
    return { paid: fromPaise(p), owes: fromPaise(o), balance: fromPaise(p - o) };
  };

  friends.forEach((name) => {
    result[name] = build(name);
  });
  new Set([...paid.keys(), ...owes.keys()]).forEach((name) => {
    if (result[name] !== undefined) return;
    const b = build(name);
    if (b.balance !== 0) result[name] = b;
  });
  return result;
}

/**
 * Greedy settlement: largest debtor pays largest creditor until every balance is cleared.
 * Produces at most (people - 1) payments. Works in paise, so payments clear balances exactly.
 * Considers everyone in `summaryData` (not just `friends`), so removed friends still settle.
 */
export function computeSettlements(summaryData: SummaryData, _friends?: string[]): SettlementItem[] {
  const creditors: { name: string; amount: number }[] = [];
  const debtors: { name: string; amount: number }[] = [];
  Object.keys(summaryData).forEach((name) => {
    const paise = toPaise(summaryData[name]?.balance);
    if (paise > 0) creditors.push({ name, amount: paise });
    else if (paise < 0) debtors.push({ name, amount: -paise });
  });
  creditors.sort((a, b) => b.amount - a.amount);
  debtors.sort((a, b) => b.amount - a.amount);

  const settlementItems: SettlementItem[] = [];
  if (creditors.length > 0 && debtors.length > 0) {
    settlementItems.push({ text: 'Recommended Settlements', key: 'header' });
  } else {
    settlementItems.push({ text: 'No settlements needed at this time', key: 'no-settlements' });
  }

  let c = 0;
  let d = 0;
  while (c < creditors.length && d < debtors.length) {
    const creditor = creditors[c];
    const debtor = debtors[d];
    const amount = Math.min(creditor.amount, debtor.amount);
    settlementItems.push({
      key: `payment-${d}-${c}`,
      from: debtor.name,
      to: creditor.name,
      amount: fromPaise(amount),
    });
    creditor.amount -= amount;
    debtor.amount -= amount;
    if (creditor.amount === 0) c++;
    if (debtor.amount === 0) d++;
  }
  return settlementItems;
}
