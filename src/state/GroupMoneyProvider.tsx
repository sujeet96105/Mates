import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { deleteField, doc, onSnapshot, setDoc, updateDoc } from 'firebase/firestore';
import { db } from '../services/firebase';
import { useAppState } from './AppStateProvider';
import { useAppMessage } from '../ui/AppMessage';
import type { Contribution } from '../domain/pool';
import type { Loan, Repayment } from '../domain/loans';
import { groupRef } from '../data/sharing';
import { todayKey } from '../domain/dates';

/** Saved when a month is closed: what was returned, even if expenses change later. */
export interface ClosedMonth {
  closedAt: number;
  contributed: number;
  spent: number;
  left: number;
}

interface GroupMoneyValue {
  poolEnabled: boolean;
  contributions: Contribution[];
  closedMonths: Record<string, ClosedMonth>;
  loans: Loan[];
  setPoolEnabled: (enabled: boolean) => void;
  addContributions: (names: string[], amount: number, month: string) => void;
  removeContribution: (id: string) => void;
  closeMonth: (month: string, totals: Omit<ClosedMonth, 'closedAt'>) => void;
  reopenMonth: (month: string) => void;
  addLoan: (loan: Pick<Loan, 'borrower' | 'lender' | 'amount' | 'note' | 'date'>) => void;
  addRepayment: (loanId: string, amount: number) => void;
  removeLoan: (id: string) => void;
}

const noop = () => {};
const EMPTY: GroupMoneyValue = {
  poolEnabled: false, contributions: [], closedMonths: {}, loans: [],
  setPoolEnabled: noop, addContributions: noop, removeContribution: noop, closeMonth: noop,
  reopenMonth: noop, addLoan: noop, addRepayment: noop, removeLoan: noop,
};

const GroupMoneyContext = createContext<GroupMoneyValue>(EMPTY);

const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
const round2 = (n: number) => Math.round(n * 100) / 100;

type Stored = Pick<GroupMoneyValue, 'poolEnabled' | 'contributions' | 'closedMonths' | 'loans'>;

/** Reads pool and loan data from a group (session) document. Unknown shapes are ignored. */
export function parseGroupMoney(data: any): Stored {
  const values = (v: any): any[] => (v && typeof v === 'object' ? Object.values(v) : []);
  return {
    poolEnabled: data?.pool?.enabled === true,
    contributions: values(data?.pool?.contributions)
      .filter(c => c && c.id && c.name && c.month && Number(c.amount) > 0)
      .sort((a, b) => b.createdAt - a.createdAt),
    closedMonths: data?.pool?.closed ?? {},
    loans: values(data?.loans)
      .filter(l => l && l.id && l.borrower && l.lender && Number(l.amount) > 0)
      .map(l => ({
        ...l,
        note: l.note ?? '',
        date: l.date ?? '',
        createdAt: l.createdAt ?? 0,
        repayments: (values(l.repayments) as Repayment[]).sort((a, b) => a.createdAt - b.createdAt),
      })),
  };
}

const NOTHING = parseGroupMoney(null);

/**
 * Common pool and borrowed-money records of the active group.
 * Both live inside the group's own document (users/{uid}/sessions/{id}) as maps keyed by id, so
 * they follow the same security rules and are deleted together with the group or the account.
 */
export const GroupMoneyProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { activeSessionId, activeOwnerId } = useAppState();
  const { showMessage } = useAppMessage();
  const [stored, setStored] = useState<Stored>(NOTHING);

  useEffect(() => {
    setStored(NOTHING); // never show the previous group's money
    if (!activeOwnerId || !activeSessionId) return;
    return onSnapshot(
      groupRef(db!, activeOwnerId, activeSessionId),
      snap => setStored(parseGroupMoney(snap.data())),
      err => console.warn('[Firestore] Group money listener error:', err),
    );
  }, [activeOwnerId, activeSessionId]);

  // Writes are not awaited: the listener shows them at once and Firestore queues them when offline.
  const run = useCallback((write: (ref: ReturnType<typeof doc>) => Promise<void>) => {
    if (!activeOwnerId || !activeSessionId) return;
    write(groupRef(db!, activeOwnerId, activeSessionId)).catch(e => {
      console.warn('[Firestore] Group money write failed:', e);
      showMessage({ title: 'Not saved', message: 'Your change could not be saved. Please try again.', variant: 'error' });
    });
  }, [activeOwnerId, activeSessionId, showMessage]);

  const value = useMemo<GroupMoneyValue>(() => ({
    ...stored,
    setPoolEnabled: enabled => run(ref => setDoc(ref, { pool: { enabled } }, { merge: true })),
    addContributions: (names, amount, month) => run(ref => {
      const createdAt = Date.now();
      const contributions: Record<string, Contribution> = {};
      names.forEach(name => {
        const id = newId();
        contributions[id] = { id, name, amount: round2(amount), month, date: todayKey(), createdAt };
      });
      return setDoc(ref, { pool: { contributions } }, { merge: true });
    }),
    removeContribution: id => run(ref => updateDoc(ref, `pool.contributions.${id}`, deleteField())),
    closeMonth: (month, totals) => run(ref =>
      setDoc(ref, { pool: { closed: { [month]: { ...totals, closedAt: Date.now() } } } }, { merge: true })),
    reopenMonth: month => run(ref => setDoc(ref, { pool: { closed: { [month]: deleteField() } } }, { merge: true })),
    addLoan: loan => run(ref => {
      const id = newId();
      return setDoc(ref, { loans: { [id]: { ...loan, amount: round2(loan.amount), id, createdAt: Date.now() } } }, { merge: true });
    }),
    addRepayment: (loanId, amount) => run(ref => {
      const id = newId();
      const repayment: Repayment = { id, amount: round2(amount), date: todayKey(), createdAt: Date.now() };
      return setDoc(ref, { loans: { [loanId]: { repayments: { [id]: repayment } } } }, { merge: true });
    }),
    removeLoan: id => run(ref => updateDoc(ref, `loans.${id}`, deleteField())),
  }), [stored, run]);

  return <GroupMoneyContext.Provider value={value}>{children}</GroupMoneyContext.Provider>;
};

export const useGroupMoney = () => useContext(GroupMoneyContext);
