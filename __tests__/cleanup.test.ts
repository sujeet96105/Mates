import { computeBalances, directSettlements, toPaise } from '../src/domain/balances';
import { planCleanup, CLEANUP_LIMIT } from '../src/domain/cleanup';
import { computePoolMonth } from '../src/domain/pool';
import { POOL_NAME, SOLO_ID, SOLO_NAME, type Expense } from '../src/domain/types';

const expense = (i: number, extra: Partial<Expense> = {}): Expense => ({
  userId: 'owner', sessionId: 'flat', id: i, firestoreId: 'e' + i, description: 'Food',
  category: 'Food', amount: 30, paidBy: 'A', splitWith: ['A', 'B', 'C'], time: '', date: '2026-02-03',
  ...extra,
});

it.each([2, 3, 4, 7, 25])('preserves every paisa across %i people and multiple payers', n => {
  const people = Array.from({ length: n }, (_, i) => 'Member ' + i);
  const bills = Array.from({ length: 178 }, (_, i) => expense(i, {
    paidBy: people[i % 2], splitWith: people, amount: (1000 + i * 37) / 100,
  }));
  const { originals, summaries } = planCleanup(bills, 'owner', 'flat', null);
  const stored = summaries.map((s, i) => ({ ...s, firestoreId: 'summary' + i }));
  expect(originals.length).toBe(bills.length);
  expect(stored.length).toBeLessThan(bills.length);
  expect(directSettlements(stored, people)).toEqual(directSettlements(bills, people));
  expect(computeBalances(stored, people)).toEqual(computeBalances(bills, people));
  expect(planCleanup(stored, 'owner', 'flat', null).originals).toHaveLength(0);
});

it('leaves pool, legacy, cutoff, other owners and other groups out of the transaction', () => {
  const raw = [
    expense(1), expense(2), expense(3, { paidBy: POOL_NAME }), expense(4, { paidBy: POOL_NAME }),
    expense(5, { date: '2026-02-04' }), expense(6, { splitWith: [] }),
    expense(7, { userId: 'other' }), expense(8, { sessionId: 'other' }), expense(9, { archived: true }),
  ];
  const plan = planCleanup(raw, 'owner', 'flat', '2026-02-04');
  expect(plan.originals).toEqual(raw.slice(0, 2));
  const after = [...raw.slice(2), ...plan.summaries];
  const people = ['A', 'B', 'C'];
  for (const amount of [5, 150]) {
    const contributions = people.map(name => ({ id: name, name, amount, date: '2026-02-01', month: '2026-02', createdAt: 1 }));
    expect(computePoolMonth(after, contributions, people, '2026-02'))
      .toEqual(computePoolMonth(raw, contributions, people, '2026-02'));
  }
});

it('keeps monthly category totals separate and skips unmergeable splits', () => {
  const raw = [expense(1), expense(2), expense(3, { category: 'Travel' }),
    expense(4, { date: '2026-01-01' }), expense(5, { splitWith: ['B'] })];
  const plan = planCleanup(raw, 'owner', 'flat', null);
  expect(plan.originals).toEqual(raw.slice(0, 2));
  expect(plan.summaries.map(s => toPaise(s.amount))).toEqual([6000]);
});

it('only removes private payer-only bills and bounds each confirmation', () => {
  const solo = { sessionId: SOLO_ID, paidBy: SOLO_NAME, splitWith: [SOLO_NAME] };
  const safe = Array.from({ length: 200 }, (_, i) => expense(i, solo));
  const plan = planCleanup([expense(400, { ...solo, splitWith: ['B'] }), ...safe], 'owner', SOLO_ID, null);
  expect(plan.originals).toEqual(safe.slice(0, CLEANUP_LIMIT));
  expect(plan.summaries).toEqual([]);
});
