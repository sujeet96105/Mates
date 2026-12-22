// Single code path for creating expenses. Used by the in-app Add Expense form AND the
// floating quick-add bubble, so both produce identical Firestore documents.
import { collection, doc, setDoc, type Firestore } from 'firebase/firestore';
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
  if (amount <= 0) return { ok: false, error: 'Please enter a valid amount.' };

  const paidBy = cleanName(input.paidBy);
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

/**
 * Writes a validated expense. Resolves with `pendingSync: true` if the server has not
 * acknowledged within `ackTimeoutMs` (e.g. offline): Firestore has queued the write and
 * will send it when the connection returns, so the caller can treat it as saved.
 *
 * Pass `docId` to make the write idempotent: retrying with the same id overwrites the same
 * document instead of creating a duplicate (used for expenses queued by the floating bubble).
 */
export async function saveExpense(
  db: Firestore,
  expense: Omit<Expense, 'firestoreId'>,
  options: { ackTimeoutMs?: number; docId?: string } = {},
): Promise<{ firestoreId: string; pendingSync: boolean }> {
  const { ackTimeoutMs = 4000, docId } = options;
  const ref = docId ? doc(db, 'expenses', docId) : doc(collection(db, 'expenses'));
  const write = setDoc(ref, { ...expense, firestoreId: ref.id });
  write.catch(() => {}); // avoid an unhandled rejection if it fails after the timeout already resolved
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<'timeout'>(resolve => {
    timer = setTimeout(() => resolve('timeout'), ackTimeoutMs);
  });
  try {
    const result = await Promise.race([write.then(() => 'ok' as const), timeout]);
    return { firestoreId: ref.id, pendingSync: result === 'timeout' };
  } finally {
    if (timer) clearTimeout(timer);
  }
}
