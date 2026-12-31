// Shared domain types for expenses, sessions and balances.

/** `paidBy` value for expenses paid from the group's common pool. Reserved: not usable as a friend's name. */
export const POOL_NAME = 'Common Pool';

/**
 * "Just me" mode is a private group with a fixed document id, so it can never exist twice.
 * The bubble (FloatingBubbleService.kt) knows this id too.
 */
export const SOLO_ID = 'solo';
/** The only person in it. */
export const SOLO_NAME = 'Me';

export interface Expense {
  id?: number;
  description: string;
  amount: number;
  paidBy: string;
  splitWith: string[];
  date: string;
  time: string;
  category: string;
  /** Owner of the group (not always the person who added it, see createdBy). */
  userId?: string;
  /** Set when a member added it to a group owned by someone else. */
  createdBy?: string;
  firestoreId?: string;
  archived?: boolean;
  editedAt?: number;
  editedBy?: string;
  createdAt?: number;
  sessionId?: string;
}

export interface Payment {
  id: string;
  from: string;
  to: string;
  paise: number;
  method: 'Cash' | 'UPI' | 'Bank';
  date: string;
  createdAt: number;
  voidedAt?: number;
}

export interface Balance {
  paid: number;
  owes: number;
  balance: number;
}

export interface SummaryData {
  [friend: string]: Balance;
}

export type SettlementItem = { key: string; from: string; to: string; amount: number };

export interface ExpenseSession {
  sessionId: string; // Firestore document ID
  sessionName: string;
  sessionType: string; // e.g., Personal, Trip
  createdDate: number; // epoch millis
  userId: string; // owner: differs from the signed-in user in a joined group
}

export const DEFAULT_CATEGORIES = [
  'Groceries',
  'Utilities',
  'Rent',
  'Internet',
  'Household Items',
  'Entertainment',
  'Other',
];
