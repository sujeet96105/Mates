// Shared domain types for expenses, sessions and balances.

export interface Expense {
  id?: number;
  description: string;
  amount: number;
  paidBy: string;
  splitWith: string[];
  date: string;
  time: string;
  category: string;
  userId?: string;
  firestoreId?: string;
  createdAt?: number;
  sessionId?: string;
}

export interface Balance {
  paid: number;
  owes: number;
  balance: number;
}

export interface SummaryData {
  [friend: string]: Balance;
}

export type SettlementItem =
  | { text: string; key: string }
  | { key: string; from: string; to: string; amount: number };

export interface ExpenseSession {
  sessionId: string; // Firestore document ID
  sessionName: string;
  sessionType: string; // e.g., Personal, Trip
  createdDate: number; // epoch millis
  userId: string;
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
