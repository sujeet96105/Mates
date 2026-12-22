// Common pool: roommates put money together each month and expenses are paid from it.
// Pure maths in integer paise, like balances.ts.
import type { Expense } from './types';
import { normalizeDateKey } from './dates';
import { dedupeExpenses, getParticipants, isPoolExpense, splitPaise, toPaise } from './balances';

export interface Contribution {
  id: string;
  name: string;
  amount: number;
  /** YYYY-MM: the month this money is for. */
  month: string;
  date: string;
  createdAt: number;
}

export interface PoolMember {
  name: string;
  contributed: number;
  /** This person's share of everything paid from the pool. */
  used: number;
  /** Equal part of the leftover money this person gets back. */
  returned: number;
  /** Equal part of the shortage this person still has to add. */
  extra: number;
}

export interface PoolMonth {
  month: string;
  contributed: number;
  spent: number;
  /** Money still in the pool; 0 when overspent. */
  left: number;
  /** How much more was spent than collected; 0 when there is money left. */
  shortage: number;
  members: PoolMember[];
}

const MONTH = /^(\d{4})-(\d{2})$/;

export const monthOf = (date: unknown): string | null => normalizeDateKey(date)?.slice(0, 7) ?? null;

export const shiftMonth = (month: string, by: number): string => {
  const m = MONTH.exec(month);
  if (!m) return month;
  const d = new Date(Number(m[1]), Number(m[2]) - 1 + by, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export const monthLabel = (month: string): string => {
  const m = MONTH.exec(month);
  return m ? `${MONTH_NAMES[Number(m[2]) - 1]} ${m[1]}` : month;
};

/**
 * Totals for one month.
 *  - Leftover money is returned equally to everyone who contributed that month.
 *  - A shortage is shared equally by everyone who contributed or used the pool.
 */
export function computePoolMonth(
  expenses: Expense[],
  contributions: Contribution[],
  friends: string[],
  month: string,
): PoolMonth {
  const put = new Map<string, number>();
  const used = new Map<string, number>();
  const add = (map: Map<string, number>, name: string, paise: number) => map.set(name, (map.get(name) ?? 0) + paise);

  let contributed = 0;
  contributions.forEach(c => {
    const paise = toPaise(c.amount);
    if (c.month !== month || !Number.isFinite(paise) || paise <= 0) return;
    contributed += paise;
    add(put, c.name, paise);
  });

  let spent = 0;
  dedupeExpenses(expenses).forEach(e => {
    const paise = toPaise(e.amount);
    if (!isPoolExpense(e) || monthOf(e.date) !== month || !Number.isFinite(paise) || paise <= 0) return;
    spent += paise;
    const people = getParticipants(e, friends);
    splitPaise(paise, people.length).forEach((share, i) => add(used, people[i], share));
  });

  const left = Math.max(0, contributed - spent);
  const shortage = Math.max(0, spent - contributed);
  const names = Array.from(new Set([...friends, ...put.keys(), ...used.keys()]));
  const equalParts = (total: number, among: string[]) => {
    const parts = splitPaise(total, among.length);
    return new Map(among.map((name, i) => [name, parts[i]]));
  };
  const returned = equalParts(left, names.filter(n => put.has(n)));
  const involved = names.filter(n => put.has(n) || used.has(n));
  const extra = equalParts(shortage, involved);

  return {
    month,
    contributed: contributed / 100,
    spent: spent / 100,
    left: left / 100,
    shortage: shortage / 100,
    members: names.map(name => ({
      name,
      contributed: (put.get(name) ?? 0) / 100,
      used: (used.get(name) ?? 0) / 100,
      returned: (returned.get(name) ?? 0) / 100,
      extra: (extra.get(name) ?? 0) / 100,
    })),
  };
}
