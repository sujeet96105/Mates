import { doc, runTransaction, type Firestore } from 'firebase/firestore';
import { directSettlements, toPaise } from '../domain/balances';
import { todayKey } from '../domain/dates';
import type { Expense, Payment, SettlementItem } from '../domain/types';

export function readPayments(value: unknown): Payment[] {
  if (!value || typeof value !== 'object') return [];
  return Object.entries(value).flatMap(([id, p]) => {
    if (!p || p.id !== id || !/^[a-z0-9]+$/.test(id) ||
        typeof p.from !== 'string' || !p.from || typeof p.to !== 'string' || !p.to || p.from === p.to ||
        !Number.isSafeInteger(p.paise) || p.paise <= 0 || !Number.isFinite(p.createdAt) ||
        !['Cash', 'UPI', 'Bank'].includes(p.method) || typeof p.date !== 'string' ||
        (p.voidedAt != null && !Number.isFinite(p.voidedAt))) return [];
    return [p as Payment];
  }).sort((a, b) => b.createdAt - a.createdAt);
}

export function checkDue(bills: Expense[], friends: string[], history: Payment[], selected: SettlementItem, paise: number) {
  const current = directSettlements(bills, friends, history).find(p => p.from === selected.from && p.to === selected.to);
  if (!current || toPaise(current.amount) !== toPaise(selected.amount) ||
      !Number.isSafeInteger(paise) || paise <= 0 || paise > toPaise(current.amount)) {
    throw new Error('Balance changed. Check the latest amount.');
  }
}

// Only the owner can write the payments field. Existing group listeners
// deliver the same payment history to members without an extra query.
export async function recordPayment(db: Firestore, owner: string, group: string, bills: Expense[],
  selected: SettlementItem, paise: number, method: Payment['method'], date: string) {
  const ref = doc(db, 'users', owner, 'sessions', group);
  const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  const row: Payment = { id, from: selected.from, to: selected.to, paise, date, method, createdAt: Date.now() };
  await runTransaction(db, async tx => {
    const data = (await tx.get(ref)).data();
    if (!data || date > todayKey() || data.payments?.[id]) throw new Error('Unavailable');
    checkDue(bills, data.roommates ?? [], readPayments(data.payments), selected, paise);
    tx.update(ref, { ['payments.' + id]: row });
  });
}

export async function undoPayment(db: Firestore, owner: string, group: string, id: string) {
  const ref = doc(db, 'users', owner, 'sessions', group);
  await runTransaction(db, async tx => {
    const data = (await tx.get(ref)).data();
    if (!readPayments(data?.payments).some(p => p.id === id && !p.voidedAt)) throw new Error('Already undone');
    tx.update(ref, { ['payments.' + id + '.voidedAt']: Date.now() });
  });
}
