// Money borrowed between friends. Kept apart from shared expenses and the common pool.
import { toPaise } from './balances';

export interface Repayment {
  id: string;
  amount: number;
  date: string;
  createdAt: number;
}

export interface Loan {
  id: string;
  /** Who took the money and has to give it back. */
  borrower: string;
  /** Who gave the money. */
  lender: string;
  amount: number;
  note: string;
  date: string;
  createdAt: number;
  repayments: Repayment[];
}

const paise = (v: unknown) => {
  const n = toPaise(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
};

export const loanRepaid = (loan: Loan): number =>
  loan.repayments.reduce((sum, r) => sum + paise(r.amount), 0) / 100;

export const loanRemaining = (loan: Loan): number =>
  Math.max(0, paise(loan.amount) - paise(loanRepaid(loan))) / 100;

/** Total still to be returned across all records. */
export const totalPending = (loans: Loan[]): number =>
  loans.reduce((sum, l) => sum + paise(loanRemaining(l)), 0) / 100;

/** Pending records first, newest first inside each part. */
export const sortLoans = (loans: Loan[]): Loan[] =>
  [...loans].sort((a, b) => {
    const doneA = loanRemaining(a) === 0 ? 1 : 0;
    const doneB = loanRemaining(b) === 0 ? 1 : 0;
    return doneA - doneB || b.date.localeCompare(a.date) || b.createdAt - a.createdAt;
  });
