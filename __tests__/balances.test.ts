import { breakdown, totalsFor, computeBalances, dedupeExpenses, directSettlements, splitPaise } from '../src/domain/balances';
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

it.each([3, 5, 10, 25])('accounts for every pair in a group of %i', count => {
  const friends = Array.from({ length: count }, (_, i) => 'Person ' + i);
  // Everyone pays a different amount. Each pair should have exactly one net transfer.
  const bills = friends.map((paidBy, i) => exp({
    paidBy, amount: (i + 1) * count, splitWith: friends,
  }));
  const rows = directSettlements(bills, friends);
  expect(rows).toHaveLength(count * (count - 1) / 2);
  const balances = computeBalances(bills, friends);
  for (const [i, from] of friends.entries()) {
    expect(balances[from].owes).toBe(count * (count + 1) / 2);
    for (let j = i + 1; j < count; j++) {
      expect(rows.find(r => r.from === from && r.to === friends[j])?.amount).toBe(j - i);
    }
  }
});

it('splits indivisible paise only among selected members and skips zero transfers', () => {
  const friends = ['A', 'B', 'C', 'D', 'E'];
  const bills = [exp({ amount: 100, paidBy: 'D', splitWith: ['D', 'C', 'E'] })];
  const rows = directSettlements(bills, friends);
  expect(rows.map(({ from, to, amount }) => [from, to, amount])).toEqual([
    ['C', 'D', 33.33], ['E', 'D', 33.33],
  ]);
  expect(computeBalances(bills, friends).D.owes).toBe(33.34);
  expect(directSettlements(friends.map(paidBy => exp({ paidBy, amount: 50 })), friends)).toEqual([]);
});

it('shows both payers even when one owes more than they receive', () => {
  const friends = ['Member A', 'Member B', 'Member C', 'Member D'];
  const bills = [
    exp({ paidBy: 'Member A', amount: 2400 }),
    exp({ paidBy: 'Member B', amount: 350 }),
    exp({ paidBy: 'Common Pool', amount: 500 }),
    exp({ paidBy: 'Member A', amount: 1.01, splitWith: ['Member B', 'Member B'] }),
  ];
  const rows = directSettlements([...bills, bills[0]], friends);
  expect(rows).toHaveLength(5);
  for (const from of friends.slice(2)) {
    expect(rows).toContainEqual(expect.objectContaining({ from, to: 'Member B', amount: 87.5 }));
    expect(rows).toContainEqual(expect.objectContaining({ from, to: 'Member A', amount: 600 }));
  }
  expect(rows).toContainEqual(expect.objectContaining({ from: 'Member B', to: 'Member A', amount: 513 }));
  for (const [name, b] of Object.entries(computeBalances(bills, friends))) {
    const net = rows.reduce((n, r) => n + (r.to === name ? 1 : r.from === name ? -1 : 0) * Math.round(r.amount * 100), 0);
    expect(net).toBe(Math.round(b.balance * 100));
  }
});

describe('computeBalances', () => {
  const friends = ['A', 'B', 'C'];

  it('splits equally among payer and splitWith', () => {
    const bills = [exp({ amount: 90, paidBy: 'A', splitWith: ['B', 'C'] })];
    const s = computeBalances(bills, friends);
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

describe('directSettlements', () => {
  it('reports no settlements when everyone is even', () => {
    expect(directSettlements([], ['A'])).toEqual([]);
  });

  it('settles debts so that every balance clears', () => {
    const friends = ['A', 'B', 'C'];
    const p = directSettlements([exp({ amount: 90, paidBy: 'A', splitWith: ['B', 'C'] })], friends);
    expect(p).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ from: 'B', to: 'A', amount: 30 }),
        expect.objectContaining({ from: 'C', to: 'A', amount: 30 }),
      ]),
    );
    expect(p).toHaveLength(2);
  });
});

