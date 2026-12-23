// How expenses are ordered and marked, on screen and in the PDF.
import type { Expense } from './types';

const EMOJI: Record<string, string> = {
  groceries: '🛒', utilities: '💡', rent: '🏠', internet: '🌐', 'household items': '🧹', entertainment: '🎬', travel: '🚕', food: '🍽️',
};
export const categoryEmoji = (category?: string) => EMOJI[(category ?? '').trim().toLowerCase()] ?? '🧾';

/** Newest calendar day first, then newest entry first. */
export const byNewest = (a: Expense, b: Expense) =>
  String(b.date).localeCompare(String(a.date)) || (b.createdAt ?? 0) - (a.createdAt ?? 0);
