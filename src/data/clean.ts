// Groups are shared, so their data can be written by other people, also with a modified app.
// Everything read from the server passes through here first: a wrong type would crash the screens.
import { normalizeDateKey, todayKey, toLocalDateKey } from '../domain/dates';
import { SOLO_ID, type Expense } from '../domain/types';
import type { Contribution } from '../domain/pool';
import type { Loan } from '../domain/loans';
import type { Invite, Members } from './sharing';

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

const isMap = (v: unknown): v is Record<string, any> => !!v && typeof v === 'object' && !Array.isArray(v);
const text = (v: unknown, max = 300) => (typeof v === 'string' ? v.slice(0, max) : '');
const isName = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '';
const time = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
/** Entries of a map whose own `id` is their key. Anything else could point a delete at another entry. */
const records = (v: unknown) => (isMap(v) ? Object.entries(v).filter(([key, x]) => isMap(x) && x.id === key).map(([, x]) => x) : []);

export const cleanNames = (v: unknown): string[] => (Array.isArray(v) ? [...new Set(v.filter(isName))] : []);

export const cleanMembers = (v: unknown): Members =>
  (isMap(v) ? Object.fromEntries(Object.entries(v).filter(([, m]) => isName(m?.name)).map(([uid, m]) => [uid, { name: m.name }])) : {});

export const cleanContributions = (v: unknown): Contribution[] =>
  records(v)
    .filter(c => isName(c.name) && MONTH.test(String(c.month)) && Number(c.amount) > 0)
    .map(c => ({ id: c.id, name: c.name, amount: Number(c.amount), month: String(c.month), date: text(c.date), createdAt: time(c.createdAt) }));

export const cleanLoans = (v: unknown): Loan[] =>
  records(v)
    .filter(l => isName(l.borrower) && isName(l.lender) && Number(l.amount) > 0)
    .map(l => ({
      id: l.id, borrower: l.borrower, lender: l.lender, amount: Number(l.amount),
      note: text(l.note), date: text(l.date), createdAt: time(l.createdAt),
      repayments: records(l.repayments)
        .map(r => ({ id: r.id, amount: Number(r.amount) || 0, date: text(r.date), createdAt: time(r.createdAt) }))
        .sort((a, b) => a.createdAt - b.createdAt),
    }));

export function cleanExpense(firestoreId: string, data: Record<string, any>): Expense {
  const date = (typeof data.date?.toDate === 'function' ? toLocalDateKey(data.date.toDate()) : normalizeDateKey(data.date)) ?? todayKey();
  return {
    ...data,
    firestoreId,
    editedAt: time(data.editedAt) || undefined,
    editedBy: text(data.editedBy) || undefined,
    description: text(data.description),
    amount: Number(data.amount) || 0,
    paidBy: text(data.paidBy),
    splitWith: cleanNames(data.splitWith),
    category: text(data.category) || 'Other',
    date,
    time: text(data.time),
    createdAt: time(data.createdAt) || new Date(`${date}T00:00:00`).getTime(),
  };
}

/** Null for an invitation that is not usable. Nobody can invite others to their private "Just me" space. */
export function cleanInvite(id: string, data: Record<string, any>): Invite | null {
  const fields = [data.groupId, data.groupName, data.ownerUid, data.friendName, data.email];
  if (!fields.every(isName) || data.groupId === SOLO_ID || id !== `${data.groupId}_${data.email}`) return null;
  return {
    id, groupId: data.groupId, ownerUid: data.ownerUid, email: data.email,
    groupName: text(data.groupName, 60), ownerName: text(data.ownerName, 60) || 'Someone', friendName: data.friendName,
    createdAt: time(data.createdAt),
  };
}
