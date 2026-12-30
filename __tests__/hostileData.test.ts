// Shared data can be written by other people with a modified app. It must never crash or trick this one.
jest.mock('react-native-fs', () => ({ unlink: jest.fn() }));
import { cleanExpense, cleanInvite, cleanLoans, cleanMembers, cleanNames, cleanContributions } from '../src/data/clean';
import { computeBalances } from '../src/domain/balances';
import { categoryEmoji } from '../src/domain/expenseList';
import { buildReportHtml } from '../src/pdf/reportHtml';

const invite = { groupId: 'g1', groupName: 'Flat', ownerUid: 'o', ownerName: 'Riya', friendName: 'Aman', email: 'a@gmail.com', createdAt: 1 };

it('drops names, members and records of the wrong type', () => {
  expect(cleanNames(['Aman', { a: 1 }, null, 5, ' ', 'Aman'])).toEqual(['Aman']);
  expect(cleanNames('Aman')).toEqual([]);
  expect(cleanMembers({ u1: { name: 'Aman' }, u2: null, u3: { name: {} } })).toEqual({ u1: { name: 'Aman' } });
  expect(cleanLoans({ l: { id: 'l', borrower: {}, lender: 'B', amount: 5 }, m: null })).toEqual([]);
  expect(cleanLoans({ l: { id: 'l', borrower: 'A', lender: 'B', amount: 5, note: {}, date: 7, repayments: { x: null } } })[0])
    .toMatchObject({ note: '', date: '', repayments: [] });
});

it('ignores a record whose id points to another one', () => {
  const c = { name: 'A', amount: 5, month: '2026-12' };
  expect(cleanContributions({ a: { ...c, id: 'a' }, b: { ...c, id: 'a' }, d: { ...c, id: 'd', month: '<b>' } }).map(x => x.id)).toEqual(['a']);
});

it('turns a broken expense into a harmless one', () => {
  expect(cleanExpense('e', { description: {}, amount: 'x', paidBy: null, splitWith: [{}], category: [], date: {}, time: 3 }))
    .toMatchObject({ firestoreId: 'e', description: '', amount: 0, paidBy: '', splitWith: [], category: 'Other', time: '' });
  const good = { description: 'Milk', amount: 30, paidBy: 'Aman', splitWith: ['Riya'], category: 'Groceries', date: '2026-12-01', time: '10:00', createdAt: 5, id: 5, sessionId: 'g' };
  expect(cleanExpense('e', good)).toEqual({ ...good, firestoreId: 'e' });
});

it('refuses invitations that are broken or aim at the private space', () => {
  expect(cleanInvite('g1_a@gmail.com', invite)).toEqual({ ...invite, id: 'g1_a@gmail.com' });
  expect(cleanInvite('solo_a@gmail.com', { ...invite, groupId: 'solo' })).toBeNull();
  expect(cleanInvite('other', invite)).toBeNull();
  expect(cleanInvite('g1_a@gmail.com', { ...invite, groupName: { a: 1 } })).toBeNull();
});

it('handles names that are special words in JavaScript', () => {
  expect(typeof categoryEmoji('__proto__')).toBe('string');
  expect(typeof categoryEmoji('constructor')).toBe('string');
  const b = computeBalances([{ id: 1, description: 'x', amount: 100, paidBy: '__proto__', splitWith: ['constructor'], date: '2026-12-01', time: '', category: 'Other' }], []);
  expect(b.constructor).toMatchObject({ balance: -50 });
  expect(Object.keys(b).sort()).toEqual(['__proto__', 'constructor']);
});

it('escapes a pool month in the PDF', () => {
  const month = '<img src=x>';
  const html = buildReportHtml({ groupName: 'G', friends: ['A'], expenses: [], loans: [], today: '2026-12-23', contributions: [{ id: 'a', name: 'A', amount: 5, month, date: '', createdAt: 1 }] });
  expect(html).not.toContain(month);
});
