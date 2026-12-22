import { computePoolMonth, monthLabel, monthOf, shiftMonth, type Contribution } from '../src/domain/pool';
import { computeBalances } from '../src/domain/balances';
import { formatMoney, cleanAmountInput } from '../src/domain/money';
import { loanRemaining, sortLoans, totalPending, type Loan } from '../src/domain/loans';
import { POOL_NAME, type Expense } from '../src/domain/types';

const friends = ['Aman', 'Rahul', 'Sahil', 'Vikas'];
const put = (name: string, amount: number, month = '2026-12'): Contribution =>
  ({ id: `${name}-${amount}-${month}`, name, amount, month, date: `${month}-01`, createdAt: 1 });
const exp = (id: number, amount: number, splitWith: string[], paidBy = POOL_NAME, date = '2026-12-10'): Expense =>
  ({ id, description: 'x', amount, paidBy, splitWith, date, time: '', category: 'Other' });
const sum = (n: number[]) => Math.round(n.reduce((a, b) => a + b, 0) * 100) / 100;

describe('computePoolMonth', () => {
  it('returns the leftover equally even when shares differ', () => {
    const r = computePoolMonth(
      [exp(1, 14000, friends), exp(2, 3000, ['Rahul', 'Sahil', 'Vikas'])],
      friends.map(f => put(f, 5000)), friends, '2026-12');
    expect(r).toMatchObject({ contributed: 20000, spent: 17000, left: 3000, shortage: 0 });
    expect(r.members.map(m => m.used)).toEqual([3500, 4500, 4500, 4500]);
    expect(r.members.map(m => m.returned)).toEqual([750, 750, 750, 750]);
  });

  it('ignores own-pocket expenses and other months', () => {
    const r = computePoolMonth(
      [exp(1, 100, friends, 'Aman'), exp(2, 100, friends, POOL_NAME, '2026-11-30')],
      [put('Aman', 500), put('Aman', 900, '2026-11')], friends, '2026-12');
    expect(r).toMatchObject({ contributed: 500, spent: 0, left: 500 });
  });

  it('returns only to people who contributed, and every paisa adds up', () => {
    const r = computePoolMonth([], [put('Aman', 50), put('Rahul', 25), put('Sahil', 25)], friends, '2026-12');
    expect(r.members.find(m => m.name === 'Vikas')!.returned).toBe(0);
    expect(sum(r.members.map(m => m.returned))).toBe(100);
  });

  it('shares a shortage equally', () => {
    const r = computePoolMonth([exp(1, 1000, friends)], friends.map(f => put(f, 200)), friends, '2026-12');
    expect(r).toMatchObject({ left: 0, shortage: 200 });
    expect(r.members.map(m => m.extra)).toEqual([50, 50, 50, 50]);
  });

  it('keeps a removed friend who contributed', () => {
    const r = computePoolMonth([], [put('Old', 100)], ['Aman'], '2026-12');
    expect(r.members.find(m => m.name === 'Old')!.returned).toBe(100);
  });
});

it('pool expenses create no debts between people', () => {
  const b = computeBalances([exp(1, 1000, friends), exp(2, 400, friends, 'Aman')], friends);
  expect(b.Aman.balance).toBe(300);
  expect(b.Rahul.balance).toBe(-100);
  expect(b[POOL_NAME]).toBeUndefined();
});

it('month helpers', () => {
  expect(shiftMonth('2026-12', 1)).toBe('2027-01');
  expect(shiftMonth('2026-01', -1)).toBe('2025-12');
  expect(monthOf('2026-12-31')).toBe('2026-12');
  expect(monthLabel('2026-12')).toBe('December 2026');
});

it('money helpers', () => {
  expect(formatMoney(1234567.5)).toBe('₹12,34,567.50');
  expect(formatMoney(999)).toBe('₹999');
  expect(formatMoney(100000)).toBe('₹1,00,000');
  expect(formatMoney(-1500)).toBe('-₹1,500');
  expect(cleanAmountInput('12a.345')).toBe('12.34');
});

it('loans track what is left to return', () => {
  const loan = (id: string, repaid: number[], date = '2026-12-01'): Loan => ({
    id, borrower: 'Aman', lender: 'Rahul', amount: 1000, note: '', date, createdAt: 1,
    repayments: repaid.map((amount, i) => ({ id: String(i), amount, date, createdAt: i })),
  });
  expect(loanRemaining(loan('a', [300.5]))).toBe(699.5);
  expect(loanRemaining(loan('b', [1000]))).toBe(0);
  expect(totalPending([loan('a', [400]), loan('b', [1000]), loan('c', [])])).toBe(1600);
  expect(sortLoans([loan('done', [1000], '2026-12-20'), loan('open', [])]).map(l => l.id)).toEqual(['open', 'done']);
});
