import { computeBalances, computeSettlements, dedupeExpenses } from '../src/domain/balances';
import type { Expense } from '../src/domain/types';

const exp = (over: Partial<Expense>): Expense => ({
  description: 'x',
  amount: 0,
  paidBy: 'A',
  splitWith: [],
  date: '2026-01-01',
  time: '10:00',
  category: 'Other',
  ...over,
});

const payments = (items: ReturnType<typeof computeSettlements>) =>
  items.filter((i): i is { key: string; from: string; to: string; amount: number } => 'from' in i);

describe('computeBalances', () => {
  const friends = ['A', 'B', 'C'];

  it('splits equally among payer and splitWith', () => {
    const s = computeBalances([exp({ amount: 90, paidBy: 'A', splitWith: ['B', 'C'] })], friends);
    expect(s.A).toEqual({ paid: 90, owes: 30, balance: 60 });
    expect(s.B.balance).toBeCloseTo(-30);
    expect(s.C.balance).toBeCloseTo(-30);
  });

  it('treats empty splitWith as everyone except the payer', () => {
    const s = computeBalances([exp({ amount: 30, paidBy: 'B', splitWith: [] })], friends);
    expect(s.B.balance).toBeCloseTo(20);
    expect(s.A.balance).toBeCloseTo(-10);
    expect(s.C.balance).toBeCloseTo(-10);
  });

  it('does not double-count the payer listed in splitWith', () => {
    const s = computeBalances([exp({ amount: 20, paidBy: 'A', splitWith: ['A', 'B'] })], friends);
    expect(s.A.balance).toBeCloseTo(10);
    expect(s.B.balance).toBeCloseTo(-10);
    expect(s.C.balance).toBe(0);
  });

  it('trims names and ignores invalid amounts', () => {
    const s = computeBalances(
      [exp({ amount: 10, paidBy: ' A ', splitWith: ['B '] }), exp({ amount: -5, description: 'bad' })],
      friends,
    );
    expect(s.A.balance).toBeCloseTo(5);
    expect(s.B.balance).toBeCloseTo(-5);
  });

  it('balances always sum to zero', () => {
    const s = computeBalances(
      [
        exp({ amount: 100, paidBy: 'A', splitWith: ['B', 'C'], firestoreId: '1' }),
        exp({ amount: 33.33, paidBy: 'C', splitWith: ['A'], firestoreId: '2' }),
      ],
      friends,
    );
    const total = friends.reduce((sum, f) => sum + s[f].balance, 0);
    expect(total).toBeCloseTo(0, 6);
  });
});

describe('dedupeExpenses', () => {
  it('drops duplicates by firestoreId', () => {
    const e = exp({ amount: 10, firestoreId: 'abc' });
    expect(dedupeExpenses([e, { ...e }])).toHaveLength(1);
  });
});

describe('computeSettlements', () => {
  it('reports no settlements when everyone is even', () => {
    const items = computeSettlements({ A: { paid: 0, owes: 0, balance: 0 } }, ['A']);
    expect(items).toEqual([{ text: 'No settlements needed at this time', key: 'no-settlements' }]);
  });

  it('settles debts so that every balance clears', () => {
    const friends = ['A', 'B', 'C'];
    const summary = computeBalances([exp({ amount: 90, paidBy: 'A', splitWith: ['B', 'C'] })], friends);
    const p = payments(computeSettlements(summary, friends));
    expect(p).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ from: 'B', to: 'A', amount: 30 }),
        expect.objectContaining({ from: 'C', to: 'A', amount: 30 }),
      ]),
    );
    expect(p).toHaveLength(2);
  });
});