describe('paise-exact arithmetic (regressions)', () => {
  const friends = ['A', 'B', 'C'];
  const sumBalances = (s: ReturnType<typeof computeBalances>) =>
    Math.round(Object.values(s).reduce((t, b) => t + b.balance, 0) * 100);

  it('splitPaise always adds up to the total', () => {
    expect(splitPaise(10000, 3)).toEqual([3334, 3333, 3333]);
    expect(splitPaise(1, 3)).toEqual([1, 0, 0]);
    for (const [total, n] of [[9999, 7], [12345, 4], [100, 6]]) {
      expect(splitPaise(total, n).reduce((a, b) => a + b, 0)).toBe(total);
    }
  });

  it('Rs 100 split 3 ways: settlements repay exactly Rs 100 minus the payer share', () => {
    // Old float code: payments 33.33 + 33.33 = 66.66, leaving 1 paisa unpaid.
    const bills = [exp({ amount: 100, paidBy: 'A', splitWith: ['B', 'C'] })];
    const s = computeBalances(bills, friends);
    expect(s.A.owes + s.B.owes + s.C.owes).toBeCloseTo(100, 10);
    const total = directSettlements(bills, friends).reduce((t, p) => t + Math.round(p.amount * 100), 0);
    expect(total).toBe(Math.round(s.A.balance * 100));
  });

  it('no floating-point noise: 0.1 + 0.2 style amounts balance to exactly 0', () => {
    const s = computeBalances(
      [
        exp({ amount: 0.1, paidBy: 'A', splitWith: ['B'], firestoreId: '1' }),
        exp({ amount: 0.2, paidBy: 'B', splitWith: ['A'], firestoreId: '2' }),
        exp({ amount: 0.3, paidBy: 'C', splitWith: ['A', 'B'], firestoreId: '3' }),
      ],
      friends,
    );
    expect(sumBalances(s)).toBe(0);
    // Every balance is a whole number of paise (no 0.30000000000000004)
    Object.values(s).forEach(b => expect(Math.round(b.balance * 100) / 100).toBe(b.balance));
  });

  it('balance that should be zero is exactly 0, not -0.0000001 (no red "-0.00")', () => {
    const s = computeBalances(
      [
        exp({ amount: 0.3, paidBy: 'A', splitWith: ['B', 'C'], firestoreId: '1' }),
        exp({ amount: 0.2, paidBy: 'B', splitWith: ['A'], firestoreId: '2' }),
        exp({ amount: 0.2, paidBy: 'C', splitWith: ['A'], firestoreId: '3' }),
      ],
      friends,
    );
    expect(s.B.balance).toBe(0);
    expect(s.C.balance).toBe(0);
    expect(s.A.balance).toBe(0);
  });

  it('removed friend keeps their debt; group still balances and settles fully', () => {
    // C was removed after an expense was split with them.
    const bills = [exp({ amount: 90, paidBy: 'A', splitWith: ['B', 'C'] })];
    const s = computeBalances(bills, ['A', 'B']);
    expect(s.C).toEqual({ paid: 0, owes: 30, balance: -30 });
    expect(sumBalances(s)).toBe(0);
    const p = directSettlements(bills, ['A', 'B']);
    expect(p).toEqual(expect.arrayContaining([
      expect.objectContaining({ from: 'B', to: 'A', amount: 30 }),
      expect.objectContaining({ from: 'C', to: 'A', amount: 30 }),
    ]));
  });

  it('payer not in friends list is still credited', () => {
    const s = computeBalances([exp({ amount: 50, paidBy: 'Me', splitWith: ['A'] })], friends);
    expect(s.Me.balance).toBe(25);
    expect(s.A.balance).toBe(-25);
  });

  it('settlements clear every balance exactly across many uneven expenses', () => {
    const many = [
      exp({ amount: 123.45, paidBy: 'A', splitWith: ['B', 'C'], firestoreId: '1' }),
      exp({ amount: 67.89, paidBy: 'B', splitWith: ['A', 'C'], firestoreId: '2' }),
      exp({ amount: 10.01, paidBy: 'C', splitWith: ['A'], firestoreId: '3' }),
      exp({ amount: 999.99, paidBy: 'A', splitWith: ['C'], firestoreId: '4' }),
    ];
    const s = computeBalances(many, friends);
    expect(sumBalances(s)).toBe(0);
    const remaining: Record<string, number> = {};
    friends.forEach(f => { remaining[f] = Math.round(s[f].balance * 100); });
    directSettlements(many, friends).forEach(p => {
      remaining[p.from] += Math.round(p.amount * 100);
      remaining[p.to] -= Math.round(p.amount * 100);
    });
    friends.forEach(f => expect(remaining[f]).toBe(0));
  });

  it('accepts legacy docs with missing splitWith or string amounts', () => {
    const legacy = { ...exp({ paidBy: 'A' }), amount: '30' as any, splitWith: undefined as any };
    const s = computeBalances([legacy], friends);
    expect(s.A.balance).toBe(20);
    expect(s.B.balance).toBe(-10);
  });
});

it('applies a partial payment only to its pair, with exact reversal and breakdown', () => {
  const friends = ['A', 'B', 'C', 'D'];
  const bills = [exp({ amount: 400, splitWith: friends }), exp({ amount: 200, paidBy: 'B', splitWith: friends })];
  const p = { id: '1', from: 'C', to: 'B', paise: 1023, date: '2026-01-02', method: 'UPI' as const, createdAt: 1 };
  const rows = directSettlements(bills, friends, [p]);
  expect(totalsFor(rows, 'C')).toEqual({ incoming: 0, outgoing: 139.77 });
  expect(totalsFor(rows, 'B')).toEqual({ incoming: 89.77, outgoing: 50 });
  expect(breakdown(bills, friends, [p], 'C', 'B').reduce((n, l) => n + l.paise, 0)).toBe(3977);
  expect(computeBalances(bills, friends, [p]).B.balance).toBe(39.77);
  expect(directSettlements(bills, friends, [{ ...p, voidedAt: 2 }])).toEqual(directSettlements(bills, friends));
});
