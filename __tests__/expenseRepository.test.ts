import { buildExpense } from '../src/data/expenseRepository';

const ctx = { friends: ['A', 'B', 'C'], userId: 'u1', sessionId: 's1', now: new Date(2026, 0, 5, 9, 30) };

describe('buildExpense', () => {
  it('normalizes a valid expense', () => {
    const r = buildExpense({ description: ' Dinner ', amount: '99.999', paidBy: 'A', splitWith: ['B', ' C '], category: 'Food' }, ctx);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.expense).toMatchObject({
      description: 'Dinner',
      amount: 100, // rounded to paise
      paidBy: 'A',
      splitWith: ['B', 'C'],
      category: 'Food',
      userId: 'u1',
      sessionId: 's1',
      date: '2026-01-05',
    });
    expect(r.expense.id).toBe(r.expense.createdAt);
  });

  it('empty splitWith means everyone except the payer', () => {
    const r = buildExpense({ description: 'x', amount: 30, paidBy: 'B' }, ctx);
    expect(r.ok && r.expense.splitWith).toEqual(['A', 'C']);
  });

  it('allows a solo expense when the payer explicitly selects only themself', () => {
    const r = buildExpense({ description: 'Coffee', amount: 50, paidBy: 'A', splitWith: ['A'] }, { ...ctx, friends: ['A'] });
    expect(r.ok && r.expense.splitWith).toEqual(['A']);
  });

  it('de-duplicates names', () => {
    const r = buildExpense({ description: 'x', amount: 10, paidBy: 'A', splitWith: ['B', 'B ', 'C'] }, ctx);
    expect(r.ok && r.expense.splitWith).toEqual(['B', 'C']);
  });

  it.each([
    [{ amount: 10, paidBy: 'A' }, 'description'],
    [{ description: 'x', amount: 0, paidBy: 'A' }, 'amount'],
    [{ description: 'x', amount: 'abc', paidBy: 'A' }, 'amount'],
    [{ description: 'x', amount: 10 }, 'who paid'],
  ])('rejects invalid input %p', (input, msg) => {
    const r = buildExpense(input, ctx);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.toLowerCase()).toContain(msg);
  });

  it('rejects when there is nobody to split with', () => {
    const r = buildExpense({ description: 'x', amount: 10, paidBy: 'A' }, { ...ctx, friends: ['A'] });
    expect(r.ok).toBe(false);
  });

  it('requires a session', () => {
    expect(buildExpense({ description: 'x', amount: 10, paidBy: 'A' }, { ...ctx, sessionId: '' }).ok).toBe(false);
  });

  it('keeps a valid YYYY-MM-DD date from the bubble, ignores garbage', () => {
    const a = buildExpense({ description: 'x', amount: 10, paidBy: 'A', date: '2026-02-01' }, ctx);
    const b = buildExpense({ description: 'x', amount: 10, paidBy: 'A', date: 'yesterday' }, ctx);
    expect(a.ok && a.expense.date).toBe('2026-02-01');
    expect(b.ok && b.expense.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
