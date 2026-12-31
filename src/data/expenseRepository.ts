// Single code path for creating expenses. Used by the in-app Add Expense form AND the
// floating quick-add bubble, so both produce identical Firestore documents.
import { doc, runTransaction, type Firestore } from 'firebase/firestore';
import type { Expense } from '../domain/types';
import { toLocalDateKey } from '../domain/dates';

export interface NewExpenseInput {
  description?: unknown;
  amount?: unknown;
  paidBy?: unknown;
  splitWith?: unknown;
  category?: unknown;
  date?: unknown;
  time?: unknown;
}

export type BuildResult =
  | { ok: true; expense: Omit<Expense, 'firestoreId'> }
  | { ok: false; error: string };

const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;

const cleanName = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');

/**
 * Validates and normalizes an expense before it is saved.
 * - amount is rounded to 2 decimals (paise)
 * - empty splitWith means "everyone except the payer"
 * - names are trimmed and de-duplicated
 * - in a group owned by someone else (`ownerId`), it is filed under the owner so everyone sees it
 */
export function buildExpense(
  input: NewExpenseInput,
  ctx: { friends: string[]; userId: string; sessionId: string; now?: Date; ownerId?: string },
): BuildResult {
  const description = cleanName(input.description);
  if (!description) return { ok: false, error: 'Please enter a description.' };

  const rawAmount = Number(input.amount);
  const amount = Math.round((Number.isFinite(rawAmount) ? rawAmount : 0) * 100) / 100;
  if (!Number.isSafeInteger(Math.round(amount * 100)) || amount >= 1e13 || amount <= 0) return { ok: false, error: 'Please enter a valid amount.' };

  const paidBy = cleanName(input.paidBy);
  if (description.length > 500 || paidBy.length > 200) return { ok: false, error: 'Shorten the name or description.' };
  if (!paidBy) return { ok: false, error: 'Please select who paid.' };

  if (!ctx.sessionId) return { ok: false, error: 'Please select or create a session first.' };

  const requested = Array.isArray(input.splitWith) ? input.splitWith.map(cleanName).filter(Boolean) : [];
  const base = requested.length > 0 ? requested : ctx.friends.map(cleanName).filter(f => f && f !== paidBy);
  // Payer may be listed explicitly (e.g. a solo/personal expense); the balance maths de-duplicates it.
  const splitWith = Array.from(new Set(base));
  if (splitWith.length === 0) return { ok: false, error: 'Add at least one other person to split with.' };

  const now = ctx.now ?? new Date();
  const date = typeof input.date === 'string' && DATE_KEY.test(input.date) ? input.date : toLocalDateKey(now);
  const time = typeof input.time === 'string' && input.time ? input.time : now.toLocaleTimeString();
  const category = cleanName(input.category) || 'Other';
  if (splitWith.length > 100 || category.length > 200) return { ok: false, error: 'Too many people or category too long.' };
  const createdAt = now.getTime();

  return {
    ok: true,
    expense: {
      description,
      amount,
      paidBy,
      splitWith,
      category,
      date,
      time,
      userId: ctx.ownerId ?? ctx.userId,
      ...(ctx.ownerId && ctx.ownerId !== ctx.userId ? { createdBy: ctx.userId } : null),
      sessionId: ctx.sessionId,
      id: createdAt,
      createdAt,
    },
  };
}

// Preserve the original ID, attribution and split order. Reject stale edits
// instead of recreating a bill that another device deleted or compacted.
export async function changeExpense(db: Firestore, old: Expense, next: Expense | null, uid: string) {
  if (!old.firestoreId || old.archived) throw new Error('Read-only record');
  const ref = doc(db, 'expenses', old.firestoreId);
  const editedAt = Date.now();
  return runTransaction(db, async tx => {
    const stored = (await tx.get(ref)).data();
    if (!stored || stored.archived || (stored.userId !== uid && stored.createdBy !== uid) ||
        stored.userId !== old.userId || stored.sessionId !== old.sessionId ||
        stored.editedAt !== old.editedAt || stored.description !== old.description ||
        Number(stored.amount) !== old.amount || stored.paidBy !== old.paidBy || stored.category !== old.category ||
        stored.date !== old.date || JSON.stringify(stored.splitWith) !== JSON.stringify(old.splitWith)) {
      throw new Error('Expense changed');
    }
    if (!next) {
      tx.delete(ref);
      return stored;
    }
    const { description, amount, category, paidBy, splitWith, date } = next;
    tx.update(ref, { description, amount, category, paidBy, splitWith, date, editedAt, editedBy: uid });
    return stored;
  });
}
